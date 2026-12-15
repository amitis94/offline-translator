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
    id: 'device-asr',
    kind: 'asr',
    label: '기기 내장 음성 인식 (빠름, 말하는 동안 글자 표시)',
    license: '기기 제공 (Google/Samsung 온디바이스)',
    sizeMB: 0,
    url: '',
    fileName: '',
  },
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
    id: 'whisper-small-q5',
    kind: 'asr',
    label: 'Whisper small (다국어, q5_1)',
    license: 'MIT',
    sizeMB: 190,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin',
    fileName: 'ggml-small-q5_1.bin',
  },
  {
    id: 'whisper-turbo-q5',
    kind: 'asr',
    label: 'Whisper large-v3-turbo (q5_0, 고정확도)',
    license: 'MIT',
    sizeMB: 574,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',
    fileName: 'ggml-large-v3-turbo-q5_0.bin',
  },
  {
    // 같은 모델의 8비트 버전. 실험에서 Q4보다 번역 점수가 꾸준히 높았다 (편지 34→37, 여행 문장 일→한 23→26.5)
    id: 'qwen3-1.7b-q8',
    kind: 'mt',
    label: 'Qwen3 1.7B (Q8_0, 권장)',
    license: 'Apache-2.0',
    sizeMB: 1830,
    url: 'https://huggingface.co/bartowski/Qwen_Qwen3-1.7B-GGUF/resolve/main/Qwen_Qwen3-1.7B-Q8_0.gguf?download=true',
    fileName: 'Qwen3-1.7B-Q8_0.gguf',
  },
  {
    id: 'qwen3-1.7b-q4',
    kind: 'mt',
    label: 'Qwen3 1.7B (Q4_K_M, 가벼움)',
    license: 'Apache-2.0',
    sizeMB: 1280,
    url: 'https://huggingface.co/bartowski/Qwen_Qwen3-1.7B-GGUF/resolve/main/Qwen_Qwen3-1.7B-Q4_K_M.gguf?download=true',
    fileName: 'Qwen3-1.7B-Q4_K_M.gguf',
  },
  {
    id: 'gemma4-e2b-q4',
    kind: 'mt',
    label: 'Gemma 4 E2B (Q4_K_M, 테스트 중·고품질)',
    license: 'Apache-2.0',
    sizeMB: 3200,
    url: 'https://huggingface.co/bartowski/google_gemma-4-E2B-it-GGUF/resolve/main/google_gemma-4-E2B-it-Q4_K_M.gguf?download=true',
    fileName: 'google_gemma-4-E2B-it-Q4_K_M.gguf',
  },
  {
    id: 'qwen3-4b-q4',
    kind: 'mt',
    label: 'Qwen3 4B (Q4_K_M, 고품질·고사양)',
    license: 'Apache-2.0',
    sizeMB: 2500,
    url: 'https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf?download=true',
    fileName: 'Qwen3-4B-Q4_K_M.gguf',
  },
];

export const DEFAULT_ASR = 'whisper-base-q5';
export const DEFAULT_MT = 'gemma4-e2b-q4';

const modelDir = () => `${Paths.document.uri.replace(/\/?$/, '/')}models/`;

export const modelUri = (m: ModelSpec) => modelDir() + m.fileName;

export async function isDownloaded(m: ModelSpec): Promise<boolean> {
  if (!m.url) return true; // 기기 내장 기능은 받을 파일이 없다
  const info = await Legacy.getInfoAsync(modelUri(m));
  // 다운로드는 .part 파일로 받은 뒤 완료 시에만 옮기므로, 최종 파일이 있으면 완전한 파일이다
  return info.exists && !info.isDirectory && (info.size ?? 0) > 1_000_000;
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

// 마지막으로 고른 모델을 기억해 다음 실행 때 그대로 쓴다
const settingsUri = () => `${Paths.document.uri.replace(/\/?$/, '/')}settings.json`;

export async function loadSettings(): Promise<{ asrId?: string; mtId?: string }> {
  try {
    return JSON.parse(await Legacy.readAsStringAsync(settingsUri()));
  } catch {
    return {};
  }
}

export async function saveSettings(s: { asrId: string; mtId: string }) {
  await Legacy.writeAsStringAsync(settingsUri(), JSON.stringify(s)).catch(() => {});
}
