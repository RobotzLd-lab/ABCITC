# G1 场景规划算法对比

`measurement_g1_scene.py` 默认恢复 `config/measurement_g1_scene.bag` 中捕获的完整 MoveIt 场景和 `both_arms` 请求。起止关节分别对应 `grasp` → `goal1`。四种算法为 ABCITC*、FIT*、EIT*、AIT*，每种默认独立测试 50 次，沿用捕获请求的 5 秒规划时间、10 次规划尝试。仅规划，不执行运动、不插入中间路点。

先加载工作空间并启动 G1 MoveIt：

```bash
source /opt/ros/noetic/setup.bash
source ~/ws_moveit/devel/setup.bash
roslaunch sim_g1 demo.launch
```

在另一个同样加载环境的终端运行：

```bash
rosrun sim_g1 measurement_g1_scene.py
# 或直接运行源文件，无需先重新构建 catkin：
python3 ~/ws_moveit/src/sim_g1/measurement_g1_scene.py
```

默认场景包含 `Box_1`～`Box_5`；`Cylinder_1` 附着于 `right_ring_1`，`Cylinder_2` 附着于 `left_ring_1`，两者 `touch_links` 均为空。快照保留世界物体、附着变换、碰撞允许矩阵及完整关节状态；可读数据见 `config/measurement_g1_scene.json`。所有算法共用同一份完整起点和目标请求。测试过程中如场景几何或附着关系发生变化，脚本会停止，避免混用实验条件。

可调整测试次数、时间或结果目录：

```bash
rosrun sim_g1 measurement_g1_scene.py --iterations 50 --planning-time 3 --attempts 1
```

结果默认保存到 `sim_g1/data_from_measurement/<时间戳>/`，包含场景和请求 `input.bag`、各算法轨迹 bag、成功率 CSV、原生代价 CSV、`trial_details.csv`、机器人配置和实验元数据。`--output DIRECTORY` 可以指定一个尚不存在的结果目录。

ABCITC 默认配置与 R1Pro 一致：使用独立的 `geometric::ABCITCstar` 类型，设置 `connection_scouts: 1`。可用以下参数分别测量关闭双向连接、关闭或开启首解优先的配置：

```bash
./g1_sim.sh --no-rviz --exit-after-measurement --abcitc-connection-scouts 0 --abcitc-success-first 0
./g1_sim.sh --no-rviz --exit-after-measurement --abcitc-connection-scouts 0 --abcitc-success-first 1
```

这两个参数仅覆盖本次 MoveIt 进程中 `both_arms` 的 ABCITCstar 配置。脚本在测量前读回校验，并将实际参数保存到 `metadata.json`。原生日志仍读取 `/tmp/result_cost_abcitc.csv`，输出文件使用 `ABCITC` / `abcitc` 前缀，CSV 列和图表格式保持不变。

绘图规则与 `measurement_r1pro_scene.py` 相同：相同算法顺序、配色、Times New Roman 字体、半小提琴与箱线图、散点 `s=33`、图幅大小和横坐标轴高度。输出 `solution_cost.pdf/svg` 与 `success_rate.pdf/svg`。代价默认采用原生 OMPL 日志每轮第一项，仅保留有限且大于 1 的值；`--cost-source returned` 改用成功返回轨迹相邻关节位置差绝对值之和。`--plot-only` 默认也使用原生口径。

仅重新绘图，不需要启动 MoveIt：

```bash
rosrun sim_g1 measurement_g1_scene.py --plot-only /path/to/result_directory
```

也可将脚本顶部 `RUN_BENCHMARK` 设为 `False`，并通过 `PLOT_DIRECTORY` 指定结果目录；未指定时选择最新结果。

`--capture-rviz --capture-only` 可重新采集 RViz 最近一次 Plan 的 `both_arms` 请求和当前场景。`--snapshot FILE` 自动恢复并复测指定快照；`--restore-snapshot` 保留兼容。显式传入 `--scene sim_g1/scene/zhuozi1.scene` 才使用旧的无附着物命名状态模式，该模式默认规划时间 3 秒、尝试次数 1。

离线检查：

```bash
/usr/bin/python3 -m unittest discover -s sim_g1/test -p test_measurement_g1_scene.py -v
```
