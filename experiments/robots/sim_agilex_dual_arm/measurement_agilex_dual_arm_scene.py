#!/usr/bin/env python3
"""AgileX Dual-Arm guizi2 benchmark: captured grasp -> goal1 with two attached cylinders.

Independent plan-only trials per planner; success CSVs, native cost logs,
and solution-cost/success-rate PDF/SVG figures. Never inserts waypoints or executes motion.
"""
import argparse
import copy
import csv
from datetime import datetime
import hashlib
import io
import json
import math
from pathlib import Path
import time

import rosbag
import rospy
from moveit_msgs.msg import MotionPlanRequest, PlanningSceneComponents
from moveit_msgs.srv import (
    ApplyPlanningScene, GetMotionPlan, GetMotionPlanRequest, GetPlanningScene,
    GetPlannerParams, GetPlannerParamsRequest,
    SetPlannerParams, SetPlannerParamsRequest,
)


Test_planner = ["ABCITCstar", "FITstar", "EITstar", "AITstar"]
iter_num = 50
HERE = Path(__file__).resolve().parent
# Like Darko's `if True`: True runs trials then plots; False only plots saved data.
# Start MoveIt separately: roslaunch sim_agilex_dual_arm demo.launch
RUN_BENCHMARK = True
# For RUN_BENCHMARK=False, select a result directory, or None for the latest run.
PLOT_DIRECTORY = None
DEFAULT_SNAPSHOT = HERE / 'config' / 'measurement_agilex_dual_arm_scene.bag'
DEFAULT_SCENE = HERE / 'scene' / 'guizi2.scene'
PLANNER_FILES = {
    'ABCITCstar': ('ABCITC', '/tmp/result_cost_abcitc.csv'),
    'FITstar': ('FIT', '/tmp/result_cost_fit.csv'),
    'EITstar': ('EIT', '/tmp/result_cost_eit.csv'),
    'AITstar': ('AIT', '/tmp/result_cost_ait.csv'),
    # Allow --plot-only to read historical runs made before AITstar replaced it.
    'RRTConnect': ('RRTConnect', None),
}


def validate_request(request):
    if request.group_name != 'both_arms':
        raise RuntimeError('Expected planning group both_arms, got ' + request.group_name)
    if not request.goal_constraints or request.trajectory_constraints.constraints:
        raise RuntimeError('Expected a single start -> goal request without trajectory waypoints')
    if request.start_state.is_diff or not request.start_state.joint_state.name:
        raise RuntimeError('Expected a frozen full start state; capture RViz inputs again')
    if request.pipeline_id not in ('', 'ompl'):
        raise RuntimeError('Expected the ompl planning pipeline, got ' + request.pipeline_id)


def get_scene():
    return rospy.ServiceProxy('/get_planning_scene', GetPlanningScene)(
        PlanningSceneComponents(components=1023)).scene


def scene_signature(scene):
    """Ignore moving joint positions, timestamps and display colors, keep geometry/ACM."""
    value = copy.deepcopy(scene)
    # Applying a scene normalizes rotations and transforms through Eigen.
    # Ignore sub-picometer floating-point roundoff when comparing readback.
    def normalize(message):
        for slot in message.__slots__:
            item = getattr(message, slot)
            if isinstance(item, float):
                setattr(message, slot, round(item, 12) or 0.0)
            elif isinstance(item, (list, tuple)):
                setattr(message, slot, [round(v, 12) or 0.0 if isinstance(v, float) else v for v in item])
                for entry in getattr(message, slot):
                    if hasattr(entry, '__slots__'):
                        normalize(entry)
            elif hasattr(item, '__slots__'):
                normalize(item)
    normalize(value)
    value.name = ''
    value.robot_state.joint_state = type(value.robot_state.joint_state)()
    value.robot_state.multi_dof_joint_state = type(value.robot_state.multi_dof_joint_state)()
    value.robot_state.attached_collision_objects.sort(key=lambda a: a.object.id)
    value.world.collision_objects.sort(key=lambda o: o.id)
    for obj in value.world.collision_objects + [a.object for a in value.robot_state.attached_collision_objects]:
        obj.header.seq = 0
        obj.header.stamp = rospy.Time(0)
    value.object_colors = []
    # Serialize the collision-relevant fields separately: scene ordering and
    # transient fixed-frame transform stamps do not define a different scene.
    buffer = io.BytesIO()
    value.world.serialize(buffer)
    for a in value.robot_state.attached_collision_objects:
        a.serialize(buffer)
    value.allowed_collision_matrix.serialize(buffer)
    value.link_padding.sort(key=lambda x: x.link_name)
    value.link_scale.sort(key=lambda x: x.link_name)
    for item in value.link_padding + value.link_scale:
        item.serialize(buffer)
    for transform in sorted(value.fixed_frame_transforms, key=lambda t: t.child_frame_id):
        transform.header.stamp = rospy.Time(0)
        transform.header.seq = 0
        transform.serialize(buffer)
    return hashlib.sha256(buffer.getvalue()).hexdigest()


def save_snapshot(path, scene, request):
    path.parent.mkdir(parents=True, exist_ok=True)
    with rosbag.Bag(str(path), 'w') as bag:
        bag.write('/planning_scene', scene)
        bag.write('/move_group/motion_plan_request', request)
    # Human-readable inspection of the exact ROS messages saved in the bag.
    def fields(value):
        if hasattr(value, '__slots__'):
            return {slot: fields(getattr(value, slot)) for slot in value.__slots__}
        if isinstance(value, (list, tuple)):
            return [fields(item) for item in value]
        if isinstance(value, bytes):
            return list(value)
        return value
    summary = {
        'scene_signature': scene_signature(scene),
        'group': request.group_name,
        'planning_time': request.allowed_planning_time,
        'attempts': request.num_planning_attempts,
        'start_joints': dict(zip(request.start_state.joint_state.name,
                                 request.start_state.joint_state.position)),
        'scene': fields(scene),
        'request': fields(request),
    }
    path.with_suffix('.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2))


def load_snapshot(path):
    messages = {}
    with rosbag.Bag(str(path)) as bag:
        for topic, msg, _ in bag.read_messages():
            messages[topic] = msg
    return messages['/planning_scene'], messages['/move_group/motion_plan_request']


def save_geometry_scene(path, scene, frame_transforms):
    """Write world and attached geometry in one frame, including both cylinders.

    frame_transforms maps object header frames to 4x4 transforms into the
    export frame. Attachments/ACM remain in the bag: .scene only stores geometry.
    """
    import numpy as np
    import tf.transformations as transforms

    def matrix(pose):
        q = pose.orientation
        result = transforms.quaternion_matrix([q.x, q.y, q.z, q.w])
        p = pose.position
        result[:3, 3] = [p.x, p.y, p.z]
        return result

    def numbers(values):
        return ' '.join(format(float(v), '.17g') for v in values)

    def pose_lines(transform):
        return [numbers(transform[:3, 3]),
                numbers(transforms.quaternion_from_matrix(transform))]

    colors = {c.id: c.color for c in scene.object_colors}
    objects = list(scene.world.collision_objects)
    objects += [a.object for a in scene.robot_state.attached_collision_objects]
    if len({o.id for o in objects}) != len(objects):
        raise RuntimeError('Duplicate world/attached object IDs in scene export')
    lines = [path.stem]
    for obj in objects:
        if obj.meshes or obj.planes or obj.subframe_names:
            raise RuntimeError('Scene export supports primitives without subframes: ' + obj.id)
        if len(obj.primitives) != len(obj.primitive_poses):
            raise RuntimeError('Missing primitive poses: ' + obj.id)
        lines += ['* ' + obj.id]
        lines += pose_lines(np.dot(frame_transforms[obj.header.frame_id], matrix(obj.pose)))
        lines.append(str(len(obj.primitives)))
        color = colors.get(obj.id)
        rgba = [color.r, color.g, color.b, color.a] if color else [0, 0, 0, 0]
        for primitive, pose in zip(obj.primitives, obj.primitive_poses):
            kind = {primitive.BOX: 'box', primitive.CYLINDER: 'cylinder',
                    primitive.SPHERE: 'sphere'}.get(primitive.type)
            if kind is None:
                raise RuntimeError('Unsupported scene primitive: ' + obj.id)
            dimensions = list(primitive.dimensions)
            if kind == 'cylinder':
                dimensions.reverse()  # ROS height,radius -> .scene radius,height
            lines += [kind, numbers(dimensions)] + pose_lines(matrix(pose))
            lines.append(numbers(rgba))
        lines.append('0')
    lines.append('.')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text('\n'.join(lines) + '\n')


def export_scene(path, scene, start_state, frame='base_footprint'):
    """Use FK at the frozen start, avoiding live TF at a different robot pose."""
    import numpy as np
    import tf.transformations as transforms
    from std_msgs.msg import Header
    from moveit_msgs.srv import GetPositionFK

    objects = list(scene.world.collision_objects)
    objects += [a.object for a in scene.robot_state.attached_collision_objects]
    frames = sorted({o.header.frame_id for o in objects} - {frame})
    matrices = {frame: np.eye(4)}
    if frames:
        rospy.wait_for_service('/compute_fk', timeout=10)
        result = rospy.ServiceProxy('/compute_fk', GetPositionFK)(
            Header(frame_id=frame), frames, start_state)
        if result.error_code.val != 1 or len(result.pose_stamped) != len(frames):
            raise RuntimeError('Cannot transform attached objects into scene frame: ' + frame)
        for name, stamped in zip(result.fk_link_names, result.pose_stamped):
            p, q = stamped.pose.position, stamped.pose.orientation
            matrices[name] = transforms.quaternion_matrix([q.x, q.y, q.z, q.w])
            matrices[name][:3, 3] = [p.x, p.y, p.z]
    save_geometry_scene(path, scene, matrices)


def restore_snapshot(scene):
    """Explicitly restore a saved full scene before checking benchmark conditions."""
    restored = copy.deepcopy(scene)
    restored.is_diff = False
    restored.robot_state.is_diff = False
    rospy.wait_for_service('/apply_planning_scene', timeout=60)
    if not rospy.ServiceProxy('/apply_planning_scene', ApplyPlanningScene)(restored).success:
        raise RuntimeError('MoveIt rejected the saved planning scene')
    deadline = time.monotonic() + 10
    while scene_signature(get_scene()) != scene_signature(scene):
        if time.monotonic() >= deadline:
            raise RuntimeError('Restored scene still differs; check robot model and world -> base_footprint TF')
        rospy.sleep(.1)
    rospy.loginfo('Restored saved scene, including world objects and attachments')


def capture_rviz(timeout):
    # This topic is latched by PlanningPipeline, including failed plans. The
    # trajectory topic only retains successful plans and can have an older goal.
    request = rospy.wait_for_message('/move_group/motion_plan_request', MotionPlanRequest, timeout=timeout)
    scene = get_scene()
    if request.group_name != 'both_arms':
        raise RuntimeError('Expected RViz planning group both_arms, got ' + request.group_name)
    if not request.goal_constraints or request.trajectory_constraints.constraints:
        raise RuntimeError('Click Plan in RViz for a single start -> goal request first')
    # Freeze implicit current-state starts once, so every trial has identical
    # joints and attachments even if the last RViz trajectory was executed.
    if request.start_state.is_diff:
        current = copy.deepcopy(scene.robot_state)
        updates = dict(zip(request.start_state.joint_state.name, request.start_state.joint_state.position))
        current.joint_state.position = [updates.get(n, p) for n,p in
                                        zip(current.joint_state.name, current.joint_state.position)]
        objects = {a.object.id: a for a in current.attached_collision_objects}
        for attached in request.start_state.attached_collision_objects:
            if attached.object.operation == attached.object.REMOVE:
                objects.pop(attached.object.id, None)
            else:
                objects[attached.object.id] = attached
        current.attached_collision_objects = list(objects.values())
        current.is_diff = False
        request.start_state = current
    validate_request(request)
    return scene, request


def load_world(scene_path, frame):
    """Load world obstacles without changing robot state, attachments or requests."""
    from python_agilex_dual_arm import read_scene
    from geometry_msgs.msg import Pose
    from moveit_msgs.msg import CollisionObject, PlanningSceneWorld
    from shape_msgs.msg import SolidPrimitive
    import tf.transformations as transforms

    world = PlanningSceneWorld()
    # MoveIt writes the planning frame even for an empty octomap on readback.
    world.octomap.header.frame_id = frame
    def matrix(pose):
        result = transforms.quaternion_matrix(pose[3:])
        result[:3, 3] = pose[:3]
        return result

    for name, object_pose, shapes in read_scene(scene_path):
        obj = CollisionObject(id=name)
        obj.header.frame_id = frame
        # An all-zero quaternion means "unset" to MoveIt. For single-shape
        # objects it then moves the shape pose into object.pose on readback,
        # changing the scene signature despite identical collision geometry.
        obj.pose.orientation.w = 1.0
        obj.operation = CollisionObject.ADD
        for kind, dimensions, local_pose in shapes:
            primitive = SolidPrimitive()
            primitive.type = {'box': SolidPrimitive.BOX,
                              'cylinder': SolidPrimitive.CYLINDER,
                              'sphere': SolidPrimitive.SPHERE}[kind]
            primitive.dimensions = dimensions[::-1] if kind == 'cylinder' else dimensions
            transform = matrix(object_pose).dot(matrix(local_pose))
            pose = Pose()
            pose.position.x, pose.position.y, pose.position.z = transform[:3, 3]
            (pose.orientation.x, pose.orientation.y,
             pose.orientation.z, pose.orientation.w) = transforms.quaternion_from_matrix(transform)
            obj.primitives.append(primitive)
            obj.primitive_poses.append(pose)
        world.collision_objects.append(obj)
    if not world.collision_objects:
        raise RuntimeError('Scene contains no collision objects: ' + str(scene_path))
    return world


def named_inputs(scene_path, planning_time=3.0, attempts=1, named_start='home', named_goal='home'):
    """Load the scene and freeze one full named-state request without planning."""
    import moveit_commander
    from python_agilex_dual_arm import GROUP_JOINTS

    moveit_commander.roscpp_initialize([])
    try:
        robot = moveit_commander.RobotCommander()
        group = moveit_commander.MoveGroupCommander('both_arms')
        names = set(group.get_active_joints())
        if names != set(GROUP_JOINTS['both_arms']):
            raise RuntimeError('Loaded robot does not match AgileX Dual-Arm both_arms')
        targets = {}
        for label in (named_start, named_goal):
            if label not in group.get_named_targets():
                raise RuntimeError('Missing both_arms named state: ' + label)
            values = group.get_named_target_values(label)
            if set(values) != names or not all(math.isfinite(v) for v in values.values()):
                raise RuntimeError('Named state must define all 12 arm joints: ' + label)
            targets[label] = values
        scene = get_scene()
        # Replace the world with exactly the selected file; retain robot ACM.
        scene.robot_state.attached_collision_objects = []
        scene.name = Path(scene_path).stem
        frame = robot.get_planning_frame()

        scene.world = load_world(scene_path, frame)
        start = copy.deepcopy(scene.robot_state)
        joint = start.joint_state
        if len(joint.name) != len(joint.position) or not names.issubset(joint.name):
            raise RuntimeError('Current robot state is missing arm joints')
        joint.position = [targets[named_start].get(n, q) for n, q in zip(joint.name, joint.position)]
        joint.velocity, joint.effort = [], []
        start.is_diff = False
        group.set_start_state(start)
        group.set_named_target(named_goal)
        group.set_planning_time(planning_time)
        group.set_num_planning_attempts(attempts)
        request = group.construct_motion_plan_request()
        request.start_state = start
        request.pipeline_id = 'ompl'
        validate_request(request)
        scene.robot_state = copy.deepcopy(start)
        restore_snapshot(scene)
        return scene, request
    finally:
        moveit_commander.roscpp_shutdown()


def trajectory_cost(trajectory):
    # ModelBasedStateSpace uses JointModelGroup::distance: sum of per-joint
    # distances, weight=1 for AgileX Dual-Arm's 12 bounded revolute arm joints. Not Euclidean L2.
    rows = [p.positions for p in trajectory.joint_trajectory.points]
    return sum(sum(abs(a-b) for a,b in zip(left,right)) for left,right in zip(rows, rows[1:]))


class MoveItPlanner:
    def __init__(self, request, id_planner):
        self.id_planner = id_planner
        self.request = copy.deepcopy(request)
        self.request.planner_id = id_planner
        self.plan_service = rospy.ServiceProxy('/plan_kinematic_path', GetMotionPlan)
        self.last_result = None

    def check_traj(self):
        # Same plan-only trial as Darko's check_traj(), using exactly the request
        # sent by RViz instead of reconstructing it with different tolerances.
        self.last_result = self.plan_service(GetMotionPlanRequest(
            motion_plan_request=copy.deepcopy(self.request))).motion_plan_response
        return self.last_result.error_code.val == 1


def read_native_delta(path, offset):
    if path is None or not Path(path).exists():
        return ''
    with open(path, 'rb') as handle:
        if handle.seek(0, 2) < offset:
            raise RuntimeError('Native cost file was truncated by another process: ' + path)
        handle.seek(offset)
        return handle.read().decode('utf-8').strip()


def plot_directory():
    if PLOT_DIRECTORY is not None:
        return Path(PLOT_DIRECTORY)
    root = HERE / 'data_from_measurement'
    runs = sorted(p.parent for p in root.glob('*/metadata.json'))
    if not runs:
        raise RuntimeError('No saved results; set PLOT_DIRECTORY or use --plot-only DIRECTORY')
    return runs[-1]


def plot_results(directory, planners, show=False, cost_source=None):
    import matplotlib
    if not show:
        matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib import font_manager
    from matplotlib.colors import to_rgba
    import numpy as np
    # Omit removed planners when re-exporting historical measurements as well.
    planners = [planner for planner in planners if planner in PLANNER_FILES]
    # Register bundled fonts on every run so PDF and SVG use Times New Roman
    # even on machines without a system-wide installation.
    for font_path in (HERE / 'config' / 'fonts').glob('*'):
        if font_path.suffix.lower() == '.ttf':
            if hasattr(font_manager.fontManager, 'addfont'):
                font_manager.fontManager.addfont(str(font_path))
            else:
                # Matplotlib shipped with ROS Noetic predates addfont().
                entries = font_manager.createFontList([str(font_path)])
                font = font_manager.ft2font.FT2Font(str(font_path))
                for entry in entries:
                    entry.weight = 700 if font.style_flags & 2 else 400
                font_manager.fontManager.ttflist.extend(entries)
    matplotlib.rcParams.update({
        'font.family': 'Times New Roman',
        'pdf.fonttype': 42,
        'ps.fonttype': 42,
        # Embed glyph outlines so SVG viewers need no locally installed fonts.
        'svg.fonttype': 'path',
        'text.usetex': False,
        'savefig.bbox': None,
    })
    metadata_path = directory/'metadata.json'
    metadata = json.loads(metadata_path.read_text()) if metadata_path.exists() else {}
    returned_costs = (cost_source or metadata.get('cost_plot_source')) == 'returned'
    returned = {}
    if returned_costs and (directory/'trial_details.csv').exists():
        with (directory/'trial_details.csv').open(newline='') as handle:
            for row in csv.DictReader(handle):
                value = row.get('ReturnedTrajectoryCostL1', '')
                if row['Success'] == 'True' and value and math.isfinite(float(value)):
                    returned.setdefault(row['Planner'], []).append(float(value))
    costs, rates, counts = [], [], []
    for planner in planners:
        prefix, native = PLANNER_FILES[planner]
        values = []
        cost_path = directory / ('result_cost_%s.csv' % planner.lower().replace('star', ''))
        if returned_costs:
            values = returned.get(planner, [])
        elif cost_path.exists():
            with cost_path.open(newline='') as handle:
                rows = list(csv.reader(handle))
            for row in rows:
                # Preserve the Darko script's first-value and >1 cost filter.
                if row and row[0] and math.isfinite(float(row[0])) and float(row[0]) > 1:
                    values.append(float(row[0]))
        costs.append(values)
        result_path = directory / (prefix + '_test_result_planningscene.csv')
        rows = []
        if result_path.exists():
            with result_path.open(newline='') as handle:
                rows = list(csv.reader(handle))
        trials = [row[1].strip() == 'True' for row in rows
                  if len(row) >= 2 and row[0].strip().isdigit()
                  and row[1].strip() in ('True', 'False')]
        if trials:
            rates.append(sum(trials) / len(trials))
            counts.append(len(trials))
        elif rows and len(rows[-1]) == 1:
            # Historical result files can contain only the summary rate.
            rates.append(float(rows[-1][0]))
            counts.append(None)
        else:
            rates.append(float('nan'))
            counts.append(0)
        print('%s: plotting %s recorded trials' % (planner, counts[-1]
                                                  if counts[-1] is not None else 'summary of'))
    labels = [p.replace('star', '*') for p in planners]
    # Use the same algorithm order and colors in both figures.
    plot_order = ['AITstar', 'EITstar', 'FITstar', 'ABCITCstar']
    indices = sorted(range(len(planners)),
                     key=lambda i: plot_order.index(planners[i])
                     if planners[i] in plot_order else len(plot_order) + i)
    planner_colors = {
        'ABCITCstar': '#E76254',
        'FITstar': '#F6C89F',
        'EITstar': '#8ECFC9',
        'AITstar': '#A9D6E5',
    }
    label_fontsize, tick_fontsize, annotation_fontsize = 18, 15, 10
    width_scale = 2 / 3
    # Both canvases are 7 inches tall; shared margins align their x-axes.
    vertical_margins = {'bottom': .13, 'top': .97}
    # Match sim_darko/data_from_measurement/solution_cost.pdf: 576 x 504 pt.
    fig, ax = plt.subplots(figsize=(8, 7))
    rng = np.random.default_rng(0)
    for position, i in enumerate(indices, start=1):
        values = costs[i]
        color = planner_colors.get(planners[i], '#B8DDD0')
        if values:
            # KDE requires nonconstant samples; single/constant results still get a box.
            if len(values) > 1 and np.ptp(values) > 0:
                # Extend the density beyond the extremes for tapered violin tips.
                samples = np.asarray(values)
                bandwidth = samples.std(ddof=1) * len(samples) ** (-.2)
                grid = np.linspace(samples.min() - 2 * bandwidth,
                                   samples.max() + 2 * bandwidth, 200)
                density = np.exp(-.5 * ((grid[:, None] - samples) / bandwidth) ** 2).mean(axis=1)
                half_width = .425 * width_scale * density / density.max()
                half_width[[0, -1]] = 0
                # Raincloud layout: density on the right, box at the center.
                ax.fill_betweenx(grid, position, position + half_width,
                                 facecolor=color, edgecolor='none', alpha=.3)
            # A fixed seed keeps the left-hand jitter reproducible on re-export.
            scatter_x = position - rng.uniform(.12, .425, len(values)) * width_scale
            ax.scatter(scatter_x, values, s=33, facecolors=[to_rgba(color, .7)],
                       edgecolors='white', linewidths=.5, zorder=2)
            # Keep notch tips inside the box even for small or skewed samples.
            q1, median, q3 = np.percentile(values, [25, 50, 75])
            notch_half_height = 1.57 * (q3 - q1) / np.sqrt(len(values))
            notch_limits = [[max(q1, median - notch_half_height),
                             min(q3, median + notch_half_height)]]
            ax.boxplot(values, positions=[position], widths=.30 * width_scale, patch_artist=True,
                       notch=True, conf_intervals=notch_limits, showfliers=False,
                       showcaps=True, zorder=3,
                       boxprops={'facecolor':color, 'alpha':1.0,
                                 'edgecolor':color, 'linewidth':1.6},
                       medianprops={'color':'black', 'linewidth':3},
                       whiskerprops={'color':color, 'linewidth':1.6},
                       capprops={'color':color, 'linewidth':1.6})
        else:
            ax.text(position, .04, 'No successful cost' if returned_costs else 'No cost > 1',
                    transform=ax.get_xaxis_transform(),
                    ha='center', fontsize=annotation_fontsize)
    ax.set_xticks(range(1, len(indices) + 1))
    ax.set_xticklabels([labels[i] for i in indices])
    ax.set_xlim(.4, len(indices) + .6)
    ax.set_ylabel('Solution Cost', fontsize=label_fontsize, fontweight='bold')
    ax.tick_params(axis='both', labelsize=tick_fontsize, width=1.4, length=7)
    for spine in ax.spines.values():
        spine.set_linewidth(1.2)
    ax.grid(False)
    fig.tight_layout()
    fig.subplots_adjust(**vertical_margins)
    fig.savefig(directory/'solution_cost.pdf')
    fig.savefig(directory/'solution_cost.svg')
    # Match sim_darko/data_from_measurement/success_rate.pdf: 216 x 504 pt.
    # Fit four categories inside the fixed canvas instead of widening it.
    fig2, ax = plt.subplots(figsize=(3, 7))
    fig2.subplots_adjust(left=.26, right=.95, **vertical_margins)
    bar_colors = [planner_colors.get(planners[i], '#B8DDD0') for i in indices]
    ax.bar([labels[i] for i in indices], [rates[i] for i in indices],
           color=[to_rgba(color, .3) for color in bar_colors],
           edgecolor=bar_colors, linewidth=1.0, width=.64)
    # Explicit limits preserve the reference's 5% margins on each side.
    padding = .05 * (len(indices) - .2)
    ax.set_xlim(-.4 - padding, len(indices) - .6 + padding)
    for position, i in enumerate(indices):
        count = counts[i]
        if count == 0:
            ax.text(position, .03, 'No trials', ha='center', fontsize=annotation_fontsize)
    ax.set_ylabel('Success Rate', fontsize=label_fontsize, fontweight='bold')
    ax.tick_params(axis='y', labelsize=tick_fontsize)
    ax.tick_params(axis='x', labelsize=12)
    plt.setp(ax.get_xticklabels(), rotation=30, ha='right', rotation_mode='anchor')
    ax.set_ylim(0,1)
    ax.spines['top'].set_visible(False)
    ax.spines['right'].set_visible(False)
    fig2.savefig(directory/'success_rate.pdf')
    fig2.savefig(directory/'success_rate.svg')
    if show:
        plt.show()
    plt.close('all')


def configure_abcitc(args, group):
    overrides = {}
    for name in ('connection_scouts', 'success_first'):
        value = getattr(args, 'abcitc_' + name, None)
        if value is not None:
            overrides[name] = str(value)
    if overrides:
        if 'ABCITCstar' not in args.planners:
            raise RuntimeError('ABCITCstar overrides require --planners ABCITCstar')
        rospy.wait_for_service('/set_planner_params', timeout=args.service_timeout)
        update = SetPlannerParamsRequest(pipeline_id='ompl', planner_config='ABCITCstar',
                                         group=group, replace=False)
        update.params.keys = list(overrides)
        update.params.values = list(overrides.values())
        rospy.ServiceProxy('/set_planner_params', SetPlannerParams)(update)
    return overrides


def benchmark(args, scene, request, output):
    validate_request(request)
    request = copy.deepcopy(request)
    # Empty pipeline_id means move_group's default, which need not be OMPL.
    request.pipeline_id = 'ompl'
    planners = args.planners
    abcitc_overrides = configure_abcitc(args, request.group_name)
    initial_signature = scene_signature(scene)
    if scene_signature(get_scene()) != initial_signature:
        raise RuntimeError('Current scene differs from the saved scene. Set up RViz and use --capture-rviz.')
    if args.planning_time is not None:
        request.allowed_planning_time = args.planning_time
    if args.attempts is not None:
        request.num_planning_attempts = args.attempts
    output.mkdir(parents=True, exist_ok=False)
    save_snapshot(output/'input.bag',scene,request)
    for name in ['robot_description','robot_description_semantic','robot_description_planning',
                 'robot_description_kinematics','move_group/planning_pipelines/ompl']:
        if rospy.has_param('/'+name):
            (output/(name.replace('/','_')+'.json')).write_text(
                json.dumps(rospy.get_param('/'+name),ensure_ascii=False,indent=2))
    params_service = rospy.ServiceProxy('/get_planner_params', GetPlannerParams)
    metadata = {'planners':planners, 'iterations':args.iterations,
                'group':request.group_name, 'planning_time':request.allowed_planning_time,
                'attempts':request.num_planning_attempts,
                'velocity_scaling':request.max_velocity_scaling_factor,
                'acceleration_scaling':request.max_acceleration_scaling_factor,
                'scene_signature':initial_signature, 'planner_params':{},
                'cost_plot_source':getattr(args, 'cost_source', None) or 'native',
                'cost_note':'Main cost plot uses the first native OMPL cost in each trial row, finite and >1. '
                            'Returned trajectory L1 costs are retained in trial_details.csv; --cost-source returned selects them.'}
    for planner in planners:
        query = GetPlannerParamsRequest(pipeline_id=request.pipeline_id or 'ompl',
                                        planner_config=planner, group=request.group_name)
        params = params_service(query).params
        metadata['planner_params'][planner] = dict(zip(params.keys,params.values))
        actual_type = metadata['planner_params'][planner].get('type')
        expected_type = 'geometric::' + planner
        if actual_type != expected_type:
            raise RuntimeError('Planner %s is unavailable or resolves to %s; check OMPL config' %
                               (planner, actual_type))
        if planner == 'ABCITCstar':
            expected = {'connection_scouts': '1', **abcitc_overrides}
            for name, value in expected.items():
                accepted = ('1', 'true') if value == '1' else ('0', 'false')
                actual = str(metadata['planner_params'][planner].get(name, '')).lower()
                if actual not in accepted:
                    raise RuntimeError('ABCITCstar parameter %s expected %s, got %s' %
                                       (name, value, actual))
    if args.scene is not None and not args.snapshot and not args.capture_rviz:
        metadata.update(scene_file=str(args.scene.resolve()),
                        named_start=args.named_start, named_goal=args.named_goal)
    (output/'metadata.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2))
    with (output/'trial_details.csv').open('w',newline='') as detail:
        details = csv.writer(detail)
        details.writerow(['Planner','Iteration','Success','ErrorCode','PlanningTime','WallTime',
                          'ReturnedTrajectoryCostL1','TrajectoryDuration'])
        for planner in planners:
            prefix, native = PLANNER_FILES[planner]
            measured = MoveItPlanner(request, planner)
            successes = 0
            cost_path = output / ('result_cost_%s.csv' % planner.lower().replace('star',''))
            with (output/(prefix+'_test_result_planningscene.csv')).open('w',newline='') as result_file, \
                    cost_path.open('w') as cost_file, rosbag.Bag(str(output/(planner+'_trajectories.bag')),'w') as bag:
                writer = csv.writer(result_file)
                writer.writerow(['#Iteration','Success or Failure'])
                for iteration in range(1,args.iterations+1):
                    if rospy.is_shutdown():
                        raise rospy.ROSInterruptException('Interrupted')
                    if scene_signature(get_scene()) != initial_signature:
                        raise RuntimeError('Scene changed during measurement; stopping to avoid mixing test conditions')
                    offset = Path(native).stat().st_size if native and Path(native).exists() else 0
                    started = time.monotonic()
                    success = measured.check_traj()
                    elapsed = time.monotonic()-started
                    if scene_signature(get_scene()) != initial_signature:
                        raise RuntimeError('Scene changed while planning; stopping measurement')
                    result = measured.last_result
                    successes += int(success)
                    writer.writerow([iteration,success])
                    result_file.flush()
                    cost = trajectory_cost(result.trajectory) if success else None
                    raw = read_native_delta(native,offset) if native else (str(cost)+',' if success else '')
                    cost_file.write(raw+'\n')
                    cost_file.flush()
                    points = result.trajectory.joint_trajectory.points
                    duration = points[-1].time_from_start.to_sec() if points else None
                    details.writerow([planner,iteration,success,result.error_code.val,
                                      result.planning_time,elapsed,cost,duration])
                    detail.flush()
                    bag.write('/motion_plan_response',result)
                    rospy.loginfo('%s %d/%d: success=%s, planning=%.3fs',
                                  planner,iteration,args.iterations,success,result.planning_time)
                writer.writerow(['Succesrate for the number of totall iterations',args.iterations])
                writer.writerow([successes/args.iterations])
            rospy.loginfo('%s success rate: %d/%d',planner,successes,args.iterations)
    plot_results(output,planners,args.show)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--iterations',type=int,default=iter_num)
    parser.add_argument('--planners',nargs='+',choices=list(PLANNER_FILES),default=Test_planner)
    parser.add_argument('--abcitc-connection-scouts', type=int, choices=[0, 1], default=None,
                        help='Override ABCITCstar bidirectional connection phase (0: off, 1: on)')
    parser.add_argument('--abcitc-success-first', type=int, choices=[0, 1], default=None,
                        help='Override ABCITCstar first-solution priority (0: off, 1: on)')
    parser.add_argument('--cost-source',choices=['returned','native'],default='native',
                        help='Cost plot: first native OMPL cost per trial, finite and >1 (default), or returned trajectory L1')
    parser.add_argument('--scene',type=Path,default=None,help='Load a scene file with --named-start and --named-goal (both_arms)')
    parser.add_argument('--named-start', default='home', help='Named start for --scene')
    parser.add_argument('--named-goal', help='Required named goal for --scene, e.g. goal1')
    parser.add_argument('--snapshot',type=Path,help='Saved AgileX Dual-Arm scene/request; default: capture RViz unless a saved default exists')
    parser.add_argument('--restore-snapshot',action='store_true',help='Replace the current MoveIt scene with the saved scene before testing')
    parser.add_argument('--service-timeout',type=float,default=10,help='Seconds to wait for each MoveIt service')
    parser.add_argument('--capture-rviz',action='store_true',help='Capture the latest RViz Plan request and current scene')
    parser.add_argument('--capture-only',action='store_true',help='Save inputs without running any trials')
    parser.add_argument('--planning-time',type=float,default=None,help='Planning time per trial (default: captured request, saved guizi2 snapshot uses 2 seconds)')
    parser.add_argument('--attempts',type=int,help='Planning attempts per trial (default: 1 for named-state setup)')
    parser.add_argument('--output',type=Path,default=None,help='New result directory (must not already exist)')
    parser.add_argument('--plot-only',type=Path,help='Regenerate figures from an existing result directory')
    parser.add_argument('--show',action='store_true',help='Open the plots after saving PDF/SVG figures')
    args = parser.parse_args(rospy.myargv()[1:])
    if args.restore_snapshot and (args.snapshot is None or args.capture_rviz):
        parser.error('--restore-snapshot requires --snapshot and cannot use --capture-rviz')
    if args.service_timeout <= 0:
        parser.error('--service-timeout must be positive')
    if args.iterations<1 or (args.planning_time is not None and args.planning_time<=0) or (args.attempts is not None and args.attempts<1):
        parser.error('Iterations, planning time and attempts must be positive')
    if args.plot_only or not RUN_BENCHMARK:
        directory = args.plot_only if args.plot_only else plot_directory()
        metadata = json.loads((directory/'metadata.json').read_text())
        if args.cost_source is None:
            plot_results(directory,metadata['planners'],args.show)
        else:
            plot_results(directory,metadata['planners'],args.show,cost_source=args.cost_source)
        print('Figures saved to: ' + str(directory.resolve()))
        return
    rospy.init_node('measurement_agilex_dual_arm_scene',anonymous=True)
    for service in ['/get_planning_scene','/plan_kinematic_path','/get_planner_params']:
        rospy.wait_for_service(service,timeout=args.service_timeout)
    if args.scene is not None and (args.snapshot is not None or args.capture_rviz):
        parser.error('--scene cannot be combined with --snapshot or --capture-rviz')
    if args.scene is not None and not args.named_goal:
        parser.error('--scene requires --named-goal, e.g. goal1, or use --capture-rviz')
    if not args.scene and not args.snapshot and not DEFAULT_SNAPSHOT.exists():
        args.capture_rviz = True
    if args.capture_rviz:
        scene,request = capture_rviz(args.service_timeout)
        scene.name = DEFAULT_SCENE.stem
        export_scene(DEFAULT_SCENE, scene, request.start_state)
        rospy.loginfo('Saved world and attached geometry: %s', DEFAULT_SCENE)
    elif args.scene is not None:
        scene,request = named_inputs(args.scene, args.planning_time or 3.0, args.attempts or 1, args.named_start, args.named_goal)
    else:
        args.snapshot = args.snapshot or DEFAULT_SNAPSHOT
        scene,request = load_snapshot(args.snapshot)
        validate_request(request)
        if args.restore_snapshot:
            restore_snapshot(scene)
    if args.capture_only or args.capture_rviz:
        snapshot = args.snapshot or DEFAULT_SNAPSHOT
        save_snapshot(snapshot,scene,request)
        rospy.loginfo('Saved scene and request: %s',snapshot)
    if args.capture_only:
        return
    output = args.output or HERE/'data_from_measurement'/datetime.now().strftime('%Y%m%d_%H%M%S_%f')
    benchmark(args,scene,request,output)
    rospy.loginfo('Results and figures: %s',output)


if __name__ == '__main__':
    try:
        main()
    except (rospy.ROSException, rospy.ServiceException, RuntimeError, OSError, KeyError, ValueError) as error:
        rospy.logerr(str(error))
        raise SystemExit(1)
