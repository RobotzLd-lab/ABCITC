#!/usr/bin/env bash
# R1Pro ABCITC: validated bidirectional connection scouts, then ABCITC optimization.
set -eo pipefail
SIM_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
OUTPUT_DIR="$SIM_DIR/abcitc_experiments/optimized_$(date +%Y%m%d_%H%M%S)"
args=("$@")
for ((i=0;i<${#args[@]};i++)); do
    case "${args[i]}" in
        --output) OUTPUT_DIR="${args[i+1]:?--output requires a directory}" ;;
        --output=*) OUTPUT_DIR="${args[i]#*=}" ;;
        --help|-h)
            echo 'Usage: bash sim_r1pro/run_optimized_abcitc.sh [measurement options]'
            echo 'Builds matched local OMPL/MoveIt libraries; compares FIT* with ABCITC.'
            echo 'Defaults: 50 trials each, 5 s, 50 attempts, saved R1Pro scene.'
            echo 'Options: --output DIRECTORY --iterations N --blocks N --planning-time SECONDS --attempts N'
            echo 'Uses independent headless ROS server (R1PRO_ABCITC_PORT, default 11332).'
            exit 0 ;;
    esac
done
bash "$SIM_DIR/run_abcitc_tuning.sh" --output "$OUTPUT_DIR" \
    --iterations 50 --planning-time 5 --attempts 50 --profiles fit robot_connect_10 "$@"
python3 "$SIM_DIR/summarize_abcitc_tuning.py" "$OUTPUT_DIR"
