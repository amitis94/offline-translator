# 여행 상황 번역 평가 (PC에서 앱과 같은 설정으로)

휴대폰 앱의 번역 코드(`src/translator.ts`, `src/quality.ts`)를 **고치지 않고 그대로** Node에서 돌려
여행 중 실제로 쓰는 문장 300개로 채점한다. 앱 코드나 테스트셋을 바꿔 push 하면 GitHub Actions의
`Translation eval` 워크플로가 자동으로 돌고, 결과는 실행 요약(Summary)과 `eval-results` 릴리스에 올라간다.

## 앱과 같은 점 / 다른 점

| 항목 | 앱 (Android) | 평가 |
|---|---|---|
| 모델 | `src/models.ts` 의 `DEFAULT_MT` (지금 Qwen3 1.7B Q4_K_M, bartowski) | 같은 주소에서 받은 같은 파일 (sha256 기록) |
| 추론 엔진 | llama.rn 0.13.0 (llama.cpp b13151), ARM NEON | llama.node 1.8.0 소스(= llama.rn 0.13.0 + llama.cpp b13151)를 AVX2로 빌드 (`build-engine.sh`). npm의 linux-x64 바이너리는 CPU 가속 없이 빌드돼 있어(3.7 토큰/초) 쓰지 않음 |
| 프롬프트·용어집·예문·지명/용어 치환·문자 문법 제한·역번역 검증·재번역 | `src/translator.ts` | 같은 파일을 그대로 묶어서 실행 (`react-native`, `llama.rn` import만 대체) |
| n_ctx / n_batch / 샘플링 (temperature, top_k, top_p, repeat penalty, stop) | 앱 값 | 앱 값 그대로 |
| 스레드 | 6 | 평가 기기 코어 수 (4). 결과 품질에는 영향 없음 |
| seed | -1 (매번 무작위) | 42 고정 (재현용). `EVAL_SEED` 로 바꿀 수 있음 |
| 대화 기록(history) | 앞 대화 3턴 | 비움 — 문항끼리 섞이지 않게 |

점수는 앱 화면에 최종으로 남는 번역(첫 번역 → 역번역 검증 → 필요하면 재번역) 기준이고, 첫 번역 점수도 같이 낸다.

## 테스트셋 `testset/travel.tsv`

- 300문항 = 초급 100 / 중급 100 / 고급 100. 장면: 가게·편의점(shop), 식당(food), 교통(transit), 숙소(hotel),
  길 찾기(direction), 관광(sight), 응급·분실·병원(emergency), 일반 대화(talk).
- `origin`: 그 문장을 실제로 누가 말하는지. `ko` = 한국인 여행자가 말함(한→일로 쓰임), `ja` = 일본인 점원·역무원·안내 방송(일→한으로 쓰임).
  양방향 모두 채점하고, 보고서의 '실제 쓰임 방향만' 줄은 origin 방향만 따로 본다.
- `split`: 각 수준의 5번째마다 `test`(보류용, 60문항). **용어집·예문·치환 규칙을 고칠 때는 dev 문항만 보고 고치고**,
  test 점수가 같이 오르는지로 과적합을 확인한다. 테스트 문장을 그대로 용어집·예문에 넣지 않는다.
- `keys`: 번역에 꼭 들어가야 할 낱말. `ja=エビ/海老;ja=アレルギー` → 두 묶음 모두 있어야 하고, `/` 는 그중 하나면 됨.
- 앱의 few-shot 예문(`src/quality.ts` EXAMPLES)과 같은 문장은 넣지 않았다.

## 직접 돌리기 (PC)

```bash
cd eval && npm ci && node build.mjs && cd ..
eval/build-engine.sh eval/engine/index.node && eval/use-engine.sh   # Linux x64: 가속 켠 엔진 빌드 (약 4분, 한 번만)
# 모델: src/models.ts 의 주소에서 받은 gguf
node eval/dist/run.cjs --model Qwen3-1.7B-Q4_K_M.gguf --out out/run.jsonl            # 전체 (한→일, 일→한)
node eval/dist/run.cjs --model ... --levels 1 --limit 10 --out out/quick.jsonl           # 초급 10문항만
node eval/dist/run.cjs --model ... --dirs ko-ja,ja-ko,ko-en,en-ja --out out/all.jsonl    # 영어 포함
pip install sacrebleu && python eval/score.py out/run.jsonl --out out/report [--baseline 이전/summary.json]
```

Windows·macOS는 `npm ci` 로 받은 바이너리를 그대로 써도 되지만, 느리면 같은 방식으로 소스 빌드한다.

## 점수 읽는 법

- **chrF** (0~100): 참조 번역과 글자 조각이 얼마나 겹치는지. 같은 뜻을 다른 말로 쓰면 낮게 나오므로 절대값보다 **빌드 간 변화**를 본다.
- **핵심어 %**: 꼭 필요한 낱말(알레르기, 시간, 금액, 역 이름 등)을 맞게 옮긴 비율. 여행에서 실제로 중요한 지표.
- **무오류 %**: 자동 검사(다른 문자 섞임, 숫자 틀림, 빠짐/덧붙임, 설명문 누출, 존댓말, 질문→평서문, 핵심어 누락)에 하나도 안 걸린 문항 비율.
- 보고서 끝의 '가장 나쁜 문항' 표는 사람이 직접 읽고 판단하기 위한 것.
