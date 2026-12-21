#!/usr/bin/env python3
"""Replay 14-column G1 trajectories with two DDS DEX1-1 grippers.

Usage: python3 g1_dual_arm_replay.py eth0 smooth_real_world_traj.txt [--reverse]
       [period_ms] [topic]
Relative trajectory paths are resolved from this script's directory.
SDK: https://github.com/unitreerobotics/unitree_sdk2_python
DEX1: https://github.com/unitreerobotics/dex1_1_service
"""

import argparse
import math
from pathlib import Path
import signal
import sys
import threading
import time
from types import SimpleNamespace


WAIST_BEGIN, ARM_BEGIN, WEIGHT_JOINT = 12, 15, 29
KP, KD = 60.0, 1.5
INIT_SECONDS, RELEASE_SECONDS = 2.0, 2.0
STATE_MAX_AGE = 0.5
GRIPPER_PERIOD = 0.01
LOWER = (-3.0892, -1.5882, -2.618, -1.0472,
         -1.972222054, -1.614429558, -1.614429558,
         -3.0892, -2.2515, -2.618, -1.0472,
         -1.972222054, -1.614429558, -1.614429558)
UPPER = (2.6704, 2.2515, 2.618, 2.0944,
         1.972222054, 1.614429558, 1.614429558,
         2.6704, 1.5882, 2.618, 2.0944,
         1.972222054, 1.614429558, 1.614429558)


def resolve_trajectory(path):
    path = Path(path).expanduser()
    if not path.is_absolute():
        path = Path(__file__).resolve().parent / path
    return path


def load_trajectory(path, reverse=False):
    frames = []
    with open(resolve_trajectory(path), encoding="utf-8") as source:
        for number, line in enumerate(source, 1):
            fields = line.split()
            if not fields:
                continue
            try:
                q = tuple(float(value) for value in fields)
            except ValueError as error:
                raise ValueError("Line {}: expected 14 joint positions".format(number)) from error
            if len(q) != 14 or not all(math.isfinite(value) for value in q):
                raise ValueError("Line {}: expected 14 finite joint positions".format(number))
            for joint, value in enumerate(q):
                if not LOWER[joint] <= value <= UPPER[joint]:
                    raise ValueError("Line {}, column {}: outside G1 joint limits".format(
                        number, joint + 1))
            frames.append(q)
    if not frames:
        raise ValueError("Trajectory is empty")
    if reverse:
        frames.reverse()
    return frames


def bounded_float(low, high):
    def parse(text):
        try:
            value = float(text)
        except ValueError as error:
            raise argparse.ArgumentTypeError("expected a number") from error
        if not math.isfinite(value) or not low <= value <= high:
            raise argparse.ArgumentTypeError("must be between {} and {}".format(low, high))
        return value
    return parse


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("network_interface", help="DDS network interface, e.g. eth0 or lo")
    parser.add_argument("trajectory", help="trajectory filename, e.g. smooth_real_world_traj.txt; "
                        "relative paths use the script's directory (14 columns, radians)")
    parser.add_argument("period_ms", nargs="?", type=bounded_float(1, 1000), default=1.0)
    parser.add_argument("topic", nargs="?", choices=("rt/arm_sdk", "rt/lowcmd"),
                        default="rt/arm_sdk")
    parser.add_argument("--reverse", action="store_true", help="replay last row to first row")
    parser.add_argument("--speed", type=bounded_float(0.1, 100), default=1.0,
                        help="trajectory playback speed multiplier (default: 1)")
    parser.add_argument("--gripper-close", type=bounded_float(0, 5.4), default=0.0,
                        help="both grippers' closed motor position in rad (default: 0)")
    parser.add_argument("--gripper-open", type=bounded_float(0, 5.4), default=5.4,
                        help="both grippers' open motor position in rad (default: 5.4)")
    parser.add_argument("--gripper-seconds", type=bounded_float(0.1, 30), default=1.0,
                        help="gripper position ramp duration (default: 1 second)")
    return parser.parse_args(argv)


def load_sdk():
    # Lazy imports keep file validation, --help and offline tests usable without DDS.
    from unitree_sdk2py.core.channel import (
        ChannelFactoryInitialize, ChannelPublisher, ChannelSubscriber)
    from unitree_sdk2py.idl.default import (
        unitree_hg_msg_dds__LowCmd_, unitree_go_msg_dds__MotorCmd_)
    from unitree_sdk2py.idl.unitree_hg.msg.dds_ import LowCmd_, LowState_
    from unitree_sdk2py.idl.unitree_go.msg.dds_ import MotorCmds_, MotorStates_
    from unitree_sdk2py.utils.crc import CRC
    return SimpleNamespace(
        initialize=ChannelFactoryInitialize, Publisher=ChannelPublisher,
        Subscriber=ChannelSubscriber, LowCmd=LowCmd_, LowState=LowState_,
        new_lowcmd=unitree_hg_msg_dds__LowCmd_, MotorCmds=MotorCmds_,
        MotorStates=MotorStates_, new_motorcmd=unitree_go_msg_dds__MotorCmd_, CRC=CRC)


class StopRequested(Exception):
    pass


class Replay:
    def __init__(self, args, frames, sdk, stop=None):
        self.args, self.frames, self.sdk = args, frames, sdk
        self.stop = stop if stop is not None else threading.Event()
        self.use_lowcmd = args.topic == "rt/lowcmd"
        self.period = args.period_ms / 1000.0
        self.crc = sdk.CRC()
        self.msg = sdk.new_lowcmd()
        self.lock = threading.Lock()
        self.states = {}
        self.channels = []
        self.gripper_publishers = []
        self.gripper_messages = []
        self.gripper_targets = None
        self.next_gripper = 0.0
        self.has_control = False
        self.next_tick = 0.0
        self.next_log = 0.0

    def remember(self, name, value):
        with self.lock:
            self.states[name] = (time.monotonic(), value)

    def on_lowstate(self, state):
        try:
            q = tuple(state.motor_state[j].q for j in range(WAIST_BEGIN, WEIGHT_JOINT))
            if all(math.isfinite(value) for value in q):
                self.remember("arms", (q[ARM_BEGIN - WAIST_BEGIN:], state.mode_machine))
        except (AttributeError, IndexError, TypeError, ValueError, OverflowError):
            return

    def on_gripper_state(self, side, state):
        try:
            q = state.states[0].q
            if math.isfinite(q):
                self.remember(side, q)
        except (AttributeError, IndexError, TypeError):
            return

    def get_state(self, name):
        with self.lock:
            sample = self.states.get(name)
        if sample is None or time.monotonic() - sample[0] > STATE_MAX_AGE:
            raise RuntimeError("{} feedback missing or older than 500 ms".format(name))
        return sample[1]

    def check(self):
        if self.stop.is_set():
            raise StopRequested()
        self.get_state("arms")
        self.get_state("left")
        self.get_state("right")

    def channel(self, kind, topic, message_type, handler=None):
        channel = kind(topic, message_type)
        self.channels.append(channel)
        if handler is None:
            channel.Init()
        else:
            channel.Init(handler, 1)
        return channel

    def initialize(self):
        self.sdk.initialize(99 if self.use_lowcmd else 0, self.args.network_interface)
        self.channel(self.sdk.Subscriber, "rt/lowstate", self.sdk.LowState, self.on_lowstate)
        self.publisher = self.channel(self.sdk.Publisher, self.args.topic, self.sdk.LowCmd)
        for side in ("left", "right"):
            self.channel(self.sdk.Subscriber, "rt/dex1/{}/state".format(side),
                         self.sdk.MotorStates,
                         lambda state, side=side: self.on_gripper_state(side, state))
            self.gripper_publishers.append(self.channel(
                self.sdk.Publisher, "rt/dex1/{}/cmd".format(side), self.sdk.MotorCmds))
            message = self.sdk.MotorCmds()
            motor = self.sdk.new_motorcmd()
            motor.mode, motor.kp, motor.kd = 1, 5.0, 0.05
            motor.dq, motor.tau = 0.0, 0.0
            message.cmds = [motor]
            self.gripper_messages.append(message)

        deadline = time.monotonic() + 5.0
        while not self.stop.is_set():
            try:
                self.check()
                return
            except RuntimeError:
                if time.monotonic() >= deadline:
                    raise RuntimeError("No fresh arm and both DEX1-1 states within 5 seconds")
                time.sleep(0.01)
        raise StopRequested()

    def wait_tick(self):
        self.next_tick += self.period
        now = time.monotonic()
        if self.next_tick <= now:
            # Sending already consumed the period; do not add another full wait.
            self.next_tick = now
            return
        time.sleep(max(0.0, self.next_tick - time.monotonic()))

    def set_arms(self, q):
        for joint in range(WAIST_BEGIN, WEIGHT_JOINT):
            motor = self.msg.motor_cmd[joint]
            motor.mode = 1 if self.use_lowcmd else 0
            motor.q = 0.0 if joint < ARM_BEGIN else q[joint - ARM_BEGIN]
            motor.dq, motor.tau, motor.kp, motor.kd = 0.0, 0.0, KP, KD
        if not self.use_lowcmd:
            self.msg.motor_cmd[WEIGHT_JOINT].q = 1.0

    def write(self, include_grippers=True):
        self.msg.crc = self.crc.Crc(self.msg)
        if not self.publisher.Write(self.msg):
            raise RuntimeError("Failed to publish arm command")
        now = time.monotonic()
        if include_grippers and self.gripper_targets is not None and now >= self.next_gripper:
            for side, publisher, message, q in zip(
                    ("left", "right"), self.gripper_publishers,
                    self.gripper_messages, self.gripper_targets):
                message.cmds[0].q = q
                if not publisher.Write(message):
                    raise RuntimeError("Failed to publish {} gripper command".format(side))
            self.next_gripper = now + GRIPPER_PERIOD

    def tick(self):
        self.check()
        self.write()
        self.wait_tick()

    def move_grippers(self, target):
        self.check()
        initial = (self.get_state("left"), self.get_state("right"))
        started = time.monotonic()
        while True:
            self.check()
            phase = min(1.0, (time.monotonic() - started) / self.args.gripper_seconds)
            self.gripper_targets = tuple(q + phase * (target - q) for q in initial)
            self.tick()
            if phase >= 1.0:
                break
        # Closing onto an object may prevent reaching q=0; allow time for contact
        # instead of requiring the closed-position error to converge to zero.
        deadline = time.monotonic() + 0.5
        while time.monotonic() < deadline:
            self.tick()

    def log_error(self, frame):
        if time.monotonic() >= self.next_log:
            q = self.get_state("arms")[0]
            error = max(abs(a - b) for a, b in zip(self.frames[frame], q))
            print("Frame {}/{}, max |q_cmd-q_meas| = {:.4f} rad".format(
                frame + 1, len(self.frames), error), flush=True)
            self.next_log = time.monotonic() + 1.0

    def replay_trajectory(self):
        started = time.monotonic()
        self.next_tick = started
        last = len(self.frames) - 1
        position = 0.0
        while True:
            self.check()
            index = min(int(position), last)
            if index == last:
                q = self.frames[last]
            else:
                fraction = position - index
                q = tuple(a + fraction * (b - a)
                          for a, b in zip(self.frames[index], self.frames[index + 1]))
            self.set_arms(q)
            self.tick()
            self.log_error(index)
            if index == last:
                break
            # Follow elapsed time even if DDS sends take longer than the period.
            # Interpolate between rows and always send the exact final point.
            position = min(last, (time.monotonic() - started) * self.args.speed / self.period)
        print("Trajectory sent in {:.3f} seconds (target {:.3f}, speed {}x).".format(
            time.monotonic() - started, last * self.period / self.args.speed,
            self.args.speed), flush=True)

    def replay(self):
        initial_q, mode_machine = self.get_state("arms")
        if self.use_lowcmd:
            self.msg.mode_pr, self.msg.mode_machine = 0, mode_machine
        print("Moving to replay start over 2 seconds...", flush=True)
        steps = math.ceil(INIT_SECONDS / self.period)
        self.next_tick = time.monotonic()
        for step in range(steps + 1):
            self.check()
            phase = step / steps
            self.set_arms(tuple(a + phase * (b - a) for a, b in zip(initial_q, self.frames[0])))
            self.has_control = True
            self.tick()
        print("Start transition complete. Closing both DEX1-1 grippers...", flush=True)
        self.move_grippers(self.args.gripper_close)

        print("Replaying trajectory...", flush=True)
        self.replay_trajectory()
        print("Trajectory sent. Opening both DEX1-1 grippers...", flush=True)
        self.move_grippers(self.args.gripper_open)
        print("Replay complete. Holding last point; Ctrl+C to release control.", flush=True)
        while True:
            self.tick()
            self.log_error(len(self.frames) - 1)

    def release(self):
        print("Releasing arm control over 2 seconds...", flush=True)
        steps = math.ceil(RELEASE_SECONDS / self.period)
        self.next_tick = time.monotonic()
        for step in range(1, steps + 1):
            weight = 1.0 - step / steps
            if self.use_lowcmd:
                for joint in range(WAIST_BEGIN, WEIGHT_JOINT):
                    motor = self.msg.motor_cmd[joint]
                    motor.kp, motor.kd = KP * weight, KD * weight
                    if step == steps:
                        motor.mode = 0
            else:
                self.msg.motor_cmd[WEIGHT_JOINT].q = weight
            # A failed gripper publisher must not prevent arm control handover.
            self.write(include_grippers=False)
            self.wait_tick()

    def run(self):
        result = 0
        try:
            self.initialize()
            self.replay()
        except StopRequested:
            print("Stop requested.", flush=True)
        except Exception as error:
            print(str(error), file=sys.stderr)
            result = 1
        finally:
            if self.has_control:
                try:
                    self.release()
                except Exception as error:
                    print("Control release failed: {}".format(error), file=sys.stderr)
                    result = 1
            for channel in reversed(self.channels):
                try:
                    channel.Close()
                except Exception as error:
                    print("Channel close failed: {}".format(error), file=sys.stderr)
                    result = 1
        return result


def main(argv=None):
    args = parse_args(argv)
    try:
        args.trajectory = resolve_trajectory(args.trajectory)
        frames = load_trajectory(args.trajectory, args.reverse)
        sdk = load_sdk()
        print("Trajectory = {}".format(args.trajectory.resolve()))
        print("Topic = {}; DDS domain = {}; {} points; period = {} ms; {} replay.".format(
            args.topic, 99 if args.topic == "rt/lowcmd" else 0, len(frames),
            args.period_ms, "reverse" if args.reverse else "forward"))
        print("Replay speed = {}x; target trajectory duration = {:.3f} seconds.".format(
            args.speed, (len(frames) - 1) * args.period_ms / 1000.0 / args.speed))
        input("Press ENTER to move to the replay start and replay; Ctrl+C to stop.\n")
        stop = threading.Event()
        signal.signal(signal.SIGINT, lambda *_: stop.set())
        signal.signal(signal.SIGTERM, lambda *_: stop.set())
        return Replay(args, frames, sdk, stop).run()
    except (EOFError, KeyboardInterrupt):
        return 1
    except ImportError as error:
        print("Install unitree_sdk2_python and its DDS dependencies: {}".format(error), file=sys.stderr)
        return 1
    except Exception as error:
        print(str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
