#!/usr/bin/env python3
"""AgileX Dual-Arm MoveIt trajectory generation (ROS Noetic).

Start `roslaunch sim_agilex_dual_arm demo.launch`, then, for example:
  rosrun sim_agilex_dual_arm python_agilex_dual_arm.py  # export the latest RViz plan, or wait for Plan
  rosrun sim_agilex_dual_arm python_agilex_dual_arm.py --group right_arm --named-target home
  rosrun sim_agilex_dual_arm python_agilex_dual_arm.py --group right_arm --degrees \
      --joint-goal '{"right_joint4": -30}'

Joint arrays and all exported columns use GROUP_JOINTS order. Positions are
radians; times are seconds. Each trajectory segment gets a separate timestamp output directory.
Without a target, export MoveIt's displayed plan without replanning or retiming.
With a target, plan using the CLI settings; --execute also executes through MoveIt.
The *_sampled.csv and smooth_real_world_traj.txt files are linear resamples
of the timed MoveIt path, not a separately collision-checked executable trajectory.
"""

import argparse
import copy
import csv
from datetime import datetime
import json
import math
from pathlib import Path
import sys
import time


LEFT_ARM = tuple("left_joint%d" % i for i in range(1, 7))
RIGHT_ARM = tuple("right_joint%d" % i for i in range(1, 7))
GROUP_JOINTS = {
    "left_arm": LEFT_ARM,
    "right_arm": RIGHT_ARM,
    "both_arms": LEFT_ARM + RIGHT_ARM,
}


def finite_values(values, count=None):
    if not isinstance(values, (list, tuple)) or (count is not None and len(values) != count):
        raise ValueError("Expected %s numeric values" % count)
    if any(isinstance(v, bool) or not isinstance(v, (int, float)) or
           not math.isfinite(v) for v in values):
        raise ValueError("Values must be finite numbers")
    return list(values)


def joint_target(text, names, current, degrees=False):
    """Accept a full JSON array or a partial joint-name dictionary."""
    values = json.loads(text)
    result = dict(zip(names, finite_values(list(current), len(names))))
    if isinstance(values, list):
        values = dict(zip(names, finite_values(values, len(names))))
    if not isinstance(values, dict) or not values or set(values) - set(names):
        raise ValueError("Target must contain joints from: %s" % ", ".join(names))
    finite_values(list(values.values()))
    for name, value in values.items():
        result[name] = math.radians(value) if degrees else value
    return result


def normalized_pose(values):
    values = finite_values(values, 7)
    norm = math.sqrt(sum(v * v for v in values[3:]))
    if norm < 1e-12:
        raise ValueError("Pose quaternion cannot be zero")
    return values[:3] + [v / norm for v in values[3:]]


def read_scene(path):
    """Read MoveIt .scene boxes/cylinders/spheres, including compound objects.

    Returns (object id, object pose, [(shape type, dimensions, local pose), ...]).
    Supports both old shape-count-first and new object-pose-first formats.
    """
    lines = iter(line.strip() for line in Path(path).read_text().splitlines()
                 if line.strip())

    def take():
        try:
            return next(lines)
        except StopIteration:
            raise ValueError("Truncated scene: %s" % path) from None

    def numbers(line, count):
        return finite_values([float(v) for v in line.split()], count)

    objects, identifiers = [], set()
    marker = take()
    if not marker.startswith(("*", ".")):
        marker = take()  # scene title
    while marker != ".":
        if not marker.startswith("*") or not marker[1:].strip():
            raise ValueError("Expected '* object_name', got: %s" % marker)
        name = marker[1:].strip()
        if name in identifiers:
            raise ValueError("Duplicate scene object: %s" % name)
        identifiers.add(name)
        first = take()
        pose = [0, 0, 0, 0, 0, 0, 1]
        if len(first.split()) == 3:
            pose = normalized_pose(numbers(first, 3) + numbers(take(), 4))
            first = take()
        count = int(first)
        if count < 0:
            raise ValueError("Negative shape count")
        shapes = []
        for _ in range(count):
            kind = take()
            dimensions_count = {"box": 3, "cylinder": 2, "sphere": 1}.get(kind)
            if dimensions_count is None:
                raise ValueError("Unsupported scene shape: %s" % kind)
            dimensions = numbers(take(), dimensions_count)
            if any(v <= 0 for v in dimensions):
                raise ValueError("Shape dimensions must be positive")
            local_pose = normalized_pose(numbers(take(), 3) + numbers(take(), 4))
            numbers(take(), 4)  # color (not required for collision geometry)
            shapes.append((kind, dimensions, local_pose))
        if int(take()) != 0:
            raise ValueError("Scene subframes are unsupported")
        objects.append((name, pose, shapes))
        marker = take()
    return objects


def sample_joint_positions(points, rate):
    """Linearly sample on one global time grid, retaining the final endpoint."""
    if not math.isfinite(rate) or rate <= 0:
        raise ValueError("Sample rate must be positive and finite")
    if not points:
        raise ValueError("Empty trajectory")
    stamps = [p.time_from_start.to_sec() for p in points]
    count = len(points[0].positions)
    for i, point in enumerate(points):
        finite_values(list(point.positions), count)
        if not math.isfinite(stamps[i]) or stamps[i] < 0 or (i and stamps[i] <= stamps[i-1]):
            raise ValueError("Trajectory times must be nonnegative and strictly increasing")
    segment = 0
    index = 0
    end = stamps[-1]
    while True:
        stamp = min(stamps[0] + index / rate, end)
        while segment + 1 < len(points) and stamps[segment + 1] < stamp:
            segment += 1
        if segment + 1 == len(points):
            positions = list(points[-1].positions)
        else:
            alpha = (stamp - stamps[segment]) / (stamps[segment + 1] - stamps[segment])
            positions = [a + alpha * (b - a) for a, b in
                         zip(points[segment].positions, points[segment + 1].positions)]
        yield stamp, positions
        if stamp >= end:
            break
        index += 1


def ordered_trajectory(trajectory, names):
    """Reorder every joint field together; reject missing or foreign joints."""
    result = copy.deepcopy(trajectory)
    joint = result.joint_trajectory
    if len(joint.joint_names) != len(names) or set(joint.joint_names) != set(names):
        raise ValueError("Trajectory joints do not match the selected AgileX Dual-Arm group")
    indices = [joint.joint_names.index(name) for name in names]
    for point in joint.points:
        for field in ("positions", "velocities", "accelerations", "effort"):
            values = list(getattr(point, field, []))
            if values or field == "positions":
                finite_values(values, len(names))
                setattr(point, field, [values[i] for i in indices])
    joint.joint_names = list(names)
    return result


class AgileXDualArmPlanner:
    def __init__(self, args):
        # Lazy imports allow --help and offline validation without ROS installed.
        import moveit_commander
        import rospy
        import rosbag
        from moveit_msgs.msg import DisplayTrajectory

        self.args, self.rospy, self.rosbag = args, rospy, rosbag
        self.output = None
        self.simulated_state = None
        self.display_type = DisplayTrajectory
        moveit_commander.roscpp_initialize(sys.argv)
        rospy.init_node("agilex_dual_arm_trajectory_generator", anonymous=True)
        self.robot = moveit_commander.RobotCommander()
        if args.group not in self.robot.get_group_names():
            raise ValueError("AgileX Dual-Arm planning group is not loaded: %s" % args.group)
        self.group = moveit_commander.MoveGroupCommander(args.group)
        self.joint_names = GROUP_JOINTS[args.group]
        if set(self.group.get_active_joints()) != set(self.joint_names):
            raise ValueError("Loaded robot joints differ from the AgileX Dual-Arm configuration")
        self.scene = moveit_commander.PlanningSceneInterface(synchronous=True)
        self.group.set_planner_id(args.planner)
        self.group.set_planning_time(args.planning_time)
        self.group.set_num_planning_attempts(args.attempts)
        self.group.set_max_velocity_scaling_factor(args.velocity)
        self.group.set_max_acceleration_scaling_factor(args.acceleration)
        if not args.frame:
            args.frame = self.group.get_planning_frame()
        self.group.set_pose_reference_frame(args.frame)
        self.display = rospy.Publisher("/move_group/display_planned_path",
                                       DisplayTrajectory, queue_size=20, latch=True)
        if args.clear_octomap:
            from std_srvs.srv import Empty
            rospy.wait_for_service("/clear_octomap", timeout=10)
            rospy.ServiceProxy("/clear_octomap", Empty)()
        if args.scene:
            self.add_scene(args.scene)
        rospy.loginfo("AgileX Dual-Arm %s joint order: %s", args.group, list(self.joint_names))

    def add_scene(self, path):
        from geometry_msgs.msg import Pose
        from moveit_msgs.msg import CollisionObject, PlanningScene
        from shape_msgs.msg import SolidPrimitive
        import tf.transformations as transforms

        def matrix(pose):
            result = transforms.quaternion_matrix(pose[3:])
            result[:3, 3] = pose[:3]
            return result

        for name, object_pose, shapes in read_scene(path):
            obj = CollisionObject()
            obj.header.frame_id, obj.id = self.args.frame, name
            obj.operation = CollisionObject.ADD
            for kind, dimensions, local_pose in shapes:
                primitive = SolidPrimitive()
                primitive.type = {"box": SolidPrimitive.BOX,
                                  "cylinder": SolidPrimitive.CYLINDER,
                                  "sphere": SolidPrimitive.SPHERE}[kind]
                # .scene uses radius,height; SolidPrimitive uses height,radius.
                primitive.dimensions = dimensions[::-1] if kind == "cylinder" else dimensions
                transform = matrix(object_pose).dot(matrix(local_pose))
                quat = transforms.quaternion_from_matrix(transform)
                pose = Pose()
                pose.position.x, pose.position.y, pose.position.z = transform[:3, 3]
                (pose.orientation.x, pose.orientation.y,
                 pose.orientation.z, pose.orientation.w) = quat
                obj.primitives.append(primitive)
                obj.primitive_poses.append(pose)
            update = PlanningScene()
            update.is_diff = True
            update.robot_state.is_diff = True
            update.world.collision_objects = [obj]
            if not self.scene.apply_planning_scene(update):
                raise RuntimeError("Failed to add scene object: %s" % name)

    def export(self, label, start_state, trajectory, planning_time):
        # Each segment gets its own timestamp directory, with no stage subdirectory.
        directory = Path(self.args.output).expanduser().resolve() / datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        directory.mkdir(parents=True)
        self.output = directory
        joint = trajectory.joint_trajectory
        names, points = list(joint.joint_names), joint.points
        # Validate timestamps and position dimensions before writing any files.
        samples = list(sample_joint_positions(points, self.args.sample_rate))
        with self.rosbag.Bag(str(directory / "trajectory.bag"), "w") as bag:
            bag.write("start_state", start_state)
            bag.write("path", trajectory)
        with (directory / "real_world_traj.txt").open("w") as stream:
            for point in points:
                stream.write(" ".join("%.12g" % v for v in point.positions) + "\n")
        with (directory / "smooth_real_world_traj.txt").open("w") as stream:
            for _, positions in samples:
                stream.write(" ".join("%.12g" % v for v in positions) + "\n")
        # Split the same samples by joint name so both arms stay synchronized.
        for side, arm_names in (("left", LEFT_ARM), ("right", RIGHT_ARM)):
            if all(name in names for name in arm_names):
                indices = [names.index(name) for name in arm_names]
                with (directory / ("smooth_%s_arm_real_world_traj.txt" % side)).open("w") as stream:
                    for _, positions in samples:
                        stream.write(" ".join("%.12g" % positions[i] for i in indices) + "\n")
        with (directory / (label + ".csv")).open("w", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["time_s"] + [n + suffix for suffix in
                ("_position_rad", "_velocity_rad_s", "_acceleration_rad_s2") for n in names])
            for point in points:
                writer.writerow([point.time_from_start.to_sec()] + list(point.positions) +
                    (list(point.velocities) or [""] * len(names)) +
                    (list(point.accelerations) or [""] * len(names)))
        with (directory / (label + "_sampled.csv")).open("w", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["time_s"] + [n + "_position_rad" for n in names])
            writer.writerows([stamp] + positions for stamp, positions in samples)
        metadata = {
            "robot": "agilex_dual_arm", "group": self.args.group, "joint_names": names,
            "position_unit": "rad", "time_unit": "s", "frame": self.args.frame,
            "planning_frame": (self.group.get_planning_frame() if self.group else self.args.frame),
            "planner": self.args.planner,
            "planning_time_s": planning_time, "velocity_scaling": self.args.velocity,
            "acceleration_scaling": self.args.acceleration,
            "points": len(points), "duration_s": points[-1].time_from_start.to_sec(),
            "execution_requested": self.args.execute, "execution_success": None,
            "sampling": {"rate_hz": self.args.sample_rate, "points": len(samples),
                         "method": "linear", "final_endpoint_included": True},
        }
        if getattr(self.args, "from_rviz", False):
            # DisplayTrajectory contains no planner ID or planning settings.
            metadata.update(source=self.args.trajectory_topic, retimed=False,
                            velocity_scaling=None, acceleration_scaling=None,
                            planner_note="Planner selected in RViz; ID is not included in DisplayTrajectory")
        path = directory / (label + ".json")
        path.write_text(json.dumps(metadata, indent=2) + "\n")
        return path, metadata

    def start_from_named_to_current(self, name):
        """Use a virtual named start; snapshot the current joints as the goal."""
        if name not in self.group.get_named_targets():
            raise ValueError("Unknown named start: %s" % name)
        state = copy.deepcopy(self.robot.get_current_state())
        current = dict(zip(state.joint_state.name, state.joint_state.position))
        goal = {n: current[n] for n in self.joint_names}
        start = self.group.get_named_target_values(name)
        if set(start) != set(self.joint_names):
            raise ValueError("Named start must define every joint of the selected group")
        finite_values(list(start.values()), len(self.joint_names))
        state.joint_state.position = [start.get(n, q) for n, q in
                                     zip(state.joint_state.name, state.joint_state.position)]
        state.joint_state.velocity, state.joint_state.effort = [], []
        self.simulated_state = state
        return goal

    def plan(self, label, joints=None, named=None, pose=None, link=None):
        if sum(value is not None for value in (joints, named, pose)) != 1:
            raise ValueError("Specify exactly one target")
        start = getattr(self, "simulated_state", None)
        if start is None or self.args.execute:
            start = self.robot.get_current_state()
        self.group.set_start_state(start)
        self.group.clear_pose_targets()
        if named is not None:
            if named not in self.group.get_named_targets():
                raise ValueError("Unknown named target: %s" % named)
            self.group.set_named_target(named)
        elif joints is not None:
            self.group.set_joint_value_target(joints)
        else:
            from geometry_msgs.msg import Pose
            values = normalized_pose(pose)
            target = Pose()
            target.position.x, target.position.y, target.position.z = values[:3]
            (target.orientation.x, target.orientation.y,
             target.orientation.z, target.orientation.w) = values[3:]
            self.group.set_pose_target(target, link or self.group.get_end_effector_link())
        started = time.monotonic()
        try:
            result = self.group.plan()
        finally:
            self.group.clear_pose_targets()
        if isinstance(result, tuple):
            success, trajectory, planning_time, error = result
            if not success or error.val != 1:
                raise RuntimeError("Planning failed for %s (MoveIt code %s)" % (label, error.val))
        else:
            trajectory, planning_time = result, time.monotonic() - started
        if not trajectory.joint_trajectory.points:
            raise RuntimeError("Empty plan for %s" % label)
        trajectory = self.group.retime_trajectory(
            start, trajectory, velocity_scaling_factor=self.args.velocity,
            acceleration_scaling_factor=self.args.acceleration,
            algorithm="iterative_time_parameterization")
        if not trajectory.joint_trajectory.points:
            raise RuntimeError("Time parameterization failed for %s" % label)
        if hasattr(self, "joint_names"):
            trajectory = ordered_trajectory(trajectory, self.joint_names)
        path, metadata = self.export(label, start, trajectory, planning_time)
        display = self.display_type()
        display.trajectory_start = start
        display.trajectory.append(trajectory)
        self.display.publish(display)
        if self.args.execute:
            metadata["execution_success"] = False
            try:
                metadata["execution_success"] = bool(self.group.execute(trajectory, wait=True))
            finally:
                self.group.stop()
                path.write_text(json.dumps(metadata, indent=2) + "\n")
            if not metadata["execution_success"]:
                raise RuntimeError("Execution failed for %s; see %s" % (label, path))
        elif hasattr(self, "joint_names"):
            # Chain plan-only stages from the previous endpoint without moving.
            self.simulated_state = copy.deepcopy(start)
            state = self.simulated_state.joint_state
            positions = dict(zip(trajectory.joint_trajectory.joint_names,
                                 trajectory.joint_trajectory.points[-1].positions))
            state.position = [positions.get(n, q) for n, q in zip(state.name, state.position)]
            state.velocity, state.effort = [], []
        self.rospy.loginfo("Saved AgileX Dual-Arm trajectory: %s", path.parent)
        return trajectory


class AgileXDualArmRVizExporter(AgileXDualArmPlanner):
    """Export the actual displayed result, without constructing a new planner."""

    def __init__(self, args):
        import rospy
        import rosbag
        from moveit_msgs.msg import DisplayTrajectory

        self.args, self.rospy, self.rosbag = args, rospy, rosbag
        self.output, self.group = None, None
        self.display_type = DisplayTrajectory
        rospy.init_node("agilex_dual_arm_trajectory_exporter", anonymous=True)

    def capture(self):
        self.rospy.loginfo("Waiting for MoveIt trajectory on %s. Select start/goal and click Plan in RViz; "
                           "an existing latched plan is exported immediately.", self.args.trajectory_topic)
        message = self.rospy.wait_for_message(self.args.trajectory_topic, self.display_type)
        if not message.trajectory:
            raise ValueError("MoveIt display message contains no trajectories; click Plan again")
        start = copy.deepcopy(message.trajectory_start)
        requested_group = self.args.group
        for index, trajectory in enumerate(message.trajectory):
            names = trajectory.joint_trajectory.joint_names
            group = next((name for name, joints in GROUP_JOINTS.items()
                          if len(names) == len(joints) and set(names) == set(joints)), None)
            if group is None:
                raise ValueError("Displayed trajectory does not match an AgileX Dual-Arm group: %s" % list(names))
            if requested_group and requested_group != group:
                raise ValueError("Displayed group is %s, but --group is %s" % (group, requested_group))
            if trajectory.multi_dof_joint_trajectory.points:
                raise ValueError("Multi-DOF trajectories are not supported by the joint TXT/CSV exporter")
            self.args.group = group
            self.args.frame = (trajectory.joint_trajectory.header.frame_id or
                               start.joint_state.header.frame_id or None)
            trajectory = ordered_trajectory(trajectory, GROUP_JOINTS[group])
            label = "02_goal" if len(message.trajectory) == 1 else "02_goal_%02d" % (index + 1)
            path, _ = self.export(label, start, trajectory, None)
            self.rospy.loginfo("Saved MoveIt %s trajectory: %s", group, path.parent)
            # A DisplayTrajectory can contain consecutive trajectory segments.
            positions = dict(zip(trajectory.joint_trajectory.joint_names,
                                 trajectory.joint_trajectory.points[-1].positions))
            state = start.joint_state
            current = dict(zip(state.name, state.position))
            current.update(positions)
            state.name, state.position = list(current), list(current.values())
            state.velocity, state.effort = [], []


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--group", choices=GROUP_JOINTS, help="CLI default: right_arm; RViz default: infer from trajectory")
    goal = parser.add_mutually_exclusive_group()
    goal.add_argument("--current-target", action="store_true", help="Use the current robot joints as the goal (requires --named-start)")
    goal.add_argument("--joint-goal", help="JSON joint array or joint-name dictionary")
    goal.add_argument("--named-target", help="SRDF named target, e.g. home")
    goal.add_argument("--pose-goal", type=float, nargs=7, metavar=("X", "Y", "Z", "QX", "QY", "QZ", "QW"))
    parser.add_argument("--joint-start", help="Optional JSON joint target planned before the goal")
    parser.add_argument("--named-start", help="Virtual SRDF start state, e.g. home; requires --current-target")
    parser.add_argument("--degrees", action="store_true", help="Joint input values are degrees")
    parser.add_argument("--eef-link", help="Pose target link (required for both-arms groups)")
    parser.add_argument("--scene", help="Optional MoveIt .scene file")
    parser.add_argument("--frame", help="Pose and scene frame; default: MoveIt planning frame")
    parser.add_argument("--planner", default="ABCITCstar")
    parser.add_argument("--planning-time", type=float, default=5.0)
    parser.add_argument("--attempts", type=int, default=10)
    parser.add_argument("--velocity", type=float, default=0.1)
    parser.add_argument("--acceleration", type=float, default=0.1)
    parser.add_argument("--sample-rate", type=float, default=1000.0)
    parser.add_argument("--output", default=str(Path(__file__).resolve().parent / "saved_trajectories"))
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--clear-octomap", action="store_true")
    parser.add_argument("--trajectory-topic", default="/move_group/display_planned_path",
                        help="Displayed MoveIt trajectory topic for default RViz export mode")
    args = parser.parse_args(argv)
    args.from_rviz = not any((args.current_target, args.joint_goal is not None,
                             args.named_target is not None, args.pose_goal is not None))
    if args.from_rviz:
        if any((args.execute, args.joint_start, args.named_start, args.scene, args.clear_octomap)):
            parser.error("RViz export mode requires no --execute, start, or scene options; select start/goal in RViz")
        args.planner = None
    elif args.group is None:
        args.group = "right_arm"
    for name in ("planning_time", "sample_rate", "velocity", "acceleration"):
        value = getattr(args, name)
        if not math.isfinite(value) or value <= 0:
            parser.error("--%s must be positive and finite" % name.replace("_", "-"))
    if args.velocity > 1 or args.acceleration > 1 or args.attempts < 1:
        parser.error("scaling factors must be <= 1; attempts must be >= 1")
    if bool(args.named_start) != args.current_target:
        parser.error("Use --named-start and --current-target together")
    if args.named_start and (args.joint_start or args.execute):
        parser.error("--named-start uses a virtual start for planning only; omit --joint-start and --execute")
    if args.pose_goal and args.group == "both_arms" and not args.eef_link:
        parser.error("Pose goals need a single arm or an explicit --eef-link for both arms")
    return args


def main():
    # Ignore ROS remapping arguments while keeping --help independent of ROS.
    args = parse_args([arg for arg in sys.argv[1:] if ":=" not in arg])
    planner = None
    try:
        if args.from_rviz:
            AgileXDualArmRVizExporter(args).capture()
            return 0
        planner = AgileXDualArmPlanner(args)
        if args.current_target:
            current_goal = planner.start_from_named_to_current(args.named_start)
            planner.plan("02_goal", joints=current_goal)
            return 0

        def target(text):
            state = planner.simulated_state or planner.robot.get_current_state()
            current = dict(zip(state.joint_state.name, state.joint_state.position))
            return joint_target(text, planner.joint_names,
                                [current[n] for n in planner.joint_names], args.degrees)

        if args.joint_start:
            planner.plan("01_start", joints=target(args.joint_start))
        planner.plan("02_goal", joints=target(args.joint_goal) if args.joint_goal else None,
                     named=args.named_target, pose=args.pose_goal, link=args.eef_link)
    except (ValueError, RuntimeError, ImportError) as error:
        print("AgileX Dual-Arm: %s" % error, file=sys.stderr)
        return 1
    finally:
        if planner is not None:
            import moveit_commander
            moveit_commander.roscpp_shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
