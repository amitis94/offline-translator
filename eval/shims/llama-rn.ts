/**
 * 평가용 llama.rn 대체.
 * @fugood/llama.node 1.8.0 은 llama.rn 0.13.0 과 같은 네이티브 코드(rn-llama, 같은 llama.cpp b13151)를
 * Node에서 돌리는 패키지라서, 앱과 같은 채팅 템플릿 처리·샘플러·문법 제한을 그대로 탄다.
 * 앱의 src/translator.ts 는 손대지 않고 이 파일만 'llama.rn' 대신 끼워 넣는다.
 */
import { loadModel } from '@fugood/llama.node';

export const stats = { calls: 0, predicted: 0, promptTokens: 0 };

const SEED = process.env.EVAL_SEED ? Number(process.env.EVAL_SEED) : 42; // 앱은 -1(무작위). 평가는 재현을 위해 고정
const THREADS = process.env.EVAL_THREADS ? Number(process.env.EVAL_THREADS) : undefined;

export async function initLlama(params: any) {
  const ctx = await loadModel({
    ...params,
    // 실행 기기 코어 수만 맞춘다. 나머지(n_ctx, n_batch, use_mlock)는 앱 값 그대로
    n_threads: THREADS ?? params.n_threads,
    n_gpu_layers: 0,
  });
  return {
    async completion(p: any, cb?: (d: { token: string }) => void) {
      stats.calls++;
      const res: any = await ctx.completion({ ...p, seed: SEED }, (d: any) => cb?.({ token: d.token }));
      stats.predicted += res?.timings?.predicted_n ?? 0;
      stats.promptTokens += res?.timings?.prompt_n ?? 0;
      return res;
    },
    async release() {
      await ctx.release();
    },
  };
}

export type LlamaContext = Awaited<ReturnType<typeof initLlama>>;
