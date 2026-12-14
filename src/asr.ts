import { PermissionsAndroid, Platform } from 'react-native';
import { Paths } from 'expo-file-system';
import { initWhisper, type WhisperContext } from 'whisper.rn/index';
import PcmRecorder from '../modules/pcm-recorder';
import type { Lang } from './languages';

const SAMPLE_RATE = 16000;
let whisper: WhisperContext | null = null;
let loadedPath = '';

export async function loadAsr(modelPath: string) {
  if (whisper && loadedPath === modelPath) return whisper;
  if (whisper) await whisper.release();
  whisper = null;
  whisper = await initWhisper({ filePath: modelPath, useGpu: Platform.OS === 'ios' });
  loadedPath = modelPath;
  return whisper;
}

export async function ensureMicPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    return r === PermissionsAndroid.RESULTS.GRANTED;
  }
  return PcmRecorder.requestPermission();
}

export async function startRecording() {
  await PcmRecorder.start(SAMPLE_RATE);
}

const LANG_PROMPT: Record<Lang, string> = {
  ko: '안녕하세요. 오늘 만나서 반가워요.',
  ja: 'こんにちは。今日は会えて嬉しいです。',
  en: 'Hello. Nice to meet you today.',
};

/** 녹음을 멈추고 Whisper로 받아쓴다. */
export async function stopAndTranscribe(
  lang: Lang,
): Promise<{ text: string; ms: number; audioSec: number; peak: number }> {
  const wavPath = `${Paths.cache.uri.replace(/\/?$/, '/')}last-recording.wav`;
  const rec = await PcmRecorder.stop(wavPath);
  if (!whisper) throw new Error('음성 인식 모델이 아직 로드되지 않았습니다');
  if (rec.seconds < 0.4) throw new Error('녹음이 너무 짧습니다. 버튼을 누르고 말한 뒤 다시 눌러 주세요.');
  if (Platform.OS === 'android' && rec.peak < 0.01) {
    throw new Error(`마이크 소리가 들어오지 않았습니다 (${rec.seconds.toFixed(1)}초 녹음, 음량 0). 마이크를 막고 있지 않은지 확인해 주세요.`);
  }

  const started = Date.now();
  const { promise } = whisper.transcribe(rec.path, {
    language: lang,
    maxThreads: 4,
    beamSize: 1,
    bestOf: 1,
    prompt: LANG_PROMPT[lang], // 해당 언어 문장부호·표기를 쓰도록 유도
  });
  const { result } = await promise;
  return { text: cleanAsr(result), ms: Date.now() - started, audioSec: rec.seconds, peak: rec.peak };
}

function cleanAsr(s: string) {
  // Whisper가 무음에서 만들어내는 [음악], (박수) 같은 표기 제거
  return s.replace(/\[[^\]]*\]|\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
}
