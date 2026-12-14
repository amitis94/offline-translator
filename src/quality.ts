import type { Lang } from './languages';

/**
 * 작은 모델의 번역 품질을 모델 교체 없이 끌어올리기 위한 보조 장치.
 * 1) 용어집: 입력에 들어 있는 헷갈리기 쉬운 단어의 뜻을 프롬프트에 넣어 준다.
 * 2) 예문 검색: 입력과 비슷한 정답 예문 몇 개를 골라 먼저 보여 준다 (few-shot).
 * 3) 역번역 검증: 번역문을 다시 원래 언어로 되돌려 원문과 얼마나 같은지 본다.
 */

type Entry = { ko: string[]; ja: string; en: string; note?: string };

// 헷갈리기 쉬운 단어, 속어, 지명 등. ko 배열은 입력에서 찾을 표기들.
const GLOSSARY: Entry[] = [
  { ko: ['고추'], ja: '唐辛子 (俗語では男性器・おちんちん)', en: 'chili pepper (slang: penis)', note: '문맥상 몸의 부위면 속어' },
  { ko: ['꼬추'], ja: 'おちんちん (俗語・男性器)', en: 'penis (slang, childish)' },
  { ko: ['가렵', '간지러', '간지럽'], ja: 'かゆい', en: 'itchy' },
  { ko: ['멍들', '멍이'], ja: 'あざ (打撲のあざ)', en: 'bruise' },
  { ko: ['무릎'], ja: '膝 (ひざ)', en: 'knee' },
  { ko: ['교토'], ja: '京都', en: 'Kyoto' },
  { ko: ['도쿄'], ja: '東京', en: 'Tokyo' },
  { ko: ['오사카'], ja: '大阪', en: 'Osaka' },
  { ko: ['후쿠오카'], ja: '福岡', en: 'Fukuoka' },
  { ko: ['나라'], ja: '奈良 (地名) / 国', en: 'Nara (city) / country' },
  { ko: ['서울'], ja: 'ソウル', en: 'Seoul' },
  { ko: ['부산'], ja: '釜山 (プサン)', en: 'Busan' },
  { ko: ['경주'], ja: '慶州 (キョンジュ)', en: 'Gyeongju' },
  { ko: ['제주'], ja: '済州 (チェジュ)', en: 'Jeju' },
  { ko: ['이보세요', '저기요'], ja: 'すみません / ちょっと (呼びかけ)', en: 'excuse me / hey (calling out)' },
  { ko: ['멈추', '멈춰', '서세요', '거기 서'], ja: '止まって / 止まってください', en: 'stop' },
  { ko: ['배고프', '배고파'], ja: 'お腹が空いた', en: 'hungry' },
  { ko: ['배불러', '배부르'], ja: 'お腹いっぱい', en: 'full (after eating)' },
  { ko: ['배가 아파', '배 아파', '배아파'], ja: 'お腹が痛い', en: 'stomachache' },
  { ko: ['머리가 아파', '머리 아파', '두통'], ja: '頭が痛い', en: 'headache' },
  { ko: ['어지러'], ja: 'めまいがする', en: 'dizzy' },
  { ko: ['화장실'], ja: 'トイレ', en: 'restroom' },
  { ko: ['얼마예요', '얼마에요', '얼마야'], ja: 'いくらですか', en: 'how much is it' },
  { ko: ['괜찮아', '괜찮아요'], ja: '大丈夫 / 大丈夫です', en: "it's okay" },
  { ko: ['대박'], ja: 'すごい / やばい', en: 'awesome' },
  { ko: ['헐'], ja: 'えっ / マジか', en: 'whoa / no way' },
  { ko: ['짱'], ja: '最高', en: 'the best' },
  { ko: ['ㅋㅋ', 'ㅎㅎ'], ja: '笑 / w', en: 'lol' },
  { ko: ['ㅠㅠ', 'ㅜㅜ'], ja: '泣 / (T_T)', en: '(crying)' },
  { ko: ['오빠'], ja: 'お兄さん / (女性から年上男性への呼称) オッパ', en: 'older brother / oppa' },
  { ko: ['언니'], ja: 'お姉さん / (女性から年上女性への呼称) オンニ', en: 'older sister / unnie' },
  { ko: ['형'], ja: 'お兄さん / (男性から年上男性への呼称) ヒョン', en: 'older brother / hyung' },
  { ko: ['누나'], ja: 'お姉さん / (男性から年上女性への呼称) ヌナ', en: 'older sister / noona' },
  { ko: ['선배'], ja: '先輩', en: 'senior' },
  { ko: ['후배'], ja: '後輩', en: 'junior' },
  { ko: ['수고하셨', '수고했'], ja: 'お疲れ様でした', en: 'thanks for your hard work' },
  { ko: ['잘 먹겠습니다'], ja: 'いただきます', en: "let's eat" },
  { ko: ['잘 먹었습니다'], ja: 'ごちそうさまでした', en: 'thank you for the meal' },
  { ko: ['반가워', '반갑습니다', '반가워요'], ja: '会えて嬉しい / はじめまして', en: 'nice to meet you' },
  { ko: ['보고 싶', '보고싶'], ja: '会いたい', en: 'I miss you' },
  { ko: ['편지'], ja: '手紙', en: 'letter' },
  { ko: ['소주'], ja: '焼酎 (ソジュ)', en: 'soju' },
  { ko: ['막걸리'], ja: 'マッコリ', en: 'makgeolli' },
  { ko: ['김치'], ja: 'キムチ', en: 'kimchi' },
  { ko: ['떡볶이'], ja: 'トッポッキ', en: 'tteokbokki' },
  { ko: ['찜질방'], ja: 'チムジルバン', en: 'Korean sauna' },
  { ko: ['편의점'], ja: 'コンビニ', en: 'convenience store' },
  { ko: ['지하철'], ja: '地下鉄', en: 'subway' },
  { ko: ['역'], ja: '駅', en: 'station' },
  { ko: ['약국'], ja: '薬局', en: 'pharmacy' },
  { ko: ['병원'], ja: '病院', en: 'hospital' },
];

export function glossaryHints(text: string, from: Lang, to: Lang): string {
  if (from !== 'ko' || to === 'ko') return '';
  const hits = GLOSSARY.filter((g) => g.ko.some((k) => text.includes(k))).slice(0, 8);
  if (!hits.length) return '';
  return (
    '\n\nGlossary for words in this text (use the meaning that fits the context):\n' +
    hits.map((g) => `- ${g.ko[0]} = ${to === 'ja' ? g.ja : g.en}`).join('\n')
  );
}

// 일상 대화 정답 예문 (한·일·영). 입력과 비슷한 것을 골라 few-shot 예시로 쓴다.
const EXAMPLES: Record<Lang, string>[] = [
  { ko: '저기요, 여기서 잠깐 멈춰 주세요.', ja: 'すみません、ここでちょっと止まってください。', en: 'Excuse me, please stop here for a moment.' },
  { ko: '잠깐만요, 기다려 주세요.', ja: 'ちょっと待ってください。', en: 'Just a moment, please wait.' },
  { ko: '처음 뵙겠습니다. 잘 부탁드립니다.', ja: 'はじめまして。よろしくお願いします。', en: 'Nice to meet you. I look forward to getting along.' },
  { ko: '오늘 만나서 정말 반가웠어.', ja: '今日は会えて本当に嬉しかったよ。', en: 'I was really happy to see you today.' },
  { ko: '팔에 멍이 생겼어.', ja: '腕にあざができた。', en: 'I got a bruise on my arm.' },
  { ko: '오사카에서 넘어져서 다쳤어.', ja: '大阪で転んでけがをしたんだ。', en: 'I fell and got hurt in Osaka.' },
  { ko: '등이 너무 가려워.', ja: '背中がすごくかゆい。', en: 'My back is really itchy.' },
  { ko: '배가 아파서 약국에 가고 싶어요.', ja: 'お腹が痛いので薬局に行きたいです。', en: 'My stomach hurts, so I want to go to a pharmacy.' },
  { ko: '화장실이 어디예요?', ja: 'トイレはどこですか？', en: 'Where is the restroom?' },
  { ko: '이거 얼마예요?', ja: 'これはいくらですか？', en: 'How much is this?' },
  { ko: '역까지 어떻게 가요?', ja: '駅までどうやって行きますか？', en: 'How do I get to the station?' },
  { ko: '천천히 말해 주세요.', ja: 'ゆっくり話してください。', en: 'Please speak slowly.' },
  { ko: '다시 한 번 말해 줄래?', ja: 'もう一回言ってくれる？', en: 'Could you say that again?' },
  { ko: '배고파. 뭐 먹으러 갈까?', ja: 'お腹すいた。何か食べに行こうか？', en: "I'm hungry. Shall we go eat something?" },
  { ko: '매운 거 잘 먹어?', ja: '辛いもの、食べられる？', en: 'Can you handle spicy food?' },
  { ko: '고추가 너무 매워.', ja: '唐辛子がすごく辛い。', en: 'The chili pepper is too spicy.' },
  { ko: '편지 고마워. 정말 감동했어.', ja: '手紙ありがとう。本当に感動したよ。', en: 'Thanks for the letter. I was really moved.' },
  { ko: '다음에 한국에 오면 연락해.', ja: '今度韓国に来たら連絡してね。', en: 'Contact me next time you come to Korea.' },
  { ko: '괜찮아, 신경 쓰지 마.', ja: '大丈夫、気にしないで。', en: "It's okay, don't worry about it." },
  { ko: '사진 찍어 드릴까요?', ja: '写真を撮りましょうか？', en: 'Shall I take a picture for you?' },
  { ko: '도와주세요!', ja: '助けてください！', en: 'Please help me!' },
  { ko: '여기서 내려 주세요.', ja: 'ここで降ろしてください。', en: 'Please let me off here.' },
  { ko: '진짜 대박이다!', ja: 'マジですごい！', en: "That's amazing!" },
  { ko: '보고 싶었어.', ja: '会いたかったよ。', en: 'I missed you.' },
];

function bigrams(s: string) {
  const t = s.replace(/[\s.,!?。、！？]/g, '');
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  if (t.length === 1) out.add(t);
  return out;
}

/** 두 문장의 글자 2-gram 겹침 정도 (0~1) */
export function similarity(a: string, b: string) {
  const A = bigrams(a);
  const B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((x) => B.has(x) && inter++);
  return (2 * inter) / (A.size + B.size);
}

/** 입력과 비슷한 예문 k개를 골라 [원문, 번역] 쌍으로 돌려준다 */
export function retrieveExamples(text: string, from: Lang, to: Lang, k = 3): [string, string][] {
  return EXAMPLES.map((e) => ({ e, s: similarity(text, e[from]) }))
    .sort((x, y) => y.s - x.s)
    .slice(0, k)
    .reverse() // 가장 비슷한 예문이 입력 바로 앞에 오도록
    .map(({ e }) => [e[from], e[to]]);
}

// 지명 표기 (한·일·영). 번역 전에 원문 속 지명을 목표 언어 표기로 바꿔 두면 작은 모델이 엉뚱한 지명으로 바꾸지 못한다.
// fromOnly: 한국어 쪽은 조사 '도'와 헷갈리므로 일본어→다른 언어 방향에서만 쓴다
const NAMES: (Record<Lang, string> & { fromOnly?: Lang })[] = [
  { ko: '도쿄도', ja: '東京都', en: 'Tokyo', fromOnly: 'ja' },
  { ko: '도쿄', ja: '東京', en: 'Tokyo' },
  { ko: '교토', ja: '京都', en: 'Kyoto' },
  { ko: '오사카', ja: '大阪', en: 'Osaka' },
  { ko: '나고야', ja: '名古屋', en: 'Nagoya' },
  { ko: '요코하마', ja: '横浜', en: 'Yokohama' },
  { ko: '삿포로', ja: '札幌', en: 'Sapporo' },
  { ko: '후쿠오카', ja: '福岡', en: 'Fukuoka' },
  { ko: '고베', ja: '神戸', en: 'Kobe' },
  { ko: '히로시마', ja: '広島', en: 'Hiroshima' },
  { ko: '나가사키', ja: '長崎', en: 'Nagasaki' },
  { ko: '오키나와', ja: '沖縄', en: 'Okinawa' },
  { ko: '홋카이도', ja: '北海道', en: 'Hokkaido' },
  { ko: '센다이', ja: '仙台', en: 'Sendai' },
  { ko: '가나자와', ja: '金沢', en: 'Kanazawa' },
  { ko: '하코네', ja: '箱根', en: 'Hakone' },
  { ko: '가마쿠라', ja: '鎌倉', en: 'Kamakura' },
  { ko: '나라현', ja: '奈良県', en: 'Nara Prefecture' },
  { ko: '시부야', ja: '渋谷', en: 'Shibuya' },
  { ko: '신주쿠', ja: '新宿', en: 'Shinjuku' },
  { ko: '아사쿠사', ja: '浅草', en: 'Asakusa' },
  { ko: '아키하바라', ja: '秋葉原', en: 'Akihabara' },
  { ko: '우메다', ja: '梅田', en: 'Umeda' },
  { ko: '난바', ja: '難波', en: 'Namba' },
  { ko: '도톤보리', ja: '道頓堀', en: 'Dotonbori' },
  { ko: '아라시야마', ja: '嵐山', en: 'Arashiyama' },
  { ko: '후시미', ja: '伏見', en: 'Fushimi' },
  { ko: '서울', ja: 'ソウル', en: 'Seoul' },
  { ko: '부산', ja: '釜山', en: 'Busan' },
  { ko: '경주', ja: '慶州', en: 'Gyeongju' },
  { ko: '제주도', ja: '済州島', en: 'Jeju Island', fromOnly: 'ja' },
  { ko: '제주', ja: '済州', en: 'Jeju' },
  { ko: '인천', ja: '仁川', en: 'Incheon' },
  { ko: '대구', ja: '大邱', en: 'Daegu' },
  { ko: '전주', ja: '全州', en: 'Jeonju' },
  { ko: '강릉', ja: '江陵', en: 'Gangneung' },
  { ko: '수원', ja: '水原', en: 'Suwon' },
  { ko: '명동', ja: '明洞', en: 'Myeongdong' },
  { ko: '홍대', ja: '弘大', en: 'Hongdae' },
  { ko: '강남', ja: '江南', en: 'Gangnam' },
];

export function protectNames(text: string, from: Lang, to: Lang): string {
  if (from === to) return text;
  // 긴 이름부터 바꾸고, 바꾼 자리는 자리표시자로 막아 두 번 바뀌지 않게 한다
  const sorted = NAMES.filter((n) => !n.fromOnly || n.fromOnly === from).sort((a, b) => b[from].length - a[from].length);
  const slots: string[] = [];
  let out = text;
  for (const n of sorted) {
    if (!out.includes(n[from])) continue;
    out = out.split(n[from]).join(`\u0000${slots.length}\u0000`);
    slots.push(n[to]);
  }
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)]);
}
