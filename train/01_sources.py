"""1단계: 번역할 원문 모으기 → data/sources.jsonl  {id, lang, text, letter}

  A. Tatoeba 문장 (CC-BY 2.0 FR, 상업적 사용 가능·출처 표기): 일본어 위주, 한국어·영어 일부
  B. 선생 모델이 쓴 일본어 편지·메신저 글 (앱이 약한 관용 표현·담화 표지·〜てしまう 등을 일부러 넣게 함)

  python 01_sources.py --tatoeba-ja 9000 --tatoeba-ko 3000 --tatoeba-en 1500 \
      --letters 1500 --api http://localhost:8000/v1 --teacher google/gemma-4-31B-it --exclude letter_ja.txt
"""
import argparse, os, bz2, io, random, re
import requests
from concurrent.futures import ThreadPoolExecutor
from tqdm import tqdm
from common import DATA, LeakGuard, eval_sentences, norm, write_jsonl

TATOEBA = "https://downloads.tatoeba.org/exports/per_language/{0}/{0}_sentences.tsv.bz2"
CODES = {"ja": "jpn", "ko": "kor", "en": "eng"}

# 편지 평가 오류 분석(eval/gemma4-letter-errors.md)에서 나온 약점. 편지 원문 자체는 쓰지 않는다.
PHENOMENA = [
    "それにしても / ところで / そういえば などの話題転換", "ついこの間まで / この前 / 最近になって などの時間表現",
    "〜てしまう / 〜ちゃった (つい・うっかり・思わず)", "器用・不器用・要領がいい などの人柄の言い方",
    "カタカナ語のサービス名・外来語 (アプリ、サブスク、プレイリスト等)", "〜できていない / まだ〜ていない",
    "なんとかなる / どうにかなる / 仕方ない などの決まり文句", "〜はありますか / 〜でしょうか などの丁寧な質問",
    "（笑）や絵文字を使った冗談", "お礼・お詫び・近況報告", "〜てもらう / 〜てくれる / 〜てあげる の授受表現",
    "〜っけ / 〜かな / 〜よね などの文末のニュアンス", "ペンパル・文通・推し活・旅行の思い出",
]
TOPICS = ["文通相手への近況報告", "韓国旅行の思い出", "推しのライブの感想", "最近の仕事と体調", "季節の便り",
          "プレゼントのお礼", "趣味（料理・ゲーム・音楽）", "家族やペットの話", "勉強中の韓国語について",
          "友達とのLINEのやりとり", "久しぶりに連絡する友人へ", "日本のお祭りや食べ物の紹介"]


def tatoeba(lang, n, guard, rng):
    raw = requests.get(TATOEBA.format(CODES[lang]), timeout=300).content
    rows = []
    for line in io.TextIOWrapper(bz2.BZ2File(io.BytesIO(raw)), encoding="utf-8"):
        parts = line.rstrip("\n").split("\t")
        if len(parts) >= 3 and 6 <= len(parts[2]) <= 120:
            rows.append(parts[2])
    rng.shuffle(rows)
    seen, out = set(), []
    for t in rows:
        k = norm(t)
        if k in seen or guard.leaks(t):
            continue
        seen.add(k)
        out.append(t)
        if len(out) >= n:
            break
    return out


def wikipedia_ja(n, guard, rng):
    """일본어 위키백과 문장 (CC BY-SA 4.0). 설명문·시사 어휘를 넓히는 용도. 스트리밍으로 앞부분만 읽는다."""
    from datasets import load_dataset
    ds = load_dataset("wikimedia/wikipedia", "20231101.ja", split="train", streaming=True)
    out, seen = [], set()
    for art in ds.shuffle(seed=rng.randint(0, 10**6), buffer_size=10_000):
        sents = [x.strip() + "。" for x in art["text"].split("。") if 15 <= len(x.strip()) <= 90 and "\n" not in x.strip()]
        for t in rng.sample(sents, min(2, len(sents))):  # 한 문서에서 두 문장까지만 → 주제가 고르게
            k = norm(t)
            if k not in seen and not guard.leaks(t) and not re.search(r"[|{}=\[\]]", t):
                seen.add(k)
                out.append(t)
        if len(out) >= n:
            return out[:n]
    return out


def write_letters(client, model, n, rng):
    def one(i):
        r = random.Random(i)
        ph = r.sample(PHENOMENA, 3)
        prompt = (f"日本人が書く自然な{r.choice(['手紙', 'LINEのメッセージ', 'メール'])}を1つ書いてください。テーマ：{r.choice(TOPICS)}。"
                  f"{r.choice(['です・ます調', 'です・ます調', 'くだけた友達口調'])}で、3〜6文の段落を1〜2つ。"
                  f"次の表現を自然に入れること：{'、'.join(ph)}。本文だけを出力し、説明や題名は書かないこと。")
        res = client.chat.completions.create(model=model, messages=[{"role": "user", "content": prompt}],
                                             temperature=1.0, top_p=0.95, max_tokens=600)
        return res.choices[0].message.content.strip()

    with ThreadPoolExecutor(32) as ex:
        return [t for t in tqdm(ex.map(one, range(n)), total=n, desc="letters") if t]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tatoeba-ja", type=int, default=9000)
    ap.add_argument("--tatoeba-ko", type=int, default=3000)
    ap.add_argument("--tatoeba-en", type=int, default=1500)
    ap.add_argument("--wiki-ja", type=int, default=0, help="일본어 위키백과 문장 수 (예: 4000)")
    ap.add_argument("--letters", type=int, default=1500)
    ap.add_argument("--api", default="http://localhost:8000/v1")
    ap.add_argument("--teacher", default="google/gemma-4-31B-it")
    ap.add_argument("--exclude", nargs="*", default=[], help="학습에서 뺄 평가용 원문 파일 (편지 원문 등)")
    a = ap.parse_args()
    rng = random.Random(42)
    guard = LeakGuard(eval_sentences(a.exclude))
    rows = []
    for lang, n in (("ja", a.tatoeba_ja), ("ko", a.tatoeba_ko), ("en", a.tatoeba_en)):
        if n:
            for i, t in enumerate(tatoeba(lang, n, guard, rng)):
                rows.append({"id": f"tat-{lang}-{i}", "lang": lang, "text": t, "letter": False})
            print(lang, "tatoeba", sum(r["lang"] == lang for r in rows))
    if a.wiki_ja:
        for i, t in enumerate(wikipedia_ja(a.wiki_ja, guard, rng)):
            rows.append({"id": f"wiki-ja-{i}", "lang": "ja", "text": t, "letter": False})
        print("ja wikipedia", a.wiki_ja)
    if a.letters:
        from openai import OpenAI
        client = OpenAI(base_url=a.api, api_key=os.environ.get("GEMINI_API_KEY") or os.environ.get("OPENAI_API_KEY") or "x")
        k = 0
        for t in write_letters(client, a.teacher, a.letters, rng):
            for para in re.split(r"\n\s*\n", t):  # 앱처럼 문단 단위로 번역하므로 문단으로 자른다
                if 10 <= len(para) <= 600 and not guard.leaks(para):
                    rows.append({"id": f"gen-ja-{k}", "lang": "ja", "text": para.strip(), "letter": True})
                    k += 1
        print("generated paragraphs", k)
    write_jsonl(DATA / "sources.jsonl", rows)
    print("wrote", len(rows), DATA / "sources.jsonl")


if __name__ == "__main__":
    main()
