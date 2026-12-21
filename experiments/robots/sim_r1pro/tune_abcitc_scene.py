#!/usr/bin/env python3
"""Plan-only ABCITC ablations on an isolated MoveIt server; keep every trial."""
import argparse
import hashlib
import json
import random
import xmlrpc.client
from pathlib import Path
from types import SimpleNamespace

import rospy
import rosgraph
import rosnode
from moveit_msgs.msg import PlannerParams
from moveit_msgs.srv import GetPlannerParams, GetPlannerParamsRequest, SetPlannerParams
import measurement_r1pro_scene as measurement


PROFILES = {
    'fit': ('FITstar', {}),
    'robot_connect_02': ('ABCITCstar', dict(success_first=1, endpoint_scouts=0,
                                        initial_sparse_collision_checks=1, connection_scouts=1,
                                        connection_scout_time=1.0, connection_scout_range=0.02)),
    'robot_connect_05': ('ABCITCstar', dict(success_first=1, endpoint_scouts=0,
                                        initial_sparse_collision_checks=1, connection_scouts=1,
                                        connection_scout_time=1.0, connection_scout_range=0.05)),
    'robot_connect_10': ('ABCITCstar', dict(success_first=1, endpoint_scouts=0,
                                        initial_sparse_collision_checks=1, connection_scouts=1,
                                        connection_scout_time=1.0, connection_scout_range=0.10)),
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--snapshot', type=Path, default=measurement.DEFAULT_SNAPSHOT)
    parser.add_argument('--iterations', type=int, default=12)
    parser.add_argument('--blocks', type=int, default=1)
    parser.add_argument('--planning-time', type=float, default=5.)
    parser.add_argument('--attempts', type=int, default=50)
    parser.add_argument('--order-seed', type=int, default=20261112)
    parser.add_argument('--profiles', nargs='+', choices=PROFILES, default=list(PROFILES))
    args = parser.parse_args()
    if min(args.iterations, args.blocks, args.attempts) < 1 or args.planning_time <= 0:
        parser.error('Budgets and counts must be positive')
    rospy.init_node('tune_abcitc_scene', anonymous=True)
    for name in ['/get_planning_scene', '/set_planner_params', '/plan_kinematic_path']:
        rospy.wait_for_service(name, timeout=60)
    scene, request = measurement.load_snapshot(args.snapshot)
    measurement.restore_snapshot(scene)
    get_params = rospy.ServiceProxy('/get_planner_params', GetPlannerParams)
    set_params = rospy.ServiceProxy('/set_planner_params', SetPlannerParams)
    query = GetPlannerParamsRequest(pipeline_id='ompl', planner_config='ABCITCstar',
                                    group=request.group_name)
    original = get_params(query).params
    base = dict(zip(original.keys, original.values))
    originals = {'ABCITCstar': original}
    for planner in {PROFILES[p][0] for p in args.profiles} - {'FITstar', 'ABCITCstar'}:
        query.planner_config = planner
        originals[planner] = get_params(query).params
    base.update(abc_enabled='1', batch_size='199', differential_scouts='1',
                coordinate_scouts='1', interpolation_scouts='0')
    uri = rosnode.get_api_uri(rosgraph.Master(rospy.get_name()), '/move_group')
    code, message, pid = xmlrpc.client.ServerProxy(uri).getPid(rospy.get_name())
    if code != 1:
        raise RuntimeError('Cannot identify move_group: ' + message)
    libraries = sorted({line.split()[-1] for line in Path('/proc/%d/maps' % pid).read_text().splitlines()
                        if 'libompl.so' in line or 'libmoveit_ompl_interface.so' in line})
    ompl_libraries = [p for p in libraries if Path(p).name.startswith('libompl.so')]
    required_parameters = (b'initial_sparse_collision_checks', b'interpolation_scouts', b'connection_scouts')
    if len(ompl_libraries) != 1:
        raise RuntimeError('Expected exactly one OMPL library in move_group')
    binary = Path(ompl_libraries[0]).read_bytes()
    if any(key not in binary for key in required_parameters):
        raise RuntimeError('move_group must load the new OMPL library with all tuning parameters')
    args.output.mkdir(parents=True, exist_ok=False)
    jobs = [(block, profile) for block in range(args.blocks) for profile in args.profiles]
    # Shuffle within each block, preserving a complete comparison in every block.
    rng = random.Random(args.order_seed)
    for start in range(0, len(jobs), len(args.profiles)):
        part = jobs[start:start+len(args.profiles)]
        rng.shuffle(part)
        jobs[start:start+len(args.profiles)] = part
    manifest = dict(profiles={p: PROFILES[p] for p in args.profiles}, jobs=jobs,
                    iterations_per_block=args.iterations, planning_time=args.planning_time,
                    attempts=args.attempts, order_seed=args.order_seed,
                    snapshot_sha256=hashlib.sha256(args.snapshot.read_bytes()).hexdigest(),
                    original_abcitc_params=base,
                    runtime_libraries={p: hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in libraries},
                    source_sha256={str(p): hashlib.sha256(p.read_bytes()).hexdigest()
                                   for p in [Path(__file__), Path(measurement.__file__)]},
                    note='Order seed controls job order, not OMPL or MoveIt RNG. '
                         'Use freshly rebuilt MoveIt allocators with the matching OMPL ABI.')
    (args.output/'manifest.json').write_text(json.dumps(manifest, indent=2))
    try:
        for block, profile in jobs:
            planner, updates = PROFILES[profile]
            if planner == 'ABCITCstar':
                values = dict(base, **{k: str(v) for k, v in updates.items()})
                values['type'] = 'geometric::' + planner
                query.planner_config = planner
                params = PlannerParams(keys=list(values), values=list(values.values()))
                set_params('ompl', planner, request.group_name, params, True)
                actual = get_params(query).params
                if dict(zip(actual.keys, actual.values)) != values:
                    raise RuntimeError('MoveIt did not retain the requested configuration')
            print('START block=%d profile=%s' % (block, profile), flush=True)
            options = SimpleNamespace(planners=[planner], iterations=args.iterations,
                                      planning_time=args.planning_time, attempts=args.attempts,
                                      show=False)
            measurement.benchmark(options, scene, request,
                                  args.output/('%02d_%s' % (block, profile)))
            print('DONE block=%d profile=%s' % (block, profile), flush=True)
    finally:
        for planner, params in originals.items():
            set_params('ompl', planner, request.group_name, params, True)


if __name__ == '__main__':
    main()
