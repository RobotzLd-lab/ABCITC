#!/usr/bin/env bash
# Build an ABI-matched local MoveIt interface and run plan-only ablations.
set -eo pipefail
SIM_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PORT="${R1PRO_ABCITC_PORT:-11332}"
source /opt/ros/noetic/setup.bash
source "$SRC_DIR/../devel/setup.bash"
export ROS_MASTER_URI="http://localhost:$PORT" ROS_HOSTNAME=localhost
export ROS_LOG_DIR="${ROS_LOG_DIR:-/tmp/r1pro_abcitc_new_logs}"
unset ROS_IP
mkdir -p "$ROS_LOG_DIR"
source "$SIM_DIR/build_local_ompl.sh"
python3 - <<'PY'
import os, socket
from urllib.parse import urlparse
with socket.socket() as sock:
    if sock.connect_ex(('localhost', urlparse(os.environ['ROS_MASTER_URI']).port)) == 0:
        raise SystemExit('Port occupied; set R1PRO_ABCITC_PORT to an unused port')
PY
roslaunch -p "$PORT" sim_r1pro demo.launch use_rviz:=false base_x:=-0.15 \
    > "$ROS_LOG_DIR/launch.log" 2>&1 &
launch_pid=$!
cleanup() {
    kill -INT "$launch_pid" 2>/dev/null || true
    wait "$launch_pid" || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
python3 -u "$SIM_DIR/tune_abcitc_scene.py" "$@"
