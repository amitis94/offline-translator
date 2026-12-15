import { requireNativeModule } from 'expo-modules-core';

export type StopResult = { path: string; seconds: number; peak: number };

const Native = requireNativeModule<{
  requestPermission(): Promise<boolean>;
  start(sampleRate: number): Promise<void>;
  stop(path: string): Promise<StopResult>;
  memoryMB(): number;
}>('PcmRecorder');

export default Native;
