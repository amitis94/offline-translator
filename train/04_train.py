"""4단계: Unsloth로 Gemma 4 E2B LoRA 학습 → out/lora (어댑터), out/merged (16비트 병합본)

  python 04_train.py --bench            # 30스텝만 돌려 이 GPU에서의 전체 예상 시간을 출력 (먼저 이걸로 확인)
  python 04_train.py                    # 본 학습 (기본 1 에폭)
  python 04_train.py --4bit             # VRAM 8~10GB 카드: QLoRA
"""
import argparse, math, time
from common import DATA, HERE

ap = argparse.ArgumentParser()
ap.add_argument("--model", default="unsloth/gemma-4-E2B-it")
ap.add_argument("--epochs", type=float, default=1.0)
ap.add_argument("--lr", type=float, default=1e-4)
ap.add_argument("--rank", type=int, default=16)
ap.add_argument("--batch", type=int, default=8)
ap.add_argument("--accum", type=int, default=2)
ap.add_argument("--max-len", type=int, default=1536)
ap.add_argument("--4bit", dest="four_bit", action="store_true")
ap.add_argument("--bench", action="store_true")
ap.add_argument("--out", default=str(HERE / "out"))
a = ap.parse_args()

from unsloth import FastModel
from unsloth.chat_templates import get_chat_template, train_on_responses_only
from datasets import load_dataset
from transformers import TrainerCallback
from trl import SFTConfig, SFTTrainer

model, tok = FastModel.from_pretrained(a.model, max_seq_length=a.max_len, load_in_4bit=a.four_bit,
                                       load_in_16bit=not a.four_bit, full_finetuning=False)
model = FastModel.get_peft_model(
    model, finetune_vision_layers=False, finetune_language_layers=True, finetune_attention_modules=True,
    finetune_mlp_modules=True, r=a.rank, lora_alpha=a.rank, lora_dropout=0, bias="none", random_state=3407)
tok = get_chat_template(tok, chat_template="gemma-4")  # 앱은 사고 모드를 끄고 쓴다 → 비사고 템플릿


def fmt(batch):
    texts = [tok.apply_chat_template(m, tokenize=False, add_generation_prompt=False).removeprefix("<bos>")
             for m in batch["messages"]]
    return {"text": texts}


ds = load_dataset("json", data_files={"train": str(DATA / "train.jsonl"), "val": str(DATA / "val.jsonl")})
ds = ds.map(fmt, batched=True, remove_columns=["messages"])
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


trainer = SFTTrainer(
    model=model, tokenizer=tok, train_dataset=ds["train"], eval_dataset=ds["val"], callbacks=[Eta()],
    args=SFTConfig(dataset_text_field="text", per_device_train_batch_size=a.batch, gradient_accumulation_steps=a.accum,
                   warmup_steps=20, max_steps=total, learning_rate=a.lr, lr_scheduler_type="cosine",
                   optim="adamw_8bit", weight_decay=0.01, logging_steps=10, eval_strategy="no" if a.bench else "steps",
                   eval_steps=max(50, total // 6), save_strategy="no", seed=3407, max_length=a.max_len,
                   output_dir=a.out + "/ckpt", report_to="none", bf16=True))
trainer = train_on_responses_only(trainer, instruction_part="<|turn>user\n", response_part="<|turn>model\n")
trainer.train()
if a.bench:
    raise SystemExit("벤치마크 끝. 위 [ETA] 줄이 이 PC의 예상 학습 시간입니다.")

model.save_pretrained(a.out + "/lora")
tok.save_pretrained(a.out + "/lora")
model.save_pretrained_merged(a.out + "/merged", tok, save_method="merged_16bit")
print("saved", a.out + "/merged")
