"""Offline checks for the benchmark's input isolation and scene invariants."""
import copy
import csv
import importlib.util
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock

from moveit_msgs.msg import (
    AttachedCollisionObject, CollisionObject, MotionPlanRequest,
    MotionPlanResponse, PlanningScene, RobotTrajectory,
)
from shape_msgs.msg import SolidPrimitive
from trajectory_msgs.msg import JointTrajectoryPoint

SPEC = importlib.util.spec_from_file_location(
    'measurement_r1pro_scene', Path(__file__).resolve().parents[1] / 'measurement_r1pro_scene.py')
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class MeasurementTests(unittest.TestCase):
    def test_restore_applies_full_scene_and_checks_readback(self):
        scene = self.scene()
        scene.is_diff = True
        scene.robot_state.is_diff = True
        original = copy.deepcopy(scene)
        with mock.patch.object(MODULE.rospy, 'wait_for_service'), \
                mock.patch.object(MODULE.rospy, 'ServiceProxy') as proxy, \
                mock.patch.object(MODULE, 'get_scene', return_value=scene), \
                mock.patch.object(MODULE.rospy, 'loginfo'):
            proxy.return_value.return_value.success = True
            MODULE.restore_snapshot(scene)
        applied = proxy.return_value.call_args.args[0]
        self.assertFalse(applied.is_diff)
        self.assertFalse(applied.robot_state.is_diff)
        self.assertEqual(scene, original)

    def test_restore_rejects_failed_apply(self):
        with mock.patch.object(MODULE.rospy, 'wait_for_service'), \
                mock.patch.object(MODULE.rospy, 'ServiceProxy') as proxy:
            proxy.return_value.return_value.success = False
            with self.assertRaisesRegex(RuntimeError, 'rejected'):
                MODULE.restore_snapshot(self.scene())

    def scene(self):
        scene = PlanningScene()
        obj = CollisionObject(id='cabinet')
        obj.primitives = [SolidPrimitive(type=SolidPrimitive.BOX, dimensions=[1, 1, .02])]
        scene.world.collision_objects = [obj]
        attached = AttachedCollisionObject(link_name='left_gripper_link')
        attached.object.id = 'Cylinder_1'
        scene.robot_state.attached_collision_objects = [attached]
        scene.robot_state.joint_state.name = ['torso_joint1']
        scene.robot_state.joint_state.position = [0]
        return scene

    def test_moving_robot_does_not_change_fixed_virtual_start_condition(self):
        before = self.scene()
        after = copy.deepcopy(before)
        after.robot_state.joint_state.position = [1]
        after.robot_state.joint_state.header.stamp.secs = 50
        self.assertEqual(MODULE.scene_signature(before), MODULE.scene_signature(after))

    def test_scene_readback_roundoff_does_not_invalidate_geometry(self):
        before = self.scene()
        after = copy.deepcopy(before)
        after.world.collision_objects[0].primitives[0].dimensions[0] += 1e-15
        self.assertEqual(MODULE.scene_signature(before), MODULE.scene_signature(after))
        after.world.collision_objects[0].primitives[0].dimensions[0] += 1e-6
        self.assertNotEqual(MODULE.scene_signature(before), MODULE.scene_signature(after))

    def test_panel_geometry_and_attachment_edits_invalidate_conditions(self):
        before = self.scene()
        after = copy.deepcopy(before)
        after.world.collision_objects[0].primitives[0].dimensions[2] = .03
        self.assertNotEqual(MODULE.scene_signature(before), MODULE.scene_signature(after))
        after = copy.deepcopy(before)
        after.robot_state.attached_collision_objects[0].touch_links = ['left_gripper_link']
        self.assertNotEqual(MODULE.scene_signature(before), MODULE.scene_signature(after))

    def test_check_traj_preserves_all_original_request_conditions(self):
        request = MotionPlanRequest(planner_id='ABCITCstar', group_name='both_arms_torso',
                                    allowed_planning_time=5, num_planning_attempts=10)
        original = copy.deepcopy(request)
        planner = MODULE.MoveItPlanner(request, 'AITstar')
        received = []
        def service(req):
            received.append(copy.deepcopy(req.motion_plan_request))
            # A service implementation must not be able to mutate later trials.
            req.motion_plan_request.allowed_planning_time = 99
            result = MotionPlanResponse()
            result.error_code.val = 1
            return type('Reply', (), {'motion_plan_response': result})()
        planner.plan_service = service
        self.assertTrue(planner.check_traj())
        self.assertTrue(planner.check_traj())
        expected = copy.deepcopy(original)
        expected.planner_id = 'AITstar'
        self.assertEqual(received, [expected, expected])
        self.assertEqual(request, original)

    def test_cost_matches_sum_of_bounded_joint_distances(self):
        trajectory = RobotTrajectory()
        trajectory.joint_trajectory.points = [JointTrajectoryPoint(positions=[0, 0]),
                                              JointTrajectoryPoint(positions=[3, 4]),
                                              JointTrajectoryPoint(positions=[2, 6])]
        self.assertEqual(MODULE.trajectory_cost(trajectory), 10)

    def test_native_logs_are_segmented_without_truncating_existing_trials(self):
        with tempfile.NamedTemporaryFile() as log:
            log.write(b'old trial,\n')
            log.flush()
            offset = Path(log.name).stat().st_size
            log.write(b'12.5,10.1,')
            log.flush()
            self.assertEqual(MODULE.read_native_delta(log.name, offset), '12.5,10.1,')
            self.assertTrue(Path(log.name).read_text().startswith('old trial'))

    def test_saved_request_is_full_and_uses_ompl(self):
        _, request = MODULE.load_snapshot(MODULE.DEFAULT_SNAPSHOT)
        MODULE.validate_request(request)
        request.start_state.is_diff = True
        with self.assertRaises(RuntimeError):
            MODULE.validate_request(request)
        request.start_state.is_diff = False
        request.pipeline_id = 'pilz_industrial_motion_planner'
        with self.assertRaises(RuntimeError):
            MODULE.validate_request(request)

    def test_false_switch_only_plots_without_ros_initialization(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            (directory / 'metadata.json').write_text(json.dumps({'planners': MODULE.Test_planner, 'cost_plot_source':'returned'}))
            with mock.patch.object(MODULE, 'RUN_BENCHMARK', False), \
                    mock.patch.object(MODULE, 'PLOT_DIRECTORY', directory), \
                    mock.patch.object(MODULE.rospy, 'myargv', return_value=['measurement']), \
                    mock.patch.object(MODULE.rospy, 'init_node') as init, \
                    mock.patch.object(MODULE, 'benchmark') as benchmark, \
                    mock.patch.object(MODULE, 'plot_results') as plot:
                MODULE.main()
            init.assert_not_called()
            benchmark.assert_not_called()
            plot.assert_called_once_with(directory, MODULE.Test_planner, False, cost_source='native')

    def test_plots_export_default_planners_including_empty_costs(self):
        self.assertEqual(MODULE.Test_planner, ["ABCITCstar", "FITstar", "EITstar", "AITstar"])
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            for i, planner in enumerate(MODULE.Test_planner):
                prefix, _ = MODULE.PLANNER_FILES[planner]
                (directory / (prefix + '_test_result_planningscene.csv')).write_text(
                    '#Iteration,Success or Failure\n1,False\nIterations,1\n0.0\n')
                (directory / ('result_cost_%s.csv' % planner.lower().replace('star', ''))).write_text(
                    '\n' if i == 0 else '0.5,\ninf,\n12.5,10.1,\n')
            MODULE.plot_results(directory, MODULE.Test_planner)
            for name in ['solution_cost', 'success_rate']:
                for extension in ['pdf', 'svg']:
                    self.assertGreater((directory / (name + '.' + extension)).stat().st_size, 100)

    def test_interrupted_results_use_recorded_trials_and_leave_missing_rates_unknown(self):
        import math
        import matplotlib
        matplotlib.use('Agg')
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            (directory / 'ABCITC_test_result_planningscene.csv').write_text(
                '#Iteration,Success or Failure\n1,False\n2,True\n3,False\n')
            with mock.patch('matplotlib.axes.Axes.bar', autospec=True) as bar:
                MODULE.plot_results(directory, MODULE.Test_planner)
            rates = dict(zip(bar.call_args.args[1], bar.call_args.args[2]))
            self.assertAlmostEqual(rates['ABCITC*'], 1/3)
            self.assertTrue(all(math.isnan(rate) for label,rate in rates.items() if label != 'ABCITC*'))

    def test_new_cost_plot_uses_successful_returned_costs_for_two_planners(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            (directory/'metadata.json').write_text(json.dumps({'cost_plot_source':'returned'}))
            (directory/'trial_details.csv').write_text(
                'Planner,Success,ReturnedTrajectoryCostL1\nFITstar,True,0.5\n'
                'ABCITCstar,True,12.0\nABCITCstar,False,99.0\n')
            (directory/'result_cost_abcitc.csv').write_text('200.0,\n')
            with mock.patch('matplotlib.axes.Axes.scatter', autospec=True) as scatter:
                MODULE.plot_results(directory, ['FITstar','ABCITCstar'])
            self.assertCountEqual([list(c.args[2]) for c in scatter.call_args_list], [[.5],[12.]])

    def test_native_override_uses_only_first_cost_in_each_trial_row(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            (directory/'metadata.json').write_text(json.dumps({'cost_plot_source':'returned'}))
            (directory/'trial_details.csv').write_text(
                'Planner,Success,ReturnedTrajectoryCostL1\nABCITCstar,True,2.0\n')
            (directory/'result_cost_abcitc.csv').write_text(
                '35.0,29.0,32.0,\n0.5,99.0,\nnan,88.0,\ninf,77.0,\n\n41.0,30.0,\n')
            with mock.patch('matplotlib.axes.Axes.scatter', autospec=True) as scatter:
                MODULE.plot_results(directory, ['ABCITCstar'], cost_source='native')
            self.assertEqual([list(c.args[2]) for c in scatter.call_args_list], [[35.0,41.0]])

    def test_benchmark_keeps_counts_and_native_costs_separate_per_planner(self):
        scene, request = MODULE.load_snapshot(MODULE.DEFAULT_SNAPSHOT)
        original = copy.deepcopy(request)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            output = root / 'results'
            files = {p: (p.replace('star', ''), str(root / (p + '.csv')))
                     for p in MODULE.Test_planner}
            calls = []
            def service(name, service_type):
                if name == '/get_planner_params':
                    def params(q):
                        values = {'type': 'geometric::' + q.planner_config}
                        return SimpleNamespace(params=SimpleNamespace(keys=list(values),values=list(values.values())))
                    return params
                self.assertEqual(name, '/plan_kinematic_path')
                def plan(query):
                    req = query.motion_plan_request
                    self.assertEqual(req.pipeline_id, 'ompl')
                    calls.append(req.planner_id)
                    result = MotionPlanResponse()
                    result.error_code.val = 1 if len(calls) % 2 else -1
                    if result.error_code.val == 1:
                        with open(files[req.planner_id][1], 'a') as log:
                            log.write('12.5,')
                    return SimpleNamespace(motion_plan_response=result)
                return plan
            args = SimpleNamespace(planners=MODULE.Test_planner, iterations=2,
                                   planning_time=None, attempts=None, show=False)
            with mock.patch.dict(MODULE.PLANNER_FILES, files), \
                    mock.patch.object(MODULE, 'get_scene', return_value=scene), \
                    mock.patch.object(MODULE.rospy, 'ServiceProxy', side_effect=service), \
                    mock.patch.object(MODULE.rospy, 'has_param', return_value=False), \
                    mock.patch.object(MODULE, 'plot_results') as plot:
                MODULE.benchmark(args, scene, request, output)
            self.assertEqual(calls, [p for p in MODULE.Test_planner for _ in range(2)])
            self.assertEqual(request, original)
            self.assertEqual(json.loads((output/'metadata.json').read_text())['cost_plot_source'], 'native')
            plot.assert_called_once_with(output, MODULE.Test_planner, False)
            for planner, (prefix, _) in files.items():
                with (output / (prefix + '_test_result_planningscene.csv')).open() as handle:
                    rows = list(csv.reader(handle))
                self.assertEqual(rows[1:3], [['1', 'True'], ['2', 'False']])
                self.assertEqual(rows[-1], ['0.5'])
                self.assertEqual((output / ('result_cost_%s.csv' %
                                           planner.lower().replace('star', ''))).read_text(), '12.5,\n\n')

    def test_abcitc_rejects_disabled_connection_module_before_any_trial(self):
        scene, request = MODULE.load_snapshot(MODULE.DEFAULT_SNAPSHOT)
        args = SimpleNamespace(planners=['ABCITCstar'],iterations=1,
                               planning_time=5,attempts=1,show=False)
        reply = SimpleNamespace(params=SimpleNamespace(
            keys=['type','connection_scouts'],values=['geometric::ABCITCstar','0']))
        with tempfile.TemporaryDirectory() as temp, \
                mock.patch.object(MODULE,'get_scene',return_value=scene), \
                mock.patch.object(MODULE.rospy,'has_param',return_value=False), \
                mock.patch.object(MODULE.rospy,'ServiceProxy',return_value=lambda q:reply), \
                mock.patch.object(MODULE,'MoveItPlanner') as planner:
            with self.assertRaisesRegex(RuntimeError,'requires connection_scouts enabled'):
                MODULE.benchmark(args,scene,request,Path(temp)/'results')
            planner.assert_not_called()


if __name__ == '__main__':
    unittest.main()
