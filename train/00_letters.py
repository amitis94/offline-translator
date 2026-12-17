"""직접 주고받은 편지 → 학습용 문단 쌍 (data/letters.jsonl) + 평가용으로 떼어 둔 편지 (data/letters_holdout/)

개인 편지이므로 저장소·공유 폴더에 올리지 않는다. 학습하는 PC(또는 클라우드 디스크)에만 둔다.

폴더 구조 (편지 한 통 = 파일 두 개, 번호는 아무 숫자나):
  letters/
    001_src.ja.txt   001_tgt.ko.txt     ← 친구가 일본어로 쓴 편지 + 내가 한국어로 옮긴 것
    002_src.ko.txt   002_tgt.ja.txt     ← 내가 한국어로 쓰고 일본어로 옮겨 보낸 것
  - src = 처음 쓴 글, tgt = 번역. 파일 이름의 .ja/.ko 가 언어.
  - 두 파일은 빈 줄로 나눈 문단 수가 같으면 문단끼리 짝을 짓는다. 다르면 편지 통째로 한 쌍(1,500자 이하일 때만).
  - 번역이 없는 일본어 편지는 001_src.ja.txt 만 두면 된다 (--teacher 로 정답을 만들 때 원문으로 쓴다).

  python 00_letters.py letters/ --holdout 6 --holdout-ids 017     # 017 = 지금 평가에 쓰는 편지
"""
import argparse, random, re
from pathlib import Path
from common import DATA, write_jsonl

NAME = re.compile(r"^(?P<id>.+)_(?P<role>src|tgt)\.(?P<lang>ja|ko|en)\.txt$")


def paras(t):
    return [p.strip() for p in re.split(r"\n[ \t]*\n", t.replace("\r", "").strip()) if p.strip()]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--holdout", type=int, default=6, help="평가용으로 뗄 편지 수 (학습에 안 씀)")
    ap.add_argument("--holdout-ids", nargs="*", default=[], help="반드시 평가용으로 둘 편지 번호")
    a = ap.parse_args()
    letters = {}
    for f in Path(a.folder).glob("*.txt"):
        m = NAME.match(f.name)
        if not m:
            print("이름 형식이 아니어서 건너뜀:", f.name)
            continue
        letters.setdefault(m["id"], {})[m["role"]] = (m["lang"], f.read_text(encoding="utf-8-sig"))
    ids = sorted(i for i in letters if "src" in letters[i])
    rest = [i for i in ids if i not in a.holdout_ids and "tgt" in letters[i]]
    random.Random(0).shuffle(rest)
    hold = set(a.holdout_ids) | set(rest[:max(0, a.holdout - len(a.holdout_ids))])

    rows, untranslated, hdir = [], [], DATA / "letters_holdout"
    hdir.mkdir(parents=True, exist_ok=True)
    for i in ids:
        (sl, st), tgt = letters[i]["src"], letters[i].get("tgt")
        if i in hold:  # 평가용: 원문·번역을 그대로 남기고, 학습 필터(--exclude)에도 쓴다
            (hdir / f"{i}_src.{sl}.txt").write_text(st, encoding="utf-8")
            if tgt:
                (hdir / f"{i}_tgt.{tgt[0]}.txt").write_text(tgt[1], encoding="utf-8")
            continue
        if not tgt:
            untranslated += [{"id": f"letter-{i}-{k}", "lang": sl, "text": p, "letter": True} for k, p in enumerate(paras(st))]
            continue
        sp, tp = paras(st), paras(tgt[1])
        if len(sp) != len(tp):
            if len(st) > 1500:
                print(f"{i}: 문단 수가 달라({len(sp)}≠{len(tp)}) 건너뜀 — 빈 줄 위치를 맞춰 주세요")
                continue
            sp, tp = [st.strip()], [tgt[1].strip()]
        rows += [{"id": f"letter-{i}-{k}", "src": sl, "tgt": tgt[0], "style": "letter", "source": s, "target": t}
                 for k, (s, t) in enumerate(zip(sp, tp))]
    write_jsonl(DATA / "letters.jsonl", rows)
    write_jsonl(DATA / "letters_untranslated.jsonl", untranslated)
    (DATA / "letters_holdout.txt").write_text(
        "\n".join(p.read_text(encoding="utf-8") for p in sorted(hdir.glob("*.txt"))), encoding="utf-8")
    print(f"학습 쌍 {len(rows)} (편지 {len(ids) - len(hold)}통) · 번역 없는 문단 {len(untranslated)} · 평가용 편지 {sorted(hold)}")
    print("다음: python 03_build.py --pairs data/letters.jsonl:3 data/pairs.jsonl --exclude data/letters_holdout.txt")


if __name__ == "__main__":
    main()
