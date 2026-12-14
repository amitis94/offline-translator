import { Paths } from 'expo-file-system';
import * as Legacy from 'expo-file-system/legacy';

export type ModelKind = 'asr' | 'mt';

export interface ModelSpec {
  id: string;
  kind: ModelKind;
  label: string;
  license: string;
  sizeMB: number;
  url: string;
  fileName: string;
}

// 모든 모델은 첫 실행 시 한 번만 내려받고, 이후에는 완전히 오프라인으로 동작한다.
export const MODELS: ModelSpec[] = [
  {
    id: 'whisper-base-q5',
    kind: 'asr',
    label: 'Whisper base (다국어, q5_1)',
    license: 'MIT',
    sizeMB: 57,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin',
    fileName: 'ggml-base-q5_1.bin',
  },
  {
    id: 'qwen3-1.7b-q4',
    kind: 'mt',
    label: 'Qwen3 1.7B (Q4_K_M)',
    license: 'Apache-2.0',
    sizeMB: 1280,
    url: 'https://huggingface.co/bartowski/Qwen_Qwen3-1.7B-GGUF/resolve/main/Qwen_Qwen3-1.7B-Q4_K_M.gguf?download=true',
    fileName: 'Qwen3-1.7B-Q4_K_M.gguf',
  },
  {
    id: 'gemma3-1b-q4',
    kind: 'mt',
    label: 'Gemma 3 1B (Q4_K_M, 저사양용)',
    license: 'Gemma Terms of Use',
    sizeMB: 806,
    url: 'https://huggingface.co/bartowski/google_gemma-3-1b-it-GGUF/resolve/main/google_gemma-3-1b-it-Q4_K_M.gguf?download=true',
    fileName: 'gemma-3-1b-it-Q4_K_M.gguf',
  },
];

export const DEFAULT_ASR = 'whisper-base-q5';
export const DEFAULT_MT = 'qwen3-1.7b-q4';

const modelDir = () => `${Paths.document.uri.replace(/\/?$/, '/')}models/`;

export const modelUri = (m: ModelSpec) => modelDir() + m.fileName;

export async function isDownloaded(m: ModelSpec): Promise<boolean> {
  const info = await Legacy.getInfoAsync(modelUri(m));
  // 중간에 끊긴 파일을 걸러내기 위해 예상 크기의 90% 이상인지 확인
  return info.exists && !info.isDirectory && (info.size ?? 0) > m.sizeMB * 1000 * 1000 * 0.85;
}

export async function downloadModel(
  m: ModelSpec,
  onProgress: (ratio: number) => void,
): Promise<string> {
  await Legacy.makeDirectoryAsync(modelDir(), { intermediates: true }).catch(() => {});
  const tmp = modelUri(m) + '.part';
  const task = Legacy.createDownloadResumable(m.url, tmp, {}, (p) => {
    if (p.totalBytesExpectedToWrite > 0) {
      onProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite);
    }
  });
  let res;
  try {
    res = await task.downloadAsync();
  } catch (e: any) {
    await Legacy.deleteAsync(tmp, { idempotent: true }).catch(() => {});
    throw new Error(`${m.label} 다운로드 오류: ${e?.message ?? e}`);
  }
  if (!res || res.status >= 400) {
    await Legacy.deleteAsync(tmp, { idempotent: true }).catch(() => {});
    throw new Error(`${m.label} 다운로드 실패 (HTTP ${res?.status}) ${m.url}`);
  }
  await Legacy.deleteAsync(modelUri(m), { idempotent: true });
  await Legacy.moveAsync({ from: tmp, to: modelUri(m) });
  return modelUri(m);
}

export async function deleteModel(m: ModelSpec) {
  await Legacy.deleteAsync(modelUri(m), { idempotent: true });
}
