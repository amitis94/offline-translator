"""v2: 선생(Gemma 4 31B) → 작은 학생(1~2B) 증류를 Modal에서 단계별로 돌린다. 결과는 Modal 볼륨 distill-v2 에 남는다.

PC에서 (C:\\lora 에 gemini.jsonl, slang.reviewed.jsonl, letter_ja.txt, letter_ref_ko.txt 가 있다고 할 때):
  modal run train/modal_distill.py --step gen --data-dir C:\\lora --scale 0.02 --tag sample   # ① 소량 시험 (H100 약 20분, 약 $1.5)
  modal run train/modal_distill.py --step build --data-dir C:\\lora --tag sample                # ② 정제 → C:\\lora\\v2-sample\\ 에 통계·샘플
  modal run --detach train/modal_distill.py --step gen --data-dir C:\\lora --tag full           # ③ 본 생성 (H100 3~4시간, 창 닫아도 계속)
  modal run train/modal_distill.py --step build --data-dir C:\\lora --tag full
  modal run --detach train/modal_distill.py --step train --data-dir C:\\lora --tag full --student qwen35-2b   # ④ 학습 + 체크포인트 채점
  modal run train/modal_distill.py --step eval --data-dir C:\\lora --tag full --student qwen35-2b  # 채점만 다시 (학습 X)
  modal run train/modal_distill.py --step export --tag full --student qwen35-2b --ckpt checkpoint-3000      # ⑤ 고른 체크포인트 → GGUF
  modal volume get distill-v2 gguf/qwen35-2b-ko-ja-Q4_K_M.gguf .

학생 이름(--student): qwen35-2b, gemma3-1b, qwen3-1.7b, qwen35-0.8b (STUDENTS 참고).
끊기면 같은 명령을 다시 실행하면 이어서 한다 (gen 단계는 끝난 번역을 건너뛴다).
"""
import os
import pathlib

import modal

BRANCH = "claude/project-thread-4wk5yg"
TEACHER = "google/gemma-4-31B-it"
INPUTS = ("gemini.jsonl", "slang.reviewed.jsonl", "letter_ja.txt", "letter_ref_ko.txt")
# 이름: (HF 모델, 04_train.py 추가 인자)
STUDENTS = {
    "qwen35-2b": ("unsloth/Qwen3.5-2B", "--rank 32 --lr 2e-4"),
    "qwen35-0.8b": ("unsloth/Qwen3.5-0.8B", "--rank 32 --lr 2e-4"),
    "gemma3-1b": ("unsloth/gemma-3-1b-it", "--rank 32 --lr 2e-4"),
    "qwen3-1.7b": ("unsloth/Qwen3-1.7B", "--rank 32 --lr 2e-4"),
}

app = modal.App("ko-ja-distill-v2")
vol = modal.Volume.from_name("distill-v2", create_if_missing=True)
hf = modal.Secret.from_dict({"HF_TOKEN": os.environ.get("HF_TOKEN", "")})  # 게이트 모델이 있으면 PC에서 HF_TOKEN 을 설정
base = modal.Image.debian_slim(python_version="3.11").apt_install("git", "cmake", "build-essential", "curl")
gen_image = base.pip_install("vllm", "openai>=1.40", "requests", "sacrebleu>=2.4", "tqdm", "datasets", "datasketch") \
    .env({"HF_HOME": "/v2/hf-cache"})
train_image = base.pip_install("unsloth", "sacrebleu", "datasets", "datasketch").env({"HF_HOME": "/v2/hf-cache"})


def sh(cmd):
    import subprocess
    print(f"\n$ {cmd}", flush=True)
    subprocess.run(cmd, shell=True, check=True)


def checkout(branch):
    if not pathlib.Path("/root/ot").exists():
        sh(f"git clone -q -b {branch} https://github.com/amitis94/offline-translator /root/ot")


def put_inputs(files: dict):
    d = pathlib.Path("/root/in")
    d.mkdir(exist_ok=True)
    for name, data in files.items():
        (d / name).write_bytes(data)
    return d


def committer(every=300):
    """긴 작업 중에도 볼륨에 주기적으로 저장 (중간에 끊겨도 이어서 할 수 있게)"""
    import threading, time

    def loop():
        while True:
            time.sleep(every)
            try:
                vol.commit()
            except Exception as e:
                print("commit 실패(무시):", e)
    threading.Thread(target=loop, daemon=True).start()


@app.function(image=gen_image, gpu="H100", timeout=8 * 3600, volumes={"/v2": vol}, secrets=[hf])
def gen(files: dict, tag: str, scale: float, branch: str, source_args: str = "", fix_lang: bool = False):
    import subprocess, time, urllib.request
    checkout(branch)
    inp = put_inputs(files)
    data = pathlib.Path(f"/v2/data/{tag}")
    data.mkdir(parents=True, exist_ok=True)
    committer()
    # 31B를 FP8로 올리면 KV 캐시 여유가 커져 동시 요청을 많이 받는다. 시스템 프롬프트가 같아 prefix 캐시 효과가 크다
    server = subprocess.Popen(f"vllm serve {TEACHER} --quantization fp8 --max-model-len 4096 --gpu-memory-utilization 0.92 "
                              f"--enable-prefix-caching --max-num-seqs 256 --served-model-name teacher", shell=True)
    for _ in range(180):
        try:
            urllib.request.urlopen("http://localhost:8000/health", timeout=5)
            break
        except Exception:
            if server.poll() is not None:
                raise SystemExit("vLLM 서버가 떴다가 죽었습니다. 위 로그 확인")
            time.sleep(10)
    t = f"cd /root/ot/train && TRAIN_DATA={data} "
    exclude = f"--exclude {inp}/letter_ja.txt" if (inp / "letter_ja.txt").exists() else ""
    reuse = " ".join(str(inp / f) for f in ("gemini.jsonl", "slang.reviewed.jsonl") if (inp / f).exists())
    if not (data / "sources.jsonl").exists():
        if source_args:  # 예: 여행 장면만 추가로 만들 때 "--travel 1300 --tatoeba-ja 0 ..."
            sh(t + f"python 01_sources.py {source_args} --scale {scale} --teacher teacher {exclude}")
        else:
            sh(t + f"python 01_sources.py --reuse {reuse} --scale {scale} --teacher teacher {exclude}")
        vol.commit()
    if fix_lang:  # 언어가 잘못 붙은 원문을 고쳐 새 방향으로 다시 번역 (끝난 번역은 건너뜀)
        sh(t + "python fix_lang.py")
    t0 = time.time()
    sh(t + "python 02_translate.py --teacher teacher --workers 192")
    print(f"번역·역번역·채점 {(time.time() - t0) / 60:.0f}분")
    server.terminate()
    vol.commit()


@app.function(image=gen_image, cpu=4, memory=8192, timeout=3600, volumes={"/v2": vol})
def build(files: dict, tag: str, min_rt: float, min_judge: int, branch: str, merge: str = ""):
    checkout(branch)
    inp = put_inputs(files)
    data = f"/v2/data/{tag}"
    exclude = f"--exclude {inp}/letter_ja.txt" if (inp / "letter_ja.txt").exists() else ""
    pathlib.Path(data).mkdir(parents=True, exist_ok=True)
    # --merge full,travel: 여러 gen 결과를 합쳐 새 tag 로 정제 (예: tag=full2)
    pairs = " ".join(f"/v2/data/{m}/pairs.jsonl" for m in merge.split(",")) if merge else f"{data}/pairs.jsonl"
    sh(f"cd /root/ot/train && TRAIN_DATA={data} python 03_build.py --pairs {pairs} "
       f"--min-rt {min_rt} --min-judge {min_judge} {exclude}")
    vol.commit()
    p = pathlib.Path(data)
    return {n: (p / n).read_bytes() for n in ("filter_stats.json", "rejected_sample.jsonl") if (p / n).exists()} | \
        {"kept_sample.jsonl": b"".join((p / "kept.jsonl").read_bytes().splitlines(keepends=True)[:300])}


@app.function(image=train_image, gpu="A100-80GB", memory=65536, timeout=6 * 3600, volumes={"/v2": vol}, secrets=[hf])
def train(files: dict, tag: str, student: str, epochs: float, extra: str, bench: bool, branch: str, eval_only: bool = False,
          letter_ctx: bool = False):
    checkout(branch)
    inp = put_inputs(files)
    model, args = STUDENTS[student]
    run = f"/v2/runs/{tag}-{student}"
    committer()
    t = f"cd /root/ot/train && TRAIN_DATA=/v2/data/{tag} "
    if bench:
        sh(t + f"python 04_train.py --model {model} {args} {extra} --bench --out /root/out || true")
        return {}
    if not eval_only:
        sh(t + f"python 04_train.py --model {model} {args} {extra} --epochs {epochs} --save-steps 500 --no-merge --out {run}")
        vol.commit()
    letter = f"--letter-src {inp}/letter_ja.txt --letter-ref {inp}/letter_ref_ko.txt" if (inp / "letter_ref_ko.txt").exists() else ""
    ctx = "--letter-ctx" if letter_ctx else ""
    sh(t + f"python 06_ckpt_eval.py --model {model} --ckpts {run}/ckpt --include-base {letter} {ctx} --out {run}/ckpt_scores.json")
    vol.commit()
    return {"ckpt_scores.json": pathlib.Path(f"{run}/ckpt_scores.json").read_bytes()}


@app.function(image=train_image, gpu="A100-80GB", memory=65536, timeout=2 * 3600, volumes={"/v2": vol}, secrets=[hf])
def export(tag: str, student: str, ckpt: str, branch: str, name: str = ""):
    checkout(branch)
    run = f"/v2/runs/{tag}-{student}"
    src = f"{run}/ckpt/{ckpt}"
    name = name or student  # 문맥 포함 학습 모델은 이름에 ctx 를 넣는다 (앱이 파일 이름으로 앞 문단 문맥을 켬)
    gguf = f"/v2/gguf/{name}-ko-ja-Q4_K_M.gguf"
    pathlib.Path("/v2/gguf").mkdir(exist_ok=True)
    if pathlib.Path(src, "adapter_config.json").exists():  # LoRA → 16비트 병합
        sh(f"cd /root/ot/train && python merge_lora.py {src} /root/merged")
        src = "/root/merged"
    sh(f"cd /root && bash /root/ot/train/05_gguf.sh {src} /root/out.gguf && cp /root/out.gguf {gguf} "
       f"&& cp /root/out-f16.gguf /v2/gguf/{name}-ko-ja-f16.gguf && ls -lh /v2/gguf")
    vol.commit()
    print(f"\n완료: modal volume get distill-v2 gguf/{name}-ko-ja-Q4_K_M.gguf .")


@app.local_entrypoint()
def main(step: str, data_dir: str = ".", tag: str = "sample", scale: float = 1.0, student: str = "qwen35-2b",
         source_args: str = "", merge: str = "", fix_lang: bool = False, letter_ctx: bool = False, name: str = "",
         epochs: float = 2.0, extra: str = "", bench: bool = False, ckpt: str = "", min_rt: float = 35,
         min_judge: int = 4, branch: str = BRANCH):
    d = pathlib.Path(data_dir)
    files = {f: (d / f).read_bytes() for f in INPUTS if (d / f).exists()}
    print("올리는 파일:", sorted(files))
    out = d / f"v2-{tag}"
    if step == "gen":
        gen.remote(files, tag, scale, branch, source_args, fix_lang)
    elif step == "build":
        out.mkdir(exist_ok=True)
        for n, b in build.remote(files, tag, min_rt, min_judge, branch, merge).items():
            (out / n).write_bytes(b)
        print((out / "filter_stats.json").read_text(encoding="utf-8"))
        print(f"샘플: {out.resolve()}")
    elif step in ("train", "eval"):  # eval: 학습은 건너뛰고 저장된 체크포인트만 채점
        out.mkdir(exist_ok=True)
        for n, b in train.remote(files, tag, student, epochs, extra, bench, branch, step == "eval", letter_ctx).items():
            (out / f"{student}-{n}").write_bytes(b)
            print(b.decode("utf-8"))
    elif step == "export":
        if not ckpt:
            raise SystemExit("--ckpt checkpoint-N 을 주세요 (train 단계 결과의 가장 좋은 체크포인트)")
        export.remote(tag, student, ckpt, branch, name)
    else:
        raise SystemExit("--step 은 gen / build / train / eval / export 중 하나")
