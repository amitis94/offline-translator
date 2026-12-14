export type Lang = 'ko' | 'ja' | 'en';

export const LANGS: Record<Lang, { label: string; english: string; native: string; tts: string }> = {
  ko: { label: '한국어', english: 'Korean', native: '한국어', tts: 'ko-KR' },
  ja: { label: '日本語', english: 'Japanese', native: '日本語', tts: 'ja-JP' },
  en: { label: 'English', english: 'English', native: 'English', tts: 'en-US' },
};

export const LANG_ORDER: Lang[] = ['ko', 'ja', 'en'];
