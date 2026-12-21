#!/usr/bin/env python3
"""Plan/export AgileX Dual-Arm trajectories and run configurable DARKO-style motion workflows."""

import argparse
import copy
import csv
from datetime import datetime, timezone
import math
import json
import os
from pathlib import Path
import pickle
import socket
import sys
import time
import xml.etree.ElementTree as ET

import genpy
import numpy as np
import rosbag
import rospkg
import rospy
import yaml
from geometry_msgs.msg import Pose, PoseStamped, Quaternion
from moveit_msgs.msg import AttachedCollisionObject, CollisionObject, DisplayTrajectory, ObjectColor, PlanningScene, RobotState
from scipy.spatial.transform import Rotation as R
from shape_msgs.msg import SolidPrimitive
from std_msgs.msg import Bool, Header, String


PACKAGE = "sim_agilex_dual_arm"


def form_transform_matrix(rotation_matrix, translation_vec):
    transform = np.eye(4)
    transform[:3, :3] = np.asarray(rotation_matrix, dtype=float)
    transform[:3, 3] = np.asarray(translation_vec, dtype=float).reshape(3)
    return transform


def ee_array2posemsg(matrix):
    matrix = np.asarray(matrix, dtype=float)
    return matrix[:3, 3].copy(), R.from_matrix(matrix[:3, :3]).as_quat()


def msg_orientation_to_matrix(orientation):
    return R.from_quat([orientation.x, orientation.y, orientation.z, orientation.w]).as_matrix()


def matrix_to_msg_orientation(matrix):
    return Quaternion(*R.from_matrix(matrix).as_quat())


def deg_to_rad(values):
    return np.deg2rad(values).tolist()


def vector_angle(vector):
    vector = np.asarray(vector, dtype=float).reshape(-1)
    norm = np.linalg.norm(vector)
    if not len(vector) or not np.isfinite(vector).all() or norm == 0:
        raise ValueError("vector_angle requires a finite nonzero vector.")
    return float(np.arccos(np.clip(vector[0] / norm, -1, 1)))


def pose_matrix(pose):
    return form_transform_matrix(msg_orientation_to_matrix(pose.orientation),
                                 [pose.position.x, pose.position.y, pose.position.z])


def matrix_pose(matrix):
    position, quat = ee_array2posemsg(matrix)
    pose = Pose()
    pose.position.x, pose.position.y, pose.position.z = position
    pose.orientation = Quaternion(*quat)
    return pose


def configured_pose(data, frame_id="base_footprint"):
    if isinstance(data, PoseStamped):
        return copy.deepcopy(data)
    stamped = PoseStamped(header=Header(frame_id=frame_id))
    if isinstance(data, Pose):
        stamped.pose = copy.deepcopy(data)
    elif isinstance(data, dict):
        stamped.header.frame_id = data.get("frame_id", frame_id)
        stamped.pose.position.x, stamped.pose.position.y, stamped.pose.position.z = numeric_vector(
            data.get("position"), 3, "pose position")
        stamped.pose.orientation = Quaternion(*numeric_vector(
            data.get("orientation", [0, 0, 0, 1]), 4, "pose orientation"))
    else:
        raise ValueError("Pose target must be a Pose, PoseStamped or position/orientation mapping.")
    quat = stamped.pose.orientation
    values = np.array([quat.x, quat.y, quat.z, quat.w], dtype=float)
    norm = np.linalg.norm(values)
    if not np.isfinite(values).all() or norm < 1e-12:
        raise ValueError("Pose orientation must be a finite nonzero quaternion.")
    stamped.pose.orientation = Quaternion(*(values / norm))
    return stamped


def resolve_config_path(value, base_dir):
    if not value:
        return None
    value = os.path.expandvars(str(value))
    if value.startswith("package://"):
        package, relative = value[len("package://"):].split("/", 1)
        return str(Path(rospkg.RosPack().get_path(package)) / relative)
    path = Path(value).expanduser()
    return str(path if path.is_absolute() else Path(base_dir) / path)


def package_path():
    return Path(rospkg.RosPack().get_path(PACKAGE))


def message_dict(message):
    """Keep every ROS field, including velocities, accelerations and durations."""
    return yaml.safe_load(genpy.message.strify_message(message))


def interpolate_positions(waypoints, dt=0.001, qdmax=0.5):
    """Use sim_darko's mstraj settings, retiming joint positions at a fixed dt."""
    if not math.isfinite(dt) or dt <= 0 or not math.isfinite(qdmax) or qdmax <= 0:
        raise ValueError("Interpolation dt and qdmax must be finite positive numbers.")
    points = np.asarray(waypoints, dtype=float)
    if points.ndim != 2 or 0 in points.shape or not np.isfinite(points).all():
        raise ValueError("Interpolation requires a finite, nonempty waypoint matrix.")
    # mstraj divides by zero for repeated adjacent points and fails for one point.
    points = points[np.r_[True, np.any(np.diff(points, axis=0) != 0, axis=1)]]
    if len(points) == 1:
        return points.copy()
    try:
        import roboticstoolbox as rtb
    except ImportError as error:
        raise RuntimeError("mstraj interpolation requires roboticstoolbox-python, as used by sim_darko.") from error
    trajectory = rtb.tools.mstraj(points, dt=dt, tacc=0, qdmax=qdmax)
    result = np.asarray(trajectory.q, dtype=float)
    if result.ndim != 2 or result.shape[1] != points.shape[1] or not len(result) or not np.isfinite(result).all():
        raise RuntimeError("mstraj did not produce a valid interpolated trajectory.")
    return result


def interpolate_file(input_file, output_root=None, dt=0.001, qdmax=0.5):
    """Interpolate an existing position-only TXT without connecting to ROS."""
    source = Path(input_file).expanduser().resolve()
    waypoints = np.loadtxt(str(source), ndmin=2)
    smooth = interpolate_positions(waypoints, dt=dt, qdmax=qdmax)
    output_root = Path(output_root).expanduser().resolve() if output_root else source.parent
    output_root.mkdir(parents=True, exist_ok=True)
    output = output_root / ("smooth_" + source.name)
    np.savetxt(str(output), smooth, fmt="%.17g")
    return output


def validate_display(display):
    if not display.trajectory:
        raise ValueError("The planning result contains no trajectory.")
    for index, trajectory in enumerate(display.trajectory, 1):
        joint = trajectory.joint_trajectory
        if not joint.joint_names or not joint.points:
            raise ValueError("Segment %d contains no joint trajectory points." % index)
        if len(set(joint.joint_names)) != len(joint.joint_names):
            raise ValueError("Segment %d has duplicate joint names." % index)
        previous_ns = -1
        for point in joint.points:
            if len(point.positions) != len(joint.joint_names):
                raise ValueError("Segment %d has inconsistent joint positions." % index)
            for field in (point.positions, point.velocities, point.accelerations, point.effort):
                if field and len(field) != len(joint.joint_names):
                    raise ValueError("Segment %d has inconsistent point dimensions." % index)
                if not all(math.isfinite(value) for value in field):
                    raise ValueError("Segment %d contains a non-finite value." % index)
            time_ns = point.time_from_start.to_nsec()
            if time_ns < 0 or time_ns < previous_ns:
                raise ValueError("Segment %d has negative or decreasing timestamps." % index)
            previous_ns = time_ns


def export_trajectory(display, output_root, metadata=None, dt=0.001, qdmax=0.5):
    """Write a separate directory for each result, preserving all segments."""
    validate_display(display)
    interpolated = [interpolate_positions(
        [point.positions for point in trajectory.joint_trajectory.points], dt=dt, qdmax=qdmax
    ) for trajectory in display.trajectory]
    output_root = Path(output_root).expanduser().resolve()
    output_root.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc)
    stem = stamp.strftime("%Y%m%d_%H%M%S_%f_UTC")
    output = output_root / stem
    suffix = 0
    while True:
        try:
            output.mkdir()
            break
        except FileExistsError:
            suffix += 1
            output = output_root / (stem + "_%d" % suffix)

    # The 'path' topic follows sim_darko's RobotTrajectory bag format.
    # DisplayTrajectory additionally keeps the full starting state and segments.
    with rosbag.Bag(str(output / "trajectory.bag"), "w") as bag:
        time = genpy.Time.from_sec(stamp.timestamp())
        bag.write("display_trajectory", display, t=time)
        bag.write("trajectory_start", display.trajectory_start, t=time)
        for trajectory in display.trajectory:
            bag.write("path", trajectory, t=time)

    joint_names = list(dict.fromkeys(
        name for trajectory in display.trajectory
        for name in trajectory.joint_trajectory.joint_names
    ))
    fields = ("positions", "velocities", "accelerations", "effort")
    labels = ("position", "velocity", "acceleration", "effort")
    with (output / "trajectory.csv").open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["segment", "time_from_start_s"] + [
            label + "." + name for label in labels for name in joint_names
        ])
        for index, trajectory in enumerate(display.trajectory, 1):
            joint = trajectory.joint_trajectory
            for point in joint.points:
                row = [index, "%.9f" % point.time_from_start.to_sec()]
                for field in fields:
                    values = dict(zip(joint.joint_names, getattr(point, field)))
                    row.extend(values.get(name, "") for name in joint_names)
                writer.writerow(row)

    segments = []
    for index, trajectory in enumerate(display.trajectory, 1):
        name = ("real_world_traj.txt" if len(display.trajectory) == 1
                else "real_world_traj_%03d.txt" % index)
        joint = trajectory.joint_trajectory
        with (output / name).open("w") as stream:
            for point in joint.points:
                stream.write(" ".join("%.17g" % value for value in point.positions) + "\n")
        smooth_name = "smooth_" + name
        np.savetxt(str(output / smooth_name), interpolated[index - 1], fmt="%.17g")
        # Split by joint names, rather than assuming the first six columns are left.
        # Slice the jointly interpolated matrix so both arms keep identical timing.
        positions = np.asarray([point.positions for point in joint.points], dtype=float)
        columns = {joint_name: column for column, joint_name in enumerate(joint.joint_names)}
        arm_trajectories = {}
        for side in ("left", "right"):
            arm_joints = ["%s_joint%d" % (side, number) for number in range(1, 7)
                          if "%s_joint%d" % (side, number) in columns]
            if not arm_joints:
                continue
            indices = [columns[joint_name] for joint_name in arm_joints]
            # Output filenames match the source arm.
            arm_name = side + "_arm"
            arm_file = arm_name + "_" + name
            smooth_arm_file = "smooth_" + arm_file
            np.savetxt(str(output / arm_file), positions[:, indices], fmt="%.17g")
            np.savetxt(str(output / smooth_arm_file), interpolated[index - 1][:, indices], fmt="%.17g")
            arm_trajectories[arm_name] = {
                "source_arm": side + "_arm",
                "joint_names": arm_joints,
                "positions_file": arm_file,
                "interpolation": {"positions_file": smooth_arm_file},
            }
        segments.append({
            "segment": index,
            "joint_names": list(joint.joint_names),
            "point_count": len(joint.points),
            "duration_s": joint.points[-1].time_from_start.to_sec(),
            "positions_file": name,
            "arm_trajectories": arm_trajectories,
            "interpolation": {
                "method": "roboticstoolbox.tools.mstraj",
                "dt_s": float(dt),
                "tacc_s": 0.0,
                "qdmax": float(qdmax),
                "point_count": len(interpolated[index - 1]),
                "positions_file": smooth_name,
            },
        })

    document = {
        "format_version": 1,
        "exported_at_utc": stamp.isoformat(),
        "units": {"revolute_position": "rad", "prismatic_position": "m", "time": "s"},
        "metadata": metadata or {},
        "segments": segments,
        "display_trajectory": message_dict(display),
    }
    with (output / "trajectory.yaml").open("w") as stream:
        yaml.safe_dump(document, stream, sort_keys=False, allow_unicode=True)
    return output


def read_yaml(path):
    with Path(path).expanduser().open() as stream:
        data = yaml.safe_load(stream)
    if not isinstance(data, dict):
        raise ValueError("Expected a YAML mapping in %s" % path)
    return data


def numeric_vector(values, length, label, positive=False):
    if not isinstance(values, (list, tuple, np.ndarray)) or len(values) != length:
        raise ValueError("%s must contain %d numbers." % (label, length))
    result = [float(value) for value in values]
    if not all(math.isfinite(value) and (not positive or value > 0) for value in result):
        raise ValueError("Invalid numbers in %s." % label)
    return result


def read_geometry_from_stream(stream, frame_id="base_footprint", offset=None):
    """Read MoveIt .scene text, including old/new formats and compound objects."""
    def line():
        while True:
            text = stream.readline()
            if text == "":
                raise ValueError("Unexpected end of .scene file; expected more data or '.' terminator.")
            if text.strip():
                return text.strip()

    def numbers(text, count, label):
        return numeric_vector([float(value) for value in text.split()], count, label)

    def text_pose(first=None):
        position = numbers(first if first is not None else line(), 3, "scene position")
        return configured_pose({"position": position, "orientation": numbers(line(), 4, "scene quaternion")}).pose

    scene = PlanningScene(is_diff=True)
    scene.robot_state.is_diff = True
    scene.name = line()
    transform = np.eye(4) if offset is None else np.asarray(offset, dtype=float)
    if transform.shape != (4, 4) or not np.isfinite(transform).all():
        raise ValueError("Scene offset must be a finite 4x4 matrix.")
    names = set()
    while True:
        marker = line()
        if marker == ".":
            return scene
        if not marker.startswith("* "):
            raise ValueError("Expected '* object_name' in .scene file, got %r" % marker)
        name = marker[2:].strip()
        if not name or name in names:
            raise ValueError("Scene object names must be nonempty and unique.")
        names.add(name)
        first = line()
        new_format = len(first.split()) != 1
        object_pose = text_pose(first) if new_format else Pose(orientation=Quaternion(0, 0, 0, 1))
        count = int(line() if new_format else first)
        if count < 0:
            raise ValueError("Negative scene shape count.")
        obj = CollisionObject(id=name, operation=CollisionObject.ADD, header=Header(frame_id=frame_id))
        obj.pose = matrix_pose(transform @ pose_matrix(object_pose))
        for _ in range(count):
            kind = line()
            sizes = [float(value) for value in line().split()]
            shape = SolidPrimitive()
            if kind == "box":
                shape.type = SolidPrimitive.BOX
                shape.dimensions = numeric_vector(sizes, 3, "box size", True)
            elif kind == "cylinder":
                shape.type = SolidPrimitive.CYLINDER
                radius, height = numeric_vector(sizes, 2, "cylinder radius/height", True)
                shape.dimensions = [height, radius]
            elif kind == "sphere":
                shape.type = SolidPrimitive.SPHERE
                shape.dimensions = numeric_vector(sizes, 1, "sphere radius", True)
            else:
                raise ValueError("Unsupported .scene shape: %s (supported: box, cylinder, sphere)" % kind)
            obj.primitives.append(shape)
            obj.primitive_poses.append(text_pose())
            rgba = numbers(line(), 4, "object color")
            if any(rgba):
                color = ObjectColor(id=name)
                color.color.r, color.color.g, color.color.b, color.color.a = rgba
                scene.object_colors = [c for c in scene.object_colors if c.id != name] + [color]
        if new_format:
            subframes = int(line())
            if subframes < 0:
                raise ValueError("Negative subframe count.")
            for _ in range(subframes):
                obj.subframe_names.append(line())
                obj.subframe_poses.append(text_pose())
        if count:
            scene.world.collision_objects.append(obj)


def read_scene(path):
    """Read optional AgileX Dual-Arm obstacles. Coordinates are in the file's explicit frame."""
    if Path(path).suffix.lower() == ".scene":
        with Path(path).expanduser().open() as stream:
            return read_geometry_from_stream(stream)
    data = read_yaml(path)
    frame = data.get("frame_id")
    objects = data.get("objects")
    if not isinstance(frame, str) or not frame or not isinstance(objects, list):
        raise ValueError("Scene requires frame_id and an objects list.")
    scene = PlanningScene()
    scene.is_diff = True
    scene.robot_state.is_diff = True
    used_names = set()
    for item in objects:
        if not isinstance(item, dict):
            raise ValueError("Each scene object must be a mapping.")
        name = item.get("name")
        if not isinstance(name, str) or not name or name in used_names:
            raise ValueError("Scene object names must be nonempty and unique.")
        used_names.add(name)
        kind = item.get("type", "box")
        primitive = SolidPrimitive()
        if kind == "box":
            primitive.type = SolidPrimitive.BOX
            primitive.dimensions = numeric_vector(item.get("size"), 3, "box size", True)
        elif kind == "sphere":
            primitive.type = SolidPrimitive.SPHERE
            primitive.dimensions = numeric_vector([item.get("radius")], 1, "sphere radius", True)
        elif kind == "cylinder":
            primitive.type = SolidPrimitive.CYLINDER
            primitive.dimensions = numeric_vector(
                [item.get("height"), item.get("radius")], 2, "cylinder height/radius", True)
        else:
            raise ValueError("Unsupported scene shape: %s" % kind)
        pose = Pose()
        pose.position.x, pose.position.y, pose.position.z = numeric_vector(
            item.get("position"), 3, "object position")
        quat = numeric_vector(item.get("orientation", [0, 0, 0, 1]), 4, "object orientation")
        norm = math.sqrt(sum(value * value for value in quat))
        if norm < 1e-12:
            raise ValueError("Object orientation quaternion cannot be zero.")
        pose.orientation.x, pose.orientation.y, pose.orientation.z, pose.orientation.w = [
            value / norm for value in quat
        ]
        obj = CollisionObject()
        obj.pose.orientation.w = 1.0
        obj.id = name
        obj.header.frame_id = frame
        obj.operation = CollisionObject.ADD
        obj.primitives = [primitive]
        obj.primitive_poses = [pose]
        scene.world.collision_objects.append(obj)
    return scene


class MoveItPlanner:
    """DARKO-style planning interface with editable AgileX Dual-Arm groups, paths and targets."""

    def __init__(self, scene_file_name=None, arm_group="left_arm", hand_group=None,
                 eef_link=None, execute=False, output_dir=None, planner="RRTConnect",
                 planning_time=1.5, planning_attempts=50, scene_frame="base_footprint",
                 dt=0.001, qdmax=0.5):
        import moveit_commander
        moveit_commander.roscpp_initialize(sys.argv)
        if not rospy.core.is_initialized():
            rospy.init_node("agilex_dual_arm_motion_planner", anonymous=True)
        self.robot = moveit_commander.RobotCommander()
        self.scene = moveit_commander.PlanningSceneInterface(synchronous=True)
        self._groups = {}
        self.arm_group = arm_group
        self.hand_group = hand_group or {"left_arm": "left_gripper", "right_arm": "right_gripper"}.get(arm_group)
        self.eef_link = eef_link
        self.arm_move_group = self.group(arm_group)
        self.hand_move_group = self.group(self.hand_group) if self.hand_group else None
        self.execute = execute
        self.output_dir = Path(output_dir) if output_dir else package_path() / "saved_trajectories"
        self.scene_frame = scene_frame
        self.dt, self.qdmax = dt, qdmax
        self.planner_id, self.planning_time = planner, float(planning_time)
        self.planning_attempts = int(planning_attempts)
        if not math.isfinite(self.planning_time) or self.planning_time <= 0 or self.planning_attempts <= 0:
            raise ValueError("Planning time and attempt count must be positive.")
        self.colors = {}
        self.clip_info = None
        self.last_output_dir = None
        self.last_display = None
        self._projected_state = None
        self._attachment_frames = {}
        self.scene_pub = rospy.Publisher("/planning_scene", PlanningScene, queue_size=10)
        self.display_publisher = rospy.Publisher("/move_group/display_planned_path", DisplayTrajectory,
                                                 queue_size=10, latch=True)
        self.publisher = rospy.Publisher("/agilex_dual_arm/planning_result", Bool, queue_size=10)
        self.request_adapter = None
        if scene_file_name:
            self.add_scene(scene_file_name)

    def group(self, name):
        import moveit_commander
        if name not in self.robot.get_group_names():
            raise ValueError("Unknown planning group: %s" % name)
        if name not in self._groups:
            self._groups[name] = moveit_commander.MoveGroupCommander(name)
        return self._groups[name]

    def state(self):
        state = copy.deepcopy(self._projected_state if self._projected_state is not None
                              else self.robot.get_current_state())
        state.attached_collision_objects = list(self.scene.get_attached_objects().values())
        state.is_diff = False
        return state

    @staticmethod
    def update_state(state, joint_values):
        result = copy.deepcopy(state)
        values = dict(zip(result.joint_state.name, result.joint_state.position))
        values.update(joint_values)
        result.joint_state.name = list(values)
        result.joint_state.position = list(values.values())
        result.joint_state.velocity = []
        result.joint_state.effort = []
        return result

    def set_start_state(self, joint_values, group_name=None):
        """Set a planning start without commanding movement."""
        if isinstance(joint_values, RobotState):
            self._projected_state = copy.deepcopy(joint_values)
            return
        group = self.group(group_name or self.arm_group)
        if isinstance(joint_values, str):
            named = group.get_named_target_values(joint_values)
            joint_values = {joint: named[joint] for joint in group.get_active_joints()}
        values = self.joint_values(group, joint_values)
        self._projected_state = self.update_state(self.state(), values)

    @staticmethod
    def joint_values(group, target):
        names = group.get_active_joints()
        if isinstance(target, dict):
            if set(target) != set(names):
                raise ValueError("Joint target must name all active joints: %s" % names)
            target = [target[name] for name in names]
        return dict(zip(names, numeric_vector(target, len(names), "joint target")))

    def _plan(self, group, num=None, execute=None):
        start = self.state()
        group.set_start_state(start)
        group.set_planner_id(self.planner_id)
        group.set_planning_time(self.planning_time)
        group.set_num_planning_attempts(self.planning_attempts)
        success, trajectory, duration, error = group.plan()
        if not success:
            rospy.logerr("Planning failed: group=%s, error=%s", group.get_name(), error.val)
            return False
        display = DisplayTrajectory()
        display.model_id = ET.fromstring(rospy.get_param("robot_description")).get("name", "")
        display.trajectory_start = start
        display.trajectory = [trajectory]
        self.last_output_dir = export_trajectory(display, self.output_dir, {
            "source": "workflow", "planning_group": group.get_name(), "step": num,
            "planning_frame": group.get_planning_frame(), "planner": self.planner_id,
            "planning_time_s": duration}, dt=self.dt, qdmax=self.qdmax)
        self.last_display = display
        self.display_publisher.publish(display)
        should_execute = self.execute if execute is None else execute
        if should_execute:
            try:
                if not group.execute(trajectory, wait=True):
                    raise RuntimeError("Trajectory execution failed for %s" % group.get_name())
            finally:
                group.stop()
            self._projected_state = None
        else:
            joint = trajectory.joint_trajectory
            self._projected_state = self.update_state(start, dict(zip(joint.joint_names, joint.points[-1].positions)))
        rospy.loginfo("Trajectory saved to %s", self.last_output_dir)
        return True

    def plan_joint(self, goal_q, num=None, group_name=None, execute=None):
        group = self.group(group_name or self.arm_group)
        group.clear_pose_targets()
        group.set_joint_value_target(self.joint_values(group, goal_q))
        return self._plan(group, num=num, execute=execute)

    def plan_pose(self, goal_pose, num=None, group_name=None, execute=None):
        group = self.group(group_name or self.arm_group)
        target = configured_pose(goal_pose, group.get_planning_frame())
        link = self.eef_link or group.get_end_effector_link()
        if not link:
            raise ValueError("Pose planning requires an explicit eef_link for this group.")
        group.set_pose_target(target, link)
        try:
            return self._plan(group, num=num, execute=execute)
        finally:
            group.clear_pose_targets()

    def plan_named(self, name, num=None, group_name=None, execute=None):
        group = self.group(group_name or self.arm_group)
        if name not in group.get_named_targets():
            raise ValueError("Unknown named target: %s" % name)
        values = group.get_named_target_values(name)
        return self.plan_joint({joint: values[joint] for joint in group.get_active_joints()},
                               num, group.get_name(), execute)

    def clear_octomap(self, timeout=2.0):
        from std_srvs.srv import Empty
        rospy.wait_for_service("/clear_octomap", timeout=timeout)
        rospy.ServiceProxy("/clear_octomap", Empty)()

    def load_geometry_from_stream(self, in_scene, offset=None):
        scene = read_geometry_from_stream(in_scene, self.scene_frame, offset)
        return self._apply_scene(scene)

    @staticmethod
    def _read_list(in_text):
        line = in_text.readline()
        if not line:
            raise ValueError("Unexpected end of scene data.")
        return [float(value) for value in line.split()]

    def _read_pose_from_text(self, in_text):
        return pose_matrix(configured_pose({"position": self._read_list(in_text),
            "orientation": self._read_list(in_text)}).pose)

    def _apply_scene(self, scene):
        if not self.scene.apply_planning_scene(scene):
            raise RuntimeError("MoveIt rejected the scene update.")
        for obj in scene.world.collision_objects:
            if not self.wait_for_state_update(obj.id, box_is_known=True):
                raise RuntimeError("Scene update timed out for %s" % obj.id)
        self.colors.update({color.id: color for color in scene.object_colors})
        return True

    def add_scene(self, scene_file, offset=None):
        if Path(scene_file).suffix.lower() == ".scene":
            with Path(scene_file).open() as stream:
                return self.load_geometry_from_stream(stream, offset)
        scene = read_scene(scene_file)
        if offset is not None:
            for obj in scene.world.collision_objects:
                obj.pose = matrix_pose(np.asarray(offset) @ pose_matrix(obj.pose))
        return self._apply_scene(scene)

    def _link_pose(self, link, frame_id):
        from moveit_msgs.srv import GetPositionFK, GetPositionFKRequest
        rospy.wait_for_service("/compute_fk", timeout=5.0)
        request = GetPositionFKRequest(header=Header(frame_id=frame_id),
                                       fk_link_names=[link], robot_state=self.state())
        response = rospy.ServiceProxy("/compute_fk", GetPositionFK)(request)
        if response.error_code.val != 1 or len(response.pose_stamped) != 1:
            raise RuntimeError("Forward kinematics failed for %s in %s" % (link, frame_id))
        return response.pose_stamped[0].pose

    def attach_object_to_robot(self, object_name, eef_link=None, hand_group=None):
        link = eef_link or self.eef_link or self.arm_move_group.get_end_effector_link()
        if not link:
            raise ValueError("Set eef_link to the wrist used for attachment.")
        objects = self.scene.get_objects([object_name])
        if object_name not in objects:
            raise ValueError("Cannot attach unknown world object: %s" % object_name)
        obj = copy.deepcopy(objects[object_name])
        frame = obj.header.frame_id or self.scene_frame
        # Express all object geometry in the selected wrist frame. Use the planned
        # state for preview-only workflows, rather than the unmoved live robot.
        relative = np.linalg.inv(pose_matrix(self._link_pose(link, frame))) @ pose_matrix(obj.pose)
        obj.pose = matrix_pose(relative)
        obj.header.frame_id = link
        attached = AttachedCollisionObject(link_name=link, object=obj)
        hand = hand_group or self.hand_group
        attached.touch_links = list(dict.fromkeys([link] + (self.robot.get_link_names(group=hand) if hand else [])))
        self.scene.attach_object(attached)
        if not self.wait_for_state_update(object_name, box_is_attached=True):
            raise RuntimeError("Attachment timed out for %s" % object_name)
        self._attachment_frames[object_name] = frame
        return True

    def detach_object_from_robot(self, object_name):
        attached = self.scene.get_attached_objects([object_name])
        if object_name not in attached:
            raise ValueError("Object is not attached: %s" % object_name)
        body = attached[object_name]
        frame = self._attachment_frames.get(object_name, self.scene_frame)
        obj = copy.deepcopy(body.object)
        obj.pose = matrix_pose(pose_matrix(self._link_pose(body.link_name, frame)) @ pose_matrix(obj.pose))
        obj.header.frame_id = frame
        obj.operation = CollisionObject.ADD
        self.scene.remove_attached_object(body.link_name, name=object_name)
        if not self.wait_for_state_update(object_name, box_is_known=True):
            raise RuntimeError("Detachment timed out for %s" % object_name)
        # Set the release pose explicitly, also when previous plans were previewed.
        self.scene.add_object(obj)
        if not self.wait_for_state_update(object_name, box_is_known=True):
            raise RuntimeError("Released object update timed out for %s" % object_name)
        self._attachment_frames.pop(object_name, None)
        return True

    def remove_one_object(self, obj_name):
        if self.scene.get_attached_objects([obj_name]):
            raise ValueError("Detach %s before removing it from the world." % obj_name)
        self.scene.remove_world_object(obj_name)
        self.colors.pop(obj_name, None)
        return self.wait_for_state_update(obj_name)

    def remove_one_group_objects(self, group_name):
        return all([self.remove_one_object(name) for name in self.scene.get_known_object_names() if group_name in name])

    def remove_all_objects(self):
        return all([self.remove_one_object(name) for name in self.scene.get_known_object_names()])

    def wait_for_state_update(self, box_name, box_is_known=False, box_is_attached=False, timeout=4):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline and not rospy.is_shutdown():
            attached = bool(self.scene.get_attached_objects([box_name]))
            known = box_name in self.scene.get_known_object_names()
            if attached == box_is_attached and known == box_is_known:
                return True
            rospy.rostime.wallsleep(0.05)
        return False

    def set_object_color(self, name, r, g, b, a=0.9):
        rgba = numeric_vector([r, g, b, a], 4, "object color")
        if any(value < 0 or value > 1 for value in rgba):
            raise ValueError("Color components must lie in [0, 1].")
        color = ObjectColor(id=name)
        color.color.r, color.color.g, color.color.b, color.color.a = rgba
        self.colors[name] = color
        return self.sendColors()

    def sendColors(self):
        scene = PlanningScene(is_diff=True)
        scene.robot_state.is_diff = True
        scene.object_colors = list(self.colors.values())
        if not self.scene.apply_planning_scene(scene):
            raise RuntimeError("MoveIt rejected the object colors.")
        return True

    def smooth_trajectory(self, file_path=None):
        if file_path is None:
            if self.last_output_dir is None:
                raise ValueError("Provide a TXT path or first generate a trajectory.")
            file_path = self.last_output_dir / "real_world_traj.txt"
        return interpolate_file(file_path, dt=self.dt, qdmax=self.qdmax)

    def test_move_trajectory(self, waypoint_file_path, execute=None):
        """Load a saved BAG/YAML, export/interpolate it and optionally execute."""
        if Path(waypoint_file_path).suffix.lower() in (".yaml", ".yml"):
            document = read_yaml(waypoint_file_path)
            display = DisplayTrajectory()
            genpy.message.fill_message_args(display, [document["display_trajectory"]])
        else:
            with rosbag.Bag(str(waypoint_file_path)) as bag:
                complete = list(bag.read_messages(topics=["display_trajectory"]))
                if complete:
                    display = complete[-1].message
                else:
                    display = DisplayTrajectory(trajectory_start=self.state())
                    display.trajectory = [record.message for record in bag.read_messages(topics=["path"])]
        validate_display(display)
        self.last_output_dir = export_trajectory(display, self.output_dir, {"source": "replay",
            "input_file": str(waypoint_file_path)}, dt=self.dt, qdmax=self.qdmax)
        self.last_display = display
        self.display_publisher.publish(display)
        replay_state = copy.deepcopy(display.trajectory_start)
        should_execute = self.execute if execute is None else execute
        for trajectory in display.trajectory:
            names = set(trajectory.joint_trajectory.joint_names)
            candidates = [self.group(name) for name in self.robot.get_group_names()
                          if names.issubset(set(self.group(name).get_active_joints()))]
            if not candidates:
                raise ValueError("No planning group covers the saved trajectory joints.")
            group = min(candidates, key=lambda candidate: len(candidate.get_active_joints()))
            if should_execute:
                try:
                    if not group.execute(trajectory, wait=True):
                        raise RuntimeError("Saved trajectory execution failed.")
                finally:
                    group.stop()
                self._projected_state = None
            else:
                replay_state = self.update_state(replay_state, dict(zip(trajectory.joint_trajectory.joint_names,
                                                        trajectory.joint_trajectory.points[-1].positions)))
                self._projected_state = replay_state
        return True

    def send_trajectory(self, host, port, file_path=None, timeout=5.0):
        """Optional legacy DARKO TCP interface: filename bytes then pickled matrix."""
        if not host or not 0 < int(port) < 65536:
            raise ValueError("Configure the trajectory receiver host and port first.")
        if file_path is None:
            if self.last_output_dir is None:
                raise ValueError("Provide a trajectory TXT or first plan a trajectory.")
            file_path = self.last_output_dir / "smooth_real_world_traj.txt"
        path = Path(file_path)
        data = np.loadtxt(str(path), ndmin=2)
        with socket.create_connection((host, int(port)), timeout=timeout) as connection:
            connection.sendall(path.name.encode("utf-8"))
            connection.sendall(pickle.dumps(data, protocol=4))

    def synchronize(self, real_r1_joint, real_r2_joint, clips=None):
        self.clip_info = clips
        for group_name, values in (("left_arm", real_r1_joint), ("right_arm", real_r2_joint)):
            if values is None:
                continue
            if self.execute:
                group = self.group(group_name)
                try:
                    if not group.go(self.joint_values(group, values), wait=True):
                        raise RuntimeError("Synchronization failed for %s" % group_name)
                finally:
                    group.stop()
                self._projected_state = None
            else:
                self.set_start_state(values, group_name)

    def check_validity(self, rotation, goal_pos):
        position = ([goal_pos.x, goal_pos.y, goal_pos.z] if hasattr(goal_pos, "x") else goal_pos)
        return self.plan_pose({"position": position, "orientation": rotation.as_quat().tolist()}, execute=False)

    def subscribe(self, topic="/agilex_dual_arm/planning_request", message_type=String, request_adapter=None,
                  result_topic="/agilex_dual_arm/planning_result"):
        """Default request is JSON in std_msgs/String; adapters support custom messages."""
        self.request_adapter = request_adapter
        self.publisher = rospy.Publisher(result_topic, Bool, queue_size=10)
        self.subscriber = rospy.Subscriber(topic, message_type, self.callback, queue_size=1)
        return self.subscriber

    def callback(self, data):
        try:
            request = self.request_adapter(data) if self.request_adapter else json.loads(data.data)
            if not isinstance(request, dict):
                raise ValueError("Planning request must be a mapping.")
            self.synchronize(request.get("left_current_joint"), request.get("right_current_joint"), request.get("clips"))
            group = request.get("group", self.arm_group)
            if "joint_goal" in request:
                success = self.plan_joint(request["joint_goal"], group_name=group)
            elif "pose_goal" in request:
                success = self.plan_pose(request["pose_goal"], group_name=group)
            else:
                raise ValueError("Planning request needs joint_goal or pose_goal.")
        except Exception as error:
            rospy.logerr("Planning request failed: %s", error)
            success = False
        self.publisher.publish(Bool(data=success))


def run_workflow(path, output_dir=None, execute=False, dt=0.001, qdmax=0.5):
    """Editable equivalent of DARKO main: scene -> start -> attach -> goal -> detach."""
    config = read_yaml(path)
    base = Path(path).expanduser().resolve().parent
    planner = MoveItPlanner(arm_group=config.get("arm_group", "left_arm"),
        hand_group=config.get("hand_group"), eef_link=config.get("eef_link"),
        execute=execute, output_dir=output_dir or resolve_config_path(config.get("output_dir"), base),
        planner=config.get("planner", "RRTConnect"), planning_time=config.get("planning_time", 1.5),
        planning_attempts=config.get("planning_attempts", 50), scene_frame=config.get("scene_frame", "base_footprint"),
        dt=dt, qdmax=qdmax)
    if config.get("clear_octomap", False):
        planner.clear_octomap()
    if config.get("clear_world_objects", False) and not planner.remove_all_objects():
        raise RuntimeError("Could not remove previous world objects.")
    scene_file = resolve_config_path(config.get("scene_file"), base)
    if scene_file:
        offset = pose_matrix(configured_pose(config.get("scene_offset", {
            "position": [0, 0, 0], "orientation": [0, 0, 0, 1]})).pose)
        planner.add_scene(scene_file, offset)
    for name, rgba in config.get("object_colors", {}).items():
        planner.set_object_color(name, *rgba)

    units = config.get("joint_units", "rad")
    if units not in ("rad", "deg"):
        raise ValueError("joint_units must be rad or deg.")

    def joint_target(value):
        if units == "rad":
            return value
        return ({name: math.radians(angle) for name, angle in value.items()}
                if isinstance(value, dict) else deg_to_rad(value))

    def plan_target(prefix, number):
        options = [(kind, config.get(prefix + "_" + kind)) for kind in ("joint", "pose", "named")]
        options = [(kind, value) for kind, value in options if value is not None]
        if len(options) > 1:
            raise ValueError("Choose only one %s_joint / %s_pose / %s_named." % (prefix, prefix, prefix))
        if options:
            kind, value = options[0]
            method = {"joint": planner.plan_joint, "pose": planner.plan_pose, "named": planner.plan_named}[kind]
            if not method(joint_target(value) if kind == "joint" else value, num=number):
                raise RuntimeError("Workflow stopped: %s planning failed." % prefix)

    plan_target("start", 1)
    for item in config.get("attach_objects", []):
        settings = {"object_name": item} if isinstance(item, str) else item
        planner.attach_object_to_robot(**settings)
    plan_target("goal", 2)
    for name in config.get("detach_objects", []):
        planner.detach_object_from_robot(name)
    if config.get("replay_file"):
        planner.test_move_trajectory(resolve_config_path(config["replay_file"], base))
    for name in config.get("remove_objects", []):
        if not planner.remove_one_object(name):
            raise RuntimeError("Object removal timed out: %s" % name)
    receiver = config.get("trajectory_receiver") or {}
    if receiver.get("enabled", False):
        planner.send_trajectory(receiver.get("host"), receiver.get("port"),
            resolve_config_path(receiver.get("file"), base))
    subscriber = config.get("subscriber") or {}
    if subscriber.get("enabled", False):
        planner.subscribe(subscriber.get("topic", "/agilex_dual_arm/planning_request"),
                          result_topic=subscriber.get("result_topic", "/agilex_dual_arm/planning_result"))
        rospy.spin()
    return planner


def plan_trajectory(args):
    import moveit_commander

    config = read_yaml(args.goal_file) if args.goal_file else {}
    group_name = args.group or config.get("group", "left_arm")
    planner_id = args.planner or config.get("planner", "RRTConnect")
    planning_time = config.get("planning_time", 5.0)
    velocity = config.get("velocity_scaling", 0.1)
    acceleration = config.get("acceleration_scaling", 0.1)
    if not math.isfinite(float(planning_time)) or float(planning_time) <= 0:
        raise ValueError("planning_time must be positive.")
    if not all(0 < float(value) <= 1 for value in (velocity, acceleration)):
        raise ValueError("Velocity and acceleration scaling must be in (0, 1].")
    named_target = args.named_target
    joint_goal = args.joint_goal
    if named_target is None and joint_goal is None:
        named_target = config.get("named_target")
        joint_goal = config.get("joint_goal")
    if (named_target is None) == (joint_goal is None):
        raise ValueError("Choose exactly one named_target or joint_goal.")

    robot = moveit_commander.RobotCommander()
    groups = robot.get_group_names()
    if group_name not in groups:
        raise ValueError("Unknown planning group %s. Available: %s" % (group_name, groups))
    group = moveit_commander.MoveGroupCommander(group_name)
    group.set_planner_id(planner_id)
    group.set_planning_time(float(planning_time))
    group.set_max_velocity_scaling_factor(float(velocity))
    group.set_max_acceleration_scaling_factor(float(acceleration))
    if args.scene:
        scene = read_scene(args.scene)
        interface = moveit_commander.PlanningSceneInterface(synchronous=True)
        if not interface.apply_planning_scene(scene):
            raise RuntimeError("MoveIt did not accept the scene.")

    active_joints = group.get_active_joints()
    rospy.loginfo("Planning group: %s; joint order: %s", group_name, active_joints)
    start = robot.get_current_state()
    group.set_start_state(start)
    if named_target is not None:
        if named_target not in group.get_named_targets():
            raise ValueError("Unknown named target: %s" % named_target)
        group.set_named_target(named_target)
    elif isinstance(joint_goal, dict):
        if set(joint_goal) != set(active_joints):
            raise ValueError("joint_goal keys must match the active joints: %s" % active_joints)
        values = numeric_vector([joint_goal[name] for name in active_joints],
                                len(active_joints), "joint_goal")
        group.set_joint_value_target(dict(zip(active_joints, values)))
    else:
        group.set_joint_value_target(numeric_vector(joint_goal, len(active_joints), "joint_goal"))
    success, trajectory, planning_time, error = group.plan()
    if not success:
        raise RuntimeError("Planning failed (MoveIt error %s); no trajectory exported." % error.val)
    display = DisplayTrajectory()
    display.model_id = ET.fromstring(rospy.get_param("robot_description")).get("name", "")
    display.trajectory_start = start
    display.trajectory = [trajectory]
    publisher = rospy.Publisher("/move_group/display_planned_path", DisplayTrajectory,
                                queue_size=1, latch=True)
    # Give the existing RViz subscriber a bounded opportunity to connect.
    import time
    deadline = time.monotonic() + 1.0
    while publisher.get_num_connections() == 0 and time.monotonic() < deadline and not rospy.is_shutdown():
        rospy.rostime.wallsleep(0.05)
    publisher.publish(display)
    rospy.rostime.wallsleep(0.1)
    return display, {"source": "plan", "planning_group": group_name,
                     "planning_frame": group.get_planning_frame(), "planner": planner_id,
                     "planning_time_s": planning_time, "goal_file": args.goal_file,
                     "scene_file": args.scene}


def argument_parser():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", choices=("rviz", "plan", "workflow"), default="rviz",
                        help="rviz: export displayed plan; plan: one goal; workflow: DARKO-style start/attach/goal/detach")
    parser.add_argument("--workflow-file", help="Editable workflow YAML; default: config/trajectory_workflow.yaml")
    parser.add_argument("--execute", action="store_true", help="Execute workflow motions through the configured MoveIt controllers")
    parser.add_argument("--output-dir", help="Output root; default: package saved_trajectories/")
    parser.add_argument("--interpolate-file", help="Interpolate an existing position TXT offline; no ROS master needed")
    parser.add_argument("--dt", type=float, default=0.001, help="mstraj sample interval in seconds; default: 0.001")
    parser.add_argument("--qdmax", type=float, default=0.5, help="mstraj joint speed limit; default: 0.5 (rad/s for arms, m/s for grippers)")
    parser.add_argument("--topic", default="/move_group/display_planned_path")
    parser.add_argument("--timeout", type=float, default=120.0, help="RViz message wait timeout in seconds")
    parser.add_argument("--group", help="Planning group, e.g. left_arm, right_arm, both_arms")
    targets = parser.add_mutually_exclusive_group()
    targets.add_argument("--named-target", help="Named pose, e.g. home")
    targets.add_argument("--joint-goal", type=float, nargs="+", help="Joint positions: radians for arms, meters for grippers")
    parser.add_argument("--goal-file", help="YAML group/target/planner settings for plan mode")
    parser.add_argument("--planner", help="Planner ID; default: RRTConnect")
    parser.add_argument("--scene", help="Optional YAML or MoveIt .scene file, for plan mode")
    return parser


def main(argv=None):
    parser = argument_parser()
    args = parser.parse_args(rospy.myargv(argv=argv)[1:])
    if (args.workflow_file or args.execute) and args.source != "workflow":
        parser.error("--workflow-file and --execute require --source workflow.")
    if args.source == "workflow" and any((args.group, args.named_target, args.joint_goal,
                                         args.goal_file, args.planner, args.scene)):
        parser.error("Set workflow groups, targets, planner and scene in --workflow-file.")
    if args.interpolate_file and (args.source != "rviz" or any((
            args.group, args.named_target, args.joint_goal, args.goal_file, args.planner, args.scene))):
        parser.error("--interpolate-file is an offline operation; do not combine it with planning options.")
    if args.source == "rviz" and any((args.group, args.named_target, args.joint_goal,
                                      args.goal_file, args.planner, args.scene)):
        parser.error("Planning options require --source plan; RViz mode exports its received plan unchanged.")
    if not math.isfinite(args.timeout) or args.timeout <= 0:
        parser.error("--timeout must be positive.")
    if any(not math.isfinite(value) or value <= 0 for value in (args.dt, args.qdmax)):
        parser.error("--dt and --qdmax must be finite positive numbers.")
    commander = None
    try:
        if args.interpolate_file:
            output = interpolate_file(args.interpolate_file, args.output_dir, dt=args.dt, qdmax=args.qdmax)
            print("Interpolated trajectory saved to: %s (dt=%g s, qdmax=%g)" %
                  (output, args.dt, args.qdmax))
            return 0
        if args.source in ("plan", "workflow"):
            import moveit_commander
            commander = moveit_commander
            commander.roscpp_initialize(sys.argv)
        rospy.init_node("agilex_dual_arm_trajectory_export", anonymous=True)
        output_root = args.output_dir or package_path() / "saved_trajectories"
        if args.source == "workflow":
            from moveit_commander.exception import MoveItCommanderException
            try:
                workflow_file = args.workflow_file or package_path() / "config/trajectory_workflow.yaml"
                planner = run_workflow(workflow_file, output_dir=args.output_dir,
                    execute=args.execute, dt=args.dt, qdmax=args.qdmax)
            except MoveItCommanderException as error:
                raise RuntimeError(str(error)) from error
            print("Workflow finished. Last exported trajectory: %s" % planner.last_output_dir)
            return 0
        if args.source == "rviz":
            rospy.loginfo("Waiting for latest/next planned trajectory on %s. Click Plan in RViz.", args.topic)
            display = rospy.wait_for_message(args.topic, DisplayTrajectory, timeout=args.timeout)
            metadata = {"source": "rviz", "topic": args.topic}
        else:
            from moveit_commander.exception import MoveItCommanderException
            try:
                display, metadata = plan_trajectory(args)
            except MoveItCommanderException as error:
                raise RuntimeError(str(error)) from error
        output = export_trajectory(display, output_root, metadata, dt=args.dt, qdmax=args.qdmax)
        rospy.loginfo("Trajectory exported to: %s", output)
        print("Trajectory exported to: %s" % output)
        return 0
    except (OSError, ValueError, TypeError, RuntimeError, yaml.YAMLError,
            rospy.ROSException, rospkg.ResourceNotFound) as error:
        print("Trajectory export failed: %s" % error, file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 130
    finally:
        if commander is not None:
            commander.roscpp_shutdown()


if __name__ == "__main__":
    sys.exit(main())
