# AgileX Dual-Arm 场景算法测量

`measurement_agilex_dual_arm_scene.py` 使用与 G1/R1Pro 相同的算法测量、轨迹 BAG、成功率 CSV、代价日志及绘图逻辑。默认比较 ABCITC*、FIT*、EIT*、AIT*，每种 50 次，只规划。ABCITC 配置沿用 G1 的 `connection_scouts: 1`，需要工作空间中对应的自定义 OMPL。

当前场景为 `scene/guizi2.scene`，坐标系为 `base_footprint`，包含 6 个 Box 和两个圆柱。圆柱按冻结的规划起点转换到场景坐标系；`.scene` 保存几何，attach 关系与允许碰撞矩阵保存在 BAG/JSON 中。每次 `--capture-rviz` 会同步导出 `guizi2.scene`，包含附着物。

已保存当前 RViz 条件到 `config/measurement_agilex_dual_arm_scene.bag`，完整可读配置见同名 JSON：

- 机器人 `modular_agilex_dual_arm`，规划组 `both_arms`，12 个手臂关节。
- 起点为 SRDF 的 `grasp`，终点为 `goal1`；夹爪起始位置均为 0.08 m。
- 世界障碍物为 `Box_1` 至 `Box_6`。
- 两个圆柱的实际高度均为 0.08 m、半径为 0.03 m，以快照中的几何数据为准。
- `Cylinder_1` 附着于 `left_gripper_link2`，`Cylinder_2` 附着于 `right_gripper_link2`；保留捕获时的空 `touch_links`、完整允许碰撞矩阵及物体相对位姿。
- 默认每次规划 2 秒、1 次尝试，保留原始目标容差 0.0001 rad 和其余请求配置。

在工作空间 `src` 目录直接运行：

```bash
./agilex_dual_arm_sim.sh
# 快速无界面验证，每种算法一次，结束后关闭本次仿真
./agilex_dual_arm_sim.sh --no-rviz --exit-after-measurement --iterations 1 --planning-time 1
# 自定义端口
AGILEX_DUAL_ARM_PORT=11324 ./agilex_dual_arm_sim.sh --iterations 50
```

启动脚本与 `g1_sim.sh` 一致：加载匹配的本地 OMPL/MoveIt 插件，启动独立 ROS master（默认 11323），恢复完整快照并测量；默认完成后保持 RViz 打开，Ctrl+C 关闭本次启动的进程。`--plot-only DIRECTORY` 或脚本中的 `RUN_BENCHMARK=False` 进入仅绘图模式。

需要更新快照时，在原仿真的终端环境中（确认 `ROS_MASTER_URI`）启动 `roslaunch sim_agilex_dual_arm demo.launch`，在 RViz 选择 **both_arms**，设置起点、终点和场景，点击 Plan。另一个相同环境的终端运行：

```bash
source ~/ws_moveit/devel/setup.bash
rosrun sim_agilex_dual_arm measurement_agilex_dual_arm_scene.py --capture-rviz
```

捕获完整场景、附着物、碰撞允许矩阵及请求，保存到 `config/measurement_agilex_dual_arm_scene.bag` 和同名 JSON，然后用相同条件测量各算法。没有默认快照时，无参数启动也进入 RViz 捕获；已有默认快照时读取它并检查当前场景是否匹配。显式 `--restore-snapshot` 才恢复保存场景。不会加载其他机器人的场景、快照或姿态。

```bash
# 只保存场景和请求
rosrun sim_agilex_dual_arm measurement_agilex_dual_arm_scene.py --capture-rviz --capture-only

# 恢复并测量已保存条件
rosrun sim_agilex_dual_arm measurement_agilex_dual_arm_scene.py --snapshot /path/to/input.bag --restore-snapshot --iterations 50 --planning-time 3 --attempts 1

# 只测量指定算法
rosrun sim_agilex_dual_arm measurement_agilex_dual_arm_scene.py --capture-rviz --planners RRTConnect AITstar

# ABCITC* 消融：关闭双向连接，分别关闭/开启首解优先（每次独立启动）
./agilex_dual_arm_sim.sh --no-rviz --exit-after-measurement --abcitc-connection-scouts 0 --abcitc-success-first 0
./agilex_dual_arm_sim.sh --no-rviz --exit-after-measurement --abcitc-connection-scouts 0 --abcitc-success-first 1

# 从已有结果重新绘图
rosrun sim_agilex_dual_arm measurement_agilex_dual_arm_scene.py --plot-only /path/to/results
```

两个 ABCITC 参数仅覆盖本次 MoveIt 进程中 `both_arms` 的规划器配置，不修改 YAML 默认值；测量前通过服务读回校验，并保存到输出目录的 `metadata.json`。

输出默认位于 `data_from_measurement/<本地时间戳>/`：`input.bag`、各算法轨迹 BAG、成功率 CSV、代价 CSV、`trial_details.csv`、机器人参数 JSON、元数据和 PDF/SVG 图表。`--output` 指定一个尚不存在的目录。测量过程中场景改变会停止，防止混用条件。

AgileX Dual-Arm 的 SRDF 定义了双臂 `home`、`grasp` 和 `goal1`。`--scene FILE --named-start grasp --named-goal goal1` 为独立的场景文件模式，会清除附着物；复现本次携带圆柱的任务应使用默认快照。
