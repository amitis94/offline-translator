export type Lang = 'ko' | 'ja' | 'en';

export const LANGS: Record<Lang, { label: string; english: string; native: string; tts: string }> = {
  ko: { label: '한국어', english: 'Korean', native: '한국어', tts: 'ko-KR' },
  ja: { label: '日本語', english: 'Japanese', native: '日本語', tts: 'ja-JP' },
  en: { label: 'English', english: 'English', native: 'English', tts: 'en-US' },
};

// 지금은 한국어·일본어만 화면에 보인다 (영어는 번역 품질을 다듬지 않아서 뺐다. 코드는 남겨 둠)
export const LANG_ORDER: Lang[] = ['ko', 'ja'];
