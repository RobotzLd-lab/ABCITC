# AgileX Dual-Arm MoveIt

主入口、目录职责和轨迹记录流程与 `sim_g1`、`sim_r1pro` 一致。

终端一，启动 MoveIt：

```bash
source ~/ws_moveit/devel/setup.bash
roslaunch sim_agilex_dual_arm demo.launch
```

终端二，记录 RViz 轨迹：

```bash
source ~/ws_moveit/devel/setup.bash
rosrun sim_agilex_dual_arm python_agilex_dual_arm.py
```

在 RViz 中选择规划组、起点、终点和规划器，点击 **Plan**。记录脚本接收最近一次缓存的成功规划；没有缓存时等待下一次规划，导出一次后退出。每次需要记录新结果时重新运行脚本。

首次使用需要构建本包，并确保 `modular_agilex_dual_arm_description` 模型包在 ROS 环境中可见：

```bash
rospack find modular_agilex_dual_arm_description
cd ~/ws_moveit
catkin build agx_arm_description ranger_mini_v3 modular_agilex_dual_arm_description sim_agilex_dual_arm --no-deps
source ~/ws_moveit/devel/setup.bash
```

模型位于 `src/agilex_dual_armurdf/modular_agilex_dual_arm_description`；厂家网格由同目录下 `agx_arm_description` 和 `ranger_mini_v3` 包通过相对链接接入。`agilex_dual_arm/CATKIN_IGNORE` 保留，避免扫描无关厂家仿真包。新终端重新 source 工作空间后即可解析这些包。

| 文件或目录 | 职责 |
| --- | --- |
| `launch/demo.launch` | 启动 MoveIt、假控制器及 RViz |
| `config/` | AgileX Dual-Arm SRDF、运动学、关节限制、规划器及控制器配置 |
| `scene/` | 障碍物场景，`agilex_dual_arm.scene` 为原场景的同内容副本 |
| `python_agilex_dual_arm.py` | RViz 轨迹记录、命令行规划和可选执行 |
| `measurement_agilex_dual_arm_scene.py` | 固定场景和双臂请求，重复测量各规划算法 |
| `saved_trajectories/` | 每段轨迹直接保存到独立时间戳目录 |
| `data_from_measurement/` | 按时间戳保存算法测量数据及图表 |
| `test/` | 新入口的离线测试 |

详细说明见 [轨迹记录](README_trajectory.md) 和 [场景算法测量](README_measurement_scene.md)。

旧入口 `python_trajGen.py`、`python_trajGen_v1.py`、旧 `tests/`、工作流 YAML、根目录 `agilex_dual_arm.scene` 以及历史轨迹继续保留。旧版自动挂载、夹爪和 mstraj 流程见 [旧版说明](README_legacy.md) 及 [v1 说明](README_v1.md)。新入口与 G1/R1Pro 一样使用 MoveIt 定时轨迹的线性采样；不会默认启动旧版自动任务。
