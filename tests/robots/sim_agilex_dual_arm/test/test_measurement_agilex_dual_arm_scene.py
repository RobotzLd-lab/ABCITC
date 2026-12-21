"""Check snapshot fidelity and model-specific benchmark setup without a ROS master."""
import io
import json
from argparse import Namespace
from pathlib import Path
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from unittest.mock import Mock, patch

import genpy
import rosbag
import yaml
from moveit_msgs.msg import Constraints, MotionPlanRequest, PlanningScene, RobotTrajectory
from moveit_msgs.msg import AttachedCollisionObject, CollisionObject
from geometry_msgs.msg import Pose
from shape_msgs.msg import SolidPrimitive
from trajectory_msgs.msg import JointTrajectoryPoint

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import python_agilex_dual_arm as trajectory
import measurement_agilex_dual_arm_scene as measurement


class RecordingTests(unittest.TestCase):
    def test_abcitc_ablation_updates_only_requested_group_parameters(self):
        for success_first in (0, 1):
            args = Namespace(planners=['ABCITCstar', 'FITstar', 'EITstar', 'AITstar'],
                             abcitc_connection_scouts=0, abcitc_success_first=success_first,
                             service_timeout=10)
            with patch.object(measurement.rospy, 'wait_for_service'), \
                 patch.object(measurement.rospy, 'ServiceProxy') as proxy:
                overrides = measurement.configure_abcitc(args, 'both_arms')
            update = proxy.return_value.call_args[0][0]
            self.assertEqual(update.pipeline_id, 'ompl')
            self.assertEqual(update.planner_config, 'ABCITCstar')
            self.assertEqual(update.group, 'both_arms')
            self.assertFalse(update.replace)
            self.assertEqual(dict(zip(update.params.keys, update.params.values)),
                             {'connection_scouts': '0', 'success_first': str(success_first)})
            self.assertEqual(overrides['success_first'], str(success_first))

    def test_default_run_does_not_update_planner_parameters(self):
        with patch.object(measurement.rospy, 'ServiceProxy') as proxy:
            self.assertEqual(measurement.configure_abcitc(Namespace(), 'both_arms'), {})
        proxy.assert_not_called()

    def test_saved_rviz_conditions_match_agilex_dual_arm_named_states_and_attachments(self):
        scene, request = measurement.load_snapshot(measurement.DEFAULT_SNAPSHOT)
        measurement.validate_request(request)
        self.assertEqual(scene.robot_model_name, 'modular_agilex_dual_arm')
        self.assertEqual(scene.name, 'guizi2')
        self.assertEqual({o.id for o in scene.world.collision_objects},
                         {'Box_%d' % i for i in range(1, 7)})
        expected = {'Cylinder_1': 'left_gripper_link2',
                    'Cylinder_2': 'right_gripper_link2'}
        for state in (scene.robot_state, request.start_state):
            self.assertEqual({a.object.id: a.link_name for a in state.attached_collision_objects}, expected)
            self.assertTrue(all(not a.touch_links for a in state.attached_collision_objects))
        srdf = ET.parse(str(HERE / 'config/modular_agilex_dual_arm.srdf'))
        states = {s.attrib['name']: {j.attrib['name']: float(j.attrib['value']) for j in s}
                  for s in srdf.findall("group_state[@group='both_arms']")}
        start = dict(zip(request.start_state.joint_state.name, request.start_state.joint_state.position))
        self.assertEqual({n: start[n] for n in states['grasp']}, states['grasp'])
        self.assertEqual(len(request.goal_constraints), 1)
        self.assertEqual({j.joint_name: j.position for j in request.goal_constraints[0].joint_constraints},
                         states['goal1'])
        summary = json.loads(measurement.DEFAULT_SNAPSHOT.with_suffix('.json').read_text())
        self.assertEqual(summary['scene_signature'], measurement.scene_signature(scene))
        self.assertEqual(summary['start_joints'], start)
        self.assertEqual(request.allowed_planning_time, 2.0)
        self.assertEqual(request.num_planning_attempts, 1)

    def test_guizi2_records_world_and_both_attached_cylinders(self):
        scene, _ = measurement.load_snapshot(measurement.DEFAULT_SNAPSHOT)
        recorded = {name: shapes for name, _, shapes in trajectory.read_scene(measurement.DEFAULT_SCENE)}
        objects = list(scene.world.collision_objects)
        objects += [a.object for a in scene.robot_state.attached_collision_objects]
        self.assertEqual(set(recorded), {o.id for o in objects})
        self.assertEqual(len(recorded), 8)
        for obj in objects:
            self.assertEqual(len(recorded[obj.id]), len(obj.primitives))
            for (_, dimensions, _), primitive in zip(recorded[obj.id], obj.primitives):
                expected = list(primitive.dimensions)
                if primitive.type == SolidPrimitive.CYLINDER:
                    expected.reverse()
                self.assertEqual(dimensions, expected)

    def test_scene_export_converts_attachment_frame_and_preserves_local_pose(self):
        import numpy as np
        import tf.transformations as transforms
        scene = PlanningScene()
        obj = CollisionObject(id='Cylinder_1')
        obj.header.frame_id = 'left_gripper_link2'
        obj.pose.position.x = .2
        obj.pose.orientation.w = 1
        obj.primitives = [SolidPrimitive(type=SolidPrimitive.CYLINDER, dimensions=[.08, .03])]
        local = Pose()
        local.position.z = .04
        local.orientation.w = 1
        obj.primitive_poses = [local]
        scene.robot_state.attached_collision_objects = [AttachedCollisionObject(
            link_name='left_gripper_link2', object=obj)]
        transform = transforms.rotation_matrix(np.pi / 2, [0, 0, 1])
        transform[:3, 3] = [1, 2, 3]
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / 'guizi2.scene'
            measurement.save_geometry_scene(target, scene, {obj.header.frame_id: transform})
            name, pose, shapes = trajectory.read_scene(target)[0]
        self.assertEqual(name, obj.id)
        np.testing.assert_allclose(pose[:3], [1, 2.2, 3])
        np.testing.assert_allclose(transforms.quaternion_matrix(pose[3:])[:3, :3],
                                   transform[:3, :3], atol=1e-12)
        self.assertEqual(shapes, [('cylinder', [.03, .08], [0., 0., .04, 0., 0., 0., 1.])])

    def test_real_ros_export_bag_roundtrip_and_joint_order(self):
        names = trajectory.GROUP_JOINTS['both_arms']
        path = RobotTrajectory()
        path.joint_trajectory.joint_names = list(reversed(names))
        path.joint_trajectory.points = [
            JointTrajectoryPoint(positions=list(reversed([i / 10 for i in range(12)])),
                                 time_from_start=genpy.Duration(0)),
            JointTrajectoryPoint(positions=list(reversed([i / 10 + .1 for i in range(12)])),
                                 time_from_start=genpy.Duration(.25)),
        ]
        state = PlanningScene().robot_state
        state.joint_state.name = list(names)
        state.joint_state.position = [0.] * 12
        exporter = trajectory.AgileXDualArmRVizExporter.__new__(trajectory.AgileXDualArmRVizExporter)
        exporter.args = trajectory.parse_args([])
        exporter.args.group, exporter.args.frame = 'both_arms', 'world'
        exporter.args.sample_rate = 10
        exporter.output, exporter.group, exporter.rosbag = None, None, rosbag
        with tempfile.TemporaryDirectory() as directory:
            exporter.args.output = directory
            target, info = exporter.export('02_goal', state,
                trajectory.ordered_trajectory(path, names), None)
            with rosbag.Bag(str(target.parent / 'trajectory.bag')) as bag:
                messages = {topic: msg for topic, msg, _ in bag.read_messages()}
            self.assertEqual(set(messages), {'start_state', 'path'})
            saved = messages['path'].joint_trajectory
            self.assertEqual(saved.joint_names, list(names))
            self.assertEqual(saved.points[-1].time_from_start.to_sec(), .25)
            self.assertEqual(list(saved.points[0].positions), [i / 10 for i in range(12)])
            self.assertEqual(info['sampling']['points'], 4)
            self.assertEqual(info['robot'], 'agilex_dual_arm')
            self.assertFalse(info['retimed'])

    def test_snapshot_roundtrip_preserves_scene_and_request(self):
        scene = PlanningScene(name='agilex_dual_arm')
        scene.robot_state.joint_state.name = list(trajectory.LEFT_ARM + trajectory.RIGHT_ARM)
        scene.robot_state.joint_state.position = [0.] * 12
        request = MotionPlanRequest(group_name='both_arms', goal_constraints=[Constraints()],
                                    start_state=scene.robot_state, pipeline_id='ompl')
        measurement.validate_request(request)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'input.bag'
            measurement.save_snapshot(path, scene, request)
            restored_scene, restored_request = measurement.load_snapshot(path)
        for restored, original in ((restored_scene, scene), (restored_request, request)):
            before, after = io.BytesIO(), io.BytesIO()
            original.serialize(before)
            restored.serialize(after)
            self.assertEqual(after.getvalue(), before.getvalue())

    def test_planners_configured_for_both_arms(self):
        config = yaml.safe_load((HERE / 'config/ompl_planning.yaml').read_text())
        for name in measurement.Test_planner:
            self.assertIn(name, config['both_arms']['planner_configs'])
            self.assertEqual(config['planner_configs'][name]['type'], 'geometric::' + name)
        self.assertEqual(config['planner_configs']['ABCITCstar']['connection_scouts'], 1)

    def test_named_setup_rejects_other_robot(self):
        import moveit_commander
        group = Mock()
        group.get_active_joints.return_value = ['g1_joint']
        with patch.object(moveit_commander, 'roscpp_initialize'), \
             patch.object(moveit_commander, 'roscpp_shutdown'), \
             patch.object(moveit_commander, 'RobotCommander'), \
             patch.object(moveit_commander, 'MoveGroupCommander', return_value=group):
            with self.assertRaisesRegex(RuntimeError, 'AgileX Dual-Arm'):
                measurement.named_inputs(HERE / 'scene/agilex_dual_arm.scene')
        group.plan.assert_not_called()

    def test_local_agilex_dual_arm_scene_parses(self):
        self.assertTrue(trajectory.read_scene(HERE / 'scene/agilex_dual_arm.scene'))


if __name__ == '__main__':
    unittest.main()
