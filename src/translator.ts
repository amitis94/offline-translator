import { Platform } from 'react-native';
import { initLlama, type LlamaContext } from 'llama.rn';
import { LANGS, type Lang } from './languages';
import { dedupeLines, fixCurrency, glossaryHints, protectIdioms, protectNames, protectTerms, restoreEmoji, retrieveExamples, similarity } from './quality';

let ctx: LlamaContext | null = null;
let loadedPath = '';

export async function loadTranslator(modelPath: string) {
  if (ctx && loadedPath === modelPath) return ctx;
  if (ctx) await ctx.release();
  ctx = await initLlama({
    model: modelPath,
    n_ctx: 6144, // 긴 글은 문단(또는 줄) 단위로 나눠 번역하고, 앞 조각 두 개를 문맥으로 함께 넣는다
    n_batch: 256,
    n_threads: Platform.OS === 'android' ? 6 : 4, // S25 등 8코어 기기에서 성능 코어를 더 쓴다
    use_mlock: false,
    // iOS는 Metal GPU, Android 엔트리급(Mali 등)은 CPU가 더 안정적
    n_gpu_layers: Platform.OS === 'ios' ? 99 : 0,
  });
  loadedPath = modelPath;
  return ctx;
}

export async function unloadTranslator() {
  if (ctx) await ctx.release();
  ctx = null;
  loadedPath = '';
}

export interface TranslateResult {
  text: string;
  ms: number;
  tokensPerSec?: number;
  /** 역번역 검증 점수(0~1). 낮으면 오역 가능성이 있다 */
  check?: number;
  /** 첫 번역을 보여 준 뒤 뒤에서 돌리는 검증·재번역 */
  refine?: () => Promise<{ text: string; check: number; changed: boolean }>;
}

type ChunkOpts = { temperature?: number; careful?: boolean; fewShot?: boolean; paragraph?: string };

async function translateChunk(
  text: string,
  from: Lang,
  to: Lang,
  onPartial?: (soFar: string) => void,
  history: { source: string; target: string }[] = [],
  partOfLonger = false,
  opts: ChunkOpts = {},
): Promise<TranslateResult> {
  if (!ctx) throw new Error('번역 모델이 아직 로드되지 않았습니다');
  const src = text.trim();
  if (!src) return { text: '', ms: 0 };
  if (from === to) return { text: src, ms: 0 };

  // 직전 대화 몇 턴을 참고용으로 넣어 말투·지시어·생략된 주어를 자연스럽게 맞춘다
  const recent = history.slice(0, 3).reverse();
  const context = !partOfLonger && recent.length
    ? '\n\nRecent conversation (for context only, do not translate it again):\n' +
      recent.map((h) => `- ${h.source.slice(-200)} => ${h.target.slice(-200)}`).join('\n')
    : '';

  const started = Date.now();
  let acc = '';
  const messages = [
        {
          role: 'system',
          content:
            `You are a professional ${LANGS[from].english}-to-${LANGS[to].english} translator. ` +
            `Translate the user's message into natural ${LANGS[to].english}. ` +
            (partOfLonger
              ? 'The text is one part of a longer letter or message. Translate only this part, keeping names, tone and politeness level consistent with the previous parts. Keep the same line breaks as the source. '
              : 'This is a spoken, face-to-face conversation between friends: keep the tone natural and conversational. ') +
            'Keep emojis, emoticons, numbers and URLs exactly as they are; never describe or translate an emoji into words. ' +
            'Translate names of people and places faithfully (e.g. 교토 = 京都 = Kyoto, 도쿄 = 東京 = Tokyo); never replace them with a different place or person. ' +
            `Write the whole output in ${LANGS[to].english} script` +
            (to === 'ko' ? ' (Hangul only; do not leave any Japanese kanji or kana).' : to === 'ja' ? ' (no Hangul).' : '.') +
            ' ' +
            styleGuide(from, to) +
            (opts.careful
              ? 'Translate precisely and literally: every phrase of the source must appear in the translation, and do not add set phrases that are not in the source. '
              : '') +
            (/[?？]\s*$/.test(src) ? 'The source is a question or request: keep it a question or request in the translation, not a statement. ' : '') +
            'Output only the translation. Do not explain, do not add notes, do not answer questions in the text.' +
            context +
            (opts.paragraph
              ? `\n\nThe whole paragraph this line belongs to (for context only; translate ONLY the user's line):\n${opts.paragraph}`
              : '') +
            (trainedPromptOnly() ? '' : glossaryHints(src, from, to)),
        },
        // 장문: 앞 조각들의 원문·번역을 이전 대화 턴으로 넣어 문장이 자연스럽게 이어지게 한다
        ...(partOfLonger
          ? (noLetterContext() ? [] : recent).flatMap((h) => [
              { role: 'user', content: h.source },
              { role: 'assistant', content: h.target },
            ])
          : opts.fewShot === false || trainedPromptOnly()
            ? []
            : // 짧은 문장: 비슷한 정답 예문을 먼저 보여 준다 (few-shot)
              retrieveExamples(src, from, to).flatMap(([a, b]) => [
              { role: 'user', content: a },
              { role: 'assistant', content: b },
            ])),
        { role: 'user', content: src },
      ];
  const grammar = scriptGrammar(src, to);
  const params = {
      enable_thinking: false, // 사고 모드는 느리고 장문에서 오히려 줄을 겹치게 해서 쓰지 않는다
      // 출력 문자를 목표 언어 문자로 제한한다 (한국어 번역에 한자·가나가 남지 않게, 일본어 번역에 한글이 섞이지 않게,
      // 원문에 로마자가 없으면 번역에도 영어 단어가 끼지 않게)
      ...(grammar ? { grammar } : {}),
      n_predict: Math.min(1536, 64 + src.length * 3),
      temperature: opts.temperature ?? (partOfLonger ? 0.1 : 0.2),
      top_k: 20,
      top_p: 0.8,
      penalty_repeat: 1.05,
      stop: ['<|im_end|>', '<end_of_turn>', '<turn|>', '<|endoftext|>', '</s>'],
  };
  const res = await ctx.completion({ ...params, messages }, (data) => {
    acc += data.token;
    onPartial?.(clean(acc));
  });
  let out = fixCurrency(src, dedupeLines(restoreEmoji(src, clean(res.text || acc))), from, to);
  // 질문은 질문으로: 원문이 물음표로 끝나는데 번역이 마침표로 끝나면 물음표로 바꾼다
  if (/[?？]\s*$/.test(src) && !/[?？]\s*$/.test(out)) out = out.replace(/[.。]?\s*$/, to === 'ja' ? '？' : '?');

  // 번역문에 다른 언어 문자가 남아 있으면(예: 한국어 번역에 일본어 한자) 한 번 더 고쳐 쓰게 한다
  const leftover = foreignChars(out, to);
  if (leftover) {
    let fix = '';
    const r2 = await ctx.completion(
      {
        ...params,
        temperature: 0,
        messages: [
          ...messages,
          { role: 'assistant', content: out },
          {
            role: 'user',
            content:
              `Your translation still contains untranslated characters: ${leftover}. ` +
              `Rewrite the full translation entirely in ${LANGS[to].english}` +
              (to === 'ko' ? ' using Hangul only (translate every kanji word into Korean).' : '.') +
              ' Output only the corrected translation.',
          },
        ],
      },
      (data) => {
        fix += data.token;
        onPartial?.(clean(fix));
      },
    );
    const fixed = clean(r2.text || fix);
    // 모델이 고쳐 달라는 지시문을 그대로 따라 쓰거나 내용을 크게 바꾼 경우는 버린다
    const leaked = /translation|untranslated|rewrite|hangul|output only/i.test(fixed);
    const ratio = fixed.length / Math.max(1, out.length);
    if (fixed && !leaked && ratio > 0.6 && ratio < 1.6 && (!foreignChars(fixed, to) || foreignChars(fixed, to).length < leftover.length))
      out = fixed;
    else onPartial?.(out);
  }

  return {
    text: out,
    ms: Date.now() - started,
    tokensPerSec: res.timings?.predicted_per_second,
  };
}

/**
 * 역번역 검증: 번역문을 다시 원래 언어로 되돌려 원문과 비교하고, 뜻이 많이 달라졌으면
 * 더 신중하게 다시 번역해 나은 쪽을 돌려준다. 화면에 첫 번역을 먼저 보여 준 뒤 뒤에서 돌린다.
 */
async function verifyAndRefine(
  src: string,
  out: string,
  from: Lang,
  to: Lang,
  history: { source: string; target: string }[],
): Promise<{ text: string; check: number; changed: boolean }> {
  // 평가 결과 재번역으로 바꾸면 오히려 점수가 떨어져서(여행 문장 양방향 모두) 번역은 그대로 두고 경고 점수만 낸다
  void history;
  const back = await translateChunk(out, to, from, undefined, [], false, { temperature: 0, fewShot: false });
  return { text: out, check: similarity(src, back.text), changed: false };
}

/** 목표 언어에 있어서는 안 되는 문자를 모아 돌려준다 (없으면 빈 문자열) */
function foreignChars(text: string, to: Lang): string {
  const re =
    to === 'ko'
      ? /[\u3040-\u30FF\u3400-\u9FFF]+/g // 가나·한자
      : to === 'ja'
        ? /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]+/g // 한글
        : /[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]+/g;
  return Array.from(new Set(text.match(re) ?? [])).join(', ');
}

function clean(s: string) {
  return s.replace(/<\|channel>[\s\S]*?<channel\|>/g, '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/<think>[\s\S]*$/, '').trim();
}

const MAX_CHUNK = 400; // 한 줄은 웬만하면 나누지 않는다 (나누면 앞부분을 다시 번역해 문장이 겹치는 일이 잦았다)

/** 긴 글을 문단 → 문장 단위로 잘라 MAX_CHUNK 이하 조각으로 만든다. 줄바꿈은 보존한다. */
/**
 * 긴 글을 번역 단위로 자른다. 줄(또는 150자 넘는 줄은 문장 묶음) 단위로 번역하고,
 * 빈 줄로 구분된 문단 전체를 문맥으로 함께 보여 준다. 줄바꿈은 보존한다.
 */
export function splitForTranslation(text: string): { piece: string; sep: string; para: string }[] {
  const out: { piece: string; sep: string; para: string }[] = [];
  const lines = text.split(/(\n+)/);
  // 줄 → 문단 매핑 (빈 줄이 문단 경계)
  let para: string[] = [];
  const paraOf: string[] = [];
  const flush = (count: number) => {
    const p = para.join('\n');
    for (let k = 0; k < count; k++) paraOf.push(p);
    para = [];
  };
  let pending = 0;
  for (let i = 0; i < lines.length; i += 2) {
    const line = lines[i];
    const sep = lines[i + 1] ?? '';
    if (line.trim()) {
      para.push(line);
      pending++;
    }
    if (sep.length >= 2 || i + 2 >= lines.length) {
      flush(pending);
      pending = 0;
    }
  }
  let idx = 0;
  for (let i = 0; i < lines.length; i += 2) {
    const line = lines[i];
    const sep = lines[i + 1] ?? '';
    if (!line.trim()) {
      if (out.length) out[out.length - 1].sep += line + sep;
      continue;
    }
    const p = paraOf[idx++] ?? line;
    if (line.length <= MAX_CHUNK) {
      out.push({ piece: line, sep, para: p });
      continue;
    }
    const sentences = line.match(/[^.!?。！？]+[.!?。！？]*\s*/g) ?? [line];
    let buf = '';
    for (const sen of sentences) {
      if (buf && (buf + sen).length > MAX_CHUNK) {
        out.push({ piece: buf.trim(), sep: ' ', para: p });
        buf = '';
      }
      buf += sen;
    }
    if (buf.trim()) out.push({ piece: buf.trim(), sep, para: p });
  }
  return out;
}

// 큰 모델(Gemma 4 E2B)은 문단을 통째로 번역할 때 문장 흐름·말투가 더 자연스러웠다 (편지 60.4 → 62.0, 두 번 실행 평균).
// 작은 모델(Qwen 1.7B)은 기존처럼 줄 단위로 번역한다.
// LoRA 미세조정 모델은 여러 줄 문단을 한 번에 주면 첫 줄을 빼먹는 일이 있어 줄 단위로 보낸다
// v2 증류 모델(파일 이름에 ko-ja)은 예문(few-shot)·용어집 힌트 없이 시스템 프롬프트만으로 학습했다.
// 작은 모델은 학습 때와 다른 프롬프트에 약하므로 학습 때와 똑같이 보낸다 (EVAL_APP_PROMPT=1 이면 앱 기본 프롬프트로 비교)
const distilled = () => /ko-ja/i.test(loadedPath);
const trainedPromptOnly = () =>
  distilled() && (globalThis as any).process?.env?.EVAL_APP_PROMPT !== '1';
// 장문에서 앞 문단을 이전 대화 턴으로 넣는 방식은 v2 1차 학습 데이터에 없었다. 넣으면 편지 chrF가 오히려 떨어져서(51.7 → 48.6)
// 증류 모델에는 넣지 않는다. 문맥 포함 데이터로 학습한 모델(파일 이름에 ctx)만 넣는다. 평가용: EVAL_CTX=1 이면 강제로 넣는다
const noLetterContext = () =>
  distilled() && !/ctx/i.test(loadedPath) && (globalThis as any).process?.env?.EVAL_CTX !== '1';
// v2 증류 모델(파일 이름에 ko-ja)은 여러 줄 문단을 줄 수를 맞춰 번역하도록 학습했으므로 문단 단위로 보낸다
const paragraphMode = () => distilled() || (/gemma/i.test(loadedPath) && !/lora/i.test(loadedPath));
const MAX_PARAGRAPH = 600;

/** 빈 줄로 나뉜 문단 단위로 자른다. 너무 긴 문단은 줄 단위로 나눈다. */
export function splitByParagraph(text: string): { piece: string; sep: string; para: string }[] {
  const parts = text.split(/(\n[ \t]*\n\s*)/);
  const out: { piece: string; sep: string; para: string }[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const p = parts[i];
    const sep = parts[i + 1] ?? '';
    if (!p.trim()) {
      if (out.length) out[out.length - 1].sep += p + sep;
      continue;
    }
    if (p.length <= MAX_PARAGRAPH) {
      out.push({ piece: p, sep, para: p });
      continue;
    }
    const sub = splitForTranslation(p);
    if (sub.length) sub[sub.length - 1].sep += sep;
    out.push(...sub);
  }
  return out;
}

export async function translate(
  text: string,
  from: Lang,
  to: Lang,
  onPartial?: (soFar: string) => void,
  history: { source: string; target: string }[] = [],
): Promise<TranslateResult> {
  // 이모지·기호만 있는 입력은 번역하지 않고 그대로 돌려준다
  if (!LETTER.test(text)) return { text: text.trim(), ms: 0 };
  // 지명·인명은 번역 전에 목표 언어 표기로 바꿔 두어 엉뚱한 지명으로 바뀌지 않게 한다
  text = protectIdioms(protectTerms(protectNames(text, from, to), from, to), from, to);

  // 앞뒤에 붙은 이모지는 떼어 두었다가 번역 뒤에 그대로 다시 붙인다
  const { head, body, tail } = peelEmoji(text.trim());
  if (head || tail) {
    const r = await translate(body, from, to, (t) => onPartial?.(head + t + tail), history);
    const inner = r.refine;
    return {
      ...r,
      text: head + r.text + tail,
      refine: inner ? async () => {
        const x = await inner();
        return { ...x, text: head + x.text + tail };
      } : undefined,
    };
  }

  const chunks = paragraphMode() ? splitByParagraph(text.trim()) : splitForTranslation(text.trim());
  if (chunks.length <= 1) {
    const r = await translateChunk(text, from, to, onPartial, history);
    const src = text.trim();
    return src.length <= 80 && r.text ? { ...r, refine: () => verifyAndRefine(src, r.text, from, to, history) } : r;
  }

  const started = Date.now();
  let done = '';
  let ctxHistory: { source: string; target: string }[] = [];
  for (const { piece, sep, para } of chunks) {
    let r = await translateChunk(piece, from, to, (t) => onPartial?.(done + t), ctxHistory, true, {
      paragraph: para !== piece ? para : undefined,
    });
    // 문단 문맥을 보고 앞 줄을 다시 번역해 버린 경우(앞 줄 번역과 거의 같음): 이 줄만 문맥 없이 다시 번역한다
    const prev = ctxHistory[0];
    if (prev && similarity(r.text, prev.target) >= 0.7 && similarity(piece, prev.source) < 0.5) {
      r = await translateChunk(piece, from, to, (t) => onPartial?.(done + t), [], true, { temperature: 0 });
    }
    done += r.text + (to === 'ja' && sep === ' ' ? '' : sep);
    // 바로 앞 두 조각을 문맥으로 넘겨 이어지는 글의 말투·지시어·이름을 맞춘다 (최신이 앞)
    ctxHistory = [{ source: piece, target: r.text }, ...ctxHistory].slice(0, 2);
    onPartial?.(done);
  }
  return { text: dedupeLines(done.trim()), ms: Date.now() - started };
}

// 한·일·영 글자와 숫자 (Hermes 호환을 위해 \p{} 대신 범위로 지정)
const LETTER = /[A-Za-z0-9\u00C0-\u024F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F\uFF10-\uFF5A\uFF66-\uFF9F]/;
const EMOJI = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D\u2190-\u21FF\u2300-\u23FF]/;

function peelEmoji(text: string) {
  let a = 0;
  let b = text.length;
  while (a < b && !LETTER.test(text[a])) a++;
  while (b > a && !LETTER.test(text[b - 1])) b--;
  let head = text.slice(0, a);
  let tail = text.slice(b);
  // 문장부호만 있는 경우는 번역에 맡기고, 이모지가 섞인 경우만 떼어 낸다
  if (!EMOJI.test(head)) head = '';
  if (!EMOJI.test(tail)) tail = '';
  else {
    // 꼬리의 문장부호(.!? 등)는 번역 쪽에 남기고 이모지부터만 떼어 낸다
    const m = tail.match(/^[^\uD800-\uDBFF\u2600-\u27BF\u2B00-\u2BFF\u2190-\u21FF\u2300-\u23FF]*/);
    const keep = m ? m[0] : '';
    tail = tail.slice(keep.length);
    b += keep.length;
  }
  if (!head) a = 0;
  if (!tail) b = text.length;
  return { head, body: text.slice(a, b), tail: tail ? ' ' + tail.trimStart() : '' };
}

// 목표 언어별 허용 문자 문법 (GBNF). 한국어: 가나·한자 금지, 일본어: 한글 금지.
// 원문에 로마자가 없으면 로마자도 금지한다 (작은 모델이 "한자 wall"처럼 영어를 섞는 것을 막는다).
const BANNED: Partial<Record<Lang, string>> = {
  ko: '\\u3040-\\u30FF\\u3400-\\u9FFF\\uF900-\\uFAFF',
  ja: '\\uAC00-\\uD7AF\\u1100-\\u11FF\\u3130-\\u318F',
};
function scriptGrammar(src: string, to: Lang): string | undefined {
  const base = BANNED[to];
  if (!base) return undefined;
  const latin = /[A-Za-z\uFF21-\uFF3A\uFF41-\uFF5A]/.test(src) ? '' : 'A-Za-z';
  return `root ::= [^${base}${latin}]*`;
}

/** 언어 쌍별 번역 스타일 지침 */
function styleGuide(from: Lang, to: Lang): string {
  if (from === 'ja' && to === 'ko')
    return (
      'Style: translate meaning, not word by word, into natural Korean a native speaker would write. ' +
      'Polite です/ます sentences become 해요체 (~요), plain form becomes 반말. 〜さん becomes 〜 씨. ' +
      'Sentence endings: ね → ~네요/~죠, よ → ~요/~거든요, かな → ~할까 봐요. Use common Korean words, not Sino-Korean literal readings of kanji. ' +
      'Keep who-does-what exactly (ご心配をおかけしました = "걱정 끼쳐 드렸네요", the writer caused the worry). ' +
      '〜てください / 〜てくださいね is a request to the reader (送ってください = "보내 주세요"), never the writer offering to do it. ' +
      '〜てしまいました means it happened (笑ってしまいました = "웃고 말았어요 / 웃음이 터졌어요"). ' +
      'Keep the writer\'s feelings and humor (（笑）, exclamations, emoji) and do not turn them into neutral statements. '
    );
  if (from === 'ko' && to === 'ja')
    return (
      'Style: translate meaning into natural Japanese a native speaker would write. ' +
      '해요체/합니다체 become です/ます, 반말 becomes plain form. 〜 씨/님 become 〜さん. ' +
      'Use kanji with natural okurigana; keep sentence-final nuance (~네요 → ですね, ~거든요 → んです). '
    );
  return 'Style: natural, fluent wording that a native speaker would write. ';
}
