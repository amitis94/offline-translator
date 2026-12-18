"""기존 모델(Gemma 4 E2B Q4_K_M)과 LoRA 모델을 앱 번역 코드 그대로 채점한다 (Modal CPU, 병렬).
  - 여행 300문장: 한→일, 일→한 (eval/testset/travel.tsv, 시드 42)
  - 편지: --data-dir 의 letter_ja.txt 를 앱처럼 통째로 번역해 letter_ref_ko.txt 와 chrF 비교 (시드 42, 7 평균)

  modal run train/modal_eval.py --data-dir C:\\lora
  modal run train/modal_eval.py --data-dir C:\\lora --skip-travel --letter-models lora-line,base-line   # 편지를 줄 단위로
결과: 화면에 요약 표, --data-dir\\eval_out\\ 에 보고서·번역 결과 파일.
LoRA GGUF는 modal_train.py 가 만든 볼륨(gemma4-lora-out)의 파일을 쓴다 (PC에서 올릴 필요 없음).
"""
import json
import pathlib

import modal

BRANCH = "claude/project-thread-4wk5yg"
BASE_URL = "https://huggingface.co/bartowski/google_gemma-4-E2B-it-GGUF/resolve/main/google_gemma-4-E2B-it-Q4_K_M.gguf"
MODELS = {"base": "/out/base-Q4_K_M.gguf", "lora": "/out/gemma4-e2b-ko-lora-Q4_K_M.gguf",
          # v2 증류 학생 (modal_distill.py export 결과, 볼륨 distill-v2)
          "qwen35-2b": "/v2/gguf/qwen35-2b-ko-ja-Q4_K_M.gguf", "gemma3-1b": "/v2/gguf/gemma3-1b-ko-ja-Q4_K_M.gguf",
          "qwen35-2b-f16": "/v2/gguf/qwen35-2b-ko-ja-f16.gguf",
          "qwen35-2b-ctx": "/v2/gguf/qwen35-2b-ctx-ko-ja-Q4_K_M.gguf", "gemma3-1b-f16": "/v2/gguf/gemma3-1b-ko-ja-f16.gguf"}
# 이름 끝에 -app 을 붙이면 v2 모델에도 앱 기본 프롬프트(예문·용어집 힌트)를 넣어 비교한다 (예: qwen35-2b-app)


# -withctx: 편지에서 앞 문단을 대화 턴으로 강제로 넣는다 (v2 증류 모델 기본은 안 넣음)


def path_env(model):
    name = model.removesuffix("-line").removesuffix("-app").removesuffix("-withctx")
    env = ("EVAL_APP_PROMPT=1 " if model.endswith("-app") else "") + ("EVAL_CTX=1 " if model.endswith("-withctx") else "")
    return MODELS[name], env
SHARDS, CPUS = 12, 8
SEEDS = (42, 7)

app = modal.App("gemma4-ko-lora-eval")
vol = modal.Volume.from_name("gemma4-lora-out", create_if_missing=True)
v2 = modal.Volume.from_name("distill-v2", create_if_missing=True)
image = (
    modal.Image.from_registry("node:22-bookworm", add_python="3.11")
    .apt_install("git", "cmake", "build-essential", "curl")
    .pip_install("sacrebleu")
    .run_commands(
        f"git clone -q -b {BRANCH} https://github.com/amitis94/offline-translator /root/ot",
        "cd /root/ot && bash eval/build-engine.sh /engine/index.node",  # 앱과 같은 llama.cpp b13151, AVX2 (약 5분, 이미지에 한 번만)
        "cd /root/ot/eval && npm ci --no-audit --no-fund",
    )
)


def prepare():
    import subprocess

    def sh(c):
        subprocess.run(c, shell=True, check=True)

    sh(f"cd /root/ot && git fetch -q origin {BRANCH} && git reset -q --hard FETCH_HEAD")  # 최신 앱 번역 코드
    sh("cd /root/ot/eval && node build.mjs >/dev/null && cd .. && bash eval/use-engine.sh /engine/index.node")
    if not pathlib.Path(MODELS["base"]).exists():
        sh(f"curl -sL -o {MODELS['base']}.part '{BASE_URL}' && mv {MODELS['base']}.part {MODELS['base']}")
        vol.commit()
    return sh


@app.function(image=image, volumes={"/out": vol, "/v2": v2}, timeout=600)
def fetch_base():
    vol.reload()
    prepare()
    return {k: pathlib.Path(v).exists() for k, v in MODELS.items()}


@app.function(image=image, volumes={"/out": vol, "/v2": v2}, cpu=CPUS, memory=8192, timeout=3 * 3600)
def travel(job):
    model, shard = job
    sh = prepare()
    out = f"/tmp/{model}-{shard}.jsonl"
    path, env = path_env(model)
    sh(f"cd /root/ot && {env}EVAL_THREADS={CPUS} node eval/dist/run.cjs --model {path} --out {out} "
       f"--shard {shard}/{SHARDS} --no-refine > /tmp/log.txt 2>&1 || (tail -30 /tmp/log.txt; exit 1)")
    return model, pathlib.Path(out).read_text(encoding="utf-8")


@app.function(image=image, volumes={"/out": vol, "/v2": v2}, cpu=CPUS, memory=8192, timeout=3600)
def letter(job):
    model, seed, src = job
    sh = prepare()
    pathlib.Path("/tmp/src.txt").write_text(src, encoding="utf-8")
    path, env = path_env(model)
    if model.endswith("-line"):  # 파일 이름에 gemma가 없으면 앱이 문단 대신 줄 단위로 번역한다 (translator.ts paragraphMode)
        pathlib.Path("/tmp/m.gguf").unlink(missing_ok=True)
        pathlib.Path("/tmp/m.gguf").symlink_to(path)
        path = "/tmp/m.gguf"
    sh(f"cd /root/ot && {env}EVAL_SEED={seed} EVAL_THREADS={CPUS} node eval/dist/letter.cjs --model {path} "
       f"--src /tmp/src.txt --out /tmp/out.txt")
    return model, seed, pathlib.Path("/tmp/out.txt").read_text(encoding="utf-8")


@app.function(image=image, timeout=600)
def score(results: dict) -> dict:
    import subprocess
    out = {}
    for model in sorted(results):  # base 먼저 → lora 보고서에 base 대비 변화(괄호)가 붙는다
        p = pathlib.Path(f"/tmp/{model}.jsonl")
        p.write_text(results[model], encoding="utf-8")
        base = "--baseline /tmp/rep-base/summary.json" if model != "base" and "base" in results else ""
        subprocess.run(f"python /root/ot/eval/score.py {p} --out /tmp/rep-{model} --title {model} {base}", shell=True, check=True)
        out[model] = {"report": pathlib.Path(f"/tmp/rep-{model}/report.md").read_text(encoding="utf-8"),
                      "summary": json.loads(pathlib.Path(f"/tmp/rep-{model}/summary.json").read_text(encoding="utf-8"))}
    return out


@app.function(image=image, timeout=300)
def letter_chrf(hyp: str, ref: str) -> float:
    from sacrebleu.metrics import CHRF
    return round(CHRF().sentence_score(hyp, [ref]).score, 1)


@app.local_entrypoint()
def main(data_dir: str = ".", skip_travel: bool = False, letter_models: str = "base,lora", models: str = "base,lora"):
    """v2 비교: --models base,lora,qwen35-2b,gemma3-1b --letter-models base,lora,qwen35-2b,gemma3-1b"""
    run_models = models.split(",")
    d = pathlib.Path(data_dir)
    outdir = d / "eval_out"
    outdir.mkdir(exist_ok=True)
    print("모델 확인:", fetch_base.remote())
    src, ref = (d / "letter_ja.txt"), (d / "letter_ref_ko.txt")
    letters = {}
    if src.exists() and ref.exists():
        jobs = [(m, s, src.read_text(encoding="utf-8")) for m in letter_models.split(",") for s in SEEDS]
        for m, s, text in letter.map(jobs):
            (outdir / f"letter-{m}-seed{s}.txt").write_text(text, encoding="utf-8")
            letters.setdefault(m, []).append(letter_chrf.remote(text, ref.read_text(encoding="utf-8")))
    else:
        print("letter_ja.txt / letter_ref_ko.txt 가 없어 편지 평가는 건너뜀")
    summary = {}
    if not skip_travel:
        res = {m: "" for m in run_models}
        for m, text in travel.map([(m, s) for m in run_models for s in range(SHARDS)]):
            res[m] += text
        for m, r in score.remote(res).items():
            (outdir / f"travel-{m}.jsonl").write_text(res[m], encoding="utf-8")
            (outdir / f"travel-{m}-report.md").write_text(r["report"], encoding="utf-8")
            (outdir / f"travel-{m}-summary.json").write_text(json.dumps(r["summary"], ensure_ascii=False, indent=1), encoding="utf-8")
            summary[m] = r["summary"]
    print("\n===== 결과 =====")
    for m in letters:
        if True:
            print(f"[{m}] 편지 chrF: {letters[m]} → 평균 {sum(letters[m]) / len(letters[m]):.1f}")
    for m, s in summary.items():
        for dk, g in s["groups"].items():
            a, n = g["all"], g["natural"]
            print(f"[{m}] 여행 {dk}: chrF {a['chrf']} · 핵심어 {a['key_acc']}% · 무오류 {a['clean_rate']}% "
                  f"(실제 쓰임 방향만 chrF {n['chrf']})")
    print(f"\n파일: {outdir.resolve()}")
