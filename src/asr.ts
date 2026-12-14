import { PermissionsAndroid, Platform } from 'react-native';
import { Paths } from 'expo-file-system';
import { initWhisper, type WhisperContext } from 'whisper.rn/index';
import PcmRecorder from '../modules/pcm-recorder';
import { ExpoSpeechRecognitionModule as SR } from 'expo-speech-recognition';
import { LANGS } from './languages';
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

// 'device' = 기기 내장 온디바이스 음성 인식(빠름, 말하는 동안 글자가 바로 나옴), 'whisper' = Whisper 모델
export type AsrEngine = 'device' | 'whisper';
let engine: AsrEngine = 'whisper';
export const setAsrEngine = (e: AsrEngine) => {
  engine = e;
};

let finalText = '';
let interimText = '';
let deviceError = '';
let ended: (() => void) | null = null;
let listenersReady = false;
let onLive: ((text: string) => void) | null = null;

function setupDeviceListeners() {
  if (listenersReady) return;
  SR.addListener('result', (e: any) => {
    const t = e.results?.[0]?.transcript ?? '';
    if (e.isFinal) {
      finalText = (finalText + ' ' + t).trim();
      interimText = '';
    } else {
      interimText = t;
    }
    onLive?.((finalText + ' ' + interimText).trim());
  });
  SR.addListener('error', (e: any) => {
    // 멈출 때 Android가 보내는 client/aborted 오류는 이미 받은 글자가 있으면 무시한다
    const benign = ['client', 'aborted', 'no-speech', 'speech-timeout'];
    if (benign.includes(e.error)) {
      if (!(finalText || interimText) && e.error !== 'aborted') deviceError = '말소리를 알아듣지 못했습니다. 다시 말해 주세요.';
      ended?.();
      return;
    }
    deviceError = e.error === 'language-not-supported' || e.error === 'not-allowed' || e.error === 'service-not-allowed'
      ? `기기에 이 언어의 오프라인 음성 인식 데이터가 없습니다 (${e.error}). 모델 화면에서 '오프라인 음성 데이터 받기'를 눌러 주세요.`
      : e.error === 'no-speech'
        ? ''
        : `음성 인식 오류: ${e.error} ${e.message ?? ''}`;
    ended?.();
  });
  SR.addListener('end', () => ended?.());
  listenersReady = true;
}

/** 온디바이스 인식용 언어 데이터 내려받기 (Android 13+) */
export async function downloadDeviceLanguage(lang: Lang) {
  return SR.androidTriggerOfflineModelDownload({ locale: LANGS[lang].tts });
}

export function deviceAsrAvailable() {
  try {
    return SR.supportsOnDeviceRecognition();
  } catch {
    return false;
  }
}

export async function ensureMicPermission(): Promise<boolean> {
  if (engine === 'device') {
    const r = await SR.requestPermissionsAsync();
    return r.granted;
  }
  if (Platform.OS === 'android') {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    return r === PermissionsAndroid.RESULTS.GRANTED;
  }
  return PcmRecorder.requestPermission();
}

export async function startRecording(lang: Lang, live?: (text: string) => void) {
  if (engine === 'device') {
    setupDeviceListeners();
    finalText = '';
    interimText = '';
    deviceError = '';
    onLive = live ?? null;
    SR.start({
      lang: LANGS[lang].tts,
      interimResults: true,
      continuous: true,
      requiresOnDeviceRecognition: true,
      addsPunctuation: true,
    });
    return;
  }
  await PcmRecorder.start(SAMPLE_RATE);
}

async function stopDevice(): Promise<{ text: string; ms: number; audioSec: number; peak: number }> {
  const started = Date.now();
  await new Promise<void>((resolve) => {
    ended = resolve;
    SR.stop();
    // 이미 받아쓴 글자가 있으면 최종 결과를 오래 기다리지 않는다
    setTimeout(resolve, finalText || interimText ? 350 : 1500);
  });
  ended = null;
  onLive = null;
  if (deviceError) throw new Error(deviceError);
  const text = (finalText + ' ' + interimText).trim();
  return { text, ms: Date.now() - started, audioSec: 0, peak: 1 };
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
  if (engine === 'device') return stopDevice();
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
