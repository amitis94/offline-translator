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

// 일본어 → 한국어/영어 방향 용어집: 작은 모델이 자주 틀리는 생활 어휘·관용 표현
type JaEntry = { ja: string[]; ko: string; en: string };
const JA_GLOSSARY: JaEntry[] = [
  // 흔한데 작은 모델이 한자 읽기로 잘못 옮기는 낱말
  { ja: ['景色'], ko: '풍경 / 경치', en: 'scenery' },
  { ja: ['中々', 'なかなか'], ko: '꽤 / 좀처럼 (부정문)', en: 'quite / hardly' },
  { ja: ['半ば'], ko: '중순 / 중반', en: 'the middle of' },
  { ja: ['気温'], ko: '기온', en: 'temperature' },
  { ja: ['あざ'], ko: '멍', en: 'bruise' },
  { ja: ['過ごし', '過ごす', '過ごせ'], ko: '지내다 (보내다)', en: 'spend time' },
  { ja: ['平穏'], ko: '평온', en: 'calm, peaceful' },
  { ja: ['慌ただし'], ko: '분주하다 / 정신없다', en: 'busy, hectic' },
  { ja: ['器用'], ko: '재주가 좋다 / 손재주', en: 'skillful' },
  { ja: ['両目'], ko: '두 눈 (양쪽 눈)', en: 'both eyes' },
  { ja: ['膝', 'ひざ'], ko: '무릎', en: 'knee' },
  { ja: ['痣', 'あざ'], ko: '멍', en: 'bruise' },
  { ja: ['紅葉'], ko: '단풍', en: 'autumn leaves' },
  { ja: ['今年'], ko: '올해', en: 'this year' },
  { ja: ['来年'], ko: '내년', en: 'next year' },
  { ja: ['年末'], ko: '연말', en: 'end of the year' },
  { ja: ['筆写'], ko: '필사 (손으로 베껴 쓰기)', en: 'transcribing by hand' },
  { ja: ['漢字'], ko: '한자', en: 'kanji' },
  { ja: ['なんとかなれ'], ko: '어떻게든 되어라', en: 'come what may' },
  { ja: ['なんとかなる'], ko: '어떻게든 된다', en: 'it will work out' },
  { ja: ['ホーム'], ko: '승강장 (역에서는) / 홈', en: 'platform (at a station) / home' },
  { ja: ['ご心配をおかけしました', '心配をかけ'], ko: '걱정을 끼쳐 드렸네요 (내가 상대에게 걱정을 끼침)', en: 'sorry to have worried you' },
  { ja: ['心配してくださって'], ko: '걱정해 주셔서', en: 'for worrying about me' },
  { ja: ['理不尽'], ko: '터무니없는 / 부조리한', en: 'unreasonable / senseless' },
  { ja: ['インフルエンザ'], ko: '독감', en: 'flu' },
  { ja: ['メガネ', '眼鏡'], ko: '안경', en: 'glasses' },
  { ja: ['フレーム'], ko: '테 (안경테)', en: 'frame' },
  { ja: ['不正'], ko: '부정행위', en: 'cheating' },
  { ja: ['お疲れさま', 'お疲れ様'], ko: '수고 많으셨어요', en: 'good work / thanks for your effort' },
  { ja: ['器用'], ko: '재주가 좋다 / 손재주', en: 'skillful' },
  { ja: ['巨匠'], ko: '거장', en: 'maestro' },
  { ja: ['事件現場'], ko: '사건 현장', en: 'crime scene' },
  { ja: ['木造建築'], ko: '목조 건축', en: 'wooden architecture' },
  { ja: ['真っ赤'], ko: '새빨간', en: 'bright red' },
  { ja: ['移り変わり'], ko: '변화 / 바뀌어 감', en: 'transition' },
  { ja: ['手強'], ko: '만만치 않다', en: 'tough' },
  { ja: ['お得'], ko: '이득 / 득', en: 'a good deal' },
  { ja: ['半ば'], ko: '중순 / 중간', en: 'middle' },
  { ja: ['欲張'], ko: '욕심부리다', en: 'be greedy' },
  { ja: ['平穏'], ko: '평온', en: 'peaceful' },
  { ja: ['慌ただし'], ko: '분주하다', en: 'busy / hectic' },
  { ja: ['気を配'], ko: '주의를 기울이다 / 살피다', en: 'pay attention' },
  { ja: ['落ち着かない'], ko: '뒤숭숭한 / 진정되지 않은', en: 'unsettled' },
  { ja: ['資格試験'], ko: '자격증 시험', en: 'certification exam' },
  { ja: ['受験'], ko: '시험 응시', en: 'taking an exam' },
  { ja: ['年間集計'], ko: '연간 결산', en: 'yearly recap' },
  { ja: ['電車'], ko: '전철', en: 'train' },
  { ja: ['エアコン'], ko: '에어컨', en: 'air conditioner' },
  { ja: ['（笑）', '(笑)'], ko: '(웃음)', en: '(lol)' },
];

export function glossaryHints(text: string, from: Lang, to: Lang): string {
  if (from === to) return '';
  let lines: string[] = [];
  if (from === 'ko') {
    lines = GLOSSARY.filter((g) => g.ko.some((k) => text.includes(k)))
      .slice(0, 8)
      .map((g) => `- ${g.ko[0]} = ${to === 'ja' ? g.ja : g.en}`);
  } else if (from === 'ja') {
    lines = JA_GLOSSARY.filter((g) => g.ja.some((k) => text.includes(k)))
      .slice(0, 10)
      .map((g) => `- ${g.ja[0]} = ${to === 'ko' ? g.ko : g.en}`);
  }
  lines = [...lines, ...travelHints(text, from, to).filter((l) => !lines.includes(l))].slice(0, 12);
  if (!lines.length) return '';
  return '\n\nGlossary for words in this text (use the meaning that fits the context):\n' + lines.join('\n');
}

// 이모지 (서로게이트 쌍 + 기호 영역, 뒤따르는 변형 선택자·ZWJ 연결 포함)
const EMOJI_RE = /(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF\u2B00-\u2BFF\u2190-\u21FF\u2300-\u23FF])(?:\uFE0F|\u200D(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]))*/g;

/** 모델이 이모지를 바꿔 쓴 경우(🐈→🐱) 원문의 이모지로 순서대로 되돌린다 */
export function restoreEmoji(src: string, out: string): string {
  const a = src.match(EMOJI_RE) ?? [];
  const b = out.match(EMOJI_RE) ?? [];
  if (!a.length || a.length !== b.length) return out;
  let i = 0;
  return out.replace(EMOJI_RE, () => a[i++]);
}

/** 원문에 없는데 번역에서 같은 줄이 연달아 반복되면 하나로 줄인다 */
export function dedupeLines(out: string): string {
  const lines = dedupeAcross(out.split('\n').map(dedupeSentences));
  return lines.filter((l, i) => !(i > 0 && l.trim() && l.trim() === lines[i - 1].trim())).join('\n');
}

/** a의 글자쌍 중 b에도 있는 비율 (a가 b 속에 거의 그대로 들어 있으면 1에 가깝다) */
function contained(a: string, b: string) {
  const A = bigrams(a);
  const B = bigrams(b);
  if (!A.size) return 0;
  let inter = 0;
  A.forEach((x) => B.has(x) && inter++);
  return inter / A.size;
}

/** 긴 글 전체에서 앞에 이미 나온 문장과 거의 같은 문장(조각을 나눠 번역할 때 앞 조각을 다시 번역한 것)을 지운다 */
function dedupeAcross(lines: string[]): string[] {
  const seen: string[] = [];
  return lines.map((line) => {
    const parts = line.match(/[^.!?。！？]+[.!?。！？]*\s*/g);
    if (!parts) return line;
    const kept = parts.filter((p) => {
      const t = p.trim();
      const dup = t.length >= 12 && seen.some((k) => k.includes(t) || similarity(k, t) >= 0.8 || contained(t, k) >= 0.9);
      if (!dup && t) seen.push(t);
      return !dup;
    });
    return kept.length === parts.length ? line : kept.join('').trimEnd();
  });
}

/** 한 줄 안에서 같은(거의 같은) 문장이 되풀이되면 뒤의 것을 지운다 */
export function dedupeSentences(line: string): string {
  const parts = line.match(/[^.!?。！？]+[.!?。！？]*\s*/g);
  if (!parts || parts.length < 2) return line;
  const kept: string[] = [];
  for (const p of parts) {
    const t = p.trim();
    if (t.length >= 6 && kept.some((k) => k.includes(t) || (t.length >= 12 && (similarity(k, t) >= 0.85 || contained(t, k) >= 0.9))))
      continue;
    kept.push(p);
  }
  return kept.join('').trimEnd() + (line.match(/\s*$/)?.[0] ?? '');
}

/** 일본어의 （笑）, 한국어의 (웃음) 같은 관용 표기를 번역 전에 목표 언어 표기로 바꿔 둔다 */
export function protectIdioms(text: string, from: Lang, to: Lang): string {
  if (from === 'ja' && to === 'ko') return text.replace(/[（(]笑[）)]/g, '(웃음)');
  if (from === 'ja' && to === 'en') return text.replace(/[（(]笑[）)]/g, '(lol)');
  if (from === 'ko' && to === 'ja') return text.replace(/\(웃음\)/g, '（笑）');
  return text;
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

/**
 * 뜻이 하나로 정해진 낱말·관용구. 번역 전에 원문에서 목표 언어 표현으로 바꿔 두어
 * 작은 모델이 소리만 옮기거나(メガネ→메가네) 빠뜨리지 않게 한다.
 * both: 양방향에 쓴다. 없으면 일본어→한국어에서만 쓴다.
 */
const TERMS: { ja: string[]; ko: string; both?: boolean }[] = [
  { ja: ['メガネ', 'めがね', '眼鏡'], ko: '안경', both: true },
  { ja: ['インフルエンザ'], ko: '독감', both: true },
  { ja: ['筆写'], ko: '필사', both: true },
  { ja: ['漢字'], ko: '한자', both: true },
  { ja: ['なんとかなれーッ', 'なんとかなれー', 'なんとかなれ'], ko: '어떻게든 되어라' },
  { ja: ['なんとかなる'], ko: '어떻게든 될 거야' },
  { ja: ['ご心配をおかけしました', 'ご心配をおかけして'], ko: '걱정 끼쳐 드렸네요' },
  { ja: ['お疲れ様でした', 'お疲れさまでした'], ko: '수고하셨어요' },
  { ja: ['よろしくお願いします'], ko: '잘 부탁해요' },
  { ja: ['今年'], ko: '올해' },
  { ja: ['年末'], ko: '연말', both: true },
  { ja: ['膝'], ko: '무릎', both: true },
  { ja: ['痣'], ko: '멍' },
  { ja: ['風邪'], ko: '감기', both: true },
  { ja: ['誕生日'], ko: '생일', both: true },
];

export function protectTerms(text: string, from: Lang, to: Lang): string {
  if (from === 'ja' && to === 'ko') {
    const pairs = TERMS.flatMap((t) => t.ja.map((j) => [j, t.ko] as const)).sort((a, b) => b[0].length - a[0].length);
    const slots: string[] = [];
    let out = text;
    for (const [j, k] of pairs) {
      if (!out.includes(j)) continue;
      out = out.split(j).join(`\u0000${slots.length}\u0000`);
      slots.push(k);
    }
    return out.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)]);
  }
  if (from === 'ko' && to === 'ja') {
    let out = text;
    // 한국어 쪽은 조사와 헷갈리지 않게 두 글자 이상 명사만, 한글 낱말 경계에서만 바꾼다
    for (const t of TERMS) {
      if (!t.both || t.ko.length < 2) continue;
      out = out.replace(
        new RegExp(`(^|[^\uAC00-\uD7AF])${t.ko}(?=$|[^\uAC00-\uD7AF]|[은는이가을를도에의로와과만])`, 'g'),
        `$1${t.ja[t.ja.length - 1]}`,
      );
    }
    return out;
  }
  return text;
}


/**
 * 여행 기본 낱말 사전 (일반 여행 회화 어휘, 평가 문장에서 가져오지 않음).
 * 작은 모델이 한자 읽기대로 옮기거나(계산→計算, 표→表) 가타카나를 소리만 옮기는(レシート→레시터) 것을 막는다.
 * ko/ja: 입력에서 찾을 표기, koT/jaT: 프롬프트에 알려 줄 뜻.
 */
type Travel = { ko: string[]; ja: string[]; koT: string; jaT: string };
const TRAVEL: Travel[] = [
  { ko: ['계산', '계산서'], ja: ['お会計', '会計', 'お勘定'], koT: '계산', jaT: 'お会計' },
  { ko: ['영수증'], ja: ['領収書', 'レシート'], koT: '영수증', jaT: 'レシート / 領収書' },
  { ko: ['봉투', '비닐봉지'], ja: ['レジ袋', '袋'], koT: '봉투', jaT: '袋 (レジ袋)' },
  { ko: ['포장', '테이크아웃'], ja: ['お持ち帰り', '持ち帰り', 'テイクアウト'], koT: '포장', jaT: '持ち帰り' },
  { ko: ['먹고 갈', '먹고 가', '매장에서'], ja: ['店内', 'イートイン'], koT: '매장에서 먹기', jaT: '店内で' },
  { ko: ['표', '티켓', '승차권'], ja: ['切符', '乗車券', 'チケット'], koT: '표', jaT: '切符 (乗車券) / チケット' },
  { ko: ['환승', '갈아타', '갈아타야'], ja: ['乗り換え', '乗り換'], koT: '환승 (갈아타기)', jaT: '乗り換え' },
  { ko: ['개찰구'], ja: ['改札'], koT: '개찰구', jaT: '改札' },
  { ko: ['승강장', '플랫폼'], ja: ['ホーム', '番線', '乗り場'], koT: '승강장 (○번선 = ○번 승강장)', jaT: 'ホーム / 乗り場' },
  { ko: ['편도'], ja: ['片道'], koT: '편도', jaT: '片道' },
  { ko: ['왕복'], ja: ['往復'], koT: '왕복', jaT: '往復' },
  { ko: ['막차'], ja: ['終電'], koT: '막차', jaT: '終電' },
  { ko: ['첫차'], ja: ['始発'], koT: '첫차', jaT: '始発' },
  { ko: ['완행'], ja: ['各駅停車', '普通列車'], koT: '완행 (각 역 정차)', jaT: '各駅停車' },
  { ko: ['급행'], ja: ['急行', '快速'], koT: '급행 / 쾌속', jaT: '急行' },
  { ko: ['정류장'], ja: ['バス停', '停留所'], koT: '정류장', jaT: 'バス停' },
  { ko: ['택시 승강장', '택시 타는 곳'], ja: ['タクシー乗り場'], koT: '택시 타는 곳', jaT: 'タクシー乗り場' },
  { ko: ['교통카드'], ja: ['IC카드', 'ICカード', 'Suica', 'スイカ'], koT: '교통카드', jaT: 'ICカード' },
  { ko: ['충전'], ja: ['チャージ', '充電'], koT: '충전', jaT: 'チャージ (交通カード) / 充電 (電池)' },
  { ko: ['와이파이'], ja: ['Wi-Fi', 'ワイファイ', 'WiFi'], koT: '와이파이', jaT: 'Wi-Fi' },
  { ko: ['콘센트'], ja: ['コンセント'], koT: '콘센트', jaT: 'コンセント' },
  { ko: ['예약'], ja: ['予約'], koT: '예약', jaT: '予約' },
  { ko: ['짐', '캐리어'], ja: ['荷物', 'スーツケース', 'キャリーケース'], koT: '짐 / 캐리어', jaT: '荷物 / スーツケース' },
  { ko: ['보관함', '사물함'], ja: ['コインロッカー', 'ロッカー'], koT: '보관함', jaT: 'コインロッカー' },
  { ko: ['맡겨', '맡길'], ja: ['預か', '預け'], koT: '맡기다', jaT: '預ける / 預かる' },
  { ko: ['면세'], ja: ['免税'], koT: '면세', jaT: '免税' },
  { ko: ['현금'], ja: ['現金'], koT: '현금', jaT: '現金' },
  { ko: ['카드로', '카드 결제'], ja: ['カード払い', 'クレジットカード'], koT: '카드 결제', jaT: 'カード払い' },
  { ko: ['거스름돈', '잔돈'], ja: ['おつり', 'お釣り'], koT: '거스름돈', jaT: 'おつり' },
  { ko: ['할인'], ja: ['割引'], koT: '할인', jaT: '割引' },
  { ko: ['입어 봐', '입어봐', '입어 볼'], ja: ['試着'], koT: '입어 보다', jaT: '試着する' },
  { ko: ['번호표'], ja: ['整理券', '番号札'], koT: '번호표', jaT: '整理券' },
  { ko: ['물수건'], ja: ['おしぼり'], koT: '물수건', jaT: 'おしぼり' },
  { ko: ['앞접시'], ja: ['取り皿'], koT: '앞접시', jaT: '取り皿' },
  { ko: ['젓가락'], ja: ['お箸', '箸'], koT: '젓가락', jaT: 'お箸' },
  { ko: ['주문'], ja: ['注文', 'ご注文'], koT: '주문', jaT: '注文' },
  { ko: ['몇 분', '몇 명'], ja: ['何名様', '何名'], koT: '몇 분', jaT: '何名様' },
  { ko: ['데워'], ja: ['温め'], koT: '데우다', jaT: '温める' },
  { ko: ['알레르기'], ja: ['アレルギー'], koT: '알레르기', jaT: 'アレルギー' },
  { ko: ['새우'], ja: ['エビ', '海老'], koT: '새우', jaT: 'エビ' },
  { ko: ['땅콩'], ja: ['ピーナッツ', '落花生'], koT: '땅콩', jaT: 'ピーナッツ' },
  { ko: ['밀가루'], ja: ['小麦'], koT: '밀가루', jaT: '小麦粉' },
  { ko: ['편의점'], ja: ['コンビニ'], koT: '편의점', jaT: 'コンビニ' },
  { ko: ['약국'], ja: ['薬局', 'ドラッグストア'], koT: '약국', jaT: '薬局' },
  { ko: ['지갑'], ja: ['財布'], koT: '지갑', jaT: '財布' },
  { ko: ['여권'], ja: ['パスポート', '旅券'], koT: '여권', jaT: 'パスポート' },
  { ko: ['잃어버', '분실'], ja: ['なくし', '無くし', '紛失', '落とし'], koT: '잃어버리다 / 분실', jaT: 'なくす / 紛失' },
  { ko: ['파출소', '경찰'], ja: ['交番', '警察'], koT: '파출소 / 경찰', jaT: '交番 / 警察' },
  { ko: ['구급차'], ja: ['救急車'], koT: '구급차', jaT: '救急車' },
  { ko: ['남편'], ja: ['夫', '主人', '旦那'], koT: '남편', jaT: '夫' },
  { ko: ['아내', '와이프'], ja: ['妻', '家内', '奥さん'], koT: '아내', jaT: '妻' },
  { ko: ['출구'], ja: ['出口'], koT: '출구', jaT: '出口' },
  { ko: ['입구'], ja: ['入口', '入り口'], koT: '입구', jaT: '入口' },
  { ko: ['사거리', '교차로'], ja: ['交差点'], koT: '사거리', jaT: '交差点' },
  { ko: ['신호등'], ja: ['信号'], koT: '신호등', jaT: '信号' },
  { ko: ['화장실'], ja: ['トイレ', 'お手洗い'], koT: '화장실', jaT: 'トイレ' },
  { ko: ['입장료'], ja: ['入場料'], koT: '입장료', jaT: '入場料' },
  { ko: ['죄송하지만', '실례지만'], ja: ['恐れ入りますが', '恐れ入ります'], koT: '죄송하지만 (정중한 서두)', jaT: '恐れ入りますが' },
  { ko: [], ja: ['少々お待ちください'], koT: '잠시만 기다려 주세요', jaT: '' },
  { ko: [], ja: ['かしこまりました'], koT: '알겠습니다 (점원의 정중한 대답)', jaT: '' },
  { ko: [], ja: ['いらっしゃいませ'], koT: '어서 오세요', jaT: '' },
  { ko: [], ja: ['お決まり'], koT: '정하셨는지 (ご注文はお決まりですか = 주문하시겠어요?)', jaT: '' },
  { ko: [], ja: ['お召し上がり'], koT: '드시다 (店内でお召し上がりですか = 드시고 가세요?)', jaT: '' },
];

const HANGUL = '가-힯';
function koHas(text: string, key: string) {
  // 한 글자 낱말(표, 짐)은 다른 낱말 속에 든 경우(대표, 표현)를 빼고 찾는다
  if (key.length > 1) return text.includes(key);
  return new RegExp(`(^|[^${HANGUL}])${key}(?=$|[^${HANGUL}]|[은는이가을를도에의로만])`).test(text);
}

export function travelHints(text: string, from: Lang, to: Lang): string[] {
  if (from === 'ko' && to === 'ja')
    return TRAVEL.filter((t) => t.jaT && t.ko.some((k) => koHas(text, k))).map((t) => `- ${t.ko[0]} = ${t.jaT}`);
  if (from === 'ja' && to === 'ko')
    return TRAVEL.filter((t) => t.ja.some((k) => text.includes(k))).map((t) => `- ${t.ja[0]} = ${t.koT}`);
  return [];
}

/** 금액 단위: 일본어 원문의 円은 한국어로 '엔'이다 (모델이 '원'으로 바꾸는 것을 고친다) */
export function fixCurrency(src: string, out: string, from: Lang, to: Lang): string {
  if (from === 'ja' && to === 'ko' && /円/.test(src) && !/ウォン/.test(src))
    return out.replace(/([0-9０-９][0-9０-９,，]*\s*(?:만|천|백)?\s*)원/g, '$1엔').replace(/(만|천|백)\s*원/g, '$1 엔');
  if (from === 'ko' && to === 'ja' && /엔/.test(src) && !/원/.test(src)) return out.replace(/ウォン/g, '円');
  return out;
}
