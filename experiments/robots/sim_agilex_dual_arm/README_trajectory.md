# AgileX Dual-Arm 轨迹记录与规划

```bash
# 终端一
source ~/ws_moveit/devel/setup.bash
roslaunch sim_agilex_dual_arm demo.launch

# 终端二
source ~/ws_moveit/devel/setup.bash
rosrun sim_agilex_dual_arm python_agilex_dual_arm.py
```

默认监听 `/move_group/display_planned_path`，记录最近一次缓存或下一次 RViz Plan 结果，然后退出。不重新规划或重新定时；原始位置、速度、加速度和时间保持对应，仅统一关节列顺序。

主入口支持 `left_arm`、`right_arm`、`both_arms`。左臂按 `left_joint1..6`、右臂按 `right_joint1..6`，双臂先左后右，共 12 列。夹爪及旧版工作流继续使用旧脚本，见 `README_legacy.md`。

输出结构与 G1/R1Pro 相同：

```text
saved_trajectories/<本地时间戳>/
  trajectory.bag
  real_world_traj.txt
  smooth_real_world_traj.txt
  smooth_left_arm_real_world_traj.txt
  smooth_right_arm_real_world_traj.txt
  02_goal.csv
  02_goal_sampled.csv
  02_goal.json
```

BAG 包含 `start_state` 和 `path`；CSV 包含时间、关节位置及原始速度和加速度；JSON 记录关节顺序、单位、来源和采样参数。TXT 为无表头位置矩阵，单位 rad；时间单位 s。`smooth_real_world_traj.txt` 和采样 CSV 使用默认 1000 Hz 全局时间网格线性采样，保留终点。采样文件并未独立进行碰撞验证，执行时使用 MoveIt 轨迹。

双臂轨迹同时生成 `smooth_left_arm_real_world_traj.txt` 和 `smooth_right_arm_real_world_traj.txt`，分别按 `left_joint1..6`、`right_joint1..6` 从完整采样结果拆列，数值、行数和采样时刻保持一致。单臂轨迹仅生成对应侧的拆分文件。

多段显示轨迹每段分别保存到新的时间戳目录，后段起点使用前段终点。`02_goal_01`、`02_goal_02` 等段名用于 CSV 和 JSON 文件名。

```bash
# 改变保存路径或采样率
rosrun sim_agilex_dual_arm python_agilex_dual_arm.py --output /tmp/agilex_dual_arm_trajectories --sample-rate 100

# 命令行规划，默认只规划、记录、预览
rosrun sim_agilex_dual_arm python_agilex_dual_arm.py --group right_arm --named-target home
rosrun sim_agilex_dual_arm python_agilex_dual_arm.py --group right_arm --degrees --joint-goal '{"right_joint4": -30}'

# 从虚拟 home 起点规划到当前机器人关节状态，不移动机器人
rosrun sim_agilex_dual_arm python_agilex_dual_arm.py --group both_arms --named-start home --current-target

# 加载场景并规划
rosrun sim_agilex_dual_arm python_agilex_dual_arm.py --scene "$(rospack find sim_agilex_dual_arm)/scene/agilex_dual_arm.scene" --group left_arm --named-target home
```

关节目标可以是完整 JSON 数组，或只修改指定关节的 JSON 字典。默认单位 rad，`--degrees` 将输入角度转成 rad。`--joint-start` 可先规划到指定起点，再从其预计终点规划到目标。`--pose-goal X Y Z QX QY QZ QW` 使用 MoveIt 参考坐标系，双臂组必须指定单个 `--eef-link`，不提供双末端联合 IK。

只有显式传入目标并添加 `--execute` 才通过 MoveIt 控制器执行；默认假控制器仅用于仿真。RViz 记录模式不接受 `--execute`、场景或起点选项。

```bash
python3 -m unittest discover -s ~/ws_moveit/src/sim_agilex_dual_arm/test -v
```

规划密度与 G1 对齐：`config/ompl_planning.yaml` 的规划器参数采用
`sim_g1/config/ompl_planning.yaml` 的配置，双臂
`longest_valid_segment_fraction=0.005`。此前双臂为 `0.0001`，碰撞检查和
MoveIt 输出插点都更密，同一路径可能产生数千个 waypoint；点数本身不等于运动时长。
关节速度限制仍采用 AgileX Dual-Arm 自身配置，默认速度和加速度缩放与 G1 一样为 `0.1`。

修改配置后需要重启 `roslaunch sim_agilex_dual_arm demo.launch`，并重新点击 Plan。
已缓存或保存的轨迹保留原来的点数与时间，重新导出不会应用新的规划参数。
`0.005` 与 G1 一样采用离散碰撞检查；薄障碍物和携物场景需重新检查规划结果。
