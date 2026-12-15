#!/usr/bin/env bash
# llama.node 1.8.0 (= llama.rn 0.13.0 + llama.cpp b13151) 을 CPU 가속(AVX2)을 켜서 소스에서 빌드한다.
# npm 에 올라온 linux-x64 바이너리는 CMAKE_SYSTEM_PROCESSOR 를 'x64' 로 바꿔 버려 ggml 이 x86 을 못 알아보고
# 가속 없는 일반 코드로 빌드돼 있다 (1.7B 모델 프롬프트 처리 3.7 토큰/초). 그 한 줄만 고쳐서 빌드한다.
# 사용: eval/build-engine.sh <출력 index.node 경로>
set -euo pipefail
OUT=${1:-eval/engine/index.node}
WORK=$(mktemp -d)
git clone -q --depth 1 --branch v1.8.0 https://github.com/mybigday/llama.node "$WORK/llama.node"
cd "$WORK/llama.node"
git submodule update --init --depth 1 src/llama.rn
grep -q 'LLAMA_CPP_REF=b13151' src/llama.rn/vendor/VERSIONS
sed -i 's/^set(CMAKE_SYSTEM_PROCESSOR ${NODE_ARCH})/# keep host CMAKE_SYSTEM_PROCESSOR so ggml detects x86/' CMakeLists.txt
sed -i 's/^string(TOLOWER ${CMAKE_SYSTEM_PROCESSOR} ARCH)/string(TOLOWER ${NODE_ARCH} ARCH)/' CMakeLists.txt
npm install --omit=optional --no-audit --no-fund --ignore-scripts >/dev/null
npx cmake-js build --CDGGML_NATIVE=OFF --CDGGML_AVX=ON --CDGGML_AVX2=ON --CDGGML_FMA=ON --CDGGML_F16C=ON --CDGGML_BMI2=ON | grep -E 'GGML_SYSTEM_ARCH|CPU backend variant|Linking CXX shared'
cd - >/dev/null
mkdir -p "$(dirname "$OUT")"
cp "$WORK/llama.node/build/Release/index.node" "$OUT"
echo "built $OUT"
