"""2단계: 선생 모델(Gemma 4 31B, vLLM의 OpenAI 호환 서버)로 번역하고, 역번역으로 검증 점수를 매긴다.
data/sources.jsonl → data/pairs.jsonl {id, src, tgt, source, target, letter, back, rt_chrf}

  vllm serve google/gemma-4-31B-it --max-model-len 4096 &      # H100 80GB 1장
  python 02_translate.py --api http://localhost:8000/v1 --teacher google/gemma-4-31B-it
같은 명령을 다시 실행하면 끝난 항목은 건너뛴다.
"""
import argparse, json, random
from concurrent.futures import ThreadPoolExecutor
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


def ask(client, model, src, tgt, text, letter, temperature):
    msgs = [{"role": "system", "content": system_prompt(src, tgt, text, letter)}]
    for a, b in SHOTS.get((src, tgt), []):
        msgs += [{"role": "user", "content": a}, {"role": "assistant", "content": b}]
    msgs.append({"role": "user", "content": text})
    r = client.chat.completions.create(model=model, messages=msgs, temperature=temperature, top_p=0.9,
                                       max_tokens=64 + len(text) * 4)
    return (r.choices[0].message.content or "").strip()


def directions(row, rng):
    """원문 언어별로 어떤 방향을 만들지. 일→한이 핵심, 나머지는 기존 실력이 떨어지지 않게 섞는다"""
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
    ap.add_argument("--sources", nargs="+", default=[str(DATA / "sources.jsonl")],
                    help="원문 파일들 (번역 없는 편지: data/letters_untranslated.jsonl 추가)")
    a = ap.parse_args()
    client = OpenAI(base_url=a.api, api_key="x")
    chrf = CHRF()
    rng = random.Random(7)
    jobs = [(r, t) for f in a.sources for r in read_jsonl(f) for t in directions(r, rng)]
    out_p = DATA / "pairs.jsonl"
    done = {(x["id"], x["tgt"]) for x in read_jsonl(out_p)} if out_p.exists() else set()
    jobs = [j for j in jobs if (j[0]["id"], j[1]) not in done]

    def one(job):
        r, tgt = job
        try:
            out = ask(client, a.teacher, r["lang"], tgt, r["text"], r["letter"], 0.3)
            back = ask(client, a.teacher, tgt, r["lang"], out, r["letter"], 0.0)
        except Exception as e:  # 서버 오류 한두 건은 건너뛴다
            print("skip", r["id"], e)
            return None
        return {"id": r["id"], "src": r["lang"], "tgt": tgt, "source": r["text"], "target": out,
                "letter": r["letter"], "back": back, "rt_chrf": round(chrf.sentence_score(back, [r["text"]]).score, 1)}

    with open(out_p, "a", encoding="utf-8") as f, ThreadPoolExecutor(a.workers) as ex:
        for res in tqdm(ex.map(one, jobs), total=len(jobs)):
            if res:
                f.write(json.dumps(res, ensure_ascii=False) + "\n")
                f.flush()


if __name__ == "__main__":
    main()
