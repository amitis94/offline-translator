import { Paths } from 'expo-file-system';
import * as Legacy from 'expo-file-system/legacy';

// 대화 기록은 기기 안 앱 전용 폴더에만 저장한다 (다른 앱·서버로 나가지 않음)
const uri = () => `${Paths.document.uri.replace(/\/?$/, '/')}history.json`;

export async function loadHistory<T>(): Promise<T[]> {
  try {
    const v = JSON.parse(await Legacy.readAsStringAsync(uri()));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export async function saveHistory<T>(items: T[]): Promise<void> {
  await Legacy.writeAsStringAsync(uri(), JSON.stringify(items)).catch(() => {});
}

export async function clearHistory(): Promise<void> {
  await Legacy.deleteAsync(uri(), { idempotent: true }).catch(() => {});
}
