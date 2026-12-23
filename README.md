<h1 align="center">Honeybee Tree*</h1>
<p align="center"><strong>A Honeybee-Inspired Approach to High-DOF Robotic Manipulation in Confined Spaces</strong></p>

<p align="center">
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/"><img src="figures/readme/website.svg" alt="Project website"></a>
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/#benchmark"><img src="figures/readme/benchmarks.svg" alt="Interactive experiments"></a>
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/#hardware"><img src="figures/readme/video.svg" alt="Robot videos"></a>
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/algorithms-review.pdf"><img src="figures/readme/algorithms.svg" alt="Pseudocode"></a>
  <br>
  <a href="#how-it-works"><img src="figures/readme/method.svg" alt="3 bee roles"></a>
  <a href="#planner-and-code"><img src="figures/readme/code.svg" alt="C++ / OMPL"></a>
  <a href="#simulation"><img src="figures/readme/simulation.svg" alt="12 simulation tasks"></a>
  <a href="#physical-robots"><img src="figures/readme/robots.svg" alt="3 robot platforms"></a>
</p>

<p align="center">
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/#method"><img src="figures/readme/batch-cycle.gif" width="920" alt="HBT connects two trees, tracks where samples came from and assigns the next batch to promising regions."></a>
  <br>
  <em>One planning cycle, illustrated. <a href="https://robotzld-lab.github.io/HoneyBee_Tree/#method">Watch the full walkthrough</a> · <a href="https://robotzld-lab.github.io/HoneyBee_Tree/?lang=zh#method">中文讲解</a></em>
</p>

A sample lands in a narrow doorway. The search tree stops just short of it. Two batches later, a new edge connects the tree to that sample and opens a route into the next room. **Which region should get the credit?**

Honeybee Tree (HBT\*) remembers where each sample came from. A sample that the forward search has yet to use stays pending. When a later batch makes it reachable, the region that produced it can earn credit and attract more samples. At the start of each query, the planner also gives two trees a limited time to connect from opposite ends of the problem.

[Installation](#dependencies-and-installation) · [Simple usage](#simple-usage) · [Method](#how-it-works) · [Experiments](#experiments) · [Planner and code](#planner-and-code) · [FAQ](#faq) · [Manuscript](#manuscript) · [Citation](#citation)

## Dependencies and installation

### Get the project

```sh
git clone https://github.com/RobotzLd-lab/HoneyBee_Tree.git
cd HoneyBee_Tree
python3 tools/verify_package.py
python3 tools/export_source_tree.py --output ../hbt-overlay
```

Python 3 is enough for these commands. The first checks the [source inventory](manifest.json) and planner headers. The second restores the directory layout for integration into an existing workspace. Choose a new output directory each time.

### Build the planner in OMPL

The **source overlay** includes the HBT* search, sampling and batch adaptation code. The planner and its search now share `HBTstar.h` and `HBTstar.cpp`. When updating an existing overlay, remove obsolete planner and search files and the old helper directory from the OMPL checkout before rebuilding to avoid duplicate definitions. The [build references](integration/build_reference/ompl/) target a locally extended OMPL 1.5.2 workspace. Use a C++17 toolchain, CMake and Boost.Test.

1. Merge the exported `ompl/src/ompl/geometric/planners/informedtrees/` directory into your matching checkout. The adaptive batch-size policy is bundled in the HBT* headers.
2. Merge the exported planner test and its [CMake registration](integration/build_reference/ompl/tests/CMakeLists.txt). Review local build settings before applying the reference files.
3. From the root of the complete OMPL checkout, run the focused test suite.

```sh
cmake -S . -B build -DOMPL_BUILD_TESTS=ON
cmake --build build --target test_hbtstar -j2
ctest --test-dir build -R hbtstar --output-on-failure
```

### Set up the robot examples

Use ROS 1 and MoveIt with the corresponding robot description packages. This workspace registers HBT* exclusively. Merge the [MoveIt registration](integration/moveit/ompl_interface/src/planning_context_manager.cpp) and exported robot packages, then rebuild the plugin against the same OMPL library loaded at runtime. Select `HBTstar` as the planner ID. Rebuild OMPL and MoveIt together when upgrading an older checkout so the planner class, registration, and YAML configuration use the same name.

For AgileX Dual-Arm, the external package `modular_agilex_dual_arm_description` must supply `urdf/modular_agilex_dual_arm.urdf`. Its robot name must match `modular_agilex_dual_arm` in the [SRDF](configs/robots/sim_agilex_dual_arm/config/modular_agilex_dual_arm.srdf).

## Simple usage

### Explore a query in the browser

Open the [method animation](https://robotzld-lab.github.io/HoneyBee_Tree/#method) to follow a sample across batches. In the [benchmark explorer](https://robotzld-lab.github.io/HoneyBee_Tree/#benchmark), select **Dividing Walls** and **32D**. Move the time slider to see how many of the 100 HBT* queries have a feasible path.

The [main branch](https://github.com/RobotzLd-lab/HoneyBee_Tree/tree/main) contains the source. The [gh-pages branch](https://github.com/RobotzLd-lab/HoneyBee_Tree/tree/gh-pages) hosts the bilingual website. To preview the website locally, run the following from your clone and open [localhost:8000](http://127.0.0.1:8000/).

```sh
git worktree add --detach ../hbt-site origin/gh-pages
python3 -m http.server 8000 --bind 127.0.0.1 --directory ../hbt-site
```

### Use HBT\* in C++

The following function takes an OMPL `SimpleSetup` with a state validity checker, start and goal already configured. It gives the connection attempt up to one second of a three-second query.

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

If the trees meet early, the remaining time goes to graph search. The range is a fraction of the maximum extent of the state space. The example uses the robot experiments’ range setting.

## How it works

### From two trees to one search graph

<p align="center">
  <a href="figures/readme/workflow.png"><img src="figures/readme/workflow.png" width="920" alt="The initial connection, graph search, delayed credit and bee-colony sampler form one planning loop."></a>
</p>

The start and goal trees grow toward each other. If they meet, the planner imports the verified path and uses its length to restrict where it samples next. If time runs out, it can retain selected branches from both trees. A branch attached only to the goal still needs a verified route from the start.

The reverse search checks candidate motions sparsely to estimate how promising they are. The forward search validates them fully. When a full check invalidates a reverse-tree edge, the planner repairs the reverse search with denser checks.

### When does a sample earn credit?

| Search event | What the sampler records |
|---|---|
| Batch *k* generates a sample in region A | Its origin, birth batch and the current lifetime of A |
| The batch ends before the forward search uses it | The sample stays pending and the evaluation count stays unchanged |
| A later forward search reaches it through verified edges | Region A can earn credit for reaching new space |
| A cheaper verified route reaches the same state | A can earn additional credit without a second evaluation count |
| A pending sample is pruned | The sampler discards the record without scoring it |

A replacement region receives a new lifetime identifier. This keeps a delayed reward tied to the region that generated the sample.

### How the colony allocates the next batch

| Role | Decision |
|---|---|
| **Employed bees** | Compare the current region center with a candidate using equal numbers of evaluated trials. |
| **Onlookers** | Allocate more samples to regions with stronger evidence of useful contributions. |
| **Scouts** | Replace stagnant regions and give the search new locations to explore. |

The first batch uses base samples throughout. Later batches retain a share of base sampling so the search can still discover routes outside the active regions.

<p align="center">
  <a href="figures/readme/four-rooms.png"><img src="figures/readme/four-rooms.png" width="920" alt="Four successive snapshots of the same Four Rooms query, with search trees above and onlooker sampling density below."></a>
</p>

**Four Rooms, left to right.** The purple line traces the best feasible path so far. The heat maps show where onlookers placed samples during each stage. The first concentration follows the upper rooms. A second concentration appears near the lower-left turn as the route changes.

## Experiments

### Simulation

<p align="center">
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/#benchmark"><img src="figures/readme/scenes.png" width="890" alt="Wall Gap has one opening, Dividing Walls has two successive barriers, and Random Rectangles has scattered obstacles."></a>
</p>

**How long does it take to find a first feasible path?** Across three environments and four dimensions, HBT\* achieved the shortest median time in all 12 cases among the four planners in Table 5. The reduction relative to FIT\* ranged from **10.67% to 47.45%**.

The largest difference occurred in **32D Dividing Walls**. HBT\* found its first path in a median of **137.2 ms**, compared with **261.1 ms** for FIT\*. In **32D Random Rectangles**, the corresponding times were **1.0064 s** and **1.4189 s**.

<details>
<summary><strong>First-solution times for all 12 cases</strong> · seconds, lower is better</summary>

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

Each entry is the upper median of 100 runs per planner and case. Runs without a solution at the deadline count as ∞. The percentages use the unrounded times reported in the manuscript.

</details>

<p align="center">
  <a href="figures/readme/simulation.png"><img src="figures/readme/simulation.png" width="920" alt="Figure 4. Planning success and path cost over time in 4, 8, 16 and 32 dimensions."></a>
  <br><em>Figure 4. Planning success and path cost over time in 4, 8, 16 and 32 dimensions.</em>
</p>

<p align="center">
  <a href="figures/readme/medians.png"><img src="figures/readme/medians.png" width="920" alt="Table 5. Upper medians over 100 runs per planner and condition."></a>
  <br><em>Table 5. Upper medians over 100 runs per planner and condition.</em>
</p>

[Explore the interactive results for all eight planners](https://robotzld-lab.github.io/HoneyBee_Tree/#benchmark) · [View the plotted data](https://github.com/RobotzLd-lab/HoneyBee_Tree/blob/gh-pages/assets/benchmark/series.js)

### Physical robots

<p align="center">
  <a href="https://robotzld-lab.github.io/HoneyBee_Tree/#hardware"><img src="figures/readme/sequences.png" width="900" alt="AgileX Dual-Arm loads a partially open box, Unitree G1 reaches between displays, and Galaxea R1 Pro transfers objects between shelves."></a>
</p>

**How often did the planner find a path before the deadline?** Each planner attempted each task 50 times. The sequences above illustrate individual executions. The five-second captions refer to those sequences. The percentages below measure planning success under the time limits in the table.

| Platform and task | Limit | AIT* | EIT* | FIT* | HBT* |
|---|---:|---:|---:|---:|---:|
| [AgileX Dual-Arm](experiments/robots/sim_agilex_dual_arm/README_measurement_scene.md) · Load a box under a 40° lid | 2 s | 36% | 58% | 72% | **90% (45/50)** |
| [Unitree G1](experiments/robots/sim_g1/README_measurement_scene.md) · Retrieve objects through a display gap | 2 s | 82% | 76% | 90% | **100% (50/50)** |
| [Galaxea R1 Pro](experiments/robots/sim_r1pro/README_measurement_scene.md) · Transfer objects between shelves | 3 s | 18% | 44% | 54% | **92% (46/50)** |

The largest gain came on the R1 Pro. Both arms had to clear the shelf partitions while withdrawing the objects and again while placing them above. HBT\* found 19 more paths in 50 trials than FIT\*, a **38 percentage point** increase.

<details open>
<summary>Complete robot experiment figure</summary>

<p align="center">
  <a href="figures/readme/robots.png"><img src="figures/readme/robots.png" width="920" alt="Figure 5. Robot motion sequences, recorded solution costs and planning success rates."></a>
  <br><em>Figure 5. Robot motion sequences, recorded solution costs and planning success rates.</em>
</p>

</details>

[Watch the three robot demonstrations](https://robotzld-lab.github.io/HoneyBee_Tree/#hardware) · [Open the saved planning scenes](configs/robots/)

## Planner and code

### Robot experiment settings

The robot experiments allocated one second to connection within each task’s total time. They used a configured batch size of 199, a connection range fraction of 0.10 and one initial sparse collision check. See the [AgileX Dual-Arm](configs/robots/sim_agilex_dual_arm/config/ompl_planning.yaml), [G1](configs/robots/sim_g1/config/ompl_planning.yaml) and [R1 Pro](configs/robots/sim_r1pro/config/ompl_planning.yaml) configurations.

### Repository guide

| Start here | What to look for |
|---|---|
| [HBTstar.h](HBTstar.h) | Planner interface and internal search declarations |
| [HBTstar.cpp](HBTstar.cpp) | Bidirectional connection, branch reuse, and forward and reverse graph search |
| [ABCSampler.h](hbtstar/ABCSampler.h) · [ABCSampler.cpp](hbtstar/src/ABCSampler.cpp) | Sample origins, pending evaluations and regional credit |
| [RandomGeometricGraph.cpp](hbtstar/src/RandomGeometricGraph.cpp) | Admission of new samples and graph neighborhoods |
| [AdaptiveBatchSize.h](hbtstar/AdaptiveBatchSize.h) · [integration](integration/) | Batch-size policy, build references and MoveIt registration |
| [Planner tests](tests/ompl/tests/geometric/informedtrees/hbtstar.cpp) · [robot tests](tests/robots/) | Query resets, blocked connections and saved scenes |
| [OMPL](licenses/ompl/LICENSE) · [MoveIt](licenses/moveit/LICENSE.txt) | Upstream license notices |

## FAQ

**Why wait for a later batch to score a sample?**

A sample can be valid yet have no reachable neighbor. Scoring it immediately would penalize the region before the forward search had a chance to use it.

**What happens when the two trees fail to meet?**

Graph search continues. By default, it can reuse up to 64 nonroot states from each tree. Those branches predate the bee regions and earn no regional credit.

**Can I reproduce the robot trials by running a launcher with its defaults?**

Check the saved request and launcher settings first. Planning time and attempt counts can vary by snapshot. Use the task-specific limits above and record the effective MoveIt parameters for each run.

## Manuscript

*A Honeybee-Inspired Approach to High-DOF Robotic Manipulation in Confined Spaces.*

See the [interactive method walkthrough](https://robotzld-lab.github.io/HoneyBee_Tree/#method) and the [supplemental video](https://robotzld-lab.github.io/HoneyBee_Tree/#video).

[Paper PDF](https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/HBT.pdf) · [Algorithm sheets (PDF)](https://robotzld-lab.github.io/HoneyBee_Tree/manuscript/algorithms-review.pdf) · [Pseudocode (LaTeX)](manuscript/planner_algorithms.tex) · [Project website](https://robotzld-lab.github.io/HoneyBee_Tree/)

## Citation

To cite the software, use the repository entry below.

```bibtex
@misc{hbt,
  title = {{HBT*}: A Honeybee-Inspired Approach to High-DOF Robotic Manipulation in Confined Spaces},
  url = {https://github.com/RobotzLd-lab/HoneyBee_Tree}
}
```
