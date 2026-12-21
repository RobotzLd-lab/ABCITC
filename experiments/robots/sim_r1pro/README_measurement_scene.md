# R1Pro 当前 RViz 场景的规划器对比

运行文件：`measurement_r1pro_scene.py`。

当前 `./r1pro_sim.sh` 默认比较四种算法：ABCITC*、FIT*、EIT*、AIT*。
从 `~/ws_moveit/src` 或 `~/ws_moveit/src/sim_r1pro` 都可运行同名入口：

```bash
./r1pro_sim.sh --iterations 50 --planning-time 5 --attempts 50
```

启动器先增量构建本地 OMPL 及 ABI 匹配的 MoveIt 插件，并为此次仿真加载它们。
`ABCITCstar` 是独立的 MoveIt 配置 ID，实际类型是 `geometric::ABCITCstar`；
连接侦察的时间预算为 1 秒，步长比例为 0.10。

新实验及 `--plot-only` 默认绘制原生 OMPL 日志每轮第一项 cost，仅保留有限且大于 1 的值。
`solution_cost.pdf/svg` 为 cost 图，`success_rate.pdf/svg` 为成功率图。
运行时加 `--cost-source returned` 可绘制成功返回轨迹的 L1 代价。
`--plot-only` 不构建或启动 ROS/RViz；默认使用原生口径，即使旧 metadata 记录为 returned。

无界面检查并在测量后自动关闭仿真：

```bash
./r1pro_sim.sh --no-rviz --exit-after-measurement --iterations 2 --planning-time 1 --attempts 1
```

默认仍打开 RViz，并在测量结束后保留，按 Ctrl+C 关闭。


一键启动（从工作空间的 `src` 目录运行）：

```bash
cd ~/ws_moveit/src
./r1pro_sim.sh
# 快速检查：四种规划器各运行一次
./r1pro_sim.sh --iterations 1 --planning-time 1 --attempts 1
```

脚本自动 source ROS 和工作空间，在独立的 `http://localhost:11321` 启动
MoveIt 与 RViz，读取 BAG 中的固定坐标变换并换算基座位置（当前为 -0.15 m），
恢复完整场景后运行测量。默认每个规划器 50 次，输出位置与下面相同。
测量结束后保留 RViz，按 Ctrl+C 关闭本脚本启动的仿真。
端口被占用时可用 `R1PRO_PORT=11322 ./r1pro_sim.sh`。
脚本不连接另一个终端默认 11311 端口上的场景。

将 `measurement_r1pro_scene.py` 中 `RUN_BENCHMARK = False` 后，仍然运行
`./r1pro_sim.sh` 即可：脚本会跳过 ROS master、MoveIt 和 RViz，直接读取
`PLOT_DIRECTORY`（为 `None` 时读取最新结果目录），在该目录重新保存
`solution_cost.pdf/png` 和 `success_rate.pdf/png`，随后退出。
也可用 `./r1pro_sim.sh --plot-only /完整路径/结果目录` 显式指定数据。
中断的实验也可绘图：成功率以已记录的测试次数为分母，图中标注 `n`；
尚未运行的规划器显示 `No trials`，不会计作成功率为零。

`Current scene differs from the saved scene` 表示当前 MoveIt 的碰撞场景
与 BAG 不同，并不表示 RViz 没有打开。仅打开 RViz 不会加载保存的障碍物
和附着物。此外原来的逐字节比较会把场景回读时约 1e-16 的浮点舍入误差
当成变化，现已按小数点后 12 位归一化后比较。
要测试新编辑的场景，在 RViz 点击 Plan 后使用 `--capture-rviz`；
要复现保存的条件，使用上面的一键脚本。
Python 新增 `--restore-snapshot` 可显式替换所连接 MoveIt 的当前场景，
但调用者仍需保证机器人模型和 TF 与快照匹配；普通运行仍保留一致性检查。

参照 `sim_darko/measurement_darko_scene.py` 的有效测试流程：逐个规划器运行
50 次独立规划，记录每轮成功/失败，计算成功率，按迭代保存 cost，最后生成
`solution_cost.pdf` 和 `success_rate.pdf`。规划器顺序为：

```python
Test_planner = ["ABCITCstar", "FITstar", "EITstar", "AITstar"]
iter_num = 50
```

与 Darko 第 682 行 `if True` 对应的开关在脚本顶部：

```python
RUN_BENCHMARK = True
PLOT_DIRECTORY = None
```

`True` 运行测试并保存图；`False` 跳过测试，只读取已有结果绘图，且不连接
ROS 服务。`PLOT_DIRECTORY` 可填写结果目录的字符串路径；设为 `None` 时，
使用默认输出位置下按时间戳目录名排序的最新结果。也可直接用 `--plot-only`
指定目录，无需改代码。需要弹出图窗时加 `--show`，默认只保存 PDF 和 PNG。
Python 的布尔值拼写是 `False`。

原 Darko 的 `if True` 控制加载场景和运行实验，本身不启动 RViz；RViz 与
MoveIt 应先用 launch 启动，R1Pro 同样如此。

输入来自当前 RViz 的实际单段 MotionPlanRequest 和 `/get_planning_scene`，
不是 `carry_cylinders.py` 的分段路线，也不是之前图片中的旧 grasp/goal1 数值。
已保存的默认输入是 `config/measurement_r1pro_scene.bag`。

本次捕获的条件：

- 规划组 `both_arms_torso`，共 18 个关节；起点和目标容差沿用 RViz 请求。
- 单次规划时间 5 秒，planning attempts 为 10，速度和加速度比例均为 0.1。
- 场景包含 Box_1 到 Box_9。
- Cylinder_1、Cylinder_2 均高 0.1 m、半径 0.04 m，分别附着在
  `left_gripper_finger_link2` 和 `right_gripper_finger_link2`，touch_links 为空。
- 捕获时四个规划器的 `longest_valid_segment_fraction` 均为 0.005。

脚本使用完整的 start_state 冻结起点，所以即使 RViz 已执行到终点，各轮仍
从相同的虚拟起点规划。原 Darko 脚本的初始化运动在这里不需要执行。
测试阶段与原脚本的 `check_traj()` 一样只规划，不执行；不重置场景、不清除
octomap、不重新附着物体，也不改运行中的规划器参数。

保持 MoveIt 和当前场景运行，然后：

```bash
source /opt/ros/noetic/setup.bash
source ~/ws_moveit/devel/setup.bash
rosrun sim_r1pro measurement_r1pro_scene.py
```

在 RViz 调整了起点、终点或场景时，先点击一次 **Plan**，再捕获新的实际请求：

```bash
# 捕获并按新条件测试
rosrun sim_r1pro measurement_r1pro_scene.py --capture-rviz

# 只捕获，不运行测试
rosrun sim_r1pro measurement_r1pro_scene.py --capture-only
```

输入话题保存的是最近一次提交给 MoveIt 的请求，不是尚未点击 Plan 的界面
编辑值。测试期间不要同时在 RViz 中 Plan 或编辑场景；脚本会检测世界几何、
附着物体及允许碰撞矩阵的变化，并停止混合条件的测试。

参数示例：

```bash
# 四种规划器各测试一次，检查流程
rosrun sim_r1pro measurement_r1pro_scene.py --iterations 1

# 保留原 Darko 脚本的 1 秒、50 次 planning attempts
rosrun sim_r1pro measurement_r1pro_scene.py --planning-time 1 --attempts 50

# 只重新绘制已有数据
rosrun sim_r1pro measurement_r1pro_scene.py --plot-only /完整路径/结果目录
```

默认输出到 `sim_r1pro/data_from_measurement/<时间戳>/`，避免覆盖历史结果。
`--output` 可以指定一个尚不存在的结果目录。

输出包括：

- `ABCITC/FIT/EIT/AIT_test_result_planningscene.csv`：保持原脚本的
  `#Iteration,Success or Failure` 格式，末两行是迭代次数和成功率。
- `result_cost_abcitc/fit/eit/ait.csv`：每轮一行。四种均读取本地 OMPL
  写入 `/tmp/result_cost_*.csv` 的新增内容，不截断已有临时日志。
  AITstar 使用 `/tmp/result_cost_ait.csv`。
- `solution_cost.pdf`：默认使用原生 OMPL 日志每轮第一项 cost，过滤非有限值及 cost <= 1；
  `--cost-source returned` 可改用成功返回轨迹的 L1 cost；
  没有有效 cost 时会显示无数据，不会因全失败而崩溃。
- `trial_details.csv`：规划错误码、服务返回 planning time、实际墙钟耗时、
  四种规划器统一计算的返回轨迹 L1 cost，以及轨迹执行时长。
  失败响应中的 planning time 可能为 0，应结合 WallTime 判断实际耗时。
- `success_rate.pdf`：四种规划器成功率。
- `solution_cost.png`、`success_rate.png`：对应的 300 dpi 图片。
- `input.bag`、`metadata.json`、机器人及规划配置 JSON、各规划器响应 BAG：
  记录输入、附着关系、实际参数和每轮返回结果。

原生 OMPL cost 是简化前求解器记录的代价，返回轨迹 cost 是 MoveIt 后处理
后的代价。主图默认取 `result_cost_*.csv` 每行首值；使用 `--cost-source returned` 时才取 `trial_details.csv` 中的
`ReturnedTrajectoryCostL1`；不要把这两种代价视作同一阶段的结果。

历史版本第四个规划器为 RRTConnect，其旧结果仍可用 `--plot-only` 绘制。
旧版实时验证不能作为 AITstar 的结果；更换后的规划器需要重新运行实验。

逻辑核对：50 次独立规划、每轮成功/失败、每个规划器单独计数、成功率、
原生 cost 每行首值且过滤 `<= 1` 的可选绘图、散点/箱线图与成功率柱状图均保留。不同之处
是 R1Pro 用完整 RViz 请求快照替代 Darko 写死的 Panda 七关节起终点和
pan_base/pan_gripper 附着操作；规划时间默认 3 秒，可显式传入 `--planning-time 5`，
attempts 默认沿用快照，可显式传入 `--attempts 50`。初始化不执行机器人运动。

新增检查覆盖加载的快照及实时捕获请求，拒绝未冻结起点和非 OMPL pipeline；
查询每个规划器的实际 `type`，避免缺少配置时误用默认规划器；每次规划前后
核对场景。缩短的代码主要移除了未调用的回调、平滑、场景读写辅助函数、
备用场景数值和大量注释，并将重复的 CSV/绘图代码合并为循环。

