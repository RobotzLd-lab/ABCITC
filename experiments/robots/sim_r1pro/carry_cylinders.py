#!/usr/bin/env python3
"""Repair cylinder attachments and preview a collision-checked grasp -> goal1 route.

The retreat geometry is specific to R1Pro and the current cabinet scene.
No motion is executed unless --execute is explicitly supplied.
"""
import argparse
import copy
import math
import sys
import xml.etree.ElementTree as ET

import moveit_commander
import rosbag
import rospy
from moveit_msgs.msg import (
    Constraints, DisplayTrajectory, JointConstraint, PlanningScene,
    PlanningSceneComponents, PlannerParams, RobotTrajectory,
)
from moveit_msgs.srv import (
    ApplyPlanningScene, GetMotionPlan, GetMotionPlanRequest,
    GetPlanningScene, GetPositionFK, GetPositionFKRequest,
    GetPositionIK, GetPositionIKRequest, GetStateValidity, GetStateValidityRequest,
    SetPlannerParams, SetPlannerParamsRequest,
)
from trajectory_msgs.msg import JointTrajectoryPoint


def get_scene():
    return rospy.ServiceProxy('/get_planning_scene', GetPlanningScene)(
        PlanningSceneComponents(components=1023)).scene


def named_state(scene, root, name):
    target = root.find("group_state[@name='%s'][@group='both_arms_torso']" % name)
    if target is None:
        raise RuntimeError('Missing named state: ' + name)
    state = copy.deepcopy(scene.robot_state)
    state.is_diff = False
    values = {j.get('name'): float(j.get('value')) for j in target}
    update_joints(state, values)
    return state


def update_joints(state, values):
    state.joint_state.position = [values.get(n, p) for n, p in
                                  zip(state.joint_state.name, state.joint_state.position)]


def require_valid(state, label, allow_support_contact=False):
    result = rospy.ServiceProxy('/check_state_validity', GetStateValidity)(
        GetStateValidityRequest(robot_state=state, group_name='both_arms_torso'))
    if not result.valid:
        # Exact resting contact can be reported as sub-micrometre penetration
        # by KDL/FCL. Accept this only at the two resting endpoints; never
        # disable support-panel collisions in the planning scene or planner.
        supports = {frozenset(pair) for pair in [
            ('Cylinder_1', 'Box_6'), ('Cylinder_2', 'Box_9'),
            ('Cylinder_1', 'Box_5'), ('Cylinder_2', 'Box_5')]}
        if (allow_support_contact and result.contacts and
                all(frozenset((c.contact_body_1, c.contact_body_2)) in supports
                    and c.depth <= 2e-6 for c in result.contacts)):
            return
        pairs = sorted({(c.contact_body_1, c.contact_body_2) for c in result.contacts})
        raise RuntimeError('%s is invalid: %s' % (label, pairs))


def repair_attachments(scene):
    """Keep existing world poses; change only attachment parent and touch links."""
    attached = {a.object.id: a for a in scene.robot_state.attached_collision_objects}
    world = {o.id for o in scene.world.collision_objects}
    diff = PlanningScene(is_diff=True)
    diff.robot_state.is_diff = True
    from moveit_msgs.msg import AttachedCollisionObject, CollisionObject
    for object_id, side in [('Cylinder_1', 'left'), ('Cylinder_2', 'right')]:
        if object_id in attached:
            a = copy.deepcopy(attached[object_id])
            # Keep the OLD header frame and object pose. MoveIt transforms these
            # into the new parent frame before replacing the attached body.
        elif object_id in world:
            a = AttachedCollisionObject()
            a.object.id = object_id
        else:
            raise RuntimeError('Scene has no object ' + object_id)
        a.link_name = side + '_gripper_link'
        a.touch_links = sorted(set(a.touch_links) | {
            a.link_name, side + '_gripper_finger_link1', side + '_gripper_finger_link2'})
        a.object.operation = CollisionObject.ADD
        diff.robot_state.attached_collision_objects.append(a)
    if not rospy.ServiceProxy('/apply_planning_scene', ApplyPlanningScene)(diff).success:
        raise RuntimeError('Could not apply attachment repair')
    updated = get_scene()
    for a in diff.robot_state.attached_collision_objects:
        actual = next(x for x in updated.robot_state.attached_collision_objects if x.object.id == a.object.id)
        if actual.link_name != a.link_name or not set(a.touch_links) <= set(actual.touch_links):
            raise RuntimeError('Attachment verification failed: ' + a.object.id)
        rospy.loginfo('%s -> %s; touch_links=%s', a.object.id, actual.link_name, actual.touch_links)
    return updated


def retreat(state, name):
    """Retreat torso first, then arms, without changing carried-object orientation."""
    state = copy.deepcopy(state)
    path = [copy.deepcopy(state)]
    # Lift vertically before withdrawing. Reversing this path places the
    # cylinders vertically onto the shelf instead of dragging their bases.
    req = GetPositionFKRequest()
    req.header.frame_id = 'base_link'
    req.robot_state = state
    req.fk_link_names = ['left_gripper_link', 'right_gripper_link']
    lifted_from = rospy.ServiceProxy('/compute_fk', GetPositionFK)(req)
    if lifted_from.error_code.val != 1:
        raise RuntimeError('Forward kinematics failed before lift')
    for step in range(1, 7):
        for side, pose in zip(['left', 'right'], lifted_from.pose_stamped):
            req = GetPositionIKRequest()
            req.ik_request.group_name = side + '_arm'
            req.ik_request.ik_link_name = side + '_gripper_link'
            req.ik_request.robot_state = state
            req.ik_request.pose_stamped = copy.deepcopy(pose)
            req.ik_request.pose_stamped.pose.position.z += step * .005
            req.ik_request.timeout = rospy.Duration(2)
            # The other arm may still be at exact resting contact. Validate
            # both arms together after solving this pair of lift targets.
            req.ik_request.avoid_collisions = False
            ik = rospy.ServiceProxy('/compute_ik', GetPositionIK)(req)
            if ik.error_code.val != 1:
                raise RuntimeError('%s: %s lift IK failed at %d mm' % (name, side, step * 5))
            update_joints(state, dict(zip(ik.solution.joint_state.name, ik.solution.joint_state.position)))
        require_valid(state, '%s lift %d' % (name, step))
        path.append(copy.deepcopy(state))
    torso_names = ['torso_joint1', 'torso_joint2', 'torso_joint3']
    if name == 'grasp':
        torso = list(map(math.radians, [-70, 90, 19]))
        # Initial cylinders are now 5 cm nearer the robot. Torso withdrawal
        # already clears the cabinet; further arm folding reaches a joint limit.
        arm_steps = 0
    else:
        values = dict(zip(state.joint_state.name, state.joint_state.position))
        a, b, c = [values[n] for n in torso_names]
        # Two 0.35 m torso links; translate upper body 0.25 m backwards,
        # preserving height and pitch (joint3 has the opposite pitch axis).
        x = .35 * (math.sin(a) + math.sin(a + b)) - .25
        z = .35 * (math.cos(a) + math.cos(a + b))
        q2 = math.acos((x*x + z*z - .245) / .245)
        q1 = math.atan2(x, z) - q2 / 2
        torso = [q1, q2, q1 + q2 - (a + b - c)]
        arm_steps = 10
    target = dict(zip(torso_names, torso))
    original = dict(zip(state.joint_state.name, state.joint_state.position))
    for step in range(1, 51):
        update_joints(state, {n: original[n] + (v-original[n])*step/50 for n, v in target.items()})
        require_valid(state, '%s torso retreat %d' % (name, step))
        path.append(copy.deepcopy(state))

    req = GetPositionFKRequest()
    req.header.frame_id = 'base_link'
    req.robot_state = state
    req.fk_link_names = ['left_gripper_link', 'right_gripper_link']
    fk = rospy.ServiceProxy('/compute_fk', GetPositionFK)(req)
    if fk.error_code.val != 1:
        raise RuntimeError('Forward kinematics failed')
    for step in range(1, arm_steps + 1):
        for side, pose in zip(['left', 'right'], fk.pose_stamped):
            req = GetPositionIKRequest()
            req.ik_request.group_name = side + '_arm'
            req.ik_request.ik_link_name = side + '_gripper_link'
            req.ik_request.robot_state = state
            req.ik_request.pose_stamped = copy.deepcopy(pose)
            req.ik_request.pose_stamped.pose.position.x -= step * .01
            req.ik_request.timeout = rospy.Duration(2)
            req.ik_request.avoid_collisions = True
            ik = rospy.ServiceProxy('/compute_ik', GetPositionIK)(req)
            if ik.error_code.val != 1:
                raise RuntimeError('%s: %s arm retreat IK failed at %d cm' % (name, side, step))
            update_joints(state, dict(zip(ik.solution.joint_state.name, ik.solution.joint_state.position)))
        require_valid(state, '%s arm retreat %d' % (name, step))
        path.append(copy.deepcopy(state))
    return path


def plan_transfer(start, goal, joint_names, seconds):
    # The default 0.005 fraction skips thin cabinet panels between sampled
    # configurations in this 18-DOF space. Refine the actual OMPL edge checker.
    settings = SetPlannerParamsRequest()
    settings.pipeline_id = 'ompl'
    settings.group = 'both_arms_torso'
    settings.planner_config = 'ABCITCstar'
    settings.replace = False
    settings.params = PlannerParams(keys=['longest_valid_segment_fraction'], values=['0.0002'])
    rospy.ServiceProxy('/set_planner_params', SetPlannerParams)(settings)
    constraint = Constraints(name='outside_cabinet')
    values = dict(zip(goal.joint_state.name, goal.joint_state.position))
    for n in joint_names:
        constraint.joint_constraints.append(JointConstraint(
            joint_name=n, position=values[n], tolerance_above=.0001,
            tolerance_below=.0001, weight=1.0))
    request = GetMotionPlanRequest()
    r = request.motion_plan_request
    r.start_state = start
    r.group_name = 'both_arms_torso'
    r.planner_id = 'ABCITCstar'
    r.allowed_planning_time = seconds
    r.num_planning_attempts = 1
    r.max_velocity_scaling_factor = .1
    r.max_acceleration_scaling_factor = .1
    r.goal_constraints = [constraint]
    result = rospy.ServiceProxy('/plan_kinematic_path', GetMotionPlan)(request).motion_plan_response
    if result.error_code.val != 1:
        raise RuntimeError('Outside-cabinet planning failed: %d' % result.error_code.val)
    rospy.loginfo('Outside-cabinet transfer planned in %.3f s', result.planning_time)
    return result.trajectory


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repair-only', action='store_true')
    parser.add_argument('--execute', action='store_true', help='Execute after generating and validating the complete route')
    parser.add_argument('--time', type=float, default=20)
    parser.add_argument('--output', default='/tmp/r1pro_carry.bag')
    args = parser.parse_args(rospy.myargv()[1:])
    moveit_commander.roscpp_initialize(sys.argv)
    rospy.init_node('r1pro_carry_cylinders', anonymous=True)
    for service in ['/get_planning_scene', '/apply_planning_scene', '/check_state_validity',
                    '/compute_fk', '/compute_ik', '/plan_kinematic_path', '/set_planner_params']:
        rospy.wait_for_service(service, timeout=10)
    scene = get_scene()
    root = ET.fromstring(rospy.get_param('/robot_description_semantic'))
    grasp = named_state(scene, root, 'grasp')
    active = {j.get('name') for j in root.find("group_state[@name='grasp'][@group='both_arms_torso']")}
    desired = dict(zip(grasp.joint_state.name, grasp.joint_state.position))
    if any(abs(v-desired[n]) > .01 for n, v in zip(scene.robot_state.joint_state.name, scene.robot_state.joint_state.position) if n in active):
        raise RuntimeError('Current robot must be at grasp (within 0.01 rad); no robot motion was commanded')
    backup = args.output + '.scene_before_%d.bag' % rospy.Time.now().to_nsec()
    with rosbag.Bag(backup, 'w') as bag:
        bag.write('/planning_scene', scene)
    scene = repair_attachments(scene)
    require_valid(scene.robot_state, 'current repaired scene', allow_support_contact=True)
    if args.repair_only:
        return
    grasp = named_state(scene, root, 'grasp')
    goal = named_state(scene, root, 'goal1')
    require_valid(grasp, 'grasp', allow_support_contact=True)
    require_valid(goal, 'goal1', allow_support_contact=True)
    # Use actual current positions so execution starts without a position jump.
    outgoing = retreat(scene.robot_state, 'grasp')
    incoming = retreat(goal, 'goal1')
    group = moveit_commander.MoveGroupCommander('both_arms_torso')
    names = group.get_active_joints()
    middle = plan_transfer(outgoing[-1], incoming[-1], names, args.time)
    trajectory = RobotTrajectory()
    trajectory.joint_trajectory.joint_names = names
    rows = []
    def positions(state):
        values = dict(zip(state.joint_state.name, state.joint_state.position))
        return [values[n] for n in names]
    rows.extend(positions(s) for s in outgoing)
    order = [middle.joint_trajectory.joint_names.index(n) for n in names]
    rows.extend([p.positions[i] for i in order] for p in middle.joint_trajectory.points)
    rows.extend(positions(s) for s in reversed(incoming))
    # Check all joins and interpolate at <= 0.01 rad per joint, including the
    # exact retreat goals instead of relying on the planner's goal tolerance.
    state = copy.deepcopy(scene.robot_state)
    dense = []
    for row in rows:
        if dense and max(abs(a-b) for a,b in zip(dense[-1], row)) < 1e-10:
            continue
        previous = dense[-1] if dense else row
        count = max(1, math.ceil(max(abs(a-b) for a, b in zip(previous, row))/.01))
        for k in range(1, count+1):
            point = [a+(b-a)*k/count for a,b in zip(previous, row)]
            update_joints(state, dict(zip(names, point)))
            at_endpoint = any(max(abs(a-b) for a, b in zip(point, positions(endpoint))) < 1e-8
                              for endpoint in [scene.robot_state, goal])
            require_valid(state, 'complete path sample %d' % len(dense),
                          allow_support_contact=at_endpoint)
            dense.append(point)
    for row in dense:
        trajectory.joint_trajectory.points.append(JointTrajectoryPoint(positions=row))
    trajectory = group.retime_trajectory(scene.robot_state, trajectory,
                                        velocity_scaling_factor=.1,
                                        acceleration_scaling_factor=.1,
                                        algorithm='iterative_time_parameterization')
    if not trajectory.joint_trajectory.points or trajectory.joint_trajectory.points[-1].time_from_start.to_sec() <= 0:
        raise RuntimeError('Trajectory time parameterization failed')
    display = DisplayTrajectory(model_id=scene.robot_model_name,
                                trajectory_start=scene.robot_state, trajectory=[trajectory])
    with rosbag.Bag(args.output, 'w') as bag:
        bag.write('/move_group/display_planned_path', display)
        bag.write('/trajectory', trajectory)
    publisher = rospy.Publisher('/move_group/display_planned_path', DisplayTrajectory, queue_size=1, latch=True)
    publisher.publish(display)
    rospy.loginfo('Validated %d path samples. Preview published; saved to %s', len(dense), args.output)
    if args.execute:
        current = get_scene().robot_state
        old = dict(zip(scene.robot_state.joint_state.name, scene.robot_state.joint_state.position))
        if any(abs(v-old[n]) > .01 for n,v in zip(current.joint_state.name,current.joint_state.position) if n in active):
            raise RuntimeError('Robot moved during planning; refusing to execute stale trajectory')
        if not group.execute(trajectory, wait=True):
            raise RuntimeError('Trajectory execution failed')
        group.stop()
    rospy.sleep(2)


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, rospy.ROSException, ValueError) as error:
        rospy.logerr(str(error))
        sys.exit(1)
