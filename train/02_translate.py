"""2단계: 선생 모델(Gemma 4 31B, vLLM의 OpenAI 호환 서버)로 번역하고, 역번역 chrF와 선생의 1~5점 채점으로 검증 점수를 매긴다.
data/sources.jsonl → data/pairs.jsonl {id, src, tgt, source, target, letter, back, rt_chrf, judge}

  vllm serve google/gemma-4-31B-it --max-model-len 4096 &      # H100 80GB 1장
  python 02_translate.py --api http://localhost:8000/v1 --teacher google/gemma-4-31B-it
같은 명령을 다시 실행하면 끝난 항목은 건너뛴다.
"""
import argparse, os, json, random
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from openai import OpenAI
from sacrebleu.metrics import CHRF
from tqdm import tqdm
from common import DATA, read_jsonl
from prompts import system_prompt

# 선생 모델에 보여 줄 예시 (평가 문장과 겹치지 않게 새로 쓴 것). 직역 대신 한국어다운 말맛을 보여 준다.
SHOTS = {
    ("ja", "ko"): [
        ("それにしても、今年は本当にあっという間でしたね。", "그나저나 올해는 정말 눈 깜짝할 새 지나갔네요."),
        ("ついこの間まで半袖だったのに、もうコートが必要です。", "엊그제까지만 해도 반팔이었는데 벌써 코트가 필요해요."),
        ("うっかり寝過ごしてしまいました（笑）", "깜빡하고 늦잠을 자 버렸어요 (웃음)"),
        ("お兄さんは料理も上手で、本当に器用ですね！", "오빠분은 요리도 잘하시고 정말 손재주가 좋으시네요!"),
    ],
    ("ko", "ja"): [
        ("어제 친구랑 홍대에서 떡볶이 먹었는데 진짜 맛있었어요.", "昨日友達と弘大でトッポッキを食べたんですが、本当においしかったです。"),
        ("요즘 일이 너무 바빠서 연락을 못 했네요. 미안해요!", "最近仕事が忙しすぎて連絡できませんでした。ごめんなさい！"),
    ],
}


EXTRA = {}  # --gemini: 생각(thinking) 토큰이 max_tokens를 다 써 버려 빈 답이 나오지 않게


def ask(client, model, src, tgt, text, letter, temperature, ctx=()):
    msgs = [{"role": "system", "content": system_prompt(src, tgt, text, letter)}]
    # 편지의 두 번째 문단부터는 앱처럼 앞 문단(최대 2개)의 원문·번역을 이전 대화 턴으로 넣는다. 없으면 예시 문장
    for a, b in (ctx or SHOTS.get((src, tgt), [])):
        msgs += [{"role": "user", "content": a}, {"role": "assistant", "content": b}]
    msgs.append({"role": "user", "content": text})
    r = client.chat.completions.create(model=model, messages=msgs, temperature=temperature, top_p=0.9,
                                       max_tokens=64 + len(text) * 4 + EXTRA.get("pad", 0),
                                       **({"reasoning_effort": EXTRA["effort"]} if "effort" in EXTRA else {}))
    return (r.choices[0].message.content or "").strip()


JUDGE = ("You are grading a {s}-to-{t} translation for a translation app used by Korean and Japanese pen pals.\n"
         "Score 1-5: 5 = meaning exact and reads like a native speaker wrote it; 4 = correct, slightly stiff; "
         "3 = minor meaning loss or clearly translationese; 2 = a meaning error, omission (e.g. a dropped line) or wrong politeness; "
         "1 = wrong or not a translation.\n\nSource:\n{src}\n\nTranslation:\n{out}\n\nAnswer with the digit only.")


def judge(client, model, s, t, src, out):
    """선생 모델이 번역 품질을 1~5점으로 매긴다 (LLM-as-judge). 03_build.py --min-judge 로 거른다"""
    from prompts import ENGLISH
    r = client.chat.completions.create(model=model, temperature=0.0, max_tokens=4, messages=[
        {"role": "user", "content": JUDGE.format(s=ENGLISH[s], t=ENGLISH[t], src=src, out=out)}])
    d = (r.choices[0].message.content or "").strip()[:1]
    return int(d) if d.isdigit() else None


def directions(row, rng, langs=("ja", "ko", "en")):  # gemini/chunks.py 도 이 함수를 쓴다
    """원문 언어별로 어떤 방향을 만들지. 일→한이 핵심, 나머지는 기존 실력이 떨어지지 않게 섞는다"""
    if "en" not in langs:  # v2: 한·일만
        return {"ja": ["ko"], "ko": ["ja"]}.get(row["lang"], [])
    if row["lang"] == "ja":
        return ["ko"] + (["en"] if rng.random() < 0.1 and not row["letter"] else [])
    if row["lang"] == "ko":
        return ["ja"] + (["en"] if rng.random() < 0.15 else [])
    return ["ko"] if rng.random() < 0.5 else ["ja"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://localhost:8000/v1")
    ap.add_argument("--teacher", default="google/gemma-4-31B-it")
    ap.add_argument("--workers", type=int, default=64)
    ap.add_argument("--out", default=str(DATA / "pairs.jsonl"))
    ap.add_argument("--gemini", action="store_true", help="Gemini API(OpenAI 호환 주소)용 설정")
    ap.add_argument("--no-back", action="store_true", help="역번역 검증을 건너뛴다 (API 호출 절반)")
    ap.add_argument("--no-judge", action="store_true", help="선생 모델 품질 채점(1~5)을 건너뛴다")
    ap.add_argument("--langs", default="ja,ko", help="만들 언어 (v1은 ja,ko,en)")
    ap.add_argument("--sources", nargs="+", default=[str(DATA / "sources.jsonl")],
                    help="원문 파일들 (번역 없는 편지: data/letters_untranslated.jsonl 추가)")
    a = ap.parse_args()
    if a.gemini:
        EXTRA.update(pad=4096, effort="low")
    client = OpenAI(base_url=a.api, api_key=os.environ.get("GEMINI_API_KEY") or os.environ.get("OPENAI_API_KEY") or "x")
    chrf = CHRF()
    rng = random.Random(7)
    jobs = [(r, t) for f in a.sources for r in read_jsonl(f) for t in directions(r, rng, a.langs.split(","))]
    out_p = Path(a.out)
    done = {(x["id"], x["tgt"]) for x in read_jsonl(out_p)} if out_p.exists() else set()
    jobs = [j for j in jobs if (j[0]["id"], j[1]) not in done]

    def one(job, ctx=()):
        r, tgt = job
        try:
            out = ask(client, a.teacher, r["lang"], tgt, r["text"], r["letter"], 0.3, ctx)
            back = None if a.no_back else ask(client, a.teacher, tgt, r["lang"], out, r["letter"], 0.0)
            score = None if a.no_judge or not out else judge(client, a.teacher, r["lang"], tgt, r["text"], out)
        except Exception as e:  # 서버 오류 한두 건은 건너뛴다
            print("skip", r["id"], e)
            return None
        row = {"id": r["id"], "src": r["lang"], "tgt": tgt, "source": r["text"], "target": out, "letter": r["letter"]}
        if back is not None:
            row.update(back=back, rt_chrf=round(chrf.sentence_score(back, [r["text"]]).score, 1))
        if score is not None:
            row["judge"] = score
        if ctx:
            row["ctx"] = [list(x) for x in ctx]
        return row

    # 문서(doc)가 있는 편지 문단은 문서마다 차례대로 번역한다 (앞 문단 번역을 다음 문단의 문맥으로)
    prev = {(x["id"], x["tgt"]): x["target"] for x in read_jsonl(out_p)} if out_p.exists() else {}
    groups, singles = {}, []
    for r, tgt in jobs:
        (groups.setdefault((r["doc"], tgt), []) if r.get("doc") else singles).append((r, tgt))

    # 이미 끝난 문단이 있는 문서는 끝난 번역을 문맥으로 이어 쓴다
    finished = {}
    for f in a.sources:
        for r in read_jsonl(f):
            for t in directions(r, rng, a.langs.split(",")):
                if r.get("doc") and (r["id"], t) in prev:
                    finished.setdefault((r["doc"], t), []).append((r, t))
    for key, items in groups.items():
        groups[key] = (sorted(finished.get(key, []), key=lambda j: j[0]["para"]), items)

    def doc_resume(pair):
        done_items, items = pair
        hist = [(r["text"], prev[(r["id"], t)]) for r, t in done_items]
        items = sorted(items, key=lambda j: j[0]["para"])
        res = []
        for r, tgt in items:
            row = one((r, tgt), tuple(hist[-2:]))
            if row:
                res.append(row)
                hist.append((r["text"], row["target"]))
        return res

    with open(out_p, "a", encoding="utf-8") as f, ThreadPoolExecutor(a.workers) as ex:
        for res in tqdm(ex.map(one, singles), total=len(singles), desc="sentences"):
            if res:
                f.write(json.dumps(res, ensure_ascii=False) + "\n")
                f.flush()
        for rows in tqdm(ex.map(doc_resume, groups.values()), total=len(groups), desc="letters (with context)"):
            for res in rows:
                f.write(json.dumps(res, ensure_ascii=False) + "\n")
            f.flush()


if __name__ == "__main__":
    main()
