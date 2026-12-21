#!/usr/bin/env bash
# Launch an isolated R1Pro simulation and benchmark the saved RViz scene.
set -eo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
if [[ "${1:-}" == --help || "${1:-}" == -h ]]; then
    echo 'Usage: ./r1pro_sim.sh [measurement options]'
    echo 'Example: ./r1pro_sim.sh --iterations 1 --planning-time 1 --attempts 50'
    echo 'Starts a separate ROS master (R1PRO_PORT, default 11321), RViz and MoveIt.'
    echo 'Restores the saved scene; keeps RViz open after the benchmark. Ctrl+C exits.'
    echo 'RUN_BENCHMARK=False or --plot-only DIRECTORY: save plots without starting RViz.'
    echo 'Default comparison: ABCITC*, FIT*, EIT*, AIT* (matched local libraries).'
    echo '--no-rviz: headless; --exit-after-measurement: close the simulation when done.'
    exit 0
fi
source /opt/ros/noetic/setup.bash
source "$SCRIPT_DIR/../devel/setup.bash"
set -u
MEASUREMENT="$SCRIPT_DIR/sim_r1pro/measurement_r1pro_scene.py"
USE_RVIZ=true
EXIT_AFTER_MEASUREMENT=false
args=()
for arg in "$@"; do
    case "$arg" in
        --no-rviz) USE_RVIZ=false ;;
        --exit-after-measurement) EXIT_AFTER_MEASUREMENT=true ;;
        *) args+=("$arg") ;;
    esac
done
RUN_BENCHMARK="$(python3 - "$MEASUREMENT" <<'PY'
import runpy
import sys
print(runpy.run_path(sys.argv[1])['RUN_BENCHMARK'])
PY
)"
PLOT_ONLY=false
for arg in "${args[@]}"; do
    case "$arg" in
        --plot-only|--plot-only=*) PLOT_ONLY=true ;;
    esac
done
if [[ "$RUN_BENCHMARK" == False || "$PLOT_ONLY" == true ]]; then
    echo 'Plot-only mode: saving PDF/PNG from existing measurement data.'
    exec python3 "$MEASUREMENT" "${args[@]}"
fi
export ROS_MASTER_URI="http://localhost:${R1PRO_PORT:-11321}"
export ROS_HOSTNAME=localhost
unset ROS_IP
export ROS_LOG_DIR="${ROS_LOG_DIR:-/tmp/r1pro_sim_logs}"
mkdir -p "$ROS_LOG_DIR"
SNAPSHOT="$SCRIPT_DIR/sim_r1pro/config/measurement_r1pro_scene.bag"
# Honor a custom snapshot and derive the matching virtual-joint translation.
for ((i=0; i<${#args[@]}; i++)); do
    case "${args[i]}" in
        --snapshot) SNAPSHOT="${args[i+1]:?--snapshot requires a BAG path}" ;;
        --snapshot=*) SNAPSHOT="${args[i]#*=}" ;;
        --capture-rviz|--capture-only)
            echo 'Use rosrun directly for capture mode.' >&2; exit 2 ;;
    esac
done
BASE_X="$(python3 - "$SNAPSHOT" <<'PY'
import sys
import rosbag
with rosbag.Bag(sys.argv[1]) as bag:
    scene = next(bag.read_messages(topics=['/planning_scene'])).message
transforms = [t for t in scene.fixed_frame_transforms
              if t.header.frame_id == 'world' and t.child_frame_id == 'base_link']
if len(transforms) != 1:
    raise SystemExit('Snapshot must contain one world -> base_link transform')
t = transforms[0].transform
if any(abs(v) > 1e-8 for v in [t.translation.y, t.translation.z,
                              t.rotation.x, t.rotation.y, t.rotation.z, t.rotation.w-1]):
    raise SystemExit('Snapshot needs a TF not supported by demo.launch base_x')
# PlanningScene stores the fixed frame expressed in the model frame:
# its translation is the inverse of the world -> base_link TF publisher.
print(-t.translation.x)
PY
)"
python3 - <<'PY'
import os
import socket
from urllib.parse import urlparse
port = urlparse(os.environ['ROS_MASTER_URI']).port
with socket.socket() as sock:
    if sock.connect_ex(('localhost', port)) == 0:
        raise SystemExit('R1Pro port is occupied; set R1PRO_PORT to an unused port')
PY
source "$SCRIPT_DIR/sim_r1pro/build_local_ompl.sh"
launch_pid=''
measurement_pid=''
cleanup() {
    trap - EXIT INT TERM
    for pid in "$measurement_pid" "$launch_pid"; do
        if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
            kill -TERM "$pid" 2>/dev/null || true
            wait "$pid" 2>/dev/null || true
        fi
    done
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
echo "Starting R1Pro: $ROS_MASTER_URI, base_x=$BASE_X"
roslaunch -p "${R1PRO_PORT:-11321}" sim_r1pro demo.launch base_x:="$BASE_X" use_rviz:="$USE_RVIZ" &
launch_pid=$!
python3 "$MEASUREMENT" --restore-snapshot --service-timeout 60 "${args[@]}" &
measurement_pid=$!
status=0
wait "$measurement_pid" || status=$?
measurement_pid=''
if ((status != 0)); then
    echo "Measurement failed (exit $status). See the error above." >&2
    exit "$status"
fi
if [[ "$EXIT_AFTER_MEASUREMENT" == true ]]; then
    echo 'Measurement finished; closing this simulation.'
    exit 0
fi
echo 'Measurement finished. RViz remains open; press Ctrl+C to stop the simulation.'
wait "$launch_pid"
