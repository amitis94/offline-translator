#!/usr/bin/env bash
# 직접 빌드한 엔진(index.node)을 llama.node 가 쓰게 한다: 플랫폼 패키지를 지우면 build/Release/index.node 를 읽는다.
set -euo pipefail
ENGINE=${1:-eval/engine/index.node}
rm -rf eval/node_modules/@fugood/node-llama-*
mkdir -p eval/node_modules/@fugood/llama.node/build/Release
cp "$ENGINE" eval/node_modules/@fugood/llama.node/build/Release/index.node
