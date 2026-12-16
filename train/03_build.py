"""3단계: 걸러 내고 학습/검증 세트로 나눈다. data/pairs.jsonl → data/train.jsonl, data/val.jsonl (messages 형식)

외부에서 만든 정답(Gemini 등)도 --pairs 로 함께 넣을 수 있다. 형식은 README의 "외부 정답 데이터 형식" 참고.
  python 03_build.py --pairs data/pairs.jsonl data/gemini.jsonl

걸러 내는 기준: 다른 언어 문자가 섞임, 설명문 누출, 길이 비율 이상, 역번역 chrF 낮음(뜻이 바뀐 번역), 중복
"""
import argparse, random, re
from common import DATA, HANGUL, KANA_KANJI, LeakGuard, eval_sentences, norm, read_jsonl, write_jsonl
from prompts import system_prompt

LEAK = re.compile(r"(translation|translate|번역|翻訳|note:|참고:|\*\*)", re.I)
# です/ます 원문을 반말로 옮긴 일→한 쌍: 앱 규칙(です/ます → 해요체)과 어긋나 존댓말이 무너지는 원인이 된다
JA_POLITE = re.compile(r"(です|ます|ました|でした|ません|ください|でしょう|ましょう)[。？！?!」）\s]*$")
KO_POLITE = re.compile(r"(요|니다|니까|세요|시오|죠)[.?!。~…\s\"')]*$")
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
    if s == "ja" and t == "ko" and JA_POLITE.search(p["source"].strip()) and not KO_POLITE.search(out.strip()):
        return False
    lo, hi = RATIO[(s, t)]
    r = len(norm(out)) / max(1, len(norm(p["source"])))
    # 외부 정답에는 역번역 점수가 없을 수 있다 (없으면 이 기준은 건너뛴다)
    return lo <= r <= hi and p.get("rt_chrf", 100) >= min_rt


def load(paths):
    rows = []
    for spec in paths:
        path, _, rep = spec.partition(":")  # "data/letters.jsonl:3" = 3번 넣어 비중을 높인다
        base = read_jsonl(path)
        for r in range(int(rep or 1)):
            for i, p in enumerate(base):
                p = dict(p, rep=r)
                if "letter" not in p:  # 외부 형식: style = "letter" | "chat"
                    p["letter"] = p.get("style") == "letter"
                p.setdefault("id", f"{path}:{i}")
                rows.append(p)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-rt", type=float, default=0, help="역번역 chrF 최소값. 짧은 문장은 맞는 번역도 20~30이 흔해 Gemini 데이터에는 0(끔) 권장")
    ap.add_argument("--val", type=int, default=300)
    ap.add_argument("--pairs", nargs="+", default=[str(DATA / "pairs.jsonl")])
    ap.add_argument("--exclude", nargs="*", default=[], help="평가용 원문 파일 (편지 원문 등)")
    a = ap.parse_args()
    guard = LeakGuard(eval_sentences(a.exclude))
    pairs = [p for p in load(a.pairs) if not guard.leaks(p["source"]) and not guard.leaks(p["target"])]
    seen, keep = set(), []
    for p in pairs:
        k = (p["src"], p["tgt"], norm(p["source"]), p.get("rep", 0))
        if k not in seen and ok(p, a.min_rt):
            seen.add(k)
            keep.append(p)
    print(f"kept {len(keep)}/{len(pairs)}")
    for d in sorted({(p['src'], p['tgt']) for p in keep}):
        print(" ", "-".join(d), sum((p["src"], p["tgt"]) == d for p in keep))
    random.Random(1).shuffle(keep)
    # 검증 세트는 한 번만 들어간 원본에서 고르고, 반복으로 넣은 사본은 학습에서도 뺀다
    key = lambda p: (p["src"], p["tgt"], norm(p["source"]))
    val_keys = {key(p) for p in keep if p.get("rep", 0) == 0}
    val_keys = set(list(dict.fromkeys(key(p) for p in keep if key(p) in val_keys))[:a.val])
    msg = lambda p: {"messages": [
        {"role": "system", "content": system_prompt(p["src"], p["tgt"], p["source"], p["letter"])},
        {"role": "user", "content": p["source"]},
        {"role": "assistant", "content": p["target"]}]}
    val = [msg(p) for p in keep if key(p) in val_keys and p.get("rep", 0) == 0]
    train = [msg(p) for p in keep if key(p) not in val_keys]
    write_jsonl(DATA / "val.jsonl", val)
    write_jsonl(DATA / "train.jsonl", train)
    write_jsonl(DATA / "rejected_sample.jsonl", [p for p in pairs if not ok(p, a.min_rt)][:200])
    print("train", len(train), "val", len(val))


if __name__ == "__main__":
    main()
