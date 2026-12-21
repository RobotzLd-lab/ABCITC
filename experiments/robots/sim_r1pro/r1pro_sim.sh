#!/usr/bin/env bash
# Allow the standard launcher from either src/ or src/sim_r1pro/.
exec bash "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)/r1pro_sim.sh" "$@"
