<h1 align="center">ABCITC*</h1>
<p align="center"><strong>Artificial Bee Colony Sampling with Bidirectional Connection for Robot Motion Planning</strong></p>
<p align="center">
  <a href="https://robotzld-lab.github.io/ABCITC/"><img src="https://img.shields.io/badge/Project-Website-244d42" alt="Project website"></a>
  <a href="https://robotzld-lab.github.io/ABCITC/#benchmark"><img src="https://img.shields.io/badge/Benchmarks-12_conditions-875b15" alt="12 benchmark conditions"></a>
  <a href="https://robotzld-lab.github.io/ABCITC/#hardware"><img src="https://img.shields.io/badge/Robots-3_platforms-244d42" alt="3 robot platforms"></a>
  <a href="https://robotzld-lab.github.io/ABCITC/?lang=zh"><img src="https://img.shields.io/badge/项目主页-中文-875b15" alt="中文项目主页"></a>
</p>

<p align="center"><a href="https://robotzld-lab.github.io/ABCITC/#method"><img src="assets/film/poster-en.webp" width="900" alt="Watch the ABCITC sampling and connection walkthrough"></a></p>

A sample near a narrow opening can sit unused until a later batch connects it to the search tree. Should that first batch count as a failure? **ABCITC\*** tracks where samples came from and waits for search evidence before updating the regions that generated them. A bidirectional connection phase gives the planner an early opportunity to find a feasible path.

[Installation](#installation) · [Simple usage](#simple-usage) · [How it works](#how-it-works) · [Experiments](#experiments) · [Code](#code) · [FAQ](#faq) · [Citation](#citation)

## Installation

This repository supplies a source overlay for a matching OMPL workspace. The included build references target OMPL 1.5.2 with local extensions. Use Python 3 for export, CMake and a C++17 toolchain for the planner, and Boost.Test for the planner tests. The robot examples also require ROS 1, MoveIt, the matching robot descriptions and a configured workspace.

```sh
git clone https://github.com/RobotzLd-lab/ABCITC.git
cd ABCITC
python3 tools/verify_package.py
python3 tools/export_source_tree.py --output ../abcitc-overlay
```

Export checks the files against [the manifest](manifest.json) and creates a new directory. It refuses to overwrite an existing one.

1. Merge the exported `ompl/src/ompl/geometric/planners/informedtrees/` files into the matching OMPL source tree, including the FIT* components. Compare the supplied CMake files with the workspace before merging them.
2. Merge the exported OMPL test and its CMake entry. In the complete OMPL checkout, configure and run the focused test.

```sh
cmake -S . -B build -DOMPL_BUILD_TESTS=ON
cmake --build build --target test_abcitcstar -j2
ctest --test-dir build -R abcitcstar --output-on-failure
```

3. For MoveIt, merge the [planner registration](integration/moveit/ompl_interface/src/planning_context_manager.cpp) and the exported robot packages. Rebuild the OMPL plugin against the same library used at runtime. Select `ABCITCstar` as the planner ID.

For AgileX Dual-Arm, the external robot description package must be available as `modular_agilex_dual_arm_description`, with `urdf/modular_agilex_dual_arm.urdf` and the robot name `modular_agilex_dual_arm` matching the supplied SRDF. The package is not bundled.

## Simple usage

With an OMPL geometric `SimpleSetup` configured with a validity checker, start and goal, install the planner before solving.

```cpp
#include <ompl/geometric/SimpleSetup.h>
#include <ompl/geometric/planners/informedtrees/ABCITCstar.h>

ompl::base::PlannerStatus plan(ompl::geometric::SimpleSetup &setup)
{
    auto planner = std::make_shared<ompl::geometric::ABCITCstar>(
        setup.getSpaceInformation());
    planner->setConnectionScoutTime(1.0);
    planner->setConnectionScoutRange(0.03);
    setup.setPlanner(planner);
    return setup.solve(3.0);
}
```

The connection budget is part of the total planning time. Robot presets can override the C++ defaults.

## How it works

1. **Connect.** Grow trees from the start and goal. A complete, validated connection supplies an incumbent. If the attempt times out, the search can reuse a bounded number of states from the two branches.
2. **Search.** The forward search validates motions. A reverse search guides the order in which the planner examines candidate edges.
3. **Allocate the next batch.** The sampler records sample origins and credits regions as evidence arrives. Employed bees compare candidate centers, onlookers allocate samples to productive regions, and scouts replace stagnant regions.

[Watch the method](https://robotzld-lab.github.io/ABCITC/#method) · [Read the pseudocode](manuscript/algorithms-review.pdf) · [LaTeX source](manuscript/planner_algorithms.tex)

## Experiments

### Simulation

[Explore the curves](https://robotzld-lab.github.io/ABCITC/#benchmark) for Dividing Walls, Wall Gap and Random Rectangles in 4, 8, 16 and 32 dimensions. Compare time to first solution separately from path cost over time. The [plot data](assets/benchmark/series.js) cover eight planners.

### Physical robots

| [R1 Pro](https://robotzld-lab.github.io/ABCITC/#hardware) | [G1](https://robotzld-lab.github.io/ABCITC/#hardware) | [AgileX Dual-Arm](https://robotzld-lab.github.io/ABCITC/#hardware) |
|:--:|:--:|:--:|
| ![Cabinet shelf](assets/hardware/r1pro-hero.webp) | ![Display gap](assets/hardware/g1-hero.webp) | ![Loading box](assets/hardware/agilex_dual_arm-hero.webp) |
| Cabinet shelf · 18 DOF | Display gap · 14 DOF | Loading box · 12 DOF |

The [hardware results](src/hardware.js) report 50 planning trials per planner and task. Rates below refer to successful plans within the stated time budget.

| Task | Budget | AIT* | EIT* | FIT* | ABCITC* |
|---|---:|---:|---:|---:|---:|
| R1 Pro | 3 s | 18% | 44% | 54% | **92%** |
| G1 | 2 s | 82% | 76% | 90% | **100%** |
| AgileX Dual-Arm | 2 s | 36% | 58% | 72% | **90%** |

For plan-only experiments in an integrated simulation workspace, see [R1 Pro](experiments/robots/sim_r1pro/README_measurement_scene.md), [G1](experiments/robots/sim_g1/README_measurement_scene.md) and [AgileX Dual-Arm](experiments/robots/sim_agilex_dual_arm/README_measurement_scene.md). The saved requests have their own time limits and attempt counts. Match those settings before comparing runs.

## Code

| Entry | Purpose |
|---|---|
| [ABCITCstar.h](ABCITCstar.h) · [implementation](ABCITCstar.cpp) | Public planner and bidirectional connection |
| [ABCITCSearch.cpp](ABCITCSearch.cpp) | Internal graph search, pruning and batch management |
| [ABCSampler.cpp](abcitcstar/src/ABCSampler.cpp) | Sample provenance, delayed credit and regional allocation |
| [Graph and queues](abcitcstar/) · [FIT*](dependencies/) | Search components and dependencies |
| [Robot inputs](configs/robots/) · [experiments](experiments/robots/) | MoveIt presets, scenes and launch scripts |
| [Tests](tests/) · [licenses](licenses/) | Planner and integration checks, upstream notices |

## FAQ

**Can I build from the repository root?** Use the export step first. The repository includes the changed components and build references. The rest of OMPL and the robot workspace must come from a compatible checkout.

**Can I inspect the results without ROS?** Yes. The [bilingual project page](https://robotzld-lab.github.io/ABCITC/) runs in a browser. For a local preview, run `python3 -m http.server 8000 --bind 127.0.0.1` in this directory and open [localhost](http://127.0.0.1:8000/).

## Citation

```bibtex
@misc{abcitc,
  title = {{ABCITC*}: Artificial Bee Colony Sampling with Bidirectional Connection for Robot Motion Planning},
  url = {https://github.com/RobotzLd-lab/ABCITC}
}
```

See the [OMPL](licenses/ompl/LICENSE) and [MoveIt](licenses/moveit/LICENSE.txt) notices and individual source headers for licensing terms.
