"""저장해 둔 LoRA 어댑터 + 원본 모델 → 16비트 병합본 (변환만 다시 할 때)
  python merge_lora.py /out/lora /root/out/merged"""
import sys
from unsloth import FastModel

lora, out = sys.argv[1], sys.argv[2]
model, tok = FastModel.from_pretrained(lora, max_seq_length=1536, load_in_4bit=False, load_in_16bit=True)
model.save_pretrained_merged(out, tok, save_method="merged_16bit")
print("merged", out)
