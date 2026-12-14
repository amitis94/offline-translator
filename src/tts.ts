import * as Speech from 'expo-speech';
import { LANGS, type Lang } from './languages';

let voices: Speech.Voice[] = [];

async function loadVoices() {
  if (voices.length) return voices;
  // Android는 TTS 엔진 초기화 전에는 빈 목록을 돌려줄 수 있어 몇 번 다시 시도
  for (let i = 0; i < 5 && !voices.length; i++) {
    voices = await Speech.getAvailableVoicesAsync().catch(() => []);
    if (!voices.length) await new Promise((r) => setTimeout(r, 400));
  }
  return voices;
}

export function warmUpTts() {
  loadVoices();
}

const norm = (s: string) => s.replace('_', '-').toLowerCase();

/** 해당 언어 음성을 찾아 읽어 준다. 문제가 있으면 사용자에게 보여줄 메시지를 돌려준다. */
export async function speak(text: string, lang: Lang): Promise<string | null> {
  if (!text) return null;
  const list = await loadVoices();
  const target = norm(LANGS[lang].tts);
  const candidates = list.filter((v) => norm(v.language).startsWith(lang));
  const voice =
    candidates.find((v) => norm(v.language) === target && !/network/i.test(v.identifier)) ??
    candidates.find((v) => !/network/i.test(v.identifier)) ??
    candidates[0];

  Speech.stop();
  return new Promise((resolve) => {
    Speech.speak(text, {
      language: voice?.language ?? LANGS[lang].tts,
      voice: voice?.identifier,
      rate: 1.0,
      onDone: () => resolve(null),
      onStopped: () => resolve(null),
      onError: (e) => resolve(`음성 출력 오류: ${e?.message ?? e}`),
    });
    if (list.length && !candidates.length) {
      resolve(
        `기기에 ${LANGS[lang].label} 음성이 없습니다. 설정 > 일반 > 텍스트 음성 변환에서 해당 언어 음성 데이터를 설치해 주세요.`,
      );
    }
  });
}

export const stopSpeaking = () => Speech.stop();
