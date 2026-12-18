"""6단계: 체크포인트마다 빠르게 채점해서 가장 좋은 것을 고른다 (GPU, 체크포인트당 1~2분).
  - 검증 세트(data/val.jsonl, 정답 = 선생 번역): 방향별 chrF
  - 편지(--letter-src/--letter-ref 가 있으면): 앱처럼 문단 단위로 번역해 chrF, 그리고 줄 수가 원문과 다른 문단 수(첫 줄 누락 등)

  python 06_ckpt_eval.py --model unsloth/Qwen3.5-2B --ckpts out/ckpt --letter-src letter_ja.txt --letter-ref letter_ref_ko.txt
결과: out/ckpt_scores.json (+ 화면 표). 폰 GGUF 기준 최종 평가는 modal_eval.py 로 따로 한다.
"""
import argparse, json, re
from pathlib import Path
from sacrebleu.metrics import CHRF
from common import DATA, read_jsonl
from prompts import system_prompt
from template import setup_template

ap = argparse.ArgumentParser()
ap.add_argument("--model", required=True, help="학생 원본 이름 (템플릿 계열 판단용)")
ap.add_argument("--ckpts", required=True, help="checkpoint-N 폴더들이 있는 곳")
ap.add_argument("--include-base", action="store_true", help="학습 전 원본도 채점 (비교 기준)")
ap.add_argument("--letter-src")
ap.add_argument("--letter-ref")
ap.add_argument("--letter-ctx", action="store_true", help="편지 문단을 앱처럼 앞 문단 2개를 문맥 턴으로 넣고 차례대로 번역")
ap.add_argument("--n-val", type=int, default=300)
ap.add_argument("--batch", type=int, default=32)
ap.add_argument("--out", default="out/ckpt_scores.json")
a = ap.parse_args()

from unsloth import FastModel

chrf = CHRF()
val = read_jsonl(DATA / "val.jsonl")[:a.n_val]
paras = []
if a.letter_src and a.letter_ref:
    src_text = Path(a.letter_src).read_text(encoding="utf-8").strip()
    ref_text = Path(a.letter_ref).read_text(encoding="utf-8").strip()
    paras = [p.strip() for p in re.split(r"\n[ \t]*\n\s*", src_text) if p.strip()]


def generate(model, tok, render, convs):
    tok.padding_side = "left"
    outs = []
    for i in range(0, len(convs), a.batch):
        prompts = [render.prompt(c) for c in convs[i:i + a.batch]]
        enc = tok(prompts, return_tensors="pt", padding=True, add_special_tokens=False).to(model.device)
        gen = model.generate(**enc, max_new_tokens=768, do_sample=False)
        for g in gen[:, enc["input_ids"].shape[1]:]:
            t = tok.decode(g, skip_special_tokens=True)
            outs.append(re.sub(r"<think>[\s\S]*?</think>", "", t).strip())
    return outs


def score(path):
    model, tok = FastModel.from_pretrained(path, max_seq_length=2048, load_in_4bit=False, load_in_16bit=True)
    FastModel.for_inference(model)
    tok, render, _ = setup_template(a.model, tok)
    tok = getattr(tok, "tokenizer", tok)  # 프로세서면 안쪽 토크나이저
    res = {}
    hyps = generate(model, tok, render, [m["messages"][:2] for m in val])
    by = {}
    for m, h in zip(val, hyps):
        d = re.search(r"professional (\w+)-to-(\w+)", m["messages"][0]["content"]).groups()
        by.setdefault("-".join(d), ([], []))
        by["-".join(d)][0].append(h)
        by["-".join(d)][1].append(m["messages"][2]["content"])
    for d, (h, r) in by.items():
        res[f"val {d}"] = round(chrf.corpus_score(h, [r]).score, 1)
    if paras:
        sysm = lambda p: {"role": "system", "content": system_prompt("ja", "ko", p, True)}
        if a.letter_ctx:
            outs = []
            for p in paras:
                turns = [t for x, y in list(zip(paras, outs))[-2:] for t in
                         ({"role": "user", "content": x}, {"role": "assistant", "content": y})]
                outs += generate(model, tok, render, [[sysm(p), *turns, {"role": "user", "content": p}]])
        else:
            outs = generate(model, tok, render, [[sysm(p), {"role": "user", "content": p}] for p in paras])
        res["letter chrF"] = round(chrf.sentence_score("\n\n".join(outs), [ref_text]).score, 1)
        res["letter line mismatch"] = sum(p.count("\n") != o.count("\n") for p, o in zip(paras, outs))
    del model
    import torch
    torch.cuda.empty_cache()
    return res


ckpts = sorted(Path(a.ckpts).glob("checkpoint-*"), key=lambda p: int(p.name.split("-")[1]))
targets = ([("base", a.model)] if a.include_base else []) + [(p.name, str(p)) for p in ckpts]
scores = {}
for name, path in targets:
    scores[name] = score(path)
    print(name, scores[name], flush=True)
Path(a.out).parent.mkdir(parents=True, exist_ok=True)
Path(a.out).write_text(json.dumps(scores, ensure_ascii=False, indent=1), encoding="utf-8")
key = "letter chrF" if paras else next(iter(next(iter(scores.values()))))
best = max((n for n in scores if n != "base"), key=lambda n: scores[n].get(key, 0), default=None)
print(f"\n가장 좋은 체크포인트 ({key} 기준): {best}")
