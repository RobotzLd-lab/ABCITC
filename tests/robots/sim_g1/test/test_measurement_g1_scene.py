"""Offline benchmark checks using ROS message types, without a running ROS master."""
import ast
from argparse import Namespace
import copy
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
import yaml
from unittest import mock

from moveit_msgs.msg import Constraints, MotionPlanRequest, PlanningScene, CollisionObject

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
SPEC = importlib.util.spec_from_file_location('measurement_g1_scene', ROOT / 'measurement_g1_scene.py')
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
from python_g1 import GROUP_JOINTS


class MeasurementTests(unittest.TestCase):
    def test_abcitc_ablation_updates_only_requested_group_parameters(self):
        for success_first in (0, 1):
            args = Namespace(planners=['ABCITCstar', 'FITstar', 'EITstar', 'AITstar'],
                             abcitc_connection_scouts=0, abcitc_success_first=success_first,
                             service_timeout=10)
            with mock.patch.object(MODULE.rospy, 'wait_for_service'), \
                 mock.patch.object(MODULE.rospy, 'ServiceProxy') as proxy:
                overrides = MODULE.configure_abcitc(args, 'both_arms')
            update = proxy.return_value.call_args[0][0]
            self.assertEqual(update.pipeline_id, 'ompl')
            self.assertEqual(update.planner_config, 'ABCITCstar')
            self.assertEqual(update.group, 'both_arms')
            self.assertFalse(update.replace)
            self.assertEqual(dict(zip(update.params.keys, update.params.values)),
                             {'connection_scouts': '0', 'success_first': str(success_first)})
            self.assertEqual(overrides['success_first'], str(success_first))

    def test_default_run_does_not_update_planner_parameters(self):
        with mock.patch.object(MODULE.rospy, 'ServiceProxy') as proxy:
            self.assertEqual(MODULE.configure_abcitc(Namespace(), 'both_arms'), {})
        proxy.assert_not_called()

    def setup_inputs(self):
        root = ET.parse(ROOT / 'config/g1_29dof_rev_1_0_with_inspire_hand_FTP.srdf').getroot()
        targets = {label: {j.get('name'): float(j.get('value')) for j in
                   root.find("group_state[@group='both_arms'][@name='%s']" % label)}
                   for label in ('grasp', 'goal1')}
        scene = PlanningScene()
        scene.robot_state.joint_state.name = list(GROUP_JOINTS['both_arms']) + ['waist_yaw_joint']
        scene.robot_state.joint_state.position = [0.] * 14 + [.25]
        scene.world.collision_objects = [CollisionObject(id='old_object')]
        group = mock.Mock()
        group.get_active_joints.return_value = GROUP_JOINTS['both_arms']
        group.get_named_targets.return_value = list(targets)
        group.get_named_target_values.side_effect = targets.__getitem__
        group.construct_motion_plan_request.return_value = MotionPlanRequest(
            group_name='both_arms', goal_constraints=[Constraints()])
        return scene, group, targets

    def test_named_inputs_freeze_start_and_load_exact_scene(self):
        import moveit_commander
        scene, group, targets = self.setup_inputs()
        original = copy.deepcopy(scene)
        with mock.patch.object(MODULE, 'get_scene', return_value=scene), \
                mock.patch.object(MODULE, 'restore_snapshot') as restore, \
                mock.patch.object(moveit_commander, 'roscpp_initialize'), \
                mock.patch.object(moveit_commander, 'roscpp_shutdown'), \
                mock.patch.object(moveit_commander, 'RobotCommander') as robot, \
                mock.patch.object(moveit_commander, 'MoveGroupCommander', return_value=group):
            robot.return_value.get_planning_frame.return_value = 'world'
            loaded, request = MODULE.named_inputs(MODULE.DEFAULT_SCENE, 3., 1)
        joints = request.start_state.joint_state
        actual = dict(zip(joints.name, joints.position))
        for name, value in targets['grasp'].items():
            self.assertEqual(actual[name], value)
        self.assertEqual(actual['waist_yaw_joint'], .25)
        self.assertFalse(request.start_state.is_diff)
        self.assertEqual(request.pipeline_id, 'ompl')
        group.set_named_target.assert_called_once_with('goal1')
        group.set_planning_time.assert_called_once_with(3.)
        group.set_num_planning_attempts.assert_called_once_with(1)
        group.plan.assert_not_called()
        group.execute.assert_not_called()
        restore.assert_called_once_with(loaded)
        self.assertEqual(len(loaded.world.collision_objects), 7)
        self.assertEqual(loaded.world.octomap.header.frame_id, 'world')
        self.assertTrue(all(obj.pose.orientation.w == 1.0
                            for obj in loaded.world.collision_objects))
        self.assertNotIn('old_object', [obj.id for obj in loaded.world.collision_objects])
        cylinder = next(obj for obj in loaded.world.collision_objects if obj.id == 'Cylinder_1')
        self.assertEqual(cylinder.primitives[0].dimensions, [.08, .02])
        self.assertAlmostEqual(cylinder.primitive_poses[0].position.z, .78)
        self.assertEqual(original.robot_state.joint_state.position[:14], [0.] * 14)

    def test_captured_inputs_preserve_attachments_and_named_endpoints(self):
        scene, request = MODULE.load_snapshot(MODULE.DEFAULT_SNAPSHOT)
        MODULE.validate_request(request)
        self.assertEqual({o.id for o in scene.world.collision_objects},
                         {'Box_%d' % i for i in range(1, 6)})
        expected = {'Cylinder_1': 'right_ring_1', 'Cylinder_2': 'left_ring_1'}
        for state in (scene.robot_state, request.start_state):
            self.assertEqual({a.object.id: a.link_name for a in state.attached_collision_objects}, expected)
            self.assertTrue(all(not a.touch_links for a in state.attached_collision_objects))
        _, _, targets = self.setup_inputs()
        start = dict(zip(request.start_state.joint_state.name, request.start_state.joint_state.position))
        goal = {j.joint_name: j.position for j in request.goal_constraints[0].joint_constraints}
        for name, value in targets['grasp'].items():
            self.assertAlmostEqual(start[name], value)
        self.assertEqual(goal, targets['goal1'])
        self.assertEqual(request.allowed_planning_time, 5.)
        self.assertEqual(request.num_planning_attempts, 10)
        config = yaml.safe_load((ROOT / 'config/ompl_planning.yaml').read_text())
        reference = yaml.safe_load((ROOT.parent / 'sim_r1pro/config/ompl_planning.yaml').read_text())
        self.assertEqual(config['planner_configs']['ABCITCstar'], reference['planner_configs']['ABCITCstar'])
        self.assertIn('ABCITCstar', config['both_arms']['planner_configs'])
        for settings in (config, reference):
            hybrid = settings['planner_configs']['ABCITCstar']
            self.assertEqual(hybrid['type'], 'geometric::ABCITCstar')
            self.assertEqual(hybrid['connection_scouts'], 1)

    def test_each_trial_copies_same_request(self):
        request = MotionPlanRequest(group_name='both_arms', allowed_planning_time=3.)
        planner = MODULE.MoveItPlanner(request, 'AITstar')
        received = []
        def plan(argument):
            received.append(copy.deepcopy(argument.motion_plan_request))
            argument.motion_plan_request.allowed_planning_time = 99.
            return mock.Mock(motion_plan_response=mock.Mock(error_code=mock.Mock(val=1)))
        planner.plan_service = plan
        self.assertTrue(planner.check_traj())
        self.assertTrue(planner.check_traj())
        self.assertEqual(received[0], received[1])
        self.assertEqual(received[0].planner_id, 'AITstar')
        self.assertEqual(request.planner_id, '')

    def test_plot_rules_identical_and_exports_succeed(self):
        def plotting_ast(path):
            return ast.dump(next(n for n in ast.parse(path.read_text()).body
                                 if isinstance(n, ast.FunctionDef) and n.name == 'plot_results'))
        self.assertEqual(plotting_ast(ROOT / 'measurement_g1_scene.py'),
                         plotting_ast(ROOT.parent / 'sim_r1pro/measurement_r1pro_scene.py'))
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            for planner in MODULE.Test_planner:
                prefix, _ = MODULE.PLANNER_FILES[planner]
                (directory / (prefix + '_test_result_planningscene.csv')).write_text('1,True\n2,False\n')
                (directory / ('result_cost_%s.csv' % planner.lower().replace('star', ''))).write_text('2\n3\n4\n')
            MODULE.plot_results(directory, MODULE.Test_planner)
            for name in ('solution_cost', 'success_rate'):
                for suffix in ('pdf', 'svg'):
                    self.assertGreater((directory / (name + '.' + suffix)).stat().st_size, 1000)


if __name__ == '__main__':
    unittest.main()
