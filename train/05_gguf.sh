#!/usr/bin/env bash
# 5단계: 병합본 → GGUF (f16) → Q4_K_M 한 파일. 앱의 llama.rn 0.13.0(= llama.cpp b13151)과 같은 버전의 변환기를 쓴다.
#   train/05_gguf.sh train/out/merged train/out/gemma4-e2b-ko-lora-Q4_K_M.gguf
set -euo pipefail
MERGED=${1:-train/out/merged}
OUT=${2:-train/out/gemma4-e2b-ko-lora-Q4_K_M.gguf}
TAG=${LLAMA_TAG:-b13151}
[ -d llama.cpp ] || git clone --depth 1 --branch "$TAG" https://github.com/ggml-org/llama.cpp
# llama.cpp의 requirements를 그대로 깔면 transformers 4.x로 내려가서 Gemma 4 토크나이저를 못 읽는다 (12/16 실패 원인).
# 학습 환경(transformers 5.x)에 이미 있으면 빠진 것만 채운다.
if python -c "import transformers, torch" 2>/dev/null; then
  pip install -q sentencepiece protobuf
else
  pip install -q -r llama.cpp/requirements/requirements-convert_hf_to_gguf.txt
fi
cmake -S llama.cpp -B llama.cpp/build -DLLAMA_CURL=OFF >/dev/null && cmake --build llama.cpp/build --target llama-quantize -j >/dev/null
python llama.cpp/convert_hf_to_gguf.py "$MERGED" --outtype f16 --outfile "${OUT%.gguf}-f16.gguf"
# 원본(bartowski Q4_K_M)과 같은 방식: imatrix 없이 Q4_K_M. 원본과 크기가 비슷해야 정상 (약 3.2GB)
llama.cpp/build/bin/llama-quantize "${OUT%.gguf}-f16.gguf" "$OUT" Q4_K_M
ls -lh "$OUT"
echo "평가: node eval/dist/run.cjs --model $OUT --out out/lora.jsonl && python eval/score.py out/lora.jsonl --out out/lora-report --baseline <기존 summary.json>"
