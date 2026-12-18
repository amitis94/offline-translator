"""sources.jsonl 의 언어 표시를 실제 문자에 맞게 고친다 (여행 문장 언어 오표시 복구용). 고친 행은 02_translate.py 가 새 방향으로 다시 번역한다.
  TRAIN_DATA=/v2/data/travel python fix_lang.py"""
from common import DATA, read_jsonl, write_jsonl
import importlib

script_lang = importlib.import_module("01_sources").script_lang
rows, fixed, dropped = [], 0, 0
for r in read_jsonl(DATA / "sources.jsonl"):
    lang = script_lang(r["text"])
    if lang is None:
        dropped += 1
        continue
    if lang != r["lang"]:
        r = dict(r, lang=lang, id=r["id"] + "-fix")
        fixed += 1
    rows.append(r)
write_jsonl(DATA / "sources.jsonl", rows)
print(f"fixed {fixed}, dropped {dropped}, total {len(rows)}")
