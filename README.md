<h1 align="center">Honeybee Tree*</h1>
<p align="center"><strong>A Honeybee-Inspired Approach to High-DOF Robotic Manipulation in Confined Spaces</strong></p>

<p align="center">
  <a href="./README.md"><img src="figures/readme/language-en-current.svg" alt="English (current language)"></a>
  <a href="./README.zh-CN.md"><img src="figures/readme/language-zh.svg" alt="切换至简体中文"></a>
</p>

<p align="center">
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/"><img src="figures/readme/website.svg" alt="Project website"></a>
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/#benchmark"><img src="figures/readme/benchmarks.svg" alt="Interactive experiments"></a>
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/#video"><img src="figures/readme/video.svg" alt="Supplemental video"></a>
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/algorithms-review.pdf"><img src="figures/readme/algorithms.svg" alt="Pseudocode"></a>
  <br>
  <a href="#how-it-works"><img src="figures/readme/method.svg" alt="3 bee roles"></a>
  <a href="#planner-and-code"><img src="figures/readme/code.svg" alt="C++ / OMPL"></a>
  <a href="#simulation"><img src="figures/readme/simulation.svg" alt="12 simulation tasks"></a>
  <a href="#physical-robots"><img src="figures/readme/robots.svg" alt="3 robot platforms"></a>
</p>

<table align="center">
  <tr>
    <th align="center">Galaxea R1 Pro · 18D</th>
    <th align="center">Unitree G1 · 14D</th>
    <th align="center">AgileX Dual-Arm · 12D</th>
  </tr>
  <tr>
    <td align="center"><a href="https://robotzld-lab.github.io/HoneyBee_Tree/assets/hardware/r1pro-single.mp4"><img src="figures/readme/r1pro-demo.gif" width="280" alt="Galaxea R1 Pro: Cabinet transfer"></a></td>
    <td align="center"><a href="https://robotzld-lab.github.io/HoneyBee_Tree/assets/hardware/g1-single.mp4"><img src="figures/readme/g1-demo.gif" width="280" alt="Unitree G1: Display gap retrieval"></a></td>
    <td align="center"><a href="https://robotzld-lab.github.io/HoneyBee_Tree/assets/hardware/agilex_dual_arm-single.mp4"><img src="figures/readme/agilex_dual_arm-demo.gif" width="280" alt="AgileX Dual-Arm: Loading a partly open box"></a></td>
  </tr>
</table>

<p align="center">
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/#video">Watch the supplemental video →</a>
</p>

**Honeybee Tree (HBT\*)** is a C++ motion planner for high-DOF robots working in confined spaces. It gives two endpoint trees a short chance to connect, then alternates graph search with bee-inspired batch sampling. The sampler remembers where each sample came from and credits its region when forward search can actually use it, even if that happens several batches later.

[Try it in the browser](#try-it-in-the-browser) · [How it works](#how-it-works) · [Experiments](#experiments) · [Installation](#installation) · [Code map](#planner-and-code) · [Paper and citation](#paper-and-citation)

## Try it in the browser

1. Open the [2D mechanism walkthrough](https://robotzld-lab.github.io/HoneyBee_Tree/#method). Step through the first base-only batch, the formation of regions, and the next guided batch.
2. In the [benchmark explorer](https://robotzld-lab.github.io/HoneyBee_Tree/#benchmark), select **Dividing Walls → 32D** and drag the time slider. Compare how quickly the planners find a path and how their best path costs evolve.
3. Open the [real-robot comparisons](https://robotzld-lab.github.io/HoneyBee_Tree/#hardware) to switch between the three platforms and compare all four planners.

## How it works

<a href="figures/readme/workflow.png"><img src="figures/readme/workflow.png" width="920" alt="HBT planning loop from timed bidirectional connection through graph search, delayed credit and bee-guided sampling."></a>

1. **Attempt a timed connection.** When the endpoint trees meet, their verified path sets the initial cost bound. On timeout, HBT\* can reuse selected branches from both trees as a starting point for graph search.
2. **Search the graph.** Reverse search estimates cost to the goal using sparse checks. Forward search fully validates candidate motions. A blocked edge invalidates the corresponding reverse estimate and triggers repair.
3. **Plan a new batch.** The first batch uses base sampling. From the second batch onward, HBT\* can initialize regions from verified forward-reachable states and archived seeds. Each batch retains a base-sampling share. Once a feasible path exists, its cost restricts the sampling domain.

| Bee role | How it changes the batch |
|---|---|
| **Employed bee** | Runs equal-sized trials at the current and candidate centers. Once both sides have evaluated feedback, it can move the center to the stronger candidate if separation allows. |
| **Onlooker bee** | Assigns each remaining guided slot to an eligible region, weighted by its settled quality. Regions at the shared trial-and-recruitment cap leave the draw. |
| **Scout bee** | Replaces a stagnant region when an eligible archived seed is available. |

### Delayed credit in one example

A sample generated by **region A in batch 2** may still be out of reach when that batch ends. HBT\* keeps the sample pending. If forward search uses it after **batch 4** opens a connection, the sampler can credit its original region when the feedback is settled. A cheaper verified route to the same state can add reward without counting a second evaluation. The region's lifetime ID prevents a replacement region from inheriting that credit. [Read the sampler implementation](hbtstar/src/ABCSampler.cpp).

## Experiments

### Physical robots

Four planners ran **50 trials per platform**. The percentages below measure plans found within the given planning budget.

| Platform and task | Planning budget | AIT* | EIT* | FIT* | HBT* |
|---|---:|---:|---:|---:|---:|
| [AgileX Dual-Arm](experiments/robots/sim_agilex_dual_arm/README_measurement_scene.md) · Load a box under a 40° lid | 2 s | 36% | 58% | 72% | **90% (45/50)** |
| [Unitree G1](experiments/robots/sim_g1/README_measurement_scene.md) · Retrieve objects through a display gap | 2 s | 82% | 76% | 90% | **100% (50/50)** |
| [Galaxea R1 Pro](experiments/robots/sim_r1pro/README_measurement_scene.md) · Transfer objects between shelves | 3 s | 18% | 44% | 54% | **92% (46/50)** |

In the 18D cabinet transfer, HBT\* found **46/50** solutions versus **27/50** for FIT\*, a gain of **38 percentage points**. The platform links above point to the saved experimental scene notes. The [robot gallery](https://robotzld-lab.github.io/HoneyBee_Tree/#hardware) includes the execution clips and solution-cost distributions.

### Simulation

The benchmark covers **three obstacle geometries** in **4, 8, 16 and 32 dimensions**. Each of eight planners ran 100 trials per condition, for **9,600 runs**. Among the four planners compared in manuscript Table 5, HBT\* achieved the lowest median first-solution time in all 12 cases. In 32D Dividing Walls, the median fell from **261.1 ms** for FIT\* to **137.2 ms** for HBT\*.

<a href="figures/readme/simulation.png"><img src="figures/readme/simulation.png" width="920" alt="Simulation success rates and best solution costs over time for the 12 benchmark conditions."></a>

<details>
<summary>First-solution times for all 12 conditions (s)</summary>

| Environment | Dimensions | AIT* | EIT* | FIT* | HBT* | Time saved vs. FIT* |
|---|---:|---:|---:|---:|---:|---:|
| Wall Gap | 4 | 0.0339 | 0.0165 | 0.0160 | **0.0141** | 12.09% |
| Wall Gap | 8 | 0.0660 | 0.0207 | 0.0196 | **0.0173** | 11.80% |
| Wall Gap | 16 | 0.1291 | 0.0305 | 0.0362 | **0.0214** | 40.70% |
| Wall Gap | 32 | 0.0858 | 0.0355 | 0.0344 | **0.0278** | 19.29% |
| Dividing Walls | 4 | 0.3216 | 0.0702 | 0.0623 | **0.0485** | 22.16% |
| Dividing Walls | 8 | 0.4372 | 0.0928 | 0.0821 | **0.0604** | 26.40% |
| Dividing Walls | 16 | 0.6427 | 0.1772 | 0.1483 | **0.0903** | 39.09% |
| Dividing Walls | 32 | 0.9864 | 0.3075 | 0.2611 | **0.1372** | 47.45% |
| Random Rectangles | 4 | 0.4667 | 0.2013 | 0.1628 | **0.1454** | 10.67% |
| Random Rectangles | 8 | ∞ | 0.3695 | 0.3435 | **0.2662** | 22.52% |
| Random Rectangles | 16 | 1.5173 | 0.5654 | 0.5300 | **0.4547** | 14.21% |
| Random Rectangles | 32 | ∞ | 1.4419 | 1.4189 | **1.0064** | 29.07% |

Times are upper medians over 100 trials per planner and condition. Unsolved runs count as ∞. The percentages are based on unrounded timings.

</details>

[Interactive plots](https://robotzld-lab.github.io/HoneyBee_Tree/#benchmark) · [Plotted data](https://github.com/RobotzLd-lab/HoneyBee_Tree/blob/gh-pages/assets/benchmark/series.js)

## Installation

### Verify and export the planner

Use Python 3 from the repository root. The verifier checks the packaged sources, and the exporter recreates the layout for an existing OMPL/MoveIt workspace. Use a new output directory for each export.

```sh
git clone https://github.com/RobotzLd-lab/HoneyBee_Tree.git
cd HoneyBee_Tree
python3 tools/verify_package.py
python3 tools/export_source_tree.py --output ../hbt-overlay
```

### Build with OMPL

Use a C++17 toolchain, CMake and Boost.Test. The [build references](integration/build_reference/ompl/) target a locally extended OMPL 1.5.2 checkout. Merge the exported planner sources, test and [CMake registration](integration/build_reference/ompl/tests/CMakeLists.txt). When updating an older overlay, remove superseded planner and search files before rebuilding. Run from the complete OMPL checkout.

```sh
cmake -S . -B build -DOMPL_BUILD_TESTS=ON
cmake --build build --target test_hbtstar -j2
ctest --test-dir build -R hbtstar --output-on-failure
```

### Use HBT* in C++

This example takes an OMPL setup with a state validity checker, start and goal already configured. The trees get up to one second out of the three-second budget. The range is given as a fraction of the maximum extent of the state space.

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

### Use HBT* with MoveIt

Merge the [MoveIt registration](integration/moveit/ompl_interface/src/planning_context_manager.cpp) and exported robot packages into a ROS 1 workspace. Build the plugin against the same OMPL library used at runtime, and select planner ID `HBTstar`. The AgileX example requires `modular_agilex_dual_arm_description/urdf/modular_agilex_dual_arm.urdf` with the robot name specified in the [SRDF](configs/robots/sim_agilex_dual_arm/config/modular_agilex_dual_arm.srdf).

## Planner and code

| If you want to inspect… | Start here |
|---|---|
| The connection attempt, timeout reuse and graph search | [HBTstar.cpp](HBTstar.cpp) · [HBTstar.h](HBTstar.h) |
| Sample origin, delayed credit and the three bee roles | [ABCSampler.cpp](hbtstar/src/ABCSampler.cpp) · [ABCSampler.h](hbtstar/ABCSampler.h) |
| How points enter the graph and batch sizes change | [RandomGeometricGraph.cpp](hbtstar/src/RandomGeometricGraph.cpp) · [AdaptiveBatchSize.h](hbtstar/AdaptiveBatchSize.h) |
| Reproducing robot setups and tests | [Robot configurations](configs/robots/) · [Planner tests](tests/ompl/tests/geometric/informedtrees/hbtstar.cpp) · [Robot tests](tests/robots/) |
| Upstream license notices | [OMPL](licenses/ompl/LICENSE) · [MoveIt](licenses/moveit/LICENSE.txt) |

The [main branch](https://github.com/RobotzLd-lab/HoneyBee_Tree/tree/main) contains the source. To preview the [project website branch](https://github.com/RobotzLd-lab/HoneyBee_Tree/tree/gh-pages) locally, add a worktree and open [localhost:8000](http://127.0.0.1:8000/).

```sh
git worktree add --detach ../hbt-site origin/gh-pages
python3 -m http.server 8000 --bind 127.0.0.1 --directory ../hbt-site
```

## Paper and citation

**[A Honeybee-Inspired Approach to High-DOF Robotic Manipulation in Confined Spaces](https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/HBT.pdf)**

[Paper PDF](https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/HBT.pdf) · [Pseudocode PDF](https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/algorithms-review.pdf) · [Pseudocode source](manuscript/planner_algorithms.tex) · [Supplemental video](https://robotzld-lab.github.io/HoneyBee_Tree/#video)

```bibtex
@misc{hbt,
  title = {{HBT*}: A Honeybee-Inspired Approach to High-DOF Robotic Manipulation in Confined Spaces},
  url = {https://github.com/RobotzLd-lab/HoneyBee_Tree}
}
```
