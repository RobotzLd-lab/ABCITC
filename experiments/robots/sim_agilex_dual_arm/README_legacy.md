# AgileX Dual-Arm MoveIt 与轨迹导出

`python_trajGen.py` 由现有 G1 程序适配，独立位于 `sim_agilex_dual_arm`，不依赖 G1 包。保留 RViz 导出、单目标规划、完整工作流、BAG/YAML 回读和 mstraj 插值。模型配置使用本包中由 Setup Assistant 生成的文件。

## 编译与启动

```bash
cd ~/ws_moveit
source /opt/ros/noetic/setup.bash
catkin build sim_agilex_dual_arm --no-deps
source devel/setup.bash
roslaunch sim_agilex_dual_arm demo.launch
```

不要同时启动 G1 或 `modular_agilex_dual_arm_moveit_config` 的 demo。之后的导出命令在另一个同样 source 环境的终端运行。

## 1. 导出 RViz 规划结果（默认入口）

在 RViz 中选择规划组、目标并成功 Plan，然后运行：

```bash
rosrun sim_agilex_dual_arm python_trajGen.py
```

程序接收 `/move_group/display_planned_path` 最新缓存或下一条消息，导出一次后退出。也可先运行命令，再在 RViz 点 Plan；默认等待 120 秒。每次重新规划成功后再导出，避免读取上一次缓存。RViz 导出不需要点击 Execute。

默认输出：`sim_agilex_dual_arm/saved_trajectories/<UTC时间戳>/`。修改输出位置：

```bash
rosrun sim_agilex_dual_arm python_trajGen.py --output-dir /tmp/agilex_dual_arm_trajectories
```

每次结果保存在新目录中：

| 文件 | 内容 |
| --- | --- |
| `trajectory.bag` | 原始 RobotTrajectory、起始状态和完整 DisplayTrajectory |
| `trajectory.yaml` | 原始消息、关节顺序、时间、插值参数与输出文件对应关系 |
| `trajectory.csv` | 带列名的原始位置、速度、加速度、effort 和时间 |
| `real_world_traj.txt` | 原始关节位置矩阵，无表头 |
| `smooth_real_world_traj.txt` | mstraj 插值后的关节位置矩阵，无表头 |
| `left_arm_real_world_traj.txt` | 左臂原始位置，按 `left_joint1..6` 排列 |
| `right_arm_real_world_traj.txt` | 右臂原始位置，按 `right_joint1..6` 排列 |
| `smooth_left_arm_real_world_traj.txt` | 左臂插值位置 |
| `smooth_right_arm_real_world_traj.txt` | 右臂插值位置 |

多段结果分别写为 `real_world_traj_001.txt`、`smooth_real_world_traj_001.txt` 等。TXT 列顺序严格按对应 YAML `segments[].joint_names`，不自行按左右臂重排。单臂通常 6 列、双臂 12 列、单夹爪 1 列、双夹爪 2 列，以实际消息为准。手指 mimic 不需要作为独立驱动列导出。

分文件已恢复同侧命名：模型 `left_arm` 输出 `left_arm` 文件，模型 `right_arm` 输出 `right_arm` 文件，原始和插值文件同时应用。数值、时间顺序及完整轨迹文件保持原样。

左右臂分文件从实际关节名提取，只包含来源侧的主关节，不包含夹爪；列按来源侧 `joint1..6` 编号排序。只导出模型左臂时生成 `left_arm` 文件，模型右臂同理，不会补零或伪造另一份轨迹；若消息只有部分主关节，只输出这些关节。仅夹爪轨迹不会生成手臂文件。每段的来源组 `source_arm`、具体列名和文件路径记录在 YAML `segments[].arm_trajectories`。

`python_trajGen.py` 与 `python_trajGen_v1.py` 均已恢复左右同侧命名；旧输出文件不会自动修改。

左右臂插值文件由完整轨迹统一插值后拆列，双臂同段的行数、采样时刻保持一致。多段分别命名为 `left_arm_real_world_traj_001.txt`、`smooth_left_arm_real_world_traj_001.txt` 等；不自动拼接不同段。已有历史结果不会被修改，重新导出才会生成新增文件。

转动位置单位 rad，夹爪直线位置单位 m，时间单位 s。文件名 `real_world_traj.txt` 沿用旧程序，导出本身不表示真机已执行。

## 2. 用脚本规划并导出

规划到助手中保存的全零 `home`：

```bash
rosrun sim_agilex_dual_arm python_trajGen.py --source plan --group left_arm --named-target home
```

从当前状态规划到六关节示例目标：

```bash
rosrun sim_agilex_dual_arm python_trajGen.py --source plan \
  --goal-file "$(rospack find sim_agilex_dual_arm)/config/trajectory_goal.yaml"
```

本包实际组名为 `left_arm`、`right_arm`、`both_arms`、`left_gripper`、`right_gripper`、`both_grippers`。联合夹爪使用复数 `both_grippers`，与实际生成的 SRDF 一致。

```bash
rosrun sim_agilex_dual_arm python_trajGen.py --source plan --group both_arms --named-target home
rosrun sim_agilex_dual_arm python_trajGen.py --source plan --group both_grippers --named-target open --qdmax 0.02
```

`plan` 模式仅规划、导出和预览，不执行。已经处于目标状态时可能得到静止轨迹；需要运动轨迹时选择不同目标。

## 3. 完整工作流配置

编辑 `config/trajectory_workflow.yaml`，然后运行：

```bash
rosrun sim_agilex_dual_arm python_trajGen.py --source workflow
```

默认从当前状态规划左臂到示例六关节目标，不加载场景、不挂载、不执行。没有修改你在助手中保存的全零 `home`。配置中的示例关节目标需要由实际 MoveIt 场景验证可行性。

工作流顺序：加载场景 → 可选起点规划 → attach → 可选终点规划 → detach → 可选回读 → remove。某段失败即停止后续流程。`start_joint/start_pose/start_named` 三选一，`goal_joint/goal_pose/goal_named` 三选一；全 null 则跳过对应阶段。`start_*` 会额外规划一段去起点。

场景坐标默认为 `base_footprint`，左/右末端为 `left_link6` / `right_link6`。YAML 场景由其自身 `frame_id` 决定参考系。attach/detach 会更新 planning scene，但不驱动夹爪开合；使用前需先加载对应物体，并明确单侧末端和夹爪组。无执行模式下，多段使用预计终点状态继续规划。

切换右臂时同步修改 `arm_group`、`hand_group`、`eef_link` 和目标关节名。双臂关节目标选择 `both_arms`，提供完整 12 个关节；分叉组不具备单链 KDL 的双末端联合位姿 IK。夹爪目标单位为 m，`joint_units` 保持 `rad`，不要对夹爪使用 `deg`。

仅在需要通过当前已配置控制器执行时显式添加 `--execute`：

```bash
rosrun sim_agilex_dual_arm python_trajGen.py --source workflow --execute
```

工作流暂不读取 `velocity_scaling` / `acceleration_scaling`；单目标 `plan` 模式读取 `trajectory_goal.yaml` 中这两个参数。TCP 接收和 JSON 请求订阅默认关闭，可在 YAML 中配置。

## 插值与依赖

沿用旧程序的 `roboticstoolbox.tools.mstraj`，默认 `dt=0.001`、`tacc=0`、`qdmax=0.5`。插值根据位置重新计时，不保留原始轨迹时间、速度或加速度，也不额外进行插值路径碰撞检查。原始信息保存在 BAG/YAML/CSV 中。

`qdmax` 是同一个标量上限：手臂单位 rad/s，夹爪单位 m/s；夹爪建议显式选较小值，例如 `--qdmax 0.02`。它只控制导出插值数据，不改变 MoveIt 的执行速度。

```bash
rosrun sim_agilex_dual_arm python_trajGen.py --dt 0.002 --qdmax 0.3
rosrun sim_agilex_dual_arm python_trajGen.py --interpolate-file /完整路径/real_world_traj.txt
```

离线插值无需 ROS master，但需要 ROS Python 模块和插值依赖。离线命令会覆盖同目录同名 smooth TXT，不更新旧 YAML 参数记录；使用不同参数时建议指定新 `--output-dir`。

`requirements.txt` 沿用已测试的 `roboticstoolbox-python==1.1.1`。之前 G1 能插值的同一 Python 环境通常可直接使用；缺少时在你的 Python 环境按该文件安装。

## 验证

```bash
source /opt/ros/noetic/setup.bash
source ~/ws_moveit/devel/setup.bash
python3 -m unittest discover -s src/sim_agilex_dual_arm/tests -v
```

离线测试检查原始消息回读、CSV 列对齐、插值、多段轨迹、场景及工作流接口，并覆盖 AgileX Dual-Arm 的 6/12/1/2 列轨迹。测试不启动 ROS master；规划器与控制器交互使用替身。实时规划、RViz 导出和控制器执行需在你启动 demo 后验收。
