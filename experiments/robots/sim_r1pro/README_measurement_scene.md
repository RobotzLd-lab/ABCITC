# R1 Pro 柜格取放场景

在已集成 ABCITC* 的 ROS 1 / MoveIt 工作空间中，从导出目录启动一次无界面规划测试。

```sh
bash r1pro_sim.sh --no-rviz --exit-after-measurement --iterations 1 --planning-time 3
```

脚本恢复场景快照，检查规划请求和已加载的规划器类型。规划组为 `both_arms_torso`，规划器 ID 为 `ABCITCstar`。
论文中的规划时限为 3 秒，连接阶段包含在这 3 秒内。重复试验时可设置 `--iterations 50`，并核对快照的规划尝试次数。
结果目录中的 `metadata.json` 保存运行设置，`trial_details.csv` 保存逐次结果。成功率指时限内找到可行路径的比例。
