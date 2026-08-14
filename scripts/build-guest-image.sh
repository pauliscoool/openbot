#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -t openbot-guest:local -f infrastructure/vm-images/openbot-guest/Dockerfile .
