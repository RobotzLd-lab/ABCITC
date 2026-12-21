#!/usr/bin/env bash
# Launch an isolated G1 simulation and benchmark the saved RViz scene.
set -eo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
if [[ "${1:-}" == --help || "${1:-}" == -h ]]; then
    echo '用法: ./g1_sim.sh [measurement_g1_scene.py 的参数]'
    echo '示例: ./g1_sim.sh --iterations 1 --planning-time 1'
    echo '启动独立 ROS master（G1_PORT，默认 11322）、RViz 和 MoveIt。'
    echo '恢复保存的场景；测量完成后保持 RViz 打开，按 Ctrl+C 退出。'
    echo 'RUN_BENCHMARK=False 或 --plot-only DIRECTORY: 仅从已有数据绘图。'
    echo '默认比较: ABCITC*、FIT*、EIT*、AIT*（加载匹配的本地库）。'
    echo '--no-rviz: 无界面模式；--exit-after-measurement: 测量完成后退出。'
    exit 0
fi

source /opt/ros/noetic/setup.bash
source "$SCRIPT_DIR/../devel/setup.bash"
set -u
MEASUREMENT="$SCRIPT_DIR/sim_g1/measurement_g1_scene.py"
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
    echo '仅绘图模式：从已有测量数据保存图表。'
    exec python3 "$MEASUREMENT" "${args[@]}"
fi

export ROS_MASTER_URI="http://localhost:${G1_PORT:-11322}"
export ROS_HOSTNAME=localhost
unset ROS_IP
export ROS_LOG_DIR="${ROS_LOG_DIR:-/tmp/g1_sim_logs}"
mkdir -p "$ROS_LOG_DIR"
SNAPSHOT="$SCRIPT_DIR/sim_g1/config/measurement_g1_scene.bag"
for ((i=0; i<${#args[@]}; i++)); do
    case "${args[i]}" in
        --snapshot) SNAPSHOT="${args[i+1]:?--snapshot requires a BAG path}" ;;
        --snapshot=*) SNAPSHOT="${args[i]#*=}" ;;
        --capture-rviz|--capture-only)
            echo '捕获模式请直接使用 rosrun sim_g1 measurement_g1_scene.py。' >&2
            exit 2 ;;
    esac
done
python3 - <<'PY'
import os
import socket
from urllib.parse import urlparse
port = urlparse(os.environ['ROS_MASTER_URI']).port
with socket.socket() as sock:
    if sock.connect_ex(('localhost', port)) == 0:
        raise SystemExit('G1 端口已占用；请将 G1_PORT 设置为未使用的端口')
PY
# Both robots use the same local OMPL and ABI-matched MoveIt planner plugin.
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

echo "正在启动 G1: $ROS_MASTER_URI"
roslaunch -p "${G1_PORT:-11322}" sim_g1 demo.launch use_rviz:="$USE_RVIZ" &
launch_pid=$!

# Wait for actual services instead of guessing a startup delay.
python3 - "$launch_pid" <<'PY'
import os
import sys
import time
import rosgraph

master = rosgraph.Master('/g1_sim_launcher')
deadline = time.monotonic() + 60
services = ('/get_planning_scene', '/plan_kinematic_path',
            '/get_planner_params', '/apply_planning_scene')
while time.monotonic() < deadline:
    try:
        os.kill(int(sys.argv[1]), 0)
    except ProcessLookupError:
        raise SystemExit('G1 启动失败，请查看上方 roslaunch 日志。')
    try:
        for service in services:
            master.lookupService(service)
        break
    except (rosgraph.MasterError, rosgraph.MasterException, OSError):
        time.sleep(0.5)
else:
    raise SystemExit('等待 MoveIt 服务超时（60 秒），请查看上方日志。')
PY

echo 'MoveIt 已就绪，开始运行 measurement_g1_scene……'
python3 "$MEASUREMENT" --snapshot "$SNAPSHOT" --restore-snapshot --service-timeout 60 "${args[@]}" &
measurement_pid=$!
status=0
wait "$measurement_pid" || status=$?
measurement_pid=''
if ((status != 0)); then
    echo "测量失败（退出码 $status），请查看上方日志。" >&2
    exit "$status"
fi

if [[ "$EXIT_AFTER_MEASUREMENT" == true ]]; then
    echo '测量完成，正在关闭本次仿真。'
    exit 0
fi
echo '测量完成，RViz 保持打开。按 Ctrl+C 退出。'
wait "$launch_pid"
