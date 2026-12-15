# Antigravity 에이전트 작업 지시문: LoRA 학습용 정답 번역 만들기

너는 오프라인 번역 앱(한·일·영)을 LoRA로 학습시킬 **정답 번역 데이터**를 만든다.
번역 규칙은 반드시 `train/gemini/TRANSLATION_GUIDE.md`를 먼저 읽고 따른다.
결과물은 `train/data/gemini.jsonl` 하나다. 이 파일과 `train/data/`, `train/gemini/todo|done/`은 git에 올리지 않는다.

## 0. 준비 (공통)
```bash
git clone -b claude/project-thread-489s1z https://github.com/amitis94/offline-translator
cd offline-translator/train
python -m venv .venv && . .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## 1. 원문 모으기 (공통, 10~20분)
Tatoeba(CC-BY 2.0 FR)와 일본어 위키백과(CC BY-SA) 문장을 받는다. 평가 문장(여행 300문장)과 겹치는 문장은 자동으로 빠진다.
```bash
python 01_sources.py --tatoeba-ja 9000 --tatoeba-ko 3000 --tatoeba-en 1500 --wiki-ja 4000 --letters 0
```
→ `data/sources.jsonl` 약 17,500문장. 사용자가 개인 편지 원문(평가용)을 줬다면 `--exclude <파일>`을 붙인다.

## 2-A. 방법 A: AI Studio API 키로 배치 실행 (권장, 1~3시간, 사람 손 거의 안 감)
1. 사용자에게 https://aistudio.google.com/apikey 에서 키를 받아 환경변수로 넣어 달라고 한다 (키를 파일·git에 쓰지 않는다).
   ```bash
   export GEMINI_API_KEY=...                         # PowerShell: $env:GEMINI_API_KEY="..."
   ```
   무료 등급은 분당·일일 요청 제한이 낮아 약 3만 번 호출을 하루에 못 끝낸다. 결제 등록(유료 등급)이 필요하다.
2. (선택) 대화·메시지 원문을 Gemini로 더 쓰게 하려면 1단계를 `--letters 1500 --api ... --teacher ...`로 다시 돌린다 (아래와 같은 주소·모델).
3. 번역 실행. 중간에 끊겨도 같은 명령을 다시 돌리면 이어서 한다.
   ```bash
   python 02_translate.py --gemini \
     --api https://generativelanguage.googleapis.com/v1beta/openai/ \
     --teacher gemini-3.8-flash --workers 8 --out data/gemini.jsonl
   ```
   - `--workers`는 429(요청 한도) 오류가 나면 줄이고, 없으면 늘린다.
   - 품질을 더 원하면 `--teacher gemini-3.1-pro-preview` (느리고 비쌈).
   - 기본으로 역번역 검증까지 하므로 호출이 2배다. 비용을 줄이려면 `--no-back`.
4. 4단계(확인)로 간다.

## 2-B. 방법 B: API 키 없이 에이전트가 직접 번역 (느림, 구독 사용량 한도 주의)
1. 원문을 100줄씩 나눈다.
   ```bash
   python gemini/chunks.py prep        # → gemini/todo/000.jsonl, 001.jsonl … (약 175개)
   ```
2. `gemini/todo/`의 파일을 번호 순서대로 하나씩 처리한다. 각 파일마다:
   - 각 줄은 `{"id", "src", "tgt", "style", "source"}`. `source`를 `src` 언어에서 `tgt` 언어로, TRANSLATION_GUIDE.md 규칙대로 번역한다.
   - **같은 이름**으로 `gemini/done/NNN.jsonl`을 쓴다. 한 줄에 `{"id": "<그대로>", "target": "<번역만>"}`. 줄 수·id를 빠짐없이 맞춘다.
   - 한 파일을 끝낼 때마다 저장하고 다음 파일로 넘어간다 (중간에 멈춰도 이미 끝낸 파일은 남는다).
   - 스크립트로 다른 번역기·API를 부르지 말고, 너(Gemini)가 직접 번역한다.
3. 다 하거나 사용자가 멈추라고 하면 합친다. 빠진 파일·줄은 목록으로 나온다.
   ```bash
   python gemini/chunks.py merge       # → data/gemini.jsonl
   ```

## 3. 확인 (공통)
```bash
python 03_build.py --pairs data/gemini.jsonl --min-rt 35
```
- `kept N/M` 에서 N이 M의 85% 이상이면 정상. 많이 빠지면 `data/rejected_sample.jsonl`을 열어 원인을 사용자에게 보고한다.
- 무작위 30쌍을 골라 사용자에게 보여 주고 품질을 확인받는다 (특히 일→한 말투).

## 4. 넘겨주기
`train/data/gemini.jsonl` 파일 하나를 사용자에게 넘긴다 (학습할 클라우드 서버에 올릴 것).
보고에 넣을 것: 총 쌍 수, 방향별 수(`03_build.py` 출력), 쓴 모델 이름, 걸린 시간, 3단계에서 빠진 비율.
