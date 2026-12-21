#!/usr/bin/env python3
"""AgileX Dual-Arm 双臂自动任务与轨迹保存；任务参数在文件末尾。"""

import copy
import csv
from datetime import datetime, timezone
import math
from pathlib import Path
import pickle
import socket
import sys
import threading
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
from std_msgs.msg import Header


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
    """仅用于回读已导出的轨迹结果，不读取任务或场景配置。"""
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



def build_scene(objects, frame_id="base_footprint"):
    """由程序内的物体列表创建碰撞场景；支持 box、sphere、cylinder。"""
    data = {"frame_id": frame_id, "objects": objects}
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
    """参考 sim_darko 的规划类，保留 sim_agilex_dual_arm 的导出和预计状态机制。"""

    def __init__(self, scene_file_name=None, arm_group="both_arms", hand_group=None,
                 eef_link=None, execute=False, output_dir=None, planner="RRTConnect",
                 planning_time=1.5, planning_attempts=50, scene_frame="base_footprint",
                 dt=0.001, qdmax=0.5, load_scene=False, scene_objects=None):
        import moveit_commander
        moveit_commander.roscpp_initialize(sys.argv)
        if not rospy.core.is_initialized():
            rospy.init_node("agilex_dual_arm_motion_planner", anonymous=True)
        self.robot = moveit_commander.RobotCommander()
        self.scene = moveit_commander.PlanningSceneInterface(synchronous=True)
        self._groups = {}
        self.arm_group = arm_group
        self.hand_group = hand_group or {"left_arm": "left_gripper", "right_arm": "right_gripper",
                                         "both_arms": "both_grippers"}.get(arm_group)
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
        # 只在明确调用 add_scene()/attach()/detach() 时修改规划场景。
        self.scene_objects = copy.deepcopy(scene_objects) if scene_objects is not None else []
        self.trajectory_subscriber = None
        self.trajectory_topic = None
        self._trajectory_lock = threading.Lock()
        self.display_publisher = rospy.Publisher("/move_group/display_planned_path", DisplayTrajectory,
                                                 queue_size=10, latch=True)
        # 兼容 MoveItPlanner(scene_file)，也支持内置场景 load_scene=True。
        # 默认两者均不启用，不清图、不加物体、不规划、不执行。
        if scene_file_name is not None or load_scene:
            self.add_scene(scene_file_name)

    def group(self, name):
        import moveit_commander
        if name not in self.robot.get_group_names():
            raise ValueError("Unknown planning group: %s" % name)
        if name not in self._groups:
            self._groups[name] = moveit_commander.MoveGroupCommander(name)
        return self._groups[name]

    def state(self):
        # 仅预览时，场景挂载/FK/后续规划都使用上一段的预计终点。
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

    def validate_dual_arm_task(self, joint_start, joint_goal, scene_objects, attachments,
                              scene_file_name=None):
        """校验起终点及可选场景/挂载；空列表表示跳过对应阶段。"""
        group = self.group(self.arm_group)
        expected = {"%s_joint%d" % (side, i) for side in ("left", "right") for i in range(1, 7)}
        if self.arm_group != "both_arms" or set(group.get_active_joints()) != expected:
            raise ValueError("双臂任务必须使用 both_arms，包含左右各 6 个主关节。")
        for label, target in (("JOINT_START", joint_start), ("JOINT_GOAL", joint_goal)):
            try:
                self.joint_values(group, target)
            except (ValueError, TypeError) as error:
                raise ValueError("请填写 %s 的全部 12 个关节目标，单位 rad：%s" % (label, error)) from error
        if not isinstance(scene_objects, list):
            raise ValueError("SCENE_OBJECTS 必须为列表；不加载场景时设为 []。")
        if scene_file_name is not None:
            if scene_objects:
                raise ValueError("SCENE_FILE 与 SCENE_OBJECTS 请二选一，避免重复加载同名物体。")
            path = Path(scene_file_name).expanduser()
            if path.suffix.lower() != ".scene":
                raise ValueError("SCENE_FILE 必须为 .scene 文件。")
            with path.open() as stream:
                scene = read_geometry_from_stream(stream, self.scene_frame)
        else:
            try:
                scene = build_scene(scene_objects, self.scene_frame)
            except (ValueError, TypeError) as error:
                raise ValueError("SCENE_OBJECTS 参数未填写完整或无效：%s" % error) from error
        objects = {obj.id for obj in scene.world.collision_objects}
        if not isinstance(attachments, list):
            raise ValueError("ATTACH_OBJECTS 必须为列表；不挂载物体时设为 []。")
        seen = set()
        for item in attachments:
            if not isinstance(item, dict) or set(item) != {"object_name", "eef_link", "hand_group"}:
                raise ValueError("每个挂载项必须包含 object_name、eef_link、hand_group。")
            name = item["object_name"]
            if name not in objects:
                raise ValueError("挂载物体 %s 不在 SCENE_FILE/SCENE_OBJECTS 场景中。" % name)
            if name in seen:
                raise ValueError("同一物体不能重复挂到两个末端；双臂共持一个刚体需要专门的闭链约束。")
            seen.add(name)
            pairs = {"left_link6": "left_gripper", "right_link6": "right_gripper"}
            if pairs.get(item["eef_link"]) != item["hand_group"]:
                raise ValueError("挂载时请按模型侧匹配 left_link6/left_gripper 或 right_link6/right_gripper。")
            self.group(item["hand_group"])
        return True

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
            "source": "script", "planning_group": group.get_name(), "step": num,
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
            # fake controller 发布末点后，RobotCommander 的状态接收可能稍有延迟。
            # 确认模拟状态到位，再进行挂载/FK 或下一段规划，避免物体位置跳动。
            self.wait_for_execution_state(trajectory)
        else:
            joint = trajectory.joint_trajectory
            self._projected_state = self.update_state(start, dict(zip(joint.joint_names, joint.points[-1].positions)))
        rospy.loginfo("Trajectory saved to %s", self.last_output_dir)
        return True

    def wait_for_execution_state(self, trajectory, timeout=5.0, tolerance=0.002):
        """等待已执行轨迹的末点反馈；超时则停止后续挂载或规划。"""
        joint = trajectory.joint_trajectory
        target = dict(zip(joint.joint_names, joint.points[-1].positions))
        deadline = time.monotonic() + timeout
        while not rospy.is_shutdown():
            state = self.robot.get_current_state().joint_state
            current = dict(zip(state.name, state.position))
            if all(name in current and abs(current[name] - value) <= tolerance
                   for name, value in target.items()):
                return True
            if time.monotonic() >= deadline:
                break
            rospy.rostime.wallsleep(0.05)
        raise RuntimeError("执行结束后未收到到位的关节状态，停止后续挂载或规划。")

    def plan_joint(self, goal_q, num=None, group_name=None, execute=None):
        group = self.group(group_name or self.arm_group)
        group.clear_pose_targets()
        group.set_joint_value_target(self.joint_values(group, goal_q))
        return self._plan(group, num=num, execute=execute)

    def plan_pose(self, goal_pose, num=None, group_name=None, execute=None, eef_link=None):
        group = self.group(group_name or self.arm_group)
        target = configured_pose(goal_pose, group.get_planning_frame())
        link = (eef_link or (self.eef_link if group.get_name() == self.arm_group else None)
                or group.get_end_effector_link())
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

    def add_scene(self, scene_file_name=None, offset=None, objects=None):
        """默认添加内置物体；显式传入 .scene 路径时兼容原文本场景。"""
        if scene_file_name is not None:
            path = Path(scene_file_name).expanduser()
            if path.suffix.lower() != ".scene":
                raise ValueError("可选场景文件仅支持 .scene；预设场景请直接填写 scene_objects。")
            with path.open() as stream:
                return self.load_geometry_from_stream(stream, offset)
        objects = self.scene_objects if objects is None else objects
        if not objects:
            raise ValueError("请先在主程序 SCENE_OBJECTS 中填写物体尺寸和位姿，再启用场景加载。")
        scene = build_scene(objects, self.scene_frame)
        if offset is not None:
            transform = np.asarray(offset, dtype=float)
            if transform.shape != (4, 4) or not np.isfinite(transform).all():
                raise ValueError("Scene offset must be a finite 4x4 matrix.")
            for obj in scene.world.collision_objects:
                obj.pose = matrix_pose(transform @ pose_matrix(obj.pose))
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
        if self.arm_group == "both_arms" and not (eef_link or self.eef_link):
            raise ValueError("双臂组没有唯一末端，挂载时必须指定 eef_link 和对应 hand_group。")
        link = eef_link or self.eef_link or self.arm_move_group.get_end_effector_link()
        if not link:
            raise ValueError("Set eef_link to the wrist used for attachment.")
        objects = self.scene.get_objects([object_name])
        if object_name not in objects:
            raise ValueError("Cannot attach unknown world object: %s" % object_name)
        obj = copy.deepcopy(objects[object_name])
        frame = obj.header.frame_id or self.scene_frame
        # Express all object geometry in the selected wrist frame. Use the planned
        # state for sequential preview-only plans, rather than the unmoved live robot.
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

    def subscribe_trajectory(self, topic="/move_group/display_planned_path"):
        """持续接收 RViz 的规划结果；重复调用同一话题不会重复订阅。"""
        if self.trajectory_subscriber is not None:
            if topic != self.trajectory_topic:
                raise ValueError("已订阅轨迹话题，请勿同时创建第二个轨迹监听。")
            return self.trajectory_subscriber
        self.trajectory_topic = topic
        self.trajectory_subscriber = rospy.Subscriber(
            topic, DisplayTrajectory, self.trajectory_callback,
            queue_size=10, buff_size=16 * 1024 * 1024)
        rospy.loginfo("正在监听 %s；请在 RViz 中点击 Plan，Ctrl+C 退出。", topic)
        return self.trajectory_subscriber

    def trajectory_callback(self, display):
        """只接收、校验和保存，不规划、不执行、不改变场景。"""
        # 本类 plan_joint/plan_pose/回放已经保存过，再发布仅供 RViz 预览。
        # 跳过本节点发出的消息，避免未来启用自动流程时重复导出。
        connection = getattr(display, "_connection_header", None) or {}
        if connection.get("callerid") == rospy.get_name():
            return
        # 不同发布者的回调可能并发，串行保存并更新 last_output_dir。
        with self._trajectory_lock:
            try:
                self.last_output_dir = export_trajectory(
                    display, self.output_dir, {"source": "rviz", "topic": self.trajectory_topic},
                    dt=self.dt, qdmax=self.qdmax)
                self.last_display = copy.deepcopy(display)
                rospy.loginfo("轨迹已保存到：%s", self.last_output_dir)
            except (OSError, ValueError, TypeError, RuntimeError, yaml.YAMLError) as error:
                rospy.logerr("轨迹保存失败：%s；继续等待下一条规划结果。", error)


if __name__ == '__main__':
    # =====================================
    # 用户参数：直接在此修改，无需命令行参数或额外任务配置文件
    # =====================================
    EXECUTE_TRAJECTORY = False       # 只 plan、导出并发布 RViz 轨迹动画，不调用 execute
    ARM_GROUP = "both_arms"         # 每段同时规划左右共 12 个主关节
    HAND_GROUP = "both_grippers"
    EEF_LINK = None                 # 双臂没有唯一末端，挂载逐项指定左右末端
    SCENE_FRAME = "base_footprint"
    PLANNER = "RRTConnect"
    PLANNING_TIME = 5.0
    PLANNING_ATTEMPTS = 10
    OUTPUT_DIR = None               # None：本包 saved_trajectories，每次独立新目录
    DT = 0.001                     # 插值采样间隔，秒
    QDMAX = 0.5                    # 插值速度上限；手臂 rad/s，夹爪 m/s

    # 起终点规划始终启用；场景文件和挂载列表在下方配置。
    # 使用模型关节名。导出文件已恢复左右同侧命名。
    # 【填写位置 1：双臂起点】按 RViz 截图填写，下面的数值单位为度（°）。
    # 右臂 joint6 按用户说明取 1°；只在下一行统一转换一次，MoveIt 接收 rad。
    JOINT_START_DEG = {
        "left_joint1": -24.0, "left_joint2": 45.0, "left_joint3": -57.0,
        "left_joint4": 4.0, "left_joint5": 13.0, "left_joint6": -4.0,
        "right_joint1": 23.0, "right_joint2": 50.0, "right_joint3": -65.0,
        "right_joint4": -3.0, "right_joint5": 9.0, "right_joint6": 1.0,
    }
    JOINT_START = {joint: math.radians(degrees) for joint, degrees in JOINT_START_DEG.items()}
    # 【填写位置 2：双臂终点】来自同侧命名轨迹的最后一点，单位已经是 rad。
    # 直接使用原始精度，不要再次执行角度转弧度。
    JOINT_GOAL = {
        "left_joint1": -2.4757281066772552,
        "left_joint2": 1.8496174751614614,
        "left_joint3": -1.2093638540461258,
        "left_joint4": 0.18328985924128133,
        "left_joint5": -0.24789060298338572,
        "left_joint6": 0.12899599707201331,
        "right_joint1": 2.6178922025980769,
        "right_joint2": 1.8439740069379245,
        "right_joint3": -0.80094583407092401,
        "right_joint4": 0.037974882339384411,
        "right_joint5": -0.6019970142045511,
        "right_joint6": -0.098342827776745786,
    }
    # 【填写位置 3：场景】读取本包 agilex_dual_arm.scene，导入 5 个箱体和 2 个圆柱。
    # .scene 不包含参考坐标系，本程序以 SCENE_FRAME（base_footprint）解释坐标。
    SCENE_FILE = package_path() / "agilex_dual_arm.scene"
    # 如需恢复无场景的两段规划，设置 SCENE_FILE=None、ATTACH_OBJECTS=[]。
    # 使用内置物体时先设 SCENE_FILE=None，再填写 SCENE_OBJECTS。
    # 只添加/更新场景物体，已有其他物体不会被清空。
    # 尺寸/位置单位 m，位置为 SCENE_FRAME 下的几何中心；数值待你填写。
    SCENE_OBJECTS = []
    # 单个箱体的填写格式（将 None 全部改为实际数值）：
    # {"name": "物体名称", "type": "box", "size": [None, None, None],
    #  "position": [None, None, None], "orientation": [0.0, 0.0, 0.0, 1.0]}

    # 【填写位置 4：挂载分配】使用模型左右名，与当前同侧轨迹命名一致。
    # Cylinder_1 在负 y 侧，对应模型右臂；Cylinder_2 在正 y 侧，对应模型左臂。
    # 起点规划成功后挂载，终点规划成功后解除挂载，圆柱恢复为世界物体。
    # 5 个 Box_* 始终保留为世界障碍物；attach/detach 不驱动夹爪开合。
    ATTACH_OBJECTS = [
        {"object_name": "Cylinder_1", "eef_link": "right_link6", "hand_group": "right_gripper"},
        {"object_name": "Cylinder_2", "eef_link": "left_link6", "hand_group": "left_gripper"},
    ]

    import moveit_commander
    try:
        # =====================================
        # 1. 初始化 MoveIt、AgileX Dual-Arm 规划组和场景接口
        # =====================================
        motion_planner = MoveItPlanner(
            arm_group=ARM_GROUP, hand_group=HAND_GROUP, eef_link=EEF_LINK,
            execute=EXECUTE_TRAJECTORY, output_dir=OUTPUT_DIR,
            planner=PLANNER, planning_time=PLANNING_TIME,
            planning_attempts=PLANNING_ATTEMPTS, scene_frame=SCENE_FRAME,
            dt=DT, qdmax=QDMAX, scene_objects=SCENE_OBJECTS)
        if EXECUTE_TRAJECTORY:
            controller = rospy.get_param("/move_group/moveit_controller_manager", "")
            if controller != "moveit_fake_controller_manager/MoveItFakeControllerManager":
                raise RuntimeError("当前流程用于 RViz 模拟执行，请先通过 agilex_dual_arm_sim.sh 启动 fake controller demo。")
        # 在加载场景前校验，参数未填齐时直接报错，不留下半个场景。
        motion_planner.validate_dual_arm_task(
            JOINT_START, JOINT_GOAL, SCENE_OBJECTS, ATTACH_OBJECTS, scene_file_name=SCENE_FILE)

        # =====================================
        # 2. 可选：加载 .scene 文件或内置场景
        # =====================================
        if SCENE_FILE is not None:
            motion_planner.add_scene(SCENE_FILE)
        elif SCENE_OBJECTS:
            motion_planner.add_scene()
        else:
            rospy.loginfo("未配置场景，不新增场景物体。")

        # =====================================
        # 3. 双臂联合规划到起点，成功后自动保存一份 12 列轨迹
        # =====================================
        if not motion_planner.plan_joint(JOINT_START, 1):
            raise RuntimeError("双臂起点规划失败，停止任务。")
        start_output = motion_planner.last_output_dir

        # =====================================
        # 4. 可选：逐个挂载物体；ATTACH_OBJECTS 为空时自动跳过
        # =====================================
        for attachment in ATTACH_OBJECTS:
            motion_planner.attach_object_to_robot(**attachment)

        # =====================================
        # 5. 双臂携物联合规划到终点；附着圆柱参与本段碰撞检查
        # =====================================
        if not motion_planner.plan_joint(JOINT_GOAL, 2):
            raise RuntimeError("双臂终点规划失败，停止任务。")
        goal_output = motion_planner.last_output_dir

        # =====================================
        # 6. 在预计终点解除配置的挂载；空列表自动跳过
        # 只规划时不改变当前机器人状态，释放位置由预计终点的 FK 计算。
        # =====================================
        for attachment in ATTACH_OBJECTS:
            motion_planner.detach_object_from_robot(attachment["object_name"])

        # =====================================
        # 7. 保留携物段的 DisplayTrajectory（含起点挂载状态），保持节点供 RViz 预览
        # =====================================
        # 不用释放后的场景重建此消息，否则预览会丢失随末端运动的圆柱。
        motion_planner.display_publisher.publish(motion_planner.last_display)
        rospy.loginfo("双臂流程完成。起点段：%s；终点段：%s", start_output, goal_output)
        if not EXECUTE_TRAJECTORY:
            rospy.loginfo("仅规划，未调用 execute。RViz 显示起点到终点的携物轨迹动画，当前机器人状态不变。")
        rospy.loginfo("RViz: MotionPlanning -> Planned Path，开启 Loop Animation 和 Interrupt Display。")
        rospy.loginfo("Ctrl+C 退出。单独监听 RViz 轨迹请使用原 python_trajGen.py。")
        rospy.spin()
    except (rospy.ROSInterruptException, KeyboardInterrupt):
        pass
    except (OSError, ValueError, TypeError, RuntimeError, rospy.ROSException,
            rospkg.ResourceNotFound) as error:
        print("AgileX Dual-Arm 程序停止：%s" % error, file=sys.stderr)
        sys.exit(1)
    finally:
        moveit_commander.roscpp_shutdown()
