"""3단계: 걸러 내고 학습/검증 세트로 나눈다. data/pairs.jsonl → data/train.jsonl, data/val.jsonl (messages 형식)

외부에서 만든 정답(Gemini 등)도 --pairs 로 함께 넣을 수 있다. 형식은 README의 "외부 정답 데이터 형식" 참고.
  python 03_build.py --pairs data/pairs.jsonl data/gemini.jsonl

걸러 내는 기준: 평가 문장 누출, 다른 언어 문자가 섞임, 설명문 누출, 존댓말 붕괴, 줄 수 불일치, 길이 비율 이상,
역번역 chrF 낮음(뜻이 바뀐 번역), 선생 채점 낮음, 중복(정확히 같음 + MinHash 근사). 단계별 개수는 data/filter_stats.json
  v2: python 03_build.py --pairs data/pairs.jsonl --min-rt 35 --min-judge 4 --exclude letter_ja.txt
"""
import argparse, json, random, re, zlib
from common import DATA, HANGUL, KANA_KANJI, LeakGuard, eval_sentences, norm, read_jsonl, write_jsonl
from prompts import system_prompt

LEAK = re.compile(r"(translation|translate|번역|翻訳|note:|참고:|\*\*)", re.I)
# です/ます 원문을 반말로 옮긴 일→한 쌍: 앱 규칙(です/ます → 해요체)과 어긋나 존댓말이 무너지는 원인이 된다
JA_POLITE = re.compile(r"(です|ます|ました|でした|ません|ください|でしょう|ましょう)[。？！?!」）\s]*$")
KO_POLITE = re.compile(r"(요|니다|니까|세요|시오|죠)[.?!。~…\s\"')]*$")
# 선생이 쓴 한국어 편지에 반말·존댓말이 한 문단에 섞인 경우가 있었다 (소량 시험 185문단 중 약 25개: "너는 요즘 어떻게 지내? 바쁘게 지내고 있으세요?")
KO_SEG = re.compile(r"[.!?？！~…]+|ㅋ+|ㅎ+|ㅠ+|ㅜ+|\n")
KO_PLAIN = re.compile(r"(어|아|야|지|냐|니|자|다|래|게|네|걸|거든|잖아|줘|까|군|구나|더라)$")
KO_CONNECT = re.compile(r"(는데|은데|ㄴ데|고|서|면|지만|니까|더니|려고)$")
# 한→일 번역에 남은 한글 웃음·울음 표시는 일본어 표기로 바꾼다 (그대로 두면 일본 친구가 못 읽고, script 기준에 걸려 좋은 편지 쌍이 빠졌다)
JAMO_JA = [(re.compile(r"ㅋ{2,}"), "ｗｗ"), (re.compile(r"ㅎ{2,}"), "（笑）"), (re.compile(r"[ㅠㅜ]{2,}"), "（泣）")]


def ko_mixed(text):
    segs = [x.strip() for x in KO_SEG.split(text) if len(x.strip()) >= 4 and not KO_CONNECT.search(x.strip())]
    pol = [bool(KO_POLITE.search(x)) for x in segs]
    return any(pol) and any(KO_PLAIN.search(x) for x, q in zip(segs, pol) if not q)


RATIO = {("ja", "ko"): (0.4, 2.0), ("ko", "ja"): (0.5, 2.2), ("ja", "en"): (1.0, 6.0),
         ("ko", "en"): (1.0, 6.0), ("en", "ko"): (0.15, 1.0), ("en", "ja"): (0.15, 1.0)}


def reject(p, min_rt, min_judge):
    """걸러 낼 이유 (없으면 None). 이유별로 몇 쌍이 빠졌는지 filter_stats.json 에 남긴다"""
    s, t, out = p["src"], p["tgt"], p["target"]
    if not out:
        return "empty"
    # 원문 언어 표시가 실제 문자와 다르면 뺀다 (예: 한국어 원문을 ja로 표시 → 번역이 원문 복사가 됨)
    if s == "ko" and not HANGUL.search(p["source"]) or s == "ja" and (HANGUL.search(p["source"]) or not KANA_KANJI.search(p["source"])):
        return "source_language"
    if s == "ko" and p.get("letter") and ko_mixed(p["source"]):
        return "ko_source_politeness_mix"
    if t == "ja" and HANGUL.search(out):
        for pat, rep in JAMO_JA:
            out = pat.sub(rep, out)
        if out != p["target"]:
            p["target"], p["repaired"] = out, "jamo_emoticon"
    if LEAK.search(out) and not LEAK.search(p["source"]):
        return "explanation"
    if t == "ko" and KANA_KANJI.search(out) or t == "ja" and HANGUL.search(out) \
            or t == "en" and (HANGUL.search(out) or KANA_KANJI.search(out)):
        return "script"
    if s == "ja" and t == "ko" and JA_POLITE.search(p["source"].strip()) and not KO_POLITE.search(out.strip()):
        return "politeness"
    # 한 줄 원문을 선생이 문장마다 줄을 바꿔 번역한 경우는 다시 한 줄로 붙인다 (뜻은 맞는 경우가 대부분)
    if "\n" not in p["source"].strip() and "\n" in out.strip():
        out = p["target"] = ("" if t == "ja" else " ").join(x.strip() for x in out.strip().splitlines() if x.strip())
        p["repaired"] = "joined_lines"
    # 여러 줄 문단은 줄 수가 같아야 한다 (v1의 "편지 첫 줄 누락"을 학습 데이터에서 막는다)
    if p["source"].strip().count("\n") != out.strip().count("\n"):
        return "line_count"
    lo, hi = RATIO[(s, t)]
    r = len(norm(out)) / max(1, len(norm(p["source"])))
    if not lo <= r <= hi:
        return "length_ratio"
    # 외부 정답에는 역번역·채점 점수가 없을 수 있다 (없으면 그 기준은 건너뛴다)
    # 역번역 chrF는 말투만 달라도 크게 떨어진다 (소량 시험: 35 미만으로 빠진 188쌍 중 180쌍이 선생 채점 5점).
    # 짧은 문장은 맞는 번역도 한 자릿수가 흔하다. 그래서 긴 글(30자 이상)에서 아주 낮을 때(15 미만)만 바로 빼고,
    # min_rt 미만은 선생 채점이 5점이 아닐 때만 뺀다
    rt = p.get("rt_chrf", 100)
    if rt < 15 and len(norm(p["source"])) >= 30 or rt < min_rt and (p.get("judge") or 5) < 5:
        return "back_translation"
    if (p.get("judge") or 5) < min_judge:
        return "judge"
    return None


def ok(p, min_rt, min_judge=0):
    return reject(p, min_rt, min_judge) is None


def near_dups(rows, threshold=0.8):
    """MinHash(글자 5-gram)로 원문이 거의 같은 쌍을 찾는다 (같은 방향 안에서, 반복 사본은 제외). 지울 행 번호 집합을 돌려준다"""
    from datasketch import MinHash, MinHashLSH
    drop = set()
    for d in {(p["src"], p["tgt"]) for p in rows}:
        lsh = MinHashLSH(threshold=threshold, num_perm=64)
        for i, p in enumerate(rows):
            if (p["src"], p["tgt"]) != d or p.get("rep", 0):
                continue
            n = norm(p["source"])
            if len(n) < 12:  # 짧은 문장은 정확히 같은 것만 (이미 처리됨)
                continue
            m = MinHash(num_perm=64)
            for j in range(len(n) - 4):
                m.update(n[j:j + 5].encode())
            if lsh.query(m):
                drop.add(i)
            else:
                lsh.insert(str(i), m)
    return drop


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
    ap.add_argument("--min-judge", type=int, default=0, help="선생 채점 최소값 (v2 권장 4)")
    ap.add_argument("--no-near-dup", action="store_true", help="MinHash 근사 중복 제거를 끈다")
    ap.add_argument("--val", type=int, default=300)
    ap.add_argument("--pairs", nargs="+", default=[str(DATA / "pairs.jsonl")])
    ap.add_argument("--exclude", nargs="*", default=[], help="평가용 원문 파일 (편지 원문 등)")
    a = ap.parse_args()
    guard = LeakGuard(eval_sentences(a.exclude))
    rows = load(a.pairs)
    stats = {"input": len(rows)}
    pairs = [p for p in rows if not guard.leaks(p["source"]) and not guard.leaks(p["target"])]
    stats["eval_leak"] = len(rows) - len(pairs)
    seen, keep, rejected = set(), [], []
    for p in pairs:
        k = (p["src"], p["tgt"], norm(p["source"]), p.get("rep", 0))
        why = "exact_dup" if k in seen else reject(p, a.min_rt, a.min_judge)
        if why:
            stats[why] = stats.get(why, 0) + 1
            rejected.append(dict(p, why=why))
            continue
        seen.add(k)
        keep.append(p)
    if not a.no_near_dup:
        drop = near_dups(keep)
        stats["near_dup"] = len(drop)
        keep = [p for i, p in enumerate(keep) if i not in drop]
    stats["kept"] = len(keep)
    print(f"kept {len(keep)}/{len(rows)}")
    for k, v in stats.items():
        print(f"  {k:18s} {v}")
    for d in sorted({(p['src'], p['tgt']) for p in keep}):
        print(" ", "-".join(d), sum((p["src"], p["tgt"]) == d for p in keep))
    stats["by_direction"] = {"-".join(d): sum((p["src"], p["tgt"]) == d for p in keep) for d in sorted({(p['src'], p['tgt']) for p in keep})}
    stats["letter"] = sum(bool(p["letter"]) for p in keep)
    stats["multi_line"] = sum("\n" in p["source"].strip() for p in keep)
    stats["with_context"] = sum(bool(p.get("ctx")) for p in keep)
    random.Random(1).shuffle(keep)
    # 검증 세트는 한 번만 들어간 원본에서 고르고, 반복으로 넣은 사본은 학습에서도 뺀다
    key = lambda p: (p["src"], p["tgt"], norm(p["source"]))
    val_keys = {key(p) for p in keep if p.get("rep", 0) == 0}
    val_keys = set(list(dict.fromkeys(key(p) for p in keep if key(p) in val_keys))[:a.val])
    def msg(p):
        m = [{"role": "system", "content": system_prompt(p["src"], p["tgt"], p["source"], p["letter"])}]
        # 문맥 포함 편지 문단: 앱처럼 앞 문단(최대 2개)을 이전 턴으로 넣는다. 4개 중 1개는 문맥 없이 (첫 문단·짧은 글 대비)
        if p.get("ctx") and zlib.crc32(p["id"].encode()) % 4:
            for a, b in p["ctx"]:
                m += [{"role": "user", "content": a}, {"role": "assistant", "content": b}]
        return {"messages": m + [{"role": "user", "content": p["source"]}, {"role": "assistant", "content": p["target"]}]}
    val = [msg(p) for p in keep if key(p) in val_keys and p.get("rep", 0) == 0]
    train = [msg(p) for p in keep if key(p) not in val_keys]
    write_jsonl(DATA / "val.jsonl", val)
    write_jsonl(DATA / "train.jsonl", train)
    write_jsonl(DATA / "kept.jsonl", keep)  # 정제된 쌍 그대로 (HF 데이터셋 공개용)
    rng = random.Random(2)
    write_jsonl(DATA / "rejected_sample.jsonl", rng.sample(rejected, min(300, len(rejected))))
    (DATA / "filter_stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=1), encoding="utf-8")
    print("train", len(train), "val", len(val))


if __name__ == "__main__":
    main()
