#!/usr/bin/env bash
# Source after ROS/workspace setup; export ABI-matched libraries for this launch.
build_r1pro_local_ompl() {
    local sim_dir src_dir build_dir
    sim_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
    src_dir="$(dirname -- "$sim_dir")"
    build_dir="${R1PRO_ABCITC_BUILD_DIR:-/tmp/r1pro_abcitc_plugin}"
    mkdir -p "$build_dir/ompl_config"
    cmake --build "$src_dir/ompl/build" --target ompl -j2
    cat > "$build_dir/ompl_config/omplConfig.cmake" <<EOF
set(OMPL_FOUND TRUE)
set(OMPL_VERSION 1.5.2)
set(OMPL_INCLUDE_DIRS "$src_dir/ompl/src" "$src_dir/ompl/build/src" /usr/include/eigen3)
set(OMPL_LIBRARIES "$src_dir/ompl/build/lib/libompl.so")
set(OMPL_LIBRARY_DIRS "$src_dir/ompl/build/lib")
EOF
    cmake -S "$src_dir/moveit/moveit_planners/ompl" -B "$build_dir" \
        -DCMAKE_BUILD_TYPE=Release -DCATKIN_ENABLE_TESTING=OFF \
        -DCATKIN_DEVEL_PREFIX="$build_dir/devel" -Dompl_DIR="$build_dir/ompl_config"
    cmake --build "$build_dir" --target moveit_ompl_planner_plugin -j2
    export LD_LIBRARY_PATH="$build_dir/devel/lib:$src_dir/ompl/build/lib:${LD_LIBRARY_PATH:-}"
}
build_r1pro_local_ompl
