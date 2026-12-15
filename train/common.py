import json, os, re, unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = Path(os.environ.get("TRAIN_DATA", HERE / "data"))
DATA.mkdir(parents=True, exist_ok=True)

HANGUL = re.compile(r"[가-힯ᄀ-ᇿ㄰-㆏]")
KANA_KANJI = re.compile(r"[぀-ヿ㐀-鿿]")


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKC", s)
    return re.sub(r"[\s\W_]+", "", s).lower()


def read_jsonl(p):
    with open(p, encoding="utf-8") as f:
        return [json.loads(l) for l in f if l.strip()]


def write_jsonl(p, rows):
    with open(p, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def eval_sentences(extra: list[str] = ()) -> list[str]:
    """평가에 쓰는 문장 (학습 데이터에 들어가면 안 된다): 여행 300문장 + --exclude 로 준 파일(편지 원문 등)"""
    out = []
    tsv = HERE.parent / "eval" / "testset" / "travel.tsv"
    lines = tsv.read_text(encoding="utf-8").strip().split("\n")
    cols = lines[0].split("\t")
    for l in lines[1:]:
        row = dict(zip(cols, l.split("\t")))
        out += [row.get(k, "") for k in ("ko", "ja", "en")]
    for p in extra:
        out += [l for l in Path(p).read_text(encoding="utf-8").splitlines() if l.strip()]
    return [s for s in out if len(norm(s)) >= 4]


class LeakGuard:
    """평가 문장과 8글자 조각이 절반 넘게 겹치면 걸러 낸다"""

    def __init__(self, sentences):
        self.grams = set()
        for s in sentences:
            n = norm(s)
            self.grams |= {n[i:i + 8] for i in range(max(1, len(n) - 7))}

    def leaks(self, text: str) -> bool:
        n = norm(text)
        g = [n[i:i + 8] for i in range(max(1, len(n) - 7))]
        return bool(g) and sum(x in self.grams for x in g) / len(g) > 0.5
