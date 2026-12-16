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
    label: 'Qwen3 1.7B (Q8_0, 가벼움)',
    license: 'Apache-2.0',
    sizeMB: 1830,
    url: 'https://huggingface.co/bartowski/Qwen_Qwen3-1.7B-GGUF/resolve/main/Qwen_Qwen3-1.7B-Q8_0.gguf?download=true',
    fileName: 'Qwen3-1.7B-Q8_0.gguf',
  },
  {
    id: 'qwen3-1.7b-q4',
    kind: 'mt',
    label: 'Qwen3 1.7B (Q4_K_M, 아주 가벼움)',
    license: 'Apache-2.0',
    sizeMB: 1280,
    url: 'https://huggingface.co/bartowski/Qwen_Qwen3-1.7B-GGUF/resolve/main/Qwen_Qwen3-1.7B-Q4_K_M.gguf?download=true',
    fileName: 'Qwen3-1.7B-Q4_K_M.gguf',
  },
  {
    id: 'gemma4-e2b-ko-lora-q4',
    kind: 'mt',
    label: 'Gemma 4 E2B 한일 특화 (기본 · 권장)',
    license: 'Apache-2.0',
    sizeMB: 3200,
    url: 'https://huggingface.co/takemehome/gemma4-e2b-ko-ja-lora-GGUF/resolve/main/gemma4-e2b-ko-lora-Q4_K_M.gguf?download=true',
    fileName: 'gemma4-e2b-ko-lora-Q4_K_M.gguf',
  },
  {
    id: 'gemma4-e2b-q4',
    kind: 'mt',
    label: 'Gemma 4 E2B (원본 · 편지 문단 번역)',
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

// 처음 설치한 사용자가 받는 기본 세팅. 새 모델(예: LoRA로 다듬은 GGUF)로 바꿀 때는
// 위 MODELS 목록에 항목을 하나 추가하고 아래 DEFAULT_MT 값만 바꾸면 된다.
export const DEFAULT_ASR = 'device-asr';
export const DEFAULT_MT = 'gemma4-e2b-ko-lora-q4';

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

// 마지막으로 고른 모델을 기억해 다음 실행 때 그대로 쓴다
const settingsUri = () => `${Paths.document.uri.replace(/\/?$/, '/')}settings.json`;

export type Settings = {
  asrId?: string;
  mtId?: string;
  langA?: string;
  langB?: string;
  autoSpeak?: boolean;
  useContext?: boolean;
  devInfo?: boolean;
  furigana?: boolean;
  keepHistory?: boolean;
};

export async function loadSettings(): Promise<Settings> {
  try {
    return JSON.parse(await Legacy.readAsStringAsync(settingsUri()));
  } catch {
    return {};
  }
}

/** 바뀐 항목만 넘기면 기존 설정과 합쳐 저장한다 */
export async function saveSettings(patch: Settings) {
  const cur = await loadSettings();
  await Legacy.writeAsStringAsync(settingsUri(), JSON.stringify({ ...cur, ...patch })).catch(() => {});
}

/** 받아 둔 모델 파일 크기(MB). 없으면 0 */
export async function fileSizeMB(m: ModelSpec): Promise<number> {
  if (!m.url) return 0;
  const info = await Legacy.getInfoAsync(modelUri(m));
  return info.exists && !info.isDirectory ? Math.round((info.size ?? 0) / 1_000_000) : 0;
}

/** 모델 파일과 받다 만 임시 파일을 지운다 */
export async function deleteModel(m: ModelSpec): Promise<void> {
  if (!m.url) return;
  await Legacy.deleteAsync(modelUri(m), { idempotent: true });
  await Legacy.deleteAsync(modelUri(m) + '.part', { idempotent: true });
}

/** 지금 목록에 없는 옛 모델 파일·받다 만 임시 파일 (이전 버전에서 받은 것) */
export async function strayFiles(): Promise<{ name: string; mb: number }[]> {
  const dir = modelDir();
  const d = await Legacy.getInfoAsync(dir);
  if (!d.exists) return [];
  const known = new Set(MODELS.map((m) => m.fileName));
  const out: { name: string; mb: number }[] = [];
  for (const name of await Legacy.readDirectoryAsync(dir)) {
    if (known.has(name)) continue;
    const info = await Legacy.getInfoAsync(dir + name);
    // 폴더(후리가나 사전 kuromoji/ 등)는 건드리지 않는다. 옛 모델 파일만 대상
    if (!info.exists || info.isDirectory) continue;
    out.push({ name, mb: info.exists && !info.isDirectory ? Math.round((info.size ?? 0) / 1_000_000) : 0 });
  }
  return out;
}

export async function deleteStrayFiles(): Promise<void> {
  for (const f of await strayFiles()) await Legacy.deleteAsync(modelDir() + f.name, { idempotent: true });
}
