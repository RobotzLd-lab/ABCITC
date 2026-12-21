# AgileX Dual-Arm 双臂自动任务程序

当前 `python_trajGen_v1.py` 用于双臂联合自动规划；原 `python_trajGen.py` 保留原样，继续用于单独接收 RViz 规划结果并导出。

## 当前运行流程

```text
校验任务参数
→ 加载本包 agilex_dual_arm.scene（5 个箱体、2 个圆柱）
→ both_arms 联合规划到起点、导出并发布预览
→ 在预计起点挂载 Cylinder_1 和 Cylinder_2
→ both_arms 携带圆柱联合规划到终点、导出并发布预览
→ 在预计终点解除两个圆柱的挂载
→ 保持节点，在 RViz 循环预览携物段轨迹；Ctrl+C 退出
```

以上流程已接通，不需要逐项取消注释。每一段都是一次完整 12 主关节规划。起点规划成功后才挂载，终点规划成功后才释放；规划失败会停止后续任务。

## 起终点与可选任务参数

起点和终点已填写，场景文件和圆柱挂载分配已配置。程序末尾已标记：

1. `JOINT_START_DEG`：双臂起点，12 个关节值，单位度；代码自动转换成 `JOINT_START`（rad）。
2. `JOINT_GOAL`：双臂终点，12 个关节值已填写，单位 rad，直接使用，无需再次转换。
3. `SCENE_FILE`：默认本包根目录 `agilex_dual_arm.scene`，按 `base_footprint` 解释坐标。`SCENE_OBJECTS` 保持空列表；文件场景和内置列表二选一。
4. `ATTACH_OBJECTS`：`Cylinder_1 → right_link6/right_gripper`，`Cylinder_2 → left_link6/left_gripper`。

场景会先解析校验物体名称，再加载到 MoveIt。5 个 Box_* 始终保留为世界障碍物。解除挂载后，圆柱成为终点位置的世界物体，源 agilex_dual_arm.scene 文件不会被改写。填写细节见 [使用指南](python_trajGen_v1_使用指南.md)。

固定的组参数已改为 `ARM_GROUP="both_arms"`、`HAND_GROUP="both_grippers"`、`EEF_LINK=None`。双臂没有唯一末端，挂载逐项指定 `left_link6/left_gripper` 或 `right_link6/right_gripper`。

## 启动

先启动 AgileX Dual-Arm demo：

```bash
cd ~/ws_moveit
bash src/agilex_dual_arm_sim.sh
```

起终点、场景和圆柱挂载已配置。等 MoveIt 就绪，在另一个终端启动：

```bash
source /opt/ros/noetic/setup.bash
source ~/ws_moveit/devel/setup.bash
python3 ~/ws_moveit/src/sim_agilex_dual_arm/python_trajGen_v1.py
```

程序会主动规划，不需要在 RViz 拖动目标或点击 Plan。直接修改 Python 后重启即可，通常不需要重新编译。

## 执行与输出

当前 `EXECUTE_TRAJECTORY=False`，只调用 `plan()`，保存结果并发布 `DisplayTrajectory`，不调用 `execute()`。第二段以第一段的预计终点为起点，圆柱作为附着碰撞物体参与第二段双臂规划。

程序成功后停留在 `rospy.spin()`，直到 Ctrl+C。最后保留的是“起点 → 终点”的携物轨迹消息，包含两个圆柱的挂载信息；释放操作不会改写这份预览消息。当前机器人状态保持原位，运动的是 Planned Path 的预览模型。两个阶段各自的完整轨迹仍会保存。

在 RViz 展开 **MotionPlanning → Planned Path**，确认 `Loop Animation=true`、`Interrupt Display=true`、`Show Robot Visual=true`，轨迹话题为 `/move_group/display_planned_path`。本包 RViz 配置已启用前两项。已打开的 RViz 请手动修改 `Interrupt Display`，或重新启动 agilex_dual_arm_sim.sh。后发布的携物段会替换起点段预览。

若终端直接返回命令提示符，查看其上方 `AgileX Dual-Arm 程序停止：...` 及 MoveIt 错误日志；规划或场景操作失败会退出，不属于正常预览完成。

轨迹保存和插值功能保留，两个程序均已恢复同侧命名。两个阶段分别生成独立时间戳目录，保留 BAG/TXT/CSV/YAML 和多段轨迹支持：

- 模型 `left_arm` → `left_arm_real_world_traj.txt`、`smooth_left_arm_real_world_traj.txt`。
- 模型 `right_arm` → `right_arm_real_world_traj.txt`、`smooth_right_arm_real_world_traj.txt`。

单独监听 RViz 请运行原脚本：

```bash
rosrun sim_agilex_dual_arm python_trajGen.py
```

当前自动主程序不再订阅 RViz 轨迹。类内监听方法仍保留供显式调用。

## 挂载任务的范围

`ATTACH_OBJECTS` 中的物体必须存在于所选场景文件或内置列表。Cylinder_1 位于负 y 侧，挂模型右臂；Cylinder_2 位于正 y 侧，挂模型左臂。

需要恢复纯起终点规划时，设置 `SCENE_FILE=None`、`SCENE_OBJECTS=[]`、`ATTACH_OBJECTS=[]`。这不会清空已有场景物体。

同一个物体不能在列表中重复挂到两个末端。双臂共持同一刚体需要专门的闭链/相对位姿约束，不能通过重复 attach 实现。

## 检查

```bash
source /opt/ros/noetic/setup.bash
source ~/ws_moveit/devel/setup.bash
python3 -m py_compile ~/ws_moveit/src/sim_agilex_dual_arm/python_trajGen_v1.py
python3 -m unittest discover -s ~/ws_moveit/src/sim_agilex_dual_arm/tests -v
```

离线测试检查导出兼容性、参数缺失时提前停止、12 关节双臂连续规划、两个物体挂载与预计状态。ROS/MoveIt 接口用替身，没有在本次修改中启动 ROS、RViz 或真实机械臂。实际任务参数填写后仍需在 demo 中验证。
