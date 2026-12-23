<h1 align="center">Honeybee Tree*</h1>
<p align="center"><strong>面向受限空间高自由度机器人操作的蜜蜂仿生方法</strong></p>

<p align="center">
  <a href="./README.md"><img src="figures/readme/language-en.svg" alt="Switch to English"></a>
  <a href="./README.zh-CN.md"><img src="figures/readme/language-zh-current.svg" alt="简体中文（当前语言）"></a>
</p>

<p align="center">
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh"><img src="figures/readme/website.svg" alt="Project website"></a>
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh#benchmark"><img src="figures/readme/benchmarks.svg" alt="Interactive experiments"></a>
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh#video"><img src="figures/readme/video.svg" alt="Supplemental video"></a>
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/algorithms-review.pdf"><img src="figures/readme/algorithms.svg" alt="Pseudocode"></a>
  <br>
  <a href="#工作原理"><img src="figures/readme/method.svg" alt="3 bee roles"></a>
  <a href="#规划器与代码"><img src="figures/readme/code.svg" alt="C++ / OMPL"></a>
  <a href="#仿真实验"><img src="figures/readme/simulation.svg" alt="12 simulation tasks"></a>
  <a href="#实机实验"><img src="figures/readme/robots.svg" alt="3 robot platforms"></a>
</p>

<table align="center">
  <tr>
    <th align="center">Galaxea R1 Pro · 18D</th>
    <th align="center">Unitree G1 · 14D</th>
    <th align="center">AgileX Dual-Arm · 12D</th>
  </tr>
  <tr>
    <td align="center"><a href="https://robotzld-lab.github.io/HoneyBee_Tree/assets/hardware/r1pro-single.mp4"><img src="figures/readme/r1pro-demo.gif" width="280" alt="Galaxea R1 Pro: 柜内跨层搬运"></a></td>
    <td align="center"><a href="https://robotzld-lab.github.io/HoneyBee_Tree/assets/hardware/g1-single.mp4"><img src="figures/readme/g1-demo.gif" width="280" alt="Unitree G1: 显示屏夹缝取物"></a></td>
    <td align="center"><a href="https://robotzld-lab.github.io/HoneyBee_Tree/assets/hardware/agilex_dual_arm-single.mp4"><img src="figures/readme/agilex_dual_arm-demo.gif" width="280" alt="AgileX Dual-Arm: 半开盖实验箱装载"></a></td>
  </tr>
</table>

<p align="center">
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh#video">观看完整补充视频 →</a>
</p>

**Honeybee Tree（HBT\*）** 是面向受限空间高自由度机器人的 C++ 运动规划器。它先尝试限时双向连接，再交替进行图搜索和蜂群引导的批次采样。采样器记录每个样本的来源。即使样本隔了几批才被前向搜索使用，贡献仍可归给最初生成它的区域。

[在线体验](#在线体验) · [工作原理](#工作原理) · [实验](#实验) · [安装](#安装) · [规划器与代码](#规划器与代码) · [论文与引用](#论文与引用)

## 在线体验

1. 打开[二维机制讲解](https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh#method)，依次查看第一批基础采样、区域形成和下一批引导采样。
2. 在[交互式基准测试](https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh#benchmark)中选择 **分隔墙 → 32D**，拖动时间滑块，比较各规划器找到首条可行路径的速度，以及最优路径代价随时间的变化。
3. 在[实机对比](https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh#hardware)中切换三个平台，查看四种规划器的同场对比。

## 工作原理

<a href="figures/readme/workflow.png"><img src="figures/readme/workflow.png" width="920" alt="HBT 规划循环，包括限时双向连接、图搜索、延迟评价与蜂群引导采样。"></a>

1. **尝试限时双向连接。** 两树连通时，用已验证路径的代价设定初始上界。超时时，可从两树挑选分支供图搜索复用。
2. **搜索当前图。** 反向搜索通过稀疏检查估计到目标的代价，前向搜索完整验证候选运动。前向发现受阻边时，更新受影响的反向估计并修复搜索。
3. **规划下一批样本。** 第一批只做基础采样。从第二批起，HBT\* 可使用已验证的前向可达状态和档案种子初始化区域。每一批都保留基础采样份额。已有可行路径时，用其代价限制采样域。

| 角色 | 如何影响采样 |
|---|---|
| **雇佣蜂** | 在当前中心和候选中心做等额试验。等两组反馈都结算后，若候选更优且满足区域间距要求，就可以迁移中心。 |
| **观察蜂** | 按已结算的区域质量，为每个剩余引导槽位抽选一个可用区域。试验与招募共用区域上限，达到上限的区域退出抽选。 |
| **侦察蜂** | 当区域停滞时，若档案中有合格种子，就用它替换停滞区域。 |

### 一个样本如何获得延迟奖励

**第 2 批由区域 A 生成的一个样本**，可能在批次结束时仍不可达。HBT\* 会保留待评价记录。如果**第 4 批**使前向搜索能够沿已验证的边使用这个样本，反馈结算时，该贡献仍可记给最初的区域 A。若后来找到通往同一状态的更低代价路径，还可追加奖励，评价次数只计一次。区域的生命周期标识确保替换后的区域不会继承旧奖励。[查看采样器实现](hbtstar/src/ABCSampler.cpp)。

## 实验

### 实机实验

四种规划器在每个平台上各运行 **50 次**。下表统计在给定规划时限内找到可行路径的比例。

| 平台与任务 | 规划时限 | AIT* | EIT* | FIT* | HBT* |
|---|---:|---:|---:|---:|---:|
| [AgileX Dual-Arm](experiments/robots/sim_agilex_dual_arm/README_measurement_scene.md) · 向箱盖开启 40° 的箱内装物 | 2 s | 36% | 58% | 72% | **90% (45/50)** |
| [Unitree G1](experiments/robots/sim_g1/README_measurement_scene.md) · 穿过显示器间隙取物 | 2 s | 82% | 76% | 90% | **100% (50/50)** |
| [Galaxea R1 Pro](experiments/robots/sim_r1pro/README_measurement_scene.md) · 柜内跨层搬运 | 3 s | 18% | 44% | 54% | **92% (46/50)** |

在 18D 柜内跨层搬运任务中，HBT\* 成功 **46/50** 次，FIT\* 成功 **27/50** 次，成功率提高 **38 个百分点**。表中平台链接指向保存的实验场景说明。[实机对比页面](https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh#hardware)提供执行视频和路径代价分布。

### 仿真实验

基准测试覆盖**三种障碍物布局**和 **4、8、16、32 四种维数**。八种规划器在每组条件下各运行 100 次，合计 **9,600 次**。在论文表 5 对比的四种规划器中，HBT\* 在全部 12 组条件下的首解时间中位数最短。在 32D 分隔墙场景中，FIT\* 的中位数为 **261.1 ms**，HBT\* 降至 **137.2 ms**。

<a href="figures/readme/simulation.png"><img src="figures/readme/simulation.png" width="920" alt="12 组仿真条件下随时间变化的规划成功率和最优路径代价。"></a>

<details>
<summary>查看全部 12 组条件的首解时间（秒）</summary>

| 环境 | 维数 | AIT* | EIT* | FIT* | HBT* | 相比 FIT* 的时间降幅 |
|---|---:|---:|---:|---:|---:|---:|
| 墙体缺口 | 4 | 0.0339 | 0.0165 | 0.0160 | **0.0141** | 12.09% |
| 墙体缺口 | 8 | 0.0660 | 0.0207 | 0.0196 | **0.0173** | 11.80% |
| 墙体缺口 | 16 | 0.1291 | 0.0305 | 0.0362 | **0.0214** | 40.70% |
| 墙体缺口 | 32 | 0.0858 | 0.0355 | 0.0344 | **0.0278** | 19.29% |
| 分隔墙 | 4 | 0.3216 | 0.0702 | 0.0623 | **0.0485** | 22.16% |
| 分隔墙 | 8 | 0.4372 | 0.0928 | 0.0821 | **0.0604** | 26.40% |
| 分隔墙 | 16 | 0.6427 | 0.1772 | 0.1483 | **0.0903** | 39.09% |
| 分隔墙 | 32 | 0.9864 | 0.3075 | 0.2611 | **0.1372** | 47.45% |
| 随机矩形 | 4 | 0.4667 | 0.2013 | 0.1628 | **0.1454** | 10.67% |
| 随机矩形 | 8 | ∞ | 0.3695 | 0.3435 | **0.2662** | 22.52% |
| 随机矩形 | 16 | 1.5173 | 0.5654 | 0.5300 | **0.4547** | 14.21% |
| 随机矩形 | 32 | ∞ | 1.4419 | 1.4189 | **1.0064** | 29.07% |

各项为对应规划器在该条件下 100 次运行的上中位数（排序后第 51 项）。未求解的试验记为 ∞。降幅用未四舍五入的数据计算。

</details>

[交互式结果](https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh#benchmark) · [绘图数据](https://github.com/RobotzLd-lab/HoneyBee_Tree/blob/gh-pages/assets/benchmark/series.js)

## 安装

### 校验并导出规划器

在仓库根目录使用 Python 3。校验脚本检查发布的源码，导出脚本为现有 OMPL/MoveIt 工作区还原目录结构。每次导出时请使用新的输出目录。

```sh
git clone https://github.com/RobotzLd-lab/HoneyBee_Tree.git
cd HoneyBee_Tree
python3 tools/verify_package.py
python3 tools/export_source_tree.py --output ../hbt-overlay
```

### 在 OMPL 中构建

使用 C++17 工具链、CMake 和 Boost.Test。[构建参考](integration/build_reference/ompl/)面向本地扩展的 OMPL 1.5.2。请合并导出的规划器源码、测试及 [CMake 注册配置](integration/build_reference/ompl/tests/CMakeLists.txt)。升级旧工作区时，先清理已被替代的规划器和搜索文件。以下命令在完整的 OMPL 源码树根目录运行。

```sh
cmake -S . -B build -DOMPL_BUILD_TESTS=ON
cmake --build build --target test_hbtstar -j2
ctest --test-dir build -R hbtstar --output-on-failure
```

### 在 C++ 中使用 HBT*

示例接收已配置状态有效性检查、起点和目标的 OMPL `SimpleSetup`。总规划时间为 3 秒，双向连接最多占 1 秒。连接步长按状态空间最大跨度的固定比例设置。

```cpp
#include <memory>
#include <ompl/geometric/SimpleSetup.h>
#include <ompl/geometric/planners/informedtrees/HBTstar.h>

ompl::base::PlannerStatus plan(ompl::geometric::SimpleSetup &setup)
{
    auto planner = std::make_shared<ompl::geometric::HBTstar>(
        setup.getSpaceInformation());
    planner->setConnectionScoutTime(1.0);
    planner->setConnectionScoutRange(0.10);
    setup.setPlanner(planner);
    return setup.solve(3.0);
}
```

### 在 MoveIt 中使用 HBT*

将 [MoveIt 注册代码](integration/moveit/ompl_interface/src/planning_context_manager.cpp)和导出的机器人包合并到 ROS 1 工作区。用运行时加载的同一 OMPL 库构建插件，并选择规划器 ID `HBTstar`。AgileX 示例需要 `modular_agilex_dual_arm_description/urdf/modular_agilex_dual_arm.urdf`，URDF 中的机器人名须与 [SRDF](configs/robots/sim_agilex_dual_arm/config/modular_agilex_dual_arm.srdf) 一致。

## 规划器与代码

| 想查看的内容 | 代码入口 |
|---|---|
| 双向连接、超时分支复用和图搜索 | [HBTstar.cpp](HBTstar.cpp) · [HBTstar.h](HBTstar.h) |
| 样本来源、延迟评价和三种蜂的分工 | [ABCSampler.cpp](hbtstar/src/ABCSampler.cpp) · [ABCSampler.h](hbtstar/ABCSampler.h) |
| 样本如何入图、批大小如何调整 | [RandomGeometricGraph.cpp](hbtstar/src/RandomGeometricGraph.cpp) · [AdaptiveBatchSize.h](hbtstar/AdaptiveBatchSize.h) |
| 复现实机配置与测试 | [实机配置](configs/robots/) · [规划器测试](tests/ompl/tests/geometric/informedtrees/hbtstar.cpp) · [实机测试](tests/robots/) |
| 上游许可证 | [OMPL](licenses/ompl/LICENSE) · [MoveIt](licenses/moveit/LICENSE.txt) |

[main 分支](https://github.com/RobotzLd-lab/HoneyBee_Tree/tree/main)保存源码。若要本地预览[项目网站分支](https://github.com/RobotzLd-lab/HoneyBee_Tree/tree/gh-pages)，请添加工作树后打开 [localhost:8000](http://127.0.0.1:8000/)。

```sh
git worktree add --detach ../hbt-site origin/gh-pages
python3 -m http.server 8000 --bind 127.0.0.1 --directory ../hbt-site
```

## 论文与引用

**[A Honeybee-Inspired Approach to High-DOF Robotic Manipulation in Confined Spaces](https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/HBT.pdf)**

[论文 PDF](https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/HBT.pdf) · [伪代码 PDF](https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/algorithms-review.pdf) · [伪代码源文件](manuscript/planner_algorithms.tex) · [补充视频](https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh#video)

```bibtex
@misc{hbt,
  title = {{HBT*}: A Honeybee-Inspired Approach to High-DOF Robotic Manipulation in Confined Spaces},
  url = {https://github.com/RobotzLd-lab/HoneyBee_Tree}
}
```
