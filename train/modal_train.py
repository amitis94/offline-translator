"""Modal(클라우드 GPU)에서 LoRA 학습 → 폰용 GGUF까지 한 번에. 결과는 Modal 볼륨 gemma4-lora-out 에 남는다.

PC에서 (Windows PowerShell 또는 Anaconda Prompt):
  pip install modal
  modal setup                                           # 브라우저가 열리면 로그인 (처음 한 번)
  modal run train/modal_train.py --data-dir C:\\lora --bench     # 5~10분: 예상 학습 시간만 확인
  modal run train/modal_train.py --data-dir C:\\lora             # 본 학습 + GGUF (약 1~1.5시간)
  modal run train/modal_train.py --convert-only                  # 학습은 됐는데 변환만 실패했을 때
  modal volume get gemma4-lora-out gemma4-e2b-ko-lora-Q4_K_M.gguf .   # 결과 GGUF 내려받기 (3.2GB)

--data-dir 폴더에는 gemini.jsonl 과 slang.reviewed.jsonl 을 둔다.
GPU 바꾸기: --gpu L40S / H100. T4·L4·A10은 메모리나 bf16 문제로 쓰지 않는다.
Modal은 GPU를 쓰려면 결제 수단 등록이 필요하다. 매달 $30 크레딧이 먼저 차감되고, Usage & Billing에서 Spend limit을 $0으로 두면
크레딧을 넘는 순간 멈춰서 실제 청구가 생기지 않는다.
실행 중 PC 창을 닫으면 멈춘다. 창을 닫아도 계속 돌게 하려면 `modal run --detach ...`.
"""
import pathlib

import modal

BRANCH = "claude/project-thread-489s1z"
FILES = ("gemini.jsonl", "slang.reviewed.jsonl")
GGUF = "gemma4-e2b-ko-lora-Q4_K_M.gguf"

app = modal.App("gemma4-ko-lora")
vol = modal.Volume.from_name("gemma4-lora-out", create_if_missing=True)
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("git", "cmake", "build-essential")
    .pip_install("unsloth", "sacrebleu", "datasets")
    .env({"HF_HOME": "/out/hf-cache", "TRAIN_DATA": "/root/data"})  # 모델 캐시를 볼륨에 둬서 다시 돌릴 때 빠르게
)


@app.function(image=image, gpu="A100-80GB", memory=65536, timeout=4 * 3600, volumes={"/out": vol})
def train(files: dict, bench: bool, epochs: float, branch: str, convert_only: bool = False):
    import subprocess

    def sh(cmd):
        print(f"\n$ {cmd}", flush=True)
        subprocess.run(cmd, shell=True, check=True)

    sh(f"git clone -q -b {branch} https://github.com/amitis94/offline-translator /root/ot")
    if convert_only:  # 학습은 끝났고 변환만 다시: 볼륨의 어댑터로 병합 → GGUF
        sh("cd /root/ot/train && python merge_lora.py /out/lora /root/out/merged")
        sh(f"cd /root && bash /root/ot/train/05_gguf.sh /root/out/merged /root/out/{GGUF}")
        sh(f"cp /root/out/{GGUF} /out/{GGUF} && ls -lh /out")
        vol.commit()
        print(f"\n완료: modal volume get gemma4-lora-out {GGUF} .")
        return
    inp = pathlib.Path("/root/in")
    inp.mkdir()
    for name, data in files.items():
        (inp / name).write_bytes(data)
    t = "cd /root/ot/train && "
    sh(t + "python 03_build.py --pairs /root/in/gemini.jsonl /root/in/slang.reviewed.jsonl:2")
    if bench:
        sh(t + "python 04_train.py --bench || true")  # 벤치마크는 일부러 끝에서 종료 코드를 낸다
        return
    sh(t + f"python 04_train.py --out /root/out --epochs {epochs}")
    sh("rm -rf /out/lora && cp -r /root/out/lora /out/lora")  # 어댑터도 보관 (변환이 실패해도 다시 안 돌려도 되게)
    vol.commit()
    sh(f"cd /root && bash /root/ot/train/05_gguf.sh /root/out/merged /root/out/{GGUF}")
    sh(f"cp /root/out/{GGUF} /out/{GGUF} && ls -lh /out")
    vol.commit()
    print(f"\n완료: modal volume get gemma4-lora-out {GGUF} .")


@app.local_entrypoint()
def main(data_dir: str = ".", bench: bool = False, epochs: float = 1.0, branch: str = BRANCH, gpu: str = "A100-80GB",
         convert_only: bool = False):
    d = pathlib.Path(data_dir)
    missing = [f for f in FILES if not (d / f).exists()]
    if missing and not convert_only:
        raise SystemExit(f"{d.resolve()} 에 {missing} 파일이 없습니다")
    fn = train if gpu == "A100-80GB" else train.with_options(gpu=gpu)  # 예: --gpu L40S (48GB, 더 싸고 조금 느림)
    files = {} if convert_only else {f: (d / f).read_bytes() for f in FILES}
    fn.remote(files, bench, epochs, branch, convert_only)
