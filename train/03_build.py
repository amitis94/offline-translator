"""3단계: 걸러 내고 학습/검증 세트로 나눈다. data/pairs.jsonl → data/train.jsonl, data/val.jsonl (messages 형식)

외부에서 만든 정답(Gemini 등)도 --pairs 로 함께 넣을 수 있다. 형식은 README의 "외부 정답 데이터 형식" 참고.
  python 03_build.py --pairs data/pairs.jsonl data/gemini.jsonl

걸러 내는 기준: 다른 언어 문자가 섞임, 설명문 누출, 길이 비율 이상, 역번역 chrF 낮음(뜻이 바뀐 번역), 중복
"""
import argparse, random, re
from common import DATA, HANGUL, KANA_KANJI, LeakGuard, eval_sentences, norm, read_jsonl, write_jsonl
from prompts import system_prompt

LEAK = re.compile(r"(translation|translate|번역|翻訳|note:|참고:|\*\*)", re.I)
RATIO = {("ja", "ko"): (0.6, 2.0), ("ko", "ja"): (0.5, 1.7), ("ja", "en"): (1.0, 6.0),
         ("ko", "en"): (1.0, 6.0), ("en", "ko"): (0.15, 1.0), ("en", "ja"): (0.15, 1.0)}


def ok(p, min_rt):
    s, t, out = p["src"], p["tgt"], p["target"]
    if not out or LEAK.search(out) and not LEAK.search(p["source"]):
        return False
    if t == "ko" and KANA_KANJI.search(out):
        return False
    if t == "ja" and HANGUL.search(out):
        return False
    if t == "en" and (HANGUL.search(out) or KANA_KANJI.search(out)):
        return False
    lo, hi = RATIO[(s, t)]
    r = len(norm(out)) / max(1, len(norm(p["source"])))
    # 외부 정답에는 역번역 점수가 없을 수 있다 (없으면 이 기준은 건너뛴다)
    return lo <= r <= hi and p.get("rt_chrf", 100) >= min_rt


def load(paths):
    rows = []
    for path in paths:
        for i, p in enumerate(read_jsonl(path)):
            if "letter" not in p:  # 외부 형식: style = "letter" | "chat"
                p["letter"] = p.get("style") == "letter"
            p.setdefault("id", f"{path}:{i}")
            rows.append(p)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-rt", type=float, default=35, help="역번역 chrF 최소값 (35~45 사이에서 조절)")
    ap.add_argument("--val", type=int, default=300)
    ap.add_argument("--pairs", nargs="+", default=[str(DATA / "pairs.jsonl")])
    ap.add_argument("--exclude", nargs="*", default=[], help="평가용 원문 파일 (편지 원문 등)")
    a = ap.parse_args()
    guard = LeakGuard(eval_sentences(a.exclude))
    pairs = [p for p in load(a.pairs) if not guard.leaks(p["source"]) and not guard.leaks(p["target"])]
    seen, keep = set(), []
    for p in pairs:
        k = (p["src"], p["tgt"], norm(p["source"]))
        if k not in seen and ok(p, a.min_rt):
            seen.add(k)
            keep.append(p)
    print(f"kept {len(keep)}/{len(pairs)}")
    for d in sorted({(p['src'], p['tgt']) for p in keep}):
        print(" ", "-".join(d), sum((p["src"], p["tgt"]) == d for p in keep))
    random.Random(1).shuffle(keep)
    rows = [{"messages": [
        {"role": "system", "content": system_prompt(p["src"], p["tgt"], p["source"], p["letter"])},
        {"role": "user", "content": p["source"]},
        {"role": "assistant", "content": p["target"]}]} for p in keep]
    write_jsonl(DATA / "val.jsonl", rows[:a.val])
    write_jsonl(DATA / "train.jsonl", rows[a.val:])
    write_jsonl(DATA / "rejected_sample.jsonl", [p for p in pairs if not ok(p, a.min_rt)][:200])
    print("train", len(rows) - a.val, "val", a.val)


if __name__ == "__main__":
    main()
