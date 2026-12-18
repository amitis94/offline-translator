"""1단계: 번역할 원문 모으기 → data/sources.jsonl  {id, lang, text, letter}

  A. Tatoeba 문장 (CC-BY 2.0 FR, 상업적 사용 가능·출처 표기): 일본어 위주, 한국어·영어 일부
  B. 선생 모델이 쓴 일본어 편지·메신저 글 (앱이 약한 관용 표현·담화 표지·〜てしまう 등을 일부러 넣게 함)

  v2 (한·일 증류, 약 6만 원문):
  python 01_sources.py --reuse gemini.jsonl slang.reviewed.jsonl --exclude letter_ja.txt
  python 01_sources.py ... --scale 0.02      # 소량 시험 (약 1,200 원문)
"""
import argparse, os, bz2, io, random, re
import requests
from concurrent.futures import ThreadPoolExecutor
from tqdm import tqdm
from common import DATA, LeakGuard, eval_sentences, norm, read_jsonl, write_jsonl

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


KO_PHENOMENA = [
    "그나저나 / 그러고 보니 / 아무튼 같은 화제 전환", "엊그제까지만 해도 / 요즘 들어 같은 시간 표현", "~해 버렸어요 / 나도 모르게",
    "~거든요 / ~잖아요 / ~더라고요 같은 문장 끝 말맛", "~해 주다 / ~해 드리다 같은 주고받기 표현", "ㅋㅋ·ㅎㅎ·이모티콘을 쓴 농담",
    "감사·사과·근황 전하기", "덕질·콘서트·여행 이야기", "~씨 / ~님 호칭", "존댓말 질문 (~있으세요? / ~어떠세요?)",
]
KO_TOPICS = ["일본인 펜팔에게 근황 전하기", "일본 여행 추억", "좋아하는 가수 콘서트 후기", "요즘 일과 건강", "계절 인사",
             "선물에 대한 감사", "취미(요리·게임·음악)", "가족이나 반려동물 이야기", "공부 중인 일본어 이야기", "친구와 카톡 대화",
             "오랜만에 연락하는 친구에게", "한국 음식과 축제 소개"]
# 앱은 편지를 문단 단위로 번역한다. v1 데이터가 전부 한 줄이라 여러 줄 문단의 첫 줄을 빠뜨리는 문제가 있었으므로
# 메신저 글은 한 문장마다 줄을 바꾸게 해서 줄바꿈이 있는 문단을 일부러 많이 만든다.
LAYOUT_JA = ["段落は空行で区切る", "段落は空行で区切る", "LINEのように1〜2文ごとに改行し、話題が変わるところで空行を入れる"]
LAYOUT_KO = ["문단은 빈 줄로 나눈다", "문단은 빈 줄로 나눈다", "카톡처럼 한두 문장마다 줄을 바꾸고, 화제가 바뀌면 빈 줄을 넣는다"]


def write_letters(client, model, n, rng, lang="ja"):
    def one(i):
        r = random.Random(i if lang == "ja" else 10**6 + i)
        if lang == "ko":
            prompt = (f"한국 사람이 쓰는 자연스러운 {r.choice(['편지', '카톡 메시지', '이메일'])}를 하나 써 주세요. 주제: {r.choice(KO_TOPICS)}. "
                      f"{r.choice(['해요체', '해요체', '친구끼리 반말'])}로, 3~6문장짜리 문단 1~3개. {r.choice(LAYOUT_KO)}. 한 글 안에서 반말과 존댓말을 섞지 말 것. "
                      f"다음 표현을 자연스럽게 넣을 것: {', '.join(r.sample(KO_PHENOMENA, 3))}. 본문만 쓰고 설명이나 제목은 쓰지 말 것.")
        else:
            prompt = (f"日本人が書く自然な{r.choice(['手紙', 'LINEのメッセージ', 'メール'])}を1つ書いてください。テーマ：{r.choice(TOPICS)}。"
                      f"{r.choice(['です・ます調', 'です・ます調', 'くだけた友達口調'])}で、3〜6文の段落を1〜3つ。{r.choice(LAYOUT_JA)}。"
                      f"次の表現を自然に入れること：{'、'.join(r.sample(PHENOMENA, 3))}。本文だけを出力し、説明や題名は書かないこと。")
        res = client.chat.completions.create(model=model, messages=[{"role": "user", "content": prompt}],
                                             temperature=1.0, top_p=0.95, max_tokens=600)
        return res.choices[0].message.content.strip()

    with ThreadPoolExecutor(32) as ex:
        return [t for t in tqdm(ex.map(one, range(n)), total=n, desc=f"letters-{lang}") if t]


# 여행 장면 (v2 1차 평가에서 학생이 고수·새우·운임·막차·앞접시 같은 여행 낱말을 많이 틀렸다: 학습 데이터에 여행 장면이 거의 없었음)
# 평가 문장(eval/testset/travel.tsv)은 보지 않고 장면·세부 상황만 준다. 겹치는 문장은 LeakGuard가 거른다.
SCENES = {
    "가게·편의점·면세": ["가격 묻기", "사이즈·색 찾기", "면세 절차", "포장·봉투", "카드·현금·QR 결제", "교환·환불", "드럭스토어 약 찾기"],
    "식당·이자카야·카페": ["자리·대기", "메뉴 추천", "알레르기·못 먹는 재료", "주문 변경", "계산·더치페이", "기본 안주·자릿세", "리필·추가 주문", "앞접시·물수건 요청"],
    "전철·버스·택시·공항": ["표 사기·IC카드 충전", "환승", "막차·첫차", "운임 내는 법", "택시 목적지·트렁크", "지연·결항", "공항 수하물·체크인"],
    "호텔·료칸": ["체크인·아웃", "짐 맡기기", "숙박 연장", "방 문제", "유카타·온천 이용법", "조식 안내", "와이파이·콘센트"],
    "길 찾기": ["역·출구 찾기", "걸어서 몇 분", "코인로커·짐 보관", "화장실", "지도 보여 주며 묻기"],
    "관광·신사·절": ["입장료·운영 시간", "사진 촬영 가능 여부", "참배 예절", "투어 예약", "축제·이벤트"],
    "응급·분실·병원·약국": ["분실물 신고", "경찰서·파출소", "증상 설명", "약 사기", "다침·응급실", "지진·대피 안내", "보험·진단서"],
    "일반 대화": ["자기소개·여행 목적", "칭찬·감사", "날씨", "추천 부탁", "한국·일본 비교"],
}
ROLES = [  # (원문 언어, 말하는 사람)
    ("ko", "일본을 여행 중인 한국인 여행자가 일본 현지 직원·주민에게 하는 말"),
    ("ja", "日本の店員・駅員・ホテルスタッフ・医療スタッフが韓国人旅行者にかける言葉（丁寧語・接客敬語）"),
    ("ko", "한국의 점원·역무원·호텔 직원이 일본인 관광객에게 하는 말 (존댓말)"),
    ("ja", "韓国を旅行中の日本人旅行者が韓国の店員・住民に話す言葉"),
]


def write_travel(client, model, n, rng):
    """여행 장면 짧은 발화를 선생이 10개씩 쓴다. n = 요청 수 → 약 10n 문장"""
    def one(i):
        r = random.Random(2 * 10**6 + i)
        scene = r.choice(list(SCENES))
        sub = r.choice(SCENES[scene])
        lang, who = r.choice(ROLES)
        level = r.choice(["짧고 쉬운 한 문장", "보통 길이의 한두 문장", "구체적인 사정이 들어간 긴 한두 문장"])
        if lang == "ko":
            prompt = (f"{who}을 10개 써 주세요. 장면: {scene} - {sub}. 길이: {level}. 실제로 쓰는 구체적인 낱말(음식·물건·역 이름·증상 등)을 "
                      "넣고, 10개가 서로 다른 내용이게. 한 줄에 하나씩, 번호·따옴표·설명 없이 문장만.")
        else:
            prompt = (f"{who}を10個書いてください。場面：{scene} - {sub}（韓国語の場面名）。長さ：{level}（韓国語の指定）。"
                      "実際に使う具体的な単語（料理・品物・駅名・症状など）を入れ、10個とも違う内容に。1行に1つ、番号・引用符・説明なしで文だけ。")
        res = client.chat.completions.create(model=model, messages=[{"role": "user", "content": prompt}],
                                             temperature=1.0, top_p=0.95, max_tokens=900)
        lines = [re.sub(r"^\s*(\d+[.)]|[-・*])\s*", "", x).strip().strip('"「」') for x in (res.choices[0].message.content or "").splitlines()]
        return lang, [x for x in lines if 4 <= len(x) <= 160]

    with ThreadPoolExecutor(32) as ex:
        return list(tqdm(ex.map(one, range(n)), total=n, desc="travel"))


def script_lang(t):
    """한글이 있으면 ko, 가나·한자만 있으면 ja, 둘 다 없거나 섞이면 None"""
    from common import HANGUL, KANA_KANJI
    h, j = bool(HANGUL.search(t)), bool(KANA_KANJI.search(t))
    return "ko" if h and not j else "ja" if j and not h else None


def reuse(paths, guard):
    """v1 데이터(gemini.jsonl 등)의 원문만 다시 쓴다. 정답은 선생 모델이 새로 만든다 (Gemini 출력은 학습에 쓰지 않음)."""
    out, seen = [], set()
    for p in paths:
        for r in read_jsonl(p):
            if r["src"] not in ("ja", "ko") or guard.leaks(r["source"]) or norm(r["source"]) in seen:
                continue
            seen.add(norm(r["source"]))
            out.append({"id": f"v1-{r['id']}", "lang": r["src"], "text": r["source"], "letter": r.get("style") == "letter"})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--reuse", nargs="*", default=[], help="원문만 다시 쓸 v1 데이터 (gemini.jsonl slang.reviewed.jsonl)")
    ap.add_argument("--tatoeba-ja", type=int, default=9000, help="--reuse 와 겹치지 않는 새 문장 수")
    ap.add_argument("--tatoeba-ko", type=int, default=5000)
    ap.add_argument("--tatoeba-en", type=int, default=0, help="v2는 한·일만 (앱에서 영어를 뺐음)")
    ap.add_argument("--wiki-ja", type=int, default=2000, help="일본어 위키백과 문장 수")
    ap.add_argument("--letters", type=int, default=8000, help="선생이 쓰는 일본어 편지·LINE 글 수 (문단 약 2.5배)")
    ap.add_argument("--letters-ko", type=int, default=3000, help="선생이 쓰는 한국어 편지·카톡 글 수")
    ap.add_argument("--doc-prefix", default="d", help="편지 문서 id 앞머리 (다른 gen 결과와 합칠 때 겹치지 않게)")
    ap.add_argument("--travel", type=int, default=0, help="여행 장면 발화 요청 수 (1회 = 약 10문장). 예: 1300")
    ap.add_argument("--scale", type=float, default=1.0, help="소량 시험: 0.02 = 모든 수를 2%로")
    ap.add_argument("--api", default="http://localhost:8000/v1")
    ap.add_argument("--teacher", default="google/gemma-4-31B-it")
    ap.add_argument("--exclude", nargs="*", default=[], help="학습에서 뺄 평가용 원문 파일 (편지 원문 등)")
    a = ap.parse_args()
    k = lambda n: int(round(n * a.scale))
    rng = random.Random(42)
    guard = LeakGuard(eval_sentences(a.exclude))
    rows = reuse(a.reuse, guard)
    if a.scale < 1:
        rows = random.Random(0).sample(rows, min(len(rows), k(len(rows))))
    print("reused sources", len(rows))
    have = {norm(r["text"]) for r in rows}

    class GuardHave:  # 평가 문장 + 이미 넣은 원문을 함께 거른다
        leaks = staticmethod(lambda t: guard.leaks(t) or norm(t) in have)
    guard_have = GuardHave()
    for lang, n in (("ja", k(a.tatoeba_ja)), ("ko", k(a.tatoeba_ko)), ("en", k(a.tatoeba_en))):
        if n:
            for i, t in enumerate(tatoeba(lang, n, guard_have, rng)):
                rows.append({"id": f"tat2-{lang}-{i}", "lang": lang, "text": t, "letter": False})
            print(lang, "tatoeba", n)
    if k(a.wiki_ja):
        for i, t in enumerate(wikipedia_ja(k(a.wiki_ja), guard_have, rng)):
            rows.append({"id": f"wiki2-ja-{i}", "lang": "ja", "text": t, "letter": False})
        print("ja wikipedia", k(a.wiki_ja))
    if k(a.letters) or k(a.letters_ko):
        from openai import OpenAI
        client = OpenAI(base_url=a.api, api_key=os.environ.get("OPENAI_API_KEY") or "x")
        for lang, n in (("ja", k(a.letters)), ("ko", k(a.letters_ko))):
            c = 0
            for di, t in enumerate(write_letters(client, a.teacher, n, rng, lang)):
                # 앱처럼 문단(빈 줄) 단위. 문단 안의 줄바꿈은 그대로 둔다.
                # doc·para 를 남겨서 02_translate.py 가 앞 문단을 문맥으로 넣고 차례대로 번역할 수 있게 한다
                for pj, para in enumerate(re.split(r"\n\s*\n", t.strip())):
                    para = "\n".join(x.rstrip() for x in para.strip().splitlines())
                    if 10 <= len(para) <= 600 and not guard.leaks(para):
                        rows.append({"id": f"gen-{lang}-{c}", "lang": lang, "text": para, "letter": True,
                                     "doc": f"{a.doc_prefix}{lang}-{di}", "para": pj})
                        c += 1
            print(lang, "generated paragraphs", c, "multi-line", sum("\n" in r["text"] for r in rows if r["id"].startswith(f"gen-{lang}")))
    if k(a.travel):
        from openai import OpenAI
        client = OpenAI(base_url=a.api, api_key=os.environ.get("OPENAI_API_KEY") or "x")
        seen, c = set(), 0
        for _, lines in write_travel(client, a.teacher, k(a.travel), rng):
            for t in lines:
                # 역할(요청 언어)이 아니라 실제 문자로 언어를 정한다: 일본어로 쓰라고 해도 한국어로 쓴 경우가 많았다 (full2: 약 3천 문장)
                lang = script_lang(t)
                if not lang:
                    continue
                if norm(t) not in seen and not guard.leaks(t):
                    seen.add(norm(t))
                    rows.append({"id": f"travel-{lang}-{c}", "lang": lang, "text": t, "letter": False})
                    c += 1
        print("travel utterances", c)
    write_jsonl(DATA / "sources.jsonl", rows)
    print("wrote", len(rows), DATA / "sources.jsonl")


if __name__ == "__main__":
    main()
