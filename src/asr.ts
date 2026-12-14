import { PermissionsAndroid, Platform } from 'react-native';
import { initWhisper, type WhisperContext } from 'whisper.rn/index';
// @ts-ignore - 타입 선언이 다른 모듈명으로 되어 있음
import LiveAudioStream from '@fugood/react-native-audio-pcm-stream';
import type { Lang } from './languages';

const SAMPLE_RATE = 16000;
let whisper: WhisperContext | null = null;
let chunks: Int16Array[] = [];
let recording = false;
let listenerReady = false;

export async function loadAsr(modelPath: string) {
  if (whisper) return whisper;
  whisper = await initWhisper({ filePath: modelPath, useGpu: Platform.OS === 'ios' });
  return whisper;
}

export async function ensureMicPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true; // iOS는 첫 녹음 시 시스템이 물어본다
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

async function setupStream() {
  // 네이티브 모듈은 녹음을 멈출 때 AudioRecord를 해제하므로 매번 다시 init 해야 한다
  await LiveAudioStream.init({
    sampleRate: SAMPLE_RATE,
    channels: 1,
    bitsPerSample: 16,
    audioSource: 6, // VOICE_RECOGNITION
    bufferSize: 4096,
    wavFile: '',
  });
  if (listenerReady) return;
  LiveAudioStream.on('data', (b64: string) => {
    if (!recording) return;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    chunks.push(new Int16Array(bytes.buffer, 0, bytes.length >> 1));
  });
  listenerReady = true;
}

export async function startRecording() {
  chunks = [];
  await setupStream();
  recording = true;
  LiveAudioStream.start();
}

/** 녹음을 멈추고 Whisper로 받아쓴다. */
export async function stopAndTranscribe(lang: Lang): Promise<{ text: string; ms: number; audioSec: number }> {
  recording = false;
  LiveAudioStream.stop();
  if (!whisper) throw new Error('음성 인식 모델이 아직 로드되지 않았습니다');

  const total = chunks.reduce((n, c) => n + c.length, 0);
  const pcm = new Float32Array(total);
  let o = 0;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++) pcm[o++] = c[i] / 32768;
  }
  chunks = [];
  const audioSec = total / SAMPLE_RATE;
  if (audioSec < 0.4) throw new Error('녹음된 소리가 없습니다. 버튼을 누르고 말한 뒤 다시 눌러 주세요.');

  const started = Date.now();
  const { promise } = whisper.transcribeData(pcm.buffer as ArrayBuffer, {
    language: lang,
    maxThreads: 4,
    beamSize: 1,
    bestOf: 1,
  });
  const { result } = await promise;
  return { text: cleanAsr(result), ms: Date.now() - started, audioSec };
}

function cleanAsr(s: string) {
  // Whisper가 무음에서 만들어내는 [음악], (박수) 같은 표기 제거
  return s.replace(/\[[^\]]*\]|\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
}
