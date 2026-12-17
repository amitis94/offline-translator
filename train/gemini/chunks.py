"""API 키 없이 에이전트가 직접 번역할 때: 원문을 100줄씩 나누고(prep), 에이전트가 채운 파일을 검사·합친다(merge).

  python gemini/chunks.py prep              # data/sources.jsonl → gemini/todo/000.jsonl …
  (에이전트가 todo/NNN.jsonl 을 읽고 gemini/done/NNN.jsonl 을 쓴다 — AGENT_TASK.md 방법 B)
  python gemini/chunks.py merge             # done/*.jsonl 검사 → data/gemini.jsonl
"""
import importlib.util, json, random, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from common import DATA, HANGUL, KANA_KANJI, read_jsonl, write_jsonl  # noqa: E402

TODO, DONE, SIZE = HERE / "todo", HERE / "done", 100


def prep():
    spec = importlib.util.spec_from_file_location("t", HERE.parent / "02_translate.py")
    t = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(t)
    rng = random.Random(7)
    rows = [{"id": f"{r['id']}>{tgt}", "src": r["lang"], "tgt": tgt, "style": "letter" if r["letter"] else "chat",
             "source": r["text"]} for r in read_jsonl(DATA / "sources.jsonl") for tgt in t.directions(r, rng)]
    TODO.mkdir(exist_ok=True)
    for i in range(0, len(rows), SIZE):
        write_jsonl(TODO / f"{i // SIZE:03d}.jsonl", rows[i:i + SIZE])
    print(f"{len(rows)}문장 → {TODO} 에 {(len(rows) + SIZE - 1) // SIZE}개 파일")


def merge():
    out, bad = [], []
    for f in sorted(TODO.glob("*.jsonl")):
        want = {r["id"]: r for r in read_jsonl(f)}
        d = DONE / f.name
        if not d.exists():
            bad.append(f"{f.name}: 아직 없음")
            continue
        got = {}
        for ln, line in enumerate(d.read_text(encoding="utf-8").splitlines(), 1):
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                bad.append(f"{d.name}:{ln} JSON 아님")
                continue
            if r.get("id") in want and isinstance(r.get("target"), str) and r["target"].strip():
                got[r["id"]] = r["target"].strip()
        miss = set(want) - set(got)
        if miss:
            bad.append(f"{d.name}: {len(miss)}줄 빠짐/빈 번역")
        for i, tgt in got.items():
            w = want[i]
            if (w["tgt"] == "ko" and KANA_KANJI.search(tgt)) or (w["tgt"] == "ja" and HANGUL.search(tgt)):
                bad.append(f"{d.name} {i}: 다른 언어 문자 섞임")
                continue
            out.append({**w, "target": tgt})
    write_jsonl(DATA / "gemini.jsonl", out)
    print(f"합침 {len(out)}쌍 → {DATA / 'gemini.jsonl'}")
    print("\n".join(bad[:50]) or "문제 없음")
    if not TODO.exists():
        print("gemini/todo 가 없습니다. 먼저 prep 을 실행하세요.")


if __name__ == "__main__":
    {"prep": prep, "merge": merge}[sys.argv[1]]()
