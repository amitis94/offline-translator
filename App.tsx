import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Linking,
  BackHandler,
  ScrollView,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { speak, stopSpeaking, warmUpTts } from './src/tts';
import { DICT_SIZE_MB, downloadDict, isDictReady, preloadFurigana } from './src/furigana';
import { RubyText } from './src/RubyText';
import { DEFAULT_ASR, DEFAULT_MT, MODELS, deleteModel, deleteStrayFiles, downloadModel, fileSizeMB, isDownloaded, strayFiles, loadSettings, modelUri, saveSettings, type ModelSpec } from './src/models';
import { LANGS, LANG_ORDER, type Lang } from './src/languages';
import { loadTranslator, translate, unloadTranslator } from './src/translator';
import PcmRecorder from './modules/pcm-recorder';
import { clearHistory, loadHistory, saveHistory } from './src/history';

const memoryMB = () => {
  try {
    return PcmRecorder.memoryMB();
  } catch {
    return undefined;
  }
};
import { deviceAsrAvailable, downloadDeviceLanguage, ensureMicPermission, loadAsr, setAsrEngine, startRecording, stopAndTranscribe } from './src/asr';

type Entry = {
  id: string;
  from: Lang;
  to: Lang;
  source: string;
  target: string;
  asrMs?: number;
  mtMs?: number;
  tps?: number;
  memMB?: number;
  check?: number;
  revised?: boolean;
  checking?: boolean;
  pending?: boolean;
};

const MAX_ENTRIES = 200;

/** 폰에 설정된 언어 → 앱 언어 (ko / ja / 그 밖은 en) */
function deviceLang(): Lang {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
    if (loc.startsWith('ko')) return 'ko';
    if (loc.startsWith('ja')) return 'ja';
  } catch {}
  return 'ko';
}

type Phase = 'checking' | 'welcome' | 'setup' | 'loading' | 'ready';

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const [loadedMtId, setLoadedMtId] = useState<string | null>(null);
  const [autoStart, setAutoStart] = useState(false);
  const [phase, setPhase] = useState<Phase>('checking');
  const [mtId, setMtId] = useState(DEFAULT_MT);
  const [asrId, setAsrId] = useState(DEFAULT_ASR);
  const [loadedAsrId, setLoadedAsrId] = useState<string | null>(null);
  const [have, setHave] = useState<Record<string, boolean>>({});
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [error, setError] = useState('');

  const [langA, setLangA] = useState<Lang>('ko');
  const [langB, setLangB] = useState<Lang>('ja');
  const [input, setInput] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [recFor, setRecFor] = useState<Lang | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [useContext, setUseContext] = useState(true);
  const [devInfo, setDevInfo] = useState(false);
  const [keepHistory, setKeepHistory] = useState(true);
  const historyLoaded = useRef(false);
  const [status, setStatus] = useState('');
  const [liveText, setLiveText] = useState('');
  const [furigana, setFurigana] = useState(true);
  const [dictReady, setDictReady] = useState(false);
  const [dictProgress, setDictProgress] = useState<number | null>(null);
  const busyRef = useRef(false);
  const entriesRef = useRef<Entry[]>([]);
  entriesRef.current = entries;

  const asrModel = MODELS.find((m) => m.id === asrId) ?? MODELS.find((m) => m.id === DEFAULT_ASR)!;
  const mtModel = MODELS.find((m) => m.id === mtId)!;
  const needed = [asrModel, mtModel].filter((m) => m.url);

  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [stray, setStray] = useState<{ name: string; mb: number }[]>([]);
  const refresh = useCallback(async () => {
    const h: Record<string, boolean> = {};
    const sz: Record<string, number> = {};
    for (const m of MODELS) {
      h[m.id] = await isDownloaded(m);
      sz[m.id] = await fileSizeMB(m);
    }
    setHave(h);
    setSizes(sz);
    setStray(await strayFiles().catch(() => []));
    return h;
  }, []);

  const [loadStep, setLoadStep] = useState('');
  const loadModels = useCallback(async () => {
    setPhase('loading');
    setError('');
    try {
      if (asrModel.url) {
        setLoadStep(`음성 인식 준비 중 · ${asrModel.label}`);
        setAsrEngine('whisper');
        await loadAsr(modelUri(asrModel));
      } else {
        setAsrEngine('device');
      }
      setLoadedAsrId(asrModel.id);
      setLoadStep(`번역 모델 불러오는 중 · ${mtModel.label}`);
      await loadTranslator(modelUri(mtModel));
      setLoadedMtId(mtModel.id);
      saveSettings({ asrId: asrModel.id, mtId: mtModel.id });
      setPhase('ready');
    } catch (e: any) {
      setError(String(e?.message ?? e));
      setPhase('setup');
    }
  }, [asrModel, mtModel]);

  useEffect(() => {
    if (autoStart) {
      setAutoStart(false);
      loadModels();
    }
  }, [autoStart, loadModels]);

  useEffect(() => {
    warmUpTts();
    isDictReady().then(setDictReady);
    preloadFurigana(setError);
  }, []);

  const getDict = async () => {
    setError('');
    setDictProgress(0);
    try {
      await downloadDict(setDictProgress);
      setDictReady(true);
      preloadFurigana(setError);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setDictProgress(null);
    }
  };

  // Android 뒤로 가기: 번역 화면 → 모델 화면, 모델 화면(이미 로드됨) → 번역 화면
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phase === 'ready') {
        setPhase('setup');
        return true;
      }
      if (phase === 'setup' && loadedMtId) {
        setMtId(loadedMtId);
        if (loadedAsrId) setAsrId(loadedAsrId);
        setPhase('ready');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [phase, loadedMtId]);

  useEffect(() => {
    (async () => {
      const saved = await loadSettings();
      // 처음 실행: 폰 언어로 기본 언어 쌍을 정한다 (한국어 폰 → 한↔일, 일본어 폰 → 일↔한, 그 밖 → 영↔일)
      const isLang = (x?: string): x is Lang => !!x && (LANG_ORDER as string[]).includes(x);
      if (isLang(saved.langA) && isLang(saved.langB)) {
        setLangA(saved.langA);
        setLangB(saved.langB);
      } else {
        const dev = deviceLang();
        setLangA(dev);
        setLangB(dev === 'ja' ? 'ko' : 'ja');
      }
      if (saved.autoSpeak !== undefined) setAutoSpeak(saved.autoSpeak);
      if (saved.useContext !== undefined) setUseContext(saved.useContext);
      if (saved.devInfo !== undefined) setDevInfo(saved.devInfo);
      if (saved.furigana !== undefined) setFurigana(saved.furigana);
      const keep = saved.keepHistory ?? true;
      setKeepHistory(keep);
      // 지난번 대화를 이어서 보여 준다 (번역 중이던 항목은 빼고)
      if (keep) {
        const old = await loadHistory<Entry>();
        setEntries(old.filter((e) => !e.pending && e.target).slice(0, MAX_ENTRIES));
      }
      historyLoaded.current = true;
      let a = MODELS.find((m) => m.id === saved.asrId) ? saved.asrId! : DEFAULT_ASR;
      // 처음 실행인데 폰 내장 음성 인식이 없는 폰이면 Whisper(기기 안에서 동작)로 대신한다
      if (!saved.asrId && a === 'device-asr' && !deviceAsrAvailable()) a = 'whisper-small-q5';
      const t = MODELS.find((m) => m.id === saved.mtId) ? saved.mtId! : DEFAULT_MT;
      setAsrId(a);
      setMtId(t);
      const h = await refresh();
      if (h[a] && h[t]) setAutoStart(true);
      // 처음 설치한 사용자: 기본 세팅을 버튼 하나로 받는 첫 화면
      else setPhase(saved.mtId ? 'setup' : 'welcome');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const download = async (m: ModelSpec) => {
    setError('');
    try {
      await downloadModel(m, (r) => setProgress((p) => ({ ...p, [m.id]: r })));
      await refresh();
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setProgress((p) => {
        const { [m.id]: _, ...rest } = p;
        return rest;
      });
    }
  };

  // 첫 실행: 기본 세팅(번역 모델 + 음성 인식 + 후리가나 사전)을 차례로 받고 바로 불러온다
  const [quick, setQuick] = useState<{ step: string; ratio: number } | null>(null);
  const quickStart = async () => {
    setError('');
    const todo = needed.filter((m) => !have[m.id]);
    const total = todo.reduce((a, m) => a + m.sizeMB, 0) + (dictReady ? 0 : DICT_SIZE_MB) || 1;
    let done = 0;
    try {
      for (const m of todo) {
        setQuick({ step: `${m.label} 받는 중`, ratio: done / total });
        await downloadModel(m, (r) => setQuick({ step: `${m.label} 받는 중`, ratio: (done + r * m.sizeMB) / total }));
        done += m.sizeMB;
      }
      if (!dictReady) {
        setQuick({ step: '후리가나 사전 받는 중', ratio: done / total });
        await downloadDict((r) => setQuick({ step: '후리가나 사전 받는 중', ratio: (done + r * DICT_SIZE_MB) / total }));
        setDictReady(true);
        preloadFurigana(setError);
      }
      // 폰 내장 음성 인식: 인터넷 없이 쓰려면 두 언어의 음성 데이터가 폰에 있어야 한다 (안드로이드 시스템이 받는다)
      if (!asrModel.url && Platform.OS === 'android') {
        for (const l of [langA, langB]) {
          setQuick({ step: `${LANGS[l].label} 음성 데이터 준비 중`, ratio: 1 });
          await downloadDeviceLanguage(l).catch(() => null);
        }
      }
      await refresh();
      setQuick(null);
      loadModels();
    } catch (e: any) {
      setQuick(null);
      setError(`받기가 멈췄어요: ${e?.message ?? e}. 와이파이를 확인하고 다시 눌러 주세요. 받은 부분은 처음부터 다시 받습니다.`);
      refresh();
    }
  };

  // 대화 기록 저장: 번역이 끝난 항목만 조금 모아서(1초 뒤) 파일에 쓴다
  useEffect(() => {
    if (!historyLoaded.current || !keepHistory) return;
    if (entries.some((e) => e.pending || e.checking)) return;
    const t = setTimeout(() => saveHistory(entries.slice(0, MAX_ENTRIES)), 1000);
    return () => clearTimeout(t);
  }, [entries, keepHistory]);

  // 번역 화면으로 들어오면 설정 화면의 알림(모델 삭제 등)은 지우고, 후리가나 사전 상태를 다시 확인한다
  useEffect(() => {
    if (phase !== 'ready') return;
    setError('');
    isDictReady().then(setDictReady);
  }, [phase]);

  const confirmClear = () =>
    Alert.alert('대화 지우기', '화면의 대화와 저장된 기록을 모두 지울까요?', [
      { text: '취소', style: 'cancel' },
      {
        text: '지우기',
        style: 'destructive',
        onPress: () => {
          setEntries([]);
          clearHistory();
        },
      },
    ]);

  // 언어 쌍을 바꾸면 기억해 두었다가 다음 실행 때 그대로 쓴다
  useEffect(() => {
    if (phase === 'ready') saveSettings({ langA, langB });
  }, [langA, langB, phase]);

  // 화면 전환 애니메이션 (로딩 → 번역 화면이 부드럽게 이어지게)
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [phase, fade]);
  const fadeStyle = {
    opacity: fade,
    transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
  };

  const runTranslation = async (source: string, from: Lang, to: Lang, asrMs?: number) => {
    const id = `${Date.now()}`;
    // 앞 대화 문맥: 켜져 있으면 직전 대화 몇 개를 함께 넘겨 생략된 주어·지시어를 맞춘다 (번역기 안에서 최근 3개, 각 200자만 쓴다)
    const history = useContext
      ? entriesRef.current
          // 같은 대화에서 30분 안의 최근 3개만 (어제 대화가 오늘 번역에 끼어들지 않게)
          .filter((e) => !e.pending && e.target && !e.target.startsWith('⚠️') && Date.now() - Number(e.id) < 30 * 60 * 1000)
          .slice(0, 3)
          .map((e) => ({ source: e.source, target: e.target }))
      : [];
    // 채팅 기록은 최근 MAX_ENTRIES개만 남긴다 (아주 오래 켜 두어도 메모리가 늘지 않게)
    setEntries((es) => [{ id, from, to, source, target: '', asrMs, pending: true }, ...es].slice(0, MAX_ENTRIES));
    const update = (patch: Partial<Entry>) =>
      setEntries((es) => es.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    try {
      const r = await translate(source, from, to, (t) => update({ target: t }), history);
      update({ target: r.text, mtMs: r.ms, tps: r.tokensPerSec, memMB: memoryMB(), check: r.check, pending: false, checking: !!r.refine });
      if (autoSpeak && r.text) speak(r.text, to).then((msg) => msg && setError(msg));
      // 첫 번역은 바로 보여 주고, 검증·재번역은 뒤에서 돌린다
      if (r.refine) {
        const x = await r.refine().catch(() => null);
        if (x?.changed) {
          update({ target: x.text, check: x.check, revised: true, checking: false });
          if (autoSpeak) speak(x.text, to).then((msg) => msg && setError(msg));
        } else update({ check: x?.check, checking: false });
      }
    } catch (e: any) {
      update({ target: `⚠️ ${e?.message ?? e}`, pending: false });
    }
  };

  const withBusy = async (fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await fn();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const onTranslateText = () =>
    withBusy(async () => {
      const text = input.trim();
      if (!text) return;
      setInput('');
      await runTranslation(text, langA, langB);
    });

  // 탭해서 녹음 시작 → 다시 탭하면 받아쓰기·번역
  const onMicPress = async (speaker: Lang) => {
    if (recFor === speaker) {
      setRecFor(null);
      const listener = speaker === langA ? langB : langA;
      await withBusy(async () => {
        setStatus('받아쓰는 중…');
        try {
          const r = await stopAndTranscribe(speaker);
          if (!r.text) {
            setError('말소리를 알아듣지 못했습니다. 조금 더 크게 다시 말해 주세요.');
            return;
          }
          setStatus('번역 중…');
          await runTranslation(r.text, speaker, listener, r.ms);
        } catch (e: any) {
          setError(String(e?.message ?? e));
        } finally {
          setStatus('');
        }
      });
      return;
    }
    if (busyRef.current || recFor) return;
    setError('');
    if (!(await ensureMicPermission())) {
      setError('마이크 권한이 필요합니다. 설정 > 앱에서 마이크를 허용해 주세요.');
      return;
    }
    stopSpeaking();
    try {
      setLiveText('');
      await startRecording(speaker, setLiveText);
      setRecFor(speaker);
    } catch (e: any) {
      setError(`녹음을 시작하지 못했습니다: ${e?.message ?? e}`);
    }
  };

  const [toast, setToast] = useState('');
  const copy = async (text: string, what: string) => {
    await Clipboard.setStringAsync(text);
    setToast(`${what}을 복사했습니다`);
    setTimeout(() => setToast(''), 1500);
  };

  const cycle = (l: Lang, other: Lang) => {
    const opts = LANG_ORDER.filter((x) => x !== other);
    return opts[(opts.indexOf(l) + 1) % opts.length];
  };

  // ---------- 화면: 처음 실행 ----------
  if (phase === 'welcome') {
    const totalMB = needed.filter((m) => !have[m.id]).reduce((a, m) => a + m.sizeMB, 0) + (dictReady ? 0 : DICT_SIZE_MB);
    return (
      <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <StatusBar style="dark" />
        <Animated.View style={[{ flex: 1, justifyContent: 'center', paddingHorizontal: 28 }, fadeStyle]}>
          <Text style={s.splashTitle}>오프라인 번역기</Text>
          <Text style={[s.splashSub, { marginBottom: 28 }]}>한국어 · 日本語</Text>
          <Text style={s.welcomeItem}>✈︎  인터넷 없이 폰 안에서만 번역해요</Text>
          <Text style={s.welcomeItem}>🎤  말하면 바로 번역하고 읽어 줘요</Text>
          <Text style={s.welcomeItem}>✉︎  긴 편지도 문단 흐름을 살려 번역해요</Text>
          <Text style={s.welcomeItem}>🔒  입력한 내용은 기기 밖으로 나가지 않아요</Text>
          <Text style={[s.meta, { marginTop: 24 }]}>
            처음 한 번 번역 모델({mtModel.label}){asrModel.url ? '과 음성 인식 모델' : ''}을 받아야 해요. 약{' '}
            {totalMB >= 1000 ? `${(totalMB / 1000).toFixed(1)}GB` : `${totalMB}MB`}이니 와이파이에서 받아 주세요.
          </Text>
          {quick ? (
            <View style={{ marginTop: 20 }}>
              <View style={s.progressTrack}>
                <View style={[s.progressFill, { width: `${Math.round(quick.ratio * 100)}%` }]} />
              </View>
              <Text style={[s.meta, { marginTop: 8 }]}>
                {quick.step} · {Math.round(quick.ratio * 100)}%
              </Text>
            </View>
          ) : (
            <Pressable style={[s.bigBtn, { marginHorizontal: 0 }]} onPress={quickStart}>
              <Text style={s.bigBtnText}>시작하기</Text>
            </Pressable>
          )}
          {!!error && <Text style={[s.err, { marginHorizontal: 0 }]}>{error}</Text>}
          {!quick && (
            <Pressable onPress={() => setPhase('setup')} style={{ alignSelf: 'center', padding: 8 }}>
              <Text style={s.link}>모델 직접 고르기</Text>
            </Pressable>
          )}
        </Animated.View>
      </View>
    );
  }

  // ---------- 화면: 시작 로딩 (모델 확인·불러오기 동안 설정 화면 대신 보여 준다) ----------
  if (phase === 'checking' || phase === 'loading') {
    return (
      <View style={[s.root, s.splash, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <StatusBar style="dark" />
        <Animated.View style={[{ alignItems: 'center' }, fadeStyle]}>
        <Text style={s.splashTitle}>오프라인 번역기</Text>
        <Text style={s.splashSub}>한국어 · 日本語</Text>
        </Animated.View>
        <ActivityIndicator size="large" color="#2F6FED" style={{ marginTop: 32 }} />
        <Text style={[s.meta, { marginTop: 16, textAlign: 'center' }]}>
          {phase === 'checking' ? '모델 확인 중…' : loadStep || '불러오는 중…'}
        </Text>
        <Text style={[s.meta, { marginTop: 4, textAlign: 'center' }]}>인터넷 없이 기기 안에서만 번역해요</Text>
      </View>
    );
  }

  // ---------- 화면: 모델 준비 ----------
  if (phase !== 'ready') {
    return (
      <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <StatusBar style="dark" />
        <ScrollView>
        {loadedMtId && phase === 'setup' && (
          <Pressable
            style={s.backBtn}
            onPress={() => {
              setMtId(loadedMtId);
              if (loadedAsrId) setAsrId(loadedAsrId);
              setPhase('ready');
            }}>
            <Text style={s.backText}>‹ 번역 화면으로 돌아가기</Text>
          </Pressable>
        )}
        <Text style={s.title}>오프라인 번역기</Text>
        <Text style={s.sub}>처음 한 번만 모델을 내려받으면 이후에는 인터넷 없이 동작합니다.</Text>

        <Text style={s.section}>음성 인식 모델</Text>
        {MODELS.filter((m) => m.kind === 'asr').map((m) => (
          <Pressable key={m.id} onPress={() => setAsrId(m.id)} style={[s.card, asrId === m.id && s.cardOn]}>
            <Text style={s.cardTitle}>
              {asrId === m.id ? '● ' : '○ '}
              {m.label}
            </Text>
            <Text style={s.meta}>
              {m.url ? `약 ${m.sizeMB}MB · ${m.license} ${have[m.id] ? '· 받음 ✓' : ''}` : m.license}
            </Text>
          </Pressable>
        ))}

        {asrId === 'device-asr' && (
          <View style={[s.row, { marginHorizontal: 20, flexWrap: 'wrap' }]}>
            <Text style={[s.meta, { width: '100%', marginBottom: 6 }]}>
              인터넷 없이 쓰려면 기기에 언어별 음성 데이터가 있어야 합니다. 처음 한 번 와이파이에서 받아 주세요.
            </Text>
            {LANG_ORDER.map((l) => (
              <Pressable
                key={l}
                style={[s.smallBtn, { marginLeft: 0, marginRight: 8 }]}
                onPress={async () => {
                  try {
                    const r = await downloadDeviceLanguage(l);
                    setError(
                      r.status === 'download_success'
                        ? `${LANGS[l].label} 음성 데이터 준비 완료`
                        : r.status === 'download_scheduled'
                          ? `${LANGS[l].label} 음성 데이터를 내려받는 중입니다 (와이파이 필요)`
                          : `${LANGS[l].label} 다운로드 창을 열었습니다`,
                    );
                  } catch (e: any) {
                    setError(`${LANGS[l].label} 음성 데이터 받기 실패: ${e?.message ?? e}`);
                  }
                }}>
                <Text style={s.smallBtnText}>{LANGS[l].label} 받기</Text>
              </Pressable>
            ))}
          </View>
        )}

        <Text style={s.section}>번역 모델</Text>
        {MODELS.filter((m) => m.kind === 'mt').map((m) => (
          <Pressable key={m.id} onPress={() => setMtId(m.id)} style={[s.card, mtId === m.id && s.cardOn]}>
            <Text style={s.cardTitle}>
              {mtId === m.id ? '● ' : '○ '}
              {m.label}
            </Text>
            <Text style={s.meta}>
              약 {m.sizeMB}MB · {m.license} {have[m.id] ? '· 받음 ✓' : ''}
            </Text>
          </Pressable>
        ))}

        <Text style={s.section}>필요한 모델</Text>
        {needed.map((m) => (
          <View key={m.id} style={[s.row, { marginHorizontal: 20 }]}>
            <Text style={[s.meta, { flex: 1 }]}>
              {m.label} ({m.sizeMB}MB)
            </Text>
            {have[m.id] ? (
              <Text style={s.ok}>준비됨</Text>
            ) : progress[m.id] !== undefined ? (
              <Text style={s.meta}>{Math.round(progress[m.id] * 100)}%</Text>
            ) : (
              <Pressable style={s.smallBtn} onPress={() => download(m)}>
                <Text style={s.smallBtnText}>받기</Text>
              </Pressable>
            )}
          </View>
        ))}

        <View style={[s.row, { marginHorizontal: 20 }]}>
          <Text style={[s.meta, { flex: 1 }]}>일본어 후리가나 사전 ({DICT_SIZE_MB}MB, 선택)</Text>
          {dictReady ? (
            <Text style={s.ok}>준비됨</Text>
          ) : dictProgress !== null ? (
            <Text style={s.meta}>{Math.round(dictProgress * 100)}%</Text>
          ) : (
            <Pressable style={s.smallBtn} onPress={getDict}>
              <Text style={s.smallBtnText}>받기</Text>
            </Pressable>
          )}
        </View>

        {!!error && <Text style={s.err}>{error}</Text>}

        <Pressable
          disabled={!needed.every((m) => have[m.id])}
          style={[s.bigBtn, !needed.every((m) => have[m.id]) && s.disabled]}
          onPress={async () => {
            if (loadedMtId === mtId && loadedAsrId === asrId) {
              setPhase('ready');
              return;
            }
            await unloadTranslator();
            setLoadedMtId(null);
            loadModels();
          }}>
          <Text style={s.bigBtnText}>시작하기</Text>
        </Pressable>

        <Text style={s.section}>받아 둔 모델 정리</Text>
        {MODELS.filter((m) => m.url && sizes[m.id] > 0).map((m) => {
          const inUse = m.id === asrId || m.id === mtId || m.id === loadedMtId || m.id === loadedAsrId;
          return (
            <View key={m.id} style={[s.row, { marginHorizontal: 20 }]}>
              <Text style={[s.meta, { flex: 1 }]}>
                {m.label} · {sizes[m.id] >= 1000 ? `${(sizes[m.id] / 1000).toFixed(1)}GB` : `${sizes[m.id]}MB`}
              </Text>
              {inUse ? (
                <Text style={s.meta}>사용 중</Text>
              ) : (
                <Pressable
                  style={s.smallBtn}
                  onPress={async () => {
                    try {
                      await deleteModel(m);
                      setError(`${m.label} 삭제함 (${sizes[m.id]}MB 확보)`);
                    } catch (e: any) {
                      setError(`삭제 실패: ${e?.message ?? e}`);
                    }
                    refresh();
                  }}>
                  <Text style={s.smallBtnText}>삭제</Text>
                </Pressable>
              )}
            </View>
          );
        })}
        {stray.length > 0 && (
          <View style={[s.row, { marginHorizontal: 20 }]}>
            <Text style={[s.meta, { flex: 1 }]}>
              예전 버전의 모델·받다 만 파일 {stray.length}개 · {stray.reduce((a, f) => a + f.mb, 0)}MB
            </Text>
            <Pressable
              style={s.smallBtn}
              onPress={async () => {
                await deleteStrayFiles().catch((e) => setError(`삭제 실패: ${e?.message ?? e}`));
                refresh();
              }}>
              <Text style={s.smallBtnText}>삭제</Text>
            </Pressable>
          </View>
        )}
        <Text style={[s.meta, { marginHorizontal: 20, marginTop: 4, marginBottom: 24 }]}>
          지금 고른 모델과 쓰고 있는 모델은 지울 수 없어요. 지운 모델은 다시 고르면 새로 받습니다.
        </Text>

        <View style={[s.row, { marginHorizontal: 20, marginTop: 8 }]}>
          <Text style={[s.meta, { flex: 1 }]}>개발자 정보 표시 (인식·번역 시간, 속도, 메모리)</Text>
          <Switch
            value={devInfo}
            onValueChange={(v) => {
              setDevInfo(v);
              saveSettings({ devInfo: v });
            }}
          />
        </View>

        <View style={[s.row, { marginHorizontal: 20 }]}>
          <Text style={[s.meta, { flex: 1 }]}>대화 기록 저장 (앱을 꺼도 이어서 보기, 기기 안에만 저장)</Text>
          <Switch
            value={keepHistory}
            onValueChange={(v) => {
              setKeepHistory(v);
              saveSettings({ keepHistory: v });
              if (!v) clearHistory();
            }}
          />
        </View>

        <Text style={s.section}>정보 · 오픈소스 라이선스</Text>
        <Text style={[s.meta, { marginHorizontal: 20, marginBottom: 32, lineHeight: 19 }]}>
          모든 번역과 음성 인식은 기기 안에서만 처리되고, 입력한 내용은 어디에도 보내지 않아요.{'\n\n'}
          번역 모델: Gemma 4 E2B (Google, Apache License 2.0) · Qwen3 (Alibaba Qwen, Apache License 2.0){'\n'}
          음성 인식 모델: Whisper (OpenAI, MIT License){'\n'}
          추론 엔진: llama.cpp · whisper.cpp (MIT) · llama.rn · whisper.rn (MIT){'\n'}
          일본어 후리가나: kuromoji.js (Apache License 2.0), IPADIC 사전 (NAIST/IPA 라이선스){'\n'}
          앱 프레임워크: React Native · Expo (MIT), pako (MIT){'\n\n'}
          번역 결과는 틀릴 수 있어요. 병원·법률·안전처럼 중요한 상황에서는 꼭 사람에게 확인해 주세요.{'\n'}
          <Text style={s.link} onPress={() => Linking.openURL('https://www.apache.org/licenses/LICENSE-2.0')}>
            Apache License 2.0 전문
          </Text>
          {'  ·  '}
          <Text style={s.link} onPress={() => Linking.openURL('https://opensource.org/license/mit')}>
            MIT License 전문
          </Text>
        </Text>
        </ScrollView>
      </View>
    );
  }

  // ---------- 화면: 번역 ----------
  return (
    <Animated.View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom }, fadeStyle]}>
      <StatusBar style="dark" />
      <View style={s.langBar}>
        <Pressable style={s.langBtn} onPress={() => setLangA(cycle(langA, langB))}>
          <Text style={s.langText}>{LANGS[langA].label}</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setLangA(langB);
            setLangB(langA);
          }}>
          <Text style={s.swap}>⇄</Text>
        </Pressable>
        <Pressable style={s.langBtn} onPress={() => setLangB(cycle(langB, langA))}>
          <Text style={s.langText}>{LANGS[langB].label}</Text>
        </Pressable>
      </View>
      <View style={[s.row, { paddingHorizontal: 16 }]}>
        <Text style={[s.meta, { flex: 1 }]}>✈︎ 오프라인 번역</Text>
        <Pressable style={s.toolBtn} onPress={confirmClear} disabled={!entries.length}>
          <Text style={[s.toolText, !entries.length && { opacity: 0.35 }]}>🗑 대화 지우기</Text>
        </Pressable>
        <Pressable style={s.toolBtn} onPress={() => setPhase('setup')}>
          <Text style={s.toolText}>⚙︎ 설정</Text>
        </Pressable>
      </View>
      <View style={[s.row, { paddingHorizontal: 16, justifyContent: 'flex-end' }]}>
        {dictReady && (
          <>
            <Text style={s.meta}>후리가나 </Text>
            <Switch
              value={furigana}
              onValueChange={(v) => {
                setFurigana(v);
                saveSettings({ furigana: v });
              }}
            />
          </>
        )}
        <Text style={s.meta}> 읽기 </Text>
        <Switch
          value={autoSpeak}
          onValueChange={(v) => {
            setAutoSpeak(v);
            saveSettings({ autoSpeak: v });
          }}
        />
        <Text style={s.meta}> 문맥 </Text>
        <Switch
          value={useContext}
          onValueChange={(v) => {
            setUseContext(v);
            saveSettings({ useContext: v });
          }}
        />
      </View>

      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        data={entries}
        keyExtractor={(e) => e.id}
        ListEmptyComponent={
          <Text style={[s.sub, { textAlign: 'center', marginTop: 40 }]}>
            🎤 버튼을 누르고 말한 뒤 다시 누르거나, 문장을 입력하세요.
          </Text>
        }
        renderItem={({ item }) => (
          <View style={[s.bubble, item.from === langB && s.bubbleB]}>
            <Text style={s.srcText}>{LANGS[item.from].label}</Text>
            {furigana && dictReady && item.from === 'ja' ? (
              <RubyText text={item.source} style={s.srcText} />
            ) : (
              <Text style={s.srcText} selectable>
                {item.source}
              </Text>
            )}
            {furigana && dictReady && item.to === 'ja' && !item.pending && item.target ? (
              <RubyText text={item.target} style={s.tgtText} />
            ) : (
              <Text style={s.tgtText} selectable>
                {item.target || '…'}
              </Text>
            )}
            <View style={s.row}>
              <Text style={[s.meta, { flex: 1 }]}>
                {item.pending ? '번역 중' : ''}
                {devInfo && item.asrMs !== undefined ? `인식 ${(item.asrMs / 1000).toFixed(1)}s · ` : ''}
                {devInfo && item.mtMs !== undefined ? `번역 ${(item.mtMs / 1000).toFixed(1)}s` : ''}
                {devInfo && item.tps ? ` · ${item.tps.toFixed(0)} tok/s` : ''}
                {devInfo && item.memMB ? ` · 메모리 ${item.memMB}MB` : ''}
                {devInfo && item.checking ? '  · 검증 중' : ''}
                {item.revised ? '  · ✎ 검증 후 고침' : ''}
                {item.check !== undefined && item.check < 0.15 ? '  ⚠️ 뜻이 다를 수 있음' : ''}
              </Text>
              {!item.pending && (
                <>
                  <Pressable style={s.chip} onPress={() => copy(item.source, '원문')}>
                    <Text style={s.chipText}>원문 복사</Text>
                  </Pressable>
                  <Pressable style={s.chip} onPress={() => copy(item.target, '번역문')}>
                    <Text style={s.chipText}>번역 복사</Text>
                  </Pressable>
                  <Pressable onPress={() => speak(item.target, item.to).then((msg) => msg && setError(msg))}>
                    <Text style={s.speaker}>🔊</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        )}
      />

      {!!error && <Text style={s.err}>{error}</Text>}
      {!!toast && <Text style={s.toast}>{toast}</Text>}

      <KeyboardAvoidingView behavior="padding">
        <View style={s.inputRow}>
          <TextInput
            style={s.input}
            value={input}
            onChangeText={setInput}
            placeholder={`${LANGS[langA].label} → ${LANGS[langB].label} 입력`}
            multiline
          />
          <Pressable style={[s.smallBtn, busy && s.disabled]} disabled={busy} onPress={onTranslateText}>
            <Text style={s.smallBtnText}>번역</Text>
          </Pressable>
        </View>
        <View style={s.micRow}>
          {[langA, langB].map((l) => (
            <Pressable
              key={l}
              disabled={(busy || (recFor !== null && recFor !== l)) && recFor !== l}
              onPress={() => onMicPress(l)}
              style={[s.mic, recFor === l && s.micOn, busy && recFor !== l && s.disabled]}>
              <Text style={s.micText}>{recFor === l ? '■ 말 끝내기' : `🎤 ${LANGS[l].label}`}</Text>
            </Pressable>
          ))}
        </View>
        {(busy || recFor) && (
          <View style={[s.row, { justifyContent: 'center', paddingBottom: 6 }]}>
            {!recFor && <ActivityIndicator style={{ marginRight: 6 }} />}
            <Text style={s.meta}>{recFor ? liveText || `${LANGS[recFor].label}로 말씀하세요… 끝나면 버튼을 다시 누르세요` : status}</Text>
          </View>
        )}
      </KeyboardAvoidingView>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F6F7F9' },
  backBtn: { paddingHorizontal: 16, paddingTop: 12 },
  backText: { fontSize: 16, color: '#2F6FED', fontWeight: '600' },
  link: { color: '#2F6FED', fontWeight: '600' },
  title: { fontSize: 26, fontWeight: '700', marginHorizontal: 20, marginTop: 24 },
  toolBtn: { paddingHorizontal: 10, paddingVertical: 6, marginLeft: 6, borderRadius: 8, backgroundColor: '#EEF2FB' },
  toolText: { fontSize: 13, color: '#2F6FED', fontWeight: '600' },
  welcomeItem: { fontSize: 16, color: '#222', marginVertical: 5 },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: '#E3E5E8', overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: '#2F6FED' },
  splash: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  splashTitle: { fontSize: 30, fontWeight: '800', color: '#111' },
  splashSub: { fontSize: 15, color: '#666', marginTop: 8 },
  sub: { fontSize: 14, color: '#555', marginHorizontal: 20, marginTop: 6 },
  section: { fontSize: 15, fontWeight: '600', marginHorizontal: 20, marginTop: 24, marginBottom: 8 },
  card: { marginHorizontal: 20, marginBottom: 8, padding: 14, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E3E5E8' },
  cardOn: { borderColor: '#2F6FED' },
  cardTitle: { fontSize: 15, fontWeight: '600' },
  meta: { fontSize: 12, color: '#6B7280' },
  ok: { fontSize: 13, color: '#16A34A', fontWeight: '600' },
  err: { color: '#DC2626', marginHorizontal: 20, marginVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 0, paddingVertical: 4 },
  smallBtn: { backgroundColor: '#2F6FED', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, marginLeft: 8 },
  smallBtnText: { color: '#fff', fontWeight: '600' },
  bigBtn: { margin: 20, backgroundColor: '#2F6FED', padding: 16, borderRadius: 14, alignItems: 'center' },
  bigBtnText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  langBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 12 },
  langBtn: { backgroundColor: '#fff', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 20, borderWidth: 1, borderColor: '#E3E5E8', minWidth: 110, alignItems: 'center' },
  langText: { fontSize: 16, fontWeight: '600' },
  swap: { fontSize: 22, color: '#2F6FED' },
  bubble: { backgroundColor: '#fff', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#E3E5E8' },
  bubbleB: { backgroundColor: '#EEF4FF' },
  srcText: { fontSize: 13, color: '#6B7280', marginBottom: 4 },
  tgtText: { fontSize: 19, color: '#111' },
  speaker: { fontSize: 18, marginLeft: 8 },
  chip: { borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, marginLeft: 6 },
  chipText: { fontSize: 12, color: '#374151' },
  toast: { alignSelf: 'center', backgroundColor: '#111827', color: '#fff', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, marginBottom: 6, overflow: 'hidden' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, paddingTop: 8 },
  input: { flex: 1, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#E3E5E8', paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, maxHeight: 110 },
  micRow: { flexDirection: 'row', gap: 12, padding: 12 },
  mic: { flex: 1, backgroundColor: '#111827', paddingVertical: 20, borderRadius: 16, alignItems: 'center' },
  micOn: { backgroundColor: '#DC2626' },
  micText: { color: '#fff', fontSize: 17, fontWeight: '700' },
});
