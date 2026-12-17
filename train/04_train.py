"""4단계: Unsloth로 번역 모델 학습 → out/lora (어댑터), out/merged (16비트 병합본), out/ckpt/checkpoint-N (중간 저장)

  python 04_train.py --bench                                   # 30스텝만 돌려 이 GPU에서의 전체 예상 시간을 출력
  python 04_train.py                                           # v1: Gemma 4 E2B LoRA (1 에폭)
  python 04_train.py --model unsloth/Qwen3.5-2B --epochs 2 --rank 32 --lr 2e-4      # v2: 작은 학생 모델 증류
  python 04_train.py --model unsloth/gemma-3-1b-it --full --lr 2e-5 --epochs 2       # v2: 전체 미세조정
  python 04_train.py --4bit                                    # VRAM 8~10GB 카드: QLoRA

v2 증류는 선생(Gemma 4 31B)의 번역을 정답으로 학생을 학습한다 (시퀀스 수준 지식 증류).
--save-steps 마다 체크포인트를 남기고, 06_ckpt_eval.py 로 체크포인트별 점수를 매겨 가장 좋은 것을 고른다.
"""
import argparse, math, time
from common import DATA, HERE

ap = argparse.ArgumentParser()
ap.add_argument("--model", default="unsloth/gemma-4-E2B-it")
ap.add_argument("--epochs", type=float, default=1.0)
ap.add_argument("--lr", type=float, default=1e-4)
ap.add_argument("--rank", type=int, default=16)
ap.add_argument("--full", action="store_true", help="LoRA 대신 전체 미세조정 (1~2B 모델용)")
ap.add_argument("--batch", type=int, default=8)
ap.add_argument("--accum", type=int, default=2)
ap.add_argument("--max-len", type=int, default=1536)
ap.add_argument("--save-steps", type=int, default=0, help="0이면 중간 저장 안 함 (v1 기본). v2는 500 권장")
ap.add_argument("--no-merge", action="store_true", help="마지막에 16비트 병합본을 만들지 않는다 (체크포인트를 고른 뒤 병합)")
ap.add_argument("--4bit", dest="four_bit", action="store_true")
ap.add_argument("--bench", action="store_true")
ap.add_argument("--out", default=str(HERE / "out"))
a = ap.parse_args()

from unsloth import FastModel
from unsloth.chat_templates import train_on_responses_only
from datasets import load_dataset
from transformers import TrainerCallback
from trl import SFTConfig, SFTTrainer
from template import setup_template

model, tok = FastModel.from_pretrained(a.model, max_seq_length=a.max_len, load_in_4bit=a.four_bit and not a.full,
                                       load_in_16bit=not a.four_bit, full_finetuning=a.full)
if not a.full:
    model = FastModel.get_peft_model(
        model, finetune_vision_layers=False, finetune_language_layers=True, finetune_attention_modules=True,
        finetune_mlp_modules=True, r=a.rank, lora_alpha=a.rank, lora_dropout=0, bias="none", random_state=3407)
tok, render, (user_part, model_part) = setup_template(a.model, tok)


def fmt(batch):
    return {"text": [render(m) for m in batch["messages"]]}


ds = load_dataset("json", data_files={"train": str(DATA / "train.jsonl"), "val": str(DATA / "val.jsonl")})
ds = ds.map(fmt, batched=True, remove_columns=["messages"])
print("예시:\n" + ds["train"][0]["text"][-400:])
steps_per_epoch = math.ceil(len(ds["train"]) / (a.batch * a.accum))
total = 30 if a.bench else int(steps_per_epoch * a.epochs)


class Eta(TrainerCallback):
    def on_step_end(self, args, state, control, **kw):
        if state.global_step == 5:
            self.t0 = time.time()
        if state.global_step in (15, 30) or state.global_step % 50 == 0 and state.global_step > 5:
            per = (time.time() - self.t0) / (state.global_step - 5)
            full = per * int(steps_per_epoch * a.epochs)
            print(f"\n[ETA] {per:.2f}s/step · 본 학습({int(steps_per_epoch * a.epochs)}스텝) 예상 {full / 60:.0f}분")


save = a.save_steps and not a.bench
trainer = SFTTrainer(
    model=model, tokenizer=tok, train_dataset=ds["train"], eval_dataset=ds["val"], callbacks=[Eta()],
    args=SFTConfig(dataset_text_field="text", per_device_train_batch_size=a.batch, gradient_accumulation_steps=a.accum,
                   warmup_steps=20, max_steps=total, learning_rate=a.lr, lr_scheduler_type="cosine",
                   optim="adamw_8bit", weight_decay=0.01, logging_steps=10, eval_strategy="no" if a.bench else "steps",
                   eval_steps=a.save_steps if save else max(50, total // 6),
                   save_strategy="steps" if save else "no", save_steps=a.save_steps or 500, save_only_model=True,
                   seed=3407, max_length=a.max_len, output_dir=a.out + "/ckpt", report_to="none", bf16=True))
trainer = train_on_responses_only(trainer, instruction_part=user_part, response_part=model_part)
trainer.train()
if a.bench:
    raise SystemExit("벤치마크 끝. 위 [ETA] 줄이 이 PC의 예상 학습 시간입니다.")

final = a.out + ("/full" if a.full else "/lora")
model.save_pretrained(final)
tok.save_pretrained(final)
if not a.no_merge:
    if a.full:
        print("전체 미세조정: 병합 없이", final, "를 그대로 GGUF로 변환")
    else:
        model.save_pretrained_merged(a.out + "/merged", tok, save_method="merged_16bit")
        print("saved", a.out + "/merged")
