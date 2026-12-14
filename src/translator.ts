import { Platform } from 'react-native';
import { initLlama, type LlamaContext } from 'llama.rn';
import { LANGS, type Lang } from './languages';

let ctx: LlamaContext | null = null;
let loadedPath = '';

export async function loadTranslator(modelPath: string) {
  if (ctx && loadedPath === modelPath) return ctx;
  if (ctx) await ctx.release();
  ctx = await initLlama({
    model: modelPath,
    n_ctx: 1024, // 번역은 짧은 문장 위주라 작은 컨텍스트로 메모리를 아낀다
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
}

export async function translate(
  text: string,
  from: Lang,
  to: Lang,
  onPartial?: (soFar: string) => void,
  history: { source: string; target: string }[] = [],
): Promise<TranslateResult> {
  if (!ctx) throw new Error('번역 모델이 아직 로드되지 않았습니다');
  const src = text.trim();
  if (!src) return { text: '', ms: 0 };
  if (from === to) return { text: src, ms: 0 };

  // 직전 대화 몇 턴을 참고용으로 넣어 말투·지시어·생략된 주어를 자연스럽게 맞춘다
  const recent = history.slice(0, 3).reverse();
  const context = recent.length
    ? '\n\nRecent conversation (for context only, do not translate it again):\n' +
      recent.map((h) => `- ${h.source} => ${h.target}`).join('\n')
    : '';

  const started = Date.now();
  let acc = '';
  const res = await ctx.completion(
    {
      messages: [
        {
          role: 'system',
          content:
            `You are a professional ${LANGS[from].english}-to-${LANGS[to].english} translator. ` +
            `Translate the user's message into natural ${LANGS[to].english}. ` +
            'This is a spoken, face-to-face conversation between friends: keep the tone natural and conversational. ' +
            'Output only the translation. Do not explain, do not add notes, do not answer questions in the text.' +
            context,
        },
        { role: 'user', content: src },
      ],
      enable_thinking: false, // Qwen3 사고 모드 끄기 (지연 감소)
      n_predict: Math.min(512, 32 + src.length * 3),
      temperature: 0.2,
      top_k: 20,
      top_p: 0.8,
      penalty_repeat: 1.05,
      stop: ['<|im_end|>', '<end_of_turn>', '<turn|>', '<|endoftext|>', '</s>'],
    },
    (data) => {
      acc += data.token;
      onPartial?.(clean(acc));
    },
  );
  return {
    text: clean(res.text || acc),
    ms: Date.now() - started,
    tokensPerSec: res.timings?.predicted_per_second,
  };
}

function clean(s: string) {
  return s.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/<think>[\s\S]*$/, '').trim();
}
