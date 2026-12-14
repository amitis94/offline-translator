import { Platform } from 'react-native';
import { initLlama, type LlamaContext } from 'llama.rn';
import { LANGS, type Lang } from './languages';
import { glossaryHints, retrieveExamples, similarity } from './quality';

let ctx: LlamaContext | null = null;
let loadedPath = '';

export async function loadTranslator(modelPath: string) {
  if (ctx && loadedPath === modelPath) return ctx;
  if (ctx) await ctx.release();
  ctx = await initLlama({
    model: modelPath,
    n_ctx: 4096, // 긴 글은 아래에서 문단 단위로 나눠 번역하므로 이 정도면 충분
    n_batch: 256,
    n_threads: 4,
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
}

type ChunkOpts = { verify?: boolean; temperature?: number; careful?: boolean };

async function translateChunk(
  text: string,
  from: Lang,
  to: Lang,
  onPartial?: (soFar: string) => void,
  history: { source: string; target: string }[] = [],
  partOfLonger = false,
  opts: ChunkOpts = { verify: true },
): Promise<TranslateResult> {
  if (!ctx) throw new Error('번역 모델이 아직 로드되지 않았습니다');
  const src = text.trim();
  if (!src) return { text: '', ms: 0 };
  if (from === to) return { text: src, ms: 0 };

  // 직전 대화 몇 턴을 참고용으로 넣어 말투·지시어·생략된 주어를 자연스럽게 맞춘다
  const recent = history.slice(0, 3).reverse();
  const context = recent.length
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
              ? 'The text is one part of a longer letter or message. Translate only this part, keeping names, tone and politeness level consistent with the previous parts. '
              : 'This is a spoken, face-to-face conversation between friends: keep the tone natural and conversational. ') +
            'Keep emojis, emoticons, numbers and URLs exactly as they are; never describe or translate an emoji into words. ' +
            'Translate names of people and places faithfully (e.g. 교토 = 京都 = Kyoto, 도쿄 = 東京 = Tokyo); never replace them with a different place or person. ' +
            `Write the whole output in ${LANGS[to].english} script` +
            (to === 'ko' ? ' (Hangul only; do not leave any Japanese kanji or kana).' : to === 'ja' ? ' (no Hangul).' : '.') +
            ' ' +
            (opts.careful
              ? 'Translate precisely and literally: every phrase of the source must appear in the translation, and do not add set phrases that are not in the source. '
              : '') +
            'Output only the translation. Do not explain, do not add notes, do not answer questions in the text.' +
            context +
            glossaryHints(src, from, to),
        },
        // 비슷한 정답 예문을 먼저 보여 준다 (few-shot). 장문 조각에는 넣지 않는다.
        ...(partOfLonger
          ? []
          : retrieveExamples(src, from, to).flatMap(([a, b]) => [
              { role: 'user', content: a },
              { role: 'assistant', content: b },
            ])),
        { role: 'user', content: src },
      ];
  const params = {
      enable_thinking: false, // Qwen3 사고 모드 끄기 (지연 감소)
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
  let out = clean(res.text || acc);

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
    if (fixed && (!foreignChars(fixed, to) || foreignChars(fixed, to).length < leftover.length)) out = fixed;
  }

  // 짧은 문장은 역번역으로 검증하고, 뜻이 많이 달라졌으면 더 신중하게 한 번 더 번역해 나은 쪽을 고른다
  let check: number | undefined;
  if (opts.verify && !partOfLonger && src.length <= 80) {
    const back = await translateChunk(out, to, from, undefined, [], false, { verify: false, temperature: 0 });
    check = similarity(src, back.text);
    if (check < 0.3) {
      onPartial?.(out + '  (다시 확인 중…)');
      const retry = await translateChunk(src, from, to, undefined, history, false, {
        verify: false,
        temperature: 0,
        careful: true,
      });
      const back2 = await translateChunk(retry.text, to, from, undefined, [], false, { verify: false, temperature: 0 });
      const check2 = similarity(src, back2.text);
      if (check2 > check) {
        out = retry.text;
        check = check2;
      }
      onPartial?.(out);
    }
  }

  return {
    text: out,
    ms: Date.now() - started,
    tokensPerSec: res.timings?.predicted_per_second,
    check,
  };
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
  return s.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/<think>[\s\S]*$/, '').trim();
}

const MAX_CHUNK = 400; // 글자 수 기준 한 번에 번역할 최대 길이

/** 긴 글을 문단 → 문장 단위로 잘라 MAX_CHUNK 이하 조각으로 만든다. 줄바꿈은 보존한다. */
export function splitForTranslation(text: string): { piece: string; sep: string }[] {
  const out: { piece: string; sep: string }[] = [];
  const paras = text.split(/(\n+)/);
  for (let i = 0; i < paras.length; i += 2) {
    const para = paras[i];
    const sep = paras[i + 1] ?? '';
    if (!para.trim()) {
      if (out.length) out[out.length - 1].sep += para + sep;
      continue;
    }
    if (para.length <= MAX_CHUNK) {
      out.push({ piece: para, sep });
      continue;
    }
    const sentences = para.match(/[^.!?。！？]+[.!?。！？]*\s*/g) ?? [para];
    let buf = '';
    for (const sen of sentences) {
      if (buf && (buf + sen).length > MAX_CHUNK) {
        out.push({ piece: buf.trim(), sep: ' ' });
        buf = '';
      }
      buf += sen;
    }
    if (buf.trim()) out.push({ piece: buf.trim(), sep });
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

  // 앞뒤에 붙은 이모지는 떼어 두었다가 번역 뒤에 그대로 다시 붙인다
  const { head, body, tail } = peelEmoji(text.trim());
  if (head || tail) {
    const r = await translate(body, from, to, (t) => onPartial?.(head + t + tail), history);
    return { ...r, text: head + r.text + tail };
  }

  const chunks = splitForTranslation(text.trim());
  if (chunks.length <= 1) return translateChunk(text, from, to, onPartial, history);

  const started = Date.now();
  let done = '';
  let ctxHistory: { source: string; target: string }[] = [];
  for (const { piece, sep } of chunks) {
    const r = await translateChunk(piece, from, to, (t) => onPartial?.(done + t), ctxHistory, true);
    done += r.text + (to === 'ja' && sep === ' ' ? '' : sep);
    // 바로 앞 두 조각을 문맥으로 넘겨 이어지는 글의 말투·지시어·이름을 맞춘다 (최신이 앞)
    ctxHistory = [{ source: piece, target: r.text }, ...ctxHistory].slice(0, 2);
    onPartial?.(done);
  }
  return { text: done.trim(), ms: Date.now() - started };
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
