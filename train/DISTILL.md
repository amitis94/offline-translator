# v2: 저사양 폰용 한·일 번역 모델 증류

계획 전체: 프로젝트 문서 "v2 계획: 저사양 폰용 번역 모델 증류". 이 파일은 실행 방법만 적는다.

```
① 원문 6만 개            ② 선생 번역·검증            ③ 정제                ④ 학생 학습              ⑤ 체크포인트 채점      ⑥ GGUF·폰 평가
v1 원문 재사용(1.6만)  ─► Gemma 4 31B (vLLM FP8) ─► 문자·존댓말·줄 수 ─► Qwen3.5-2B / Gemma 3 1B ─► 검증 chrF + 편지  ─► Q4_K_M
+ Tatoeba·위키 1.6만      번역 + 역번역 chrF         길이·역번역·채점     LoRA r=32, 2 에폭           chrF·줄 누락         modal_eval.py
+ 선생이 쓴 편지·카톡      + 1~5점 채점               중복(MinHash)·누출   500스텝마다 저장            06_ckpt_eval.py      + 폰 메모리·속도
  문단 약 2.7만(여러 줄)   02_translate.py            03_build.py          04_train.py                                     05_gguf.sh
01_sources.py
```

## v1과 달라진 점
- **정답은 전부 Gemma 4 31B(Apache-2.0)**. v1의 Gemini 정답은 쓰지 않고 원문만 재사용한다 (`01_sources.py --reuse`).
- **한·일만** (앱에서 영어를 뺐음). `02_translate.py --langs ja,ko` 가 기본.
- **여러 줄 문단**: 선생이 쓰는 편지·카톡 글의 1/3은 한두 문장마다 줄을 바꾸게 하고, 정제 때 원문과 번역의 줄 수가 다르면 뺀다
  (v1은 학습 데이터가 전부 한 줄이라 편지 문단의 첫 줄을 빠뜨렸다).
- **품질 채점**: 선생이 번역마다 1~5점을 매기고 4점 미만은 뺀다. 단계별로 몇 쌍이 빠졌는지 `filter_stats.json`.
- **체크포인트**: 500스텝마다 저장, 2 에폭. 학습 후 `06_ckpt_eval.py` 가 체크포인트별 점수를 매긴다.
- **학생 템플릿**: `template.py` (Gemma 3 / Qwen3·3.5). 앱처럼 사고 모드 끈 템플릿으로 학습한다.

## 실행 (PC에서, Modal)
`modal_distill.py` 맨 위 설명 참고. 순서: `gen --scale 0.02`(소량 시험) → `build` → 샘플 확인 → `gen`(본) → `build` → `train` → `export`.

## 비용 어림 (Modal, 2026-12 단가)
| 단계 | GPU | 시간 | 비용 |
|---|---|---|---|
| 소량 시험 gen (약 1,200 원문) | H100 | 20분 안팎 (모델 내려받기 포함) | 약 $1.5 |
| 본 gen (약 6만 원문 × 번역·역번역·채점) | H100 | 3~4시간 | $13~17 |
| 학생 학습 1개 (2 에폭) + 채점 | A100 80GB | 1~1.5시간 | $3~4 |
| export | A100 80GB | 20분 | 약 $1 |

## 앱 엔진 호환 (확인함)
앱의 llama.rn 0.13.0 에 들어 있는 llama.cpp b13151 소스에 `qwen35`, `gemma3`, `qwen3` 구조가 있고,
같은 버전 변환기(`convert_hf_to_gguf.py`)도 `Qwen3_5ForConditionalGeneration`, `Gemma3ForCausalLM` 을 지원한다.

## 1월: 장문(편지) 문맥 학습
진단: 앱은 편지 문단을 번역할 때 앞 문단 2개(원문·번역)를 이전 대화 턴으로 넣는데, v2 1차 학습 데이터에는 이런 형식이 없었다.
앞 문단 턴을 빼면 편지 chrF 48.6 → 51.7. 그래서 지금 앱은 증류 모델(파일 이름 `ko-ja`)에는 앞 문단 턴을 넣지 않고,
문맥 포함 데이터로 학습한 모델(파일 이름에 `ctx`)에만 넣는다.

- `01_sources.py` 가 편지 문단에 `doc`·`para` 를 남긴다 → `02_translate.py` 가 문서마다 차례대로, 앞 문단 2개를 문맥 턴으로 넣고 번역(`ctx` 저장)
- `03_build.py` 는 `ctx` 가 있으면 학습 예시에 이전 턴으로 넣는다 (4개 중 1개는 문맥 없이)
- `06_ckpt_eval.py --letter-ctx` 로 앱과 같은 방식으로 체크포인트 채점

```
modal run modal_distill.py --step gen --data-dir C:\lora --tag travel --fix-lang                         # 여행 3천 문장 복구
modal run modal_distill.py --step gen --data-dir C:\lora --tag letters-ctx --source-args "--letters 3000 --letters-ko 1000 --tatoeba-ja 0 --tatoeba-ko 0 --wiki-ja 0 --doc-prefix c"
modal run modal_distill.py --step build --data-dir C:\lora --tag full3 --merge full,travel,letters-ctx
modal run --detach modal_distill.py --step train --data-dir C:\lora --tag full3 --student qwen35-2b --letter-ctx
modal run modal_distill.py --step export --tag full3 --student qwen35-2b --ckpt checkpoint-N --name qwen35-2b-ctx
modal run modal_eval.py --data-dir C:\lora --models qwen35-2b-ctx --letter-models qwen35-2b,qwen35-2b-ctx
```
