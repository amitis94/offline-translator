# Gemma 4 E2B 번역 LoRA 학습

목표: 지금 앱 모델(Gemma 4 E2B Q4_K_M, 편지 chrF 62.3)의 남은 약점인 **일→한 편지·메신저체의 직역투**
(それにしても→그래도, ついこの間まで→방금 전까지는, 器用なこと→재주가 많은 일 …)를 줄이고,
결과를 **폰에서 그대로 쓰는 GGUF 한 파일**(약 3.2GB, Q4_K_M)로 만든다.

## 전체 흐름

```
① 원문 모으기        ② 선생 모델 번역      ③ 걸러 내기          ④ LoRA 학습          ⑤ 병합·변환           ⑥ 평가
Tatoeba 문장   ──►  Gemma 4 31B (vLLM) ──► 문자·길이·역번역 ──► Unsloth, E2B     ──► 16비트 병합      ──► 여행 300문장
+ 선생이 쓴          일→한 중심,            chrF·중복·평가       r=16, 1 에폭        → GGUF f16          + 편지 chrF
  일본어 편지·LINE   역번역까지             문장 누출 제거       앱과 같은 프롬프트   → Q4_K_M 한 파일     기준 넘으면 앱에 반영
01_sources.py        02_translate.py        03_build.py          04_train.py          05_gguf.sh           eval/
```

### 왜 이렇게 하나
- **데이터: AI Hub 대신 Tatoeba + 선생 모델 합성.** AI Hub 말뭉치는 승인에 시간이 걸리고 해외 클라우드 학습이
  반출로 볼 여지가 있어 12/18까지는 어렵다. Tatoeba는 CC-BY 2.0 FR(출처 표기하면 상업 사용 가능)이고,
  선생 모델 Gemma 4 31B는 Apache-2.0이라 출력물을 학습에 써도 약관 문제가 없다.
  (Gemini·Claude·GPT 번역을 학습 데이터로 쓰는 것은 각 약관의 "경쟁 모델 개발 금지" 조항에 걸릴 수 있어 쓰지 않는다.)
  AI Hub 승인이 나오면 같은 파이프라인에 ②를 건너뛰고 바로 넣을 수 있다 (국내 GPU에서).
- **같은 집안 선생 → 학생 증류.** 31B와 E2B는 토크나이저·말투가 같아 적은 데이터(1만~2만 쌍)로도 잘 옮겨 간다.
- **앱과 똑같은 시스템 프롬프트로 학습** (`prompts.py`는 `src/translator.ts` 복사본). 프롬프트가 다르면 LoRA 효과가 폰에서 안 나온다.
- **약점을 겨냥한 합성 글.** 편지 오류 분석(`eval/gemma4-letter-errors.md`)에서 나온 담화 표지·시간 관용 표현·〜てしまう·
  가타카나어·授受 표현이 들어간 일본어 편지/LINE 글을 선생에게 쓰게 하고, 문단 단위로 번역한다 (앱도 문단 단위로 번역함).
- **퇴행 방지.** 한→일·영어 방향을 30%쯤 섞고, 학습률을 낮게(1e-4), 1 에폭만 돈다. 평가 문장(여행 300 + 편지 원문)은
  `LeakGuard`로 학습 데이터에서 뺀다.

### 데이터 양 (기본값)
| 출처 | 원문 수 | 번역 방향 |
|---|---|---|
| Tatoeba 일본어 | 9,000 | 일→한 (10%는 일→영도) |
| Tatoeba 한국어 | 3,000 | 한→일 (15%는 한→영도) |
| Tatoeba 영어 | 1,500 | 영→한 또는 영→일 |
| 선생이 쓴 일본어 편지·LINE | 1,500편 → 약 2,500문단 | 일→한 (편지 프롬프트) |

걸러 낸 뒤 약 1.4만~1.6만 쌍. 한 쌍은 시스템 프롬프트 포함 약 450토큰 → 1 에폭 약 700만 토큰.

## 시간 예상

| 단계 | 어디서 | 시간 |
|---|---|---|
| ①② 데이터 만들기 (31B로 약 3만 번 생성) | 클라우드 H100 80GB 1장 | 설치 30분 + 생성 40~60분 |
| ③ 걸러 내기 | 아무 PC | 1분 |
| ④ 학습 1 에폭 (아래 표) | PC 또는 클라우드 | GPU에 따라 25분~3시간 |
| ⑤ 병합·GGUF 변환 | 학습한 곳 | 15~20분 |
| ⑥ 평가 (여행 300 양방향 + 편지) | PC (CPU) | 1~2시간 |

④ 학습 시간은 GPU별 **어림값**이다. 실제 값은 `python 04_train.py --bench` (30스텝, 5분 안쪽)가 출력하는 [ETA]로 확인한다.

| GPU | 방식 | 1 에폭 예상 |
|---|---|---|
| VRAM 8GB (RTX 3060 Ti·4060 등) | QLoRA `--4bit --batch 2 --accum 8` | 2.5~3.5시간 (빠듯함) |
| 12GB (RTX 3060·4070) | QLoRA `--4bit --batch 4 --accum 4` | 1.5~2.5시간 |
| 16GB (RTX 4060 Ti 16G·4080) | 16비트 LoRA `--batch 4 --accum 4` | 1~1.5시간 |
| 24GB (RTX 3090·4090) | 16비트 LoRA | 35~60분 |
| A100 / H100 80GB (클라우드) | 16비트 LoRA | 20~30분 |

NVIDIA GPU가 없거나 VRAM 8GB 미만이면 PC 학습은 하지 않는다. 시스템 RAM은 병합 때 32GB 이상이 편하다
(16GB면 병합을 클라우드에서). 디스크는 50GB 이상 여유.

## 클라우드로 할 때

AI Hub 데이터를 쓰지 않으니 해외 클라우드도 되지만, 나중에 AI Hub 데이터를 넣을 수 있게 **국내 GPU를 기본으로** 한다.

| 곳 | GPU | 시간당 (VAT 별도) | 비고 |
|---|---|---|---|
| 엘리스클라우드 | H100 80GB 1장 | ₩4,270 | 31B 선생 + 학습 모두 한 장에서. 국내 운영 |
| 엘리스클라우드 | A100 80GB 1장 | ₩2,000 | 31B는 4비트(w4a16)로 서빙, 학습은 충분 |

권장: **엘리스 H100 1장으로 ①~⑤를 한 번에** (약 3시간 ≈ ₩13,000). PC GPU가 16GB 이상이면 ①②만 클라우드,
④⑤는 PC에서 해도 된다.

## 실행 순서 (클라우드 H100 기준)

```bash
git clone -b claude/project-thread-489s1z https://github.com/amitis94/offline-translator && cd offline-translator/train
pip install -r requirements.txt vllm unsloth
vllm serve google/gemma-4-31B-it --max-model-len 4096 --gpu-memory-utilization 0.9 &   # HF 토큰·약관 동의 필요

python 01_sources.py --exclude letter_ja.txt      # 편지 원문을 letter_ja.txt로 올려 두면 학습에서 뺀다
python 02_translate.py                            # 끊겨도 다시 실행하면 이어서
python 03_build.py --min-rt 35                    # rejected_sample.jsonl 몇 줄 읽어 보고 기준 조절
kill %1                                           # 선생 서버 내리고 GPU 비우기

python 04_train.py --bench                        # 예상 시간 확인
python 04_train.py                                # 본 학습
./05_gguf.sh out/merged out/gemma4-e2b-ko-lora-Q4_K_M.gguf
```

## 직접 주고받은 편지로 만들기 (가장 우선)

앱이 실제로 번역할 글과 같은 종류라 양이 적어도 효과가 가장 크다. **개인 편지이므로 저장소·공유 폴더에 올리지 않는다**
(`train/letters/`, `train/data/`는 `.gitignore`에 있음). 학습하는 PC, 또는 클라우드 서버 디스크에 직접 올린다.

```
train/letters/
  001_src.ja.txt  001_tgt.ko.txt   ← 친구가 일본어로 쓴 편지 + 내 한국어 번역
  002_src.ko.txt  002_tgt.ja.txt   ← 내가 한국어로 쓰고 일본어로 옮겨 보낸 편지
  003_src.ja.txt                   ← 번역 안 한 편지는 원문만 (선생 모델이 정답을 만든다)
```
- `src` = 처음 쓴 글, `tgt` = 번역. 텍스트(.txt, UTF-8). 문단은 빈 줄로 나누고, 원문과 번역의 문단 수를 맞추면 문단끼리 짝을 짓는다.
- `python 00_letters.py letters/ --holdout 6 --holdout-ids <지금 평가에 쓰는 편지 번호>`
  → 6통은 평가용으로 떼어 `data/letters_holdout/`에 두고 학습에서 뺀다. 나머지는 `data/letters.jsonl`.
- 번역 안 한 편지: `python 02_translate.py --sources data/sources.jsonl data/letters_untranslated.jsonl`
- 합치기: `python 03_build.py --pairs data/letters.jsonl:3 data/pairs.jsonl --exclude data/letters_holdout.txt`
  (`:3` = 편지 쌍을 3번 넣어 비중을 높인다. 편지 50통 ≈ 문단 300~500쌍이라 그대로면 전체의 3% 정도라서.)
- 평가: 떼어 둔 6통을 지금 편지 평가와 같은 방식(chrF, 정답 = 내 번역)으로 채점한다. 내 번역이 의역이 많으면 점수 절대값보다
  학습 전후 차이를 본다.

## 외부 정답 데이터 형식 (Gemini 등으로 따로 만들 때)

JSONL 한 줄에 한 쌍. UTF-8, 필드 이름은 그대로.

```json
{"src": "ja", "tgt": "ko", "style": "letter", "source": "それにしても、今年は早かったですね。", "target": "그나저나 올해는 빨리 지나갔네요."}
{"src": "ko", "tgt": "ja", "style": "chat", "source": "내일 몇 시에 만날까?", "target": "明日何時に会う？"}
```

| 필드 | 값 | 설명 |
|---|---|---|
| `src`, `tgt` | `ko` `ja` `en` | 원문·번역 언어 |
| `style` | `letter` / `chat` | `letter` = 편지·메신저·메일의 한 문단 (앱이 긴 글을 문단 단위로 번역할 때의 프롬프트로 학습), `chat` = 마주 보고 하는 한두 문장 |
| `source` | 문자열 | 원문. `letter`는 한 문단(600자 이하), 줄바꿈 유지 |
| `target` | 문자열 | 정답 번역만. 설명·괄호 주석·따옴표 없이 |
| `id`, `note` | 선택 | 있으면 그대로 둔다 |

만들 때 지켜 줄 것:
- **비율**: 일→한 60~70% (그중 `letter` 절반 이상), 한→일 20%, 영어 포함 방향 10~15%. 총 5천~2만 쌍.
- **말투 규칙은 앱과 같게**: です/ます → 해요체, 반말 → 반말, 〜さん → 〜 씨, 이모지·（笑）·숫자·URL은 그대로,
  한국어 번역에 한자·가나를 남기지 않는다, 질문은 질문으로.
- **평가 문장 금지**: 여행 300문장(`eval/testset/travel.tsv`)과 편지 원문은 넣지 않는다 (`03_build.py`가 한 번 더 걸러 냄).
- 원문도 직접 생성한다면 편지 오류 유형(`eval/gemma4-letter-errors.md`)이 들어간 글을 많이 넣는다.

넣는 법: 파일을 `train/data/`에 두고 `python 03_build.py --pairs data/gemini.jsonl [data/pairs.jsonl] --exclude letter_ja.txt`.

## 통과 기준 (앱에 넣을지)

- 편지 chrF **62.3 → 64 이상** (두 번 실행 평균), 그리고
- 여행 300문장 chrF·핵심어 %가 양방향 모두 **1점 넘게 떨어지지 않을 것**.
- 못 넘으면: `--min-rt` 올려서 데이터 품질 높이기 → 학습률 5e-5 → 편지 데이터 비중 올리기 순으로 한 번씩 다시.
  그래도 안 되면 현재 모델 유지 (LoRA는 선택 사항).

## 주의
- 변환기는 앱 엔진과 같은 llama.cpp `b13151`을 쓴다. 더 새 버전으로 변환하면 폰에서 안 열릴 수 있다.
- 학습 로스가 처음에 10 이상으로 나오는 것은 Gemma 4 E2B/E4B에서 정상이다 (Unsloth 안내).
- Tatoeba를 쓰면 앱 정보 화면에 "Tatoeba (CC-BY 2.0 FR)" 출처 표기를 넣는다.
