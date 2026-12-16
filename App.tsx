import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  BackHandler,
  Dimensions,
  Easing,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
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
import { LANG_ORDER, type Lang } from './src/languages';
import { loadTranslator, translate, unloadTranslator } from './src/translator';
import PcmRecorder from './modules/pcm-recorder';
import { clearHistory, loadHistory, saveHistory } from './src/history';
import { UI_LANGS, deviceUiLang, makeT, sizeText, type UiLang } from './src/i18n';
import { deviceAsrAvailable, downloadDeviceLanguage, ensureMicPermission, loadAsr, setAsrEngine, startRecording, stopAndTranscribe } from './src/asr';

const memoryMB = () => {
  try {
    return PcmRecorder.memoryMB();
  } catch {
    return undefined;
  }
};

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
const SETTINGS_VERSION = 2;

/** 폰에 설정된 언어 → 번역 언어 쌍의 첫 언어 */
function deviceLang(): Lang {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
    if (loc.startsWith('ja')) return 'ja';
  } catch {}
  return 'ko';
}

// 안드로이드는 대부분의 폰(삼성·구글)에 온디바이스 음성 인식이 있다. 지원 여부 API가 틀리게 답하는 폰이 있어
// 안드로이드에서는 항상 기기 내장 인식을 기본으로 쓰고, 녹음이 안 되면 그때 Whisper를 권한다.
const deviceAsrDefault = () => Platform.OS === 'android' || deviceAsrAvailable();

type Phase = 'checking' | 'pickLang' | 'welcome' | 'setup' | 'loading' | 'ready';
type Notice = { text: string; kind: 'info' | 'error' } | null;

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const [uiLang, setUiLang] = useState<UiLang>(deviceUiLang());
  const t = makeT(uiLang);
  const langName = (l: Lang) => t(`lang.${l}`);
  const mlabel = (m: ModelSpec) => {
    const s = t(`m.${m.id}`);
    return s === `m.${m.id}` ? m.label : s;
  };

  const [loadedMtId, setLoadedMtId] = useState<string | null>(null);
  const [autoStart, setAutoStart] = useState(false);
  const [phase, setPhase] = useState<Phase>('checking');
  const [mtId, setMtId] = useState(DEFAULT_MT);
  const [asrId, setAsrId] = useState(DEFAULT_ASR);
  const [loadedAsrId, setLoadedAsrId] = useState<string | null>(null);
  const [have, setHave] = useState<Record<string, boolean>>({});
  const [progress, setProgress] = useState<Record<string, number>>({});

  // 알림: 화면 위에 잠깐 떴다가 사라진다 (오류도 화면 본문에 빨간 글자로 남기지 않는다)
  const [notice, setNotice] = useState<Notice>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    if (!text) return;
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice({ text, kind });
    noticeTimer.current = setTimeout(() => setNotice(null), kind === 'error' ? 6000 : 3000);
  }, []);
  const notifyError = useCallback((text: string) => notify(text, 'error'), [notify]);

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
  const [tutorialDone, setTutorialDone] = useState(true);
  const historyLoaded = useRef(false);
  const [status, setStatus] = useState('');
  const [liveText, setLiveText] = useState('');
  const [furigana, setFurigana] = useState(true);
  const [dictReady, setDictReady] = useState(false);
  const [dictProgress, setDictProgress] = useState<number | null>(null);
  const busyRef = useRef(false);
  const entriesRef = useRef<Entry[]>([]);
  entriesRef.current = entries;

  // 골라서 지우기
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const asrModel = MODELS.find((m) => m.id === asrId) ?? MODELS.find((m) => m.id === DEFAULT_ASR)!;
  const mtModel = MODELS.find((m) => m.id === mtId) ?? MODELS.find((m) => m.id === DEFAULT_MT)!;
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
    try {
      if (asrModel.url) {
        setLoadStep(`${t('l.asr')} · ${mlabel(asrModel)}`);
        setAsrEngine('whisper');
        await loadAsr(modelUri(asrModel));
      } else {
        setAsrEngine('device');
      }
      setLoadedAsrId(asrModel.id);
      setLoadStep(`${t('l.mt')} · ${mlabel(mtModel)}`);
      await loadTranslator(modelUri(mtModel));
      setLoadedMtId(mtModel.id);
      saveSettings({ asrId: asrModel.id, mtId: mtModel.id });
      setPhase('ready');
    } catch (e: any) {
      notifyError(String(e?.message ?? e));
      setPhase('setup');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asrModel, mtModel, uiLang]);

  useEffect(() => {
    if (autoStart) {
      setAutoStart(false);
      loadModels();
    }
  }, [autoStart, loadModels]);

  useEffect(() => {
    warmUpTts();
    isDictReady().then(setDictReady);
    preloadFurigana(notifyError);
  }, [notifyError]);

  const getDict = async () => {
    setDictProgress(0);
    try {
      await downloadDict(setDictProgress);
      setDictReady(true);
      preloadFurigana(notifyError);
    } catch (e: any) {
      notifyError(`${t('w.stopped')} (${e?.message ?? e})`);
    } finally {
      setDictProgress(null);
    }
  };

  // Android 뒤로 가기: 고르기 모드 끝내기 → 번역 화면에서 설정으로, 설정(이미 로드됨)에서 번역 화면으로
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selecting) {
        setSelecting(false);
        setSelected(new Set());
        return true;
      }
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
  }, [phase, loadedMtId, loadedAsrId, selecting]);

  useEffect(() => {
    (async () => {
      const saved = await loadSettings();
      const isLang = (x?: string): x is Lang => !!x && (LANG_ORDER as string[]).includes(x);
      if (isLang(saved.langA) && isLang(saved.langB)) {
        setLangA(saved.langA);
        setLangB(saved.langB);
      } else {
        const dev = deviceLang();
        setLangA(dev);
        setLangB(dev === 'ja' ? 'ko' : 'ja');
      }
      if (saved.uiLang) setUiLang(saved.uiLang);
      if (saved.autoSpeak !== undefined) setAutoSpeak(saved.autoSpeak);
      if (saved.useContext !== undefined) setUseContext(saved.useContext);
      if (saved.devInfo !== undefined) setDevInfo(saved.devInfo);
      if (saved.furigana !== undefined) setFurigana(saved.furigana);
      setTutorialDone(!!saved.tutorialDone);
      const keep = saved.keepHistory ?? true;
      setKeepHistory(keep);
      // 지난번 대화를 이어서 보여 준다 (번역 중이던 항목은 빼고)
      if (keep) {
        const old = await loadHistory<Entry>();
        setEntries(old.filter((e) => !e.pending && e.target).slice(0, MAX_ENTRIES));
      }
      historyLoaded.current = true;

      let a = MODELS.find((m) => m.id === saved.asrId) ? saved.asrId! : DEFAULT_ASR;
      // 예전 버전에서 Whisper가 저장돼 있던 사용자도 한 번은 기기 내장 음성 인식으로 옮긴다
      if ((saved.version ?? 0) < SETTINGS_VERSION && a !== 'device-asr' && deviceAsrDefault()) a = 'device-asr';
      // 기기 내장 인식이 없는 폰(일부 iPhone 외)은 Whisper로 대신한다
      if (a === 'device-asr' && !deviceAsrDefault()) a = 'whisper-small-q5';
      const mt = MODELS.find((m) => m.id === saved.mtId) ? saved.mtId! : DEFAULT_MT;
      saveSettings({ version: SETTINGS_VERSION, asrId: saved.asrId ? a : undefined });
      setAsrId(a);
      setMtId(mt);
      const h = await refresh();
      if (!saved.uiLang) setPhase('pickLang');
      else if (h[a] && h[mt]) setAutoStart(true);
      else setPhase(saved.mtId ? 'setup' : 'welcome');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 앱을 잠시 벗어난 사이 다운로드가 끊기면, 돌아왔을 때 이어서 받는다
  const resumeOnReturn = useRef<null | (() => void)>(null);
  const tRef = useRef(t);
  tRef.current = t;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && resumeOnReturn.current) {
        const fn = resumeOnReturn.current;
        resumeOnReturn.current = null;
        notify(tRef.current('w.resuming'));
        fn();
      }
    });
    return () => sub.remove();
  }, [notify]);
  const failedInBackground = () => AppState.currentState !== 'active';

  const download = async (m: ModelSpec) => {
    try {
      await downloadModel(m, (r) => setProgress((p) => ({ ...p, [m.id]: r })));
      await refresh();
    } catch (e: any) {
      if (failedInBackground()) resumeOnReturn.current = () => download(m);
      else notifyError(`${t('w.stopped')} (${e?.message ?? e})`);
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
    const h = await refresh();
    const todo = needed.filter((m) => !h[m.id]);
    const total = todo.reduce((a, m) => a + m.sizeMB, 0) + (dictReady ? 0 : DICT_SIZE_MB) || 1;
    let done = 0;
    try {
      for (const m of todo) {
        const step = t('w.getting', { name: mlabel(m) });
        setQuick({ step, ratio: done / total });
        await downloadModel(m, (r) => setQuick({ step, ratio: (done + r * m.sizeMB) / total }));
        done += m.sizeMB;
      }
      if (!(await isDictReady())) {
        const step = t('w.dict');
        setQuick({ step, ratio: done / total });
        await downloadDict((r) => setQuick({ step, ratio: (done + r * DICT_SIZE_MB) / total }));
        setDictReady(true);
        preloadFurigana(notifyError);
      }
      // 폰 내장 음성 인식: 인터넷 없이 쓰려면 두 언어의 음성 데이터가 폰에 있어야 한다 (안드로이드 시스템이 받는다)
      if (!asrModel.url && Platform.OS === 'android') {
        for (const l of [langA, langB]) {
          setQuick({ step: t('w.voice', { lang: langName(l) }), ratio: 1 });
          await downloadDeviceLanguage(l).catch(() => null);
        }
      }
      await refresh();
      setQuick(null);
      loadModels();
    } catch (e: any) {
      setQuick(null);
      refresh();
      if (failedInBackground()) resumeOnReturn.current = quickStart;
      else notifyError(`${t('w.stopped')} (${e?.message ?? e})`);
    }
  };

  // 대화 기록 저장: 번역이 끝난 항목만 조금 모아서(1초 뒤) 파일에 쓴다
  useEffect(() => {
    if (!historyLoaded.current || !keepHistory) return;
    if (entries.some((e) => e.pending || e.checking)) return;
    const tm = setTimeout(() => saveHistory(entries.slice(0, MAX_ENTRIES)), 1000);
    return () => clearTimeout(tm);
  }, [entries, keepHistory]);

  // 번역 화면으로 들어오면 후리가나 사전 상태를 다시 확인하고, 처음이면 사용법을 보여 준다
  const [tutStep, setTutStep] = useState<number | null>(null);
  useEffect(() => {
    if (phase !== 'ready') return;
    isDictReady().then(setDictReady);
    if (!tutorialDone) setTimeout(() => setTutStep(0), 600);
  }, [phase, tutorialDone]);

  const confirmClear = () =>
    Alert.alert(t('c.title'), t('c.msg'), [
      { text: t('c.cancel'), style: 'cancel' },
      {
        text: t('c.pick'),
        onPress: () => {
          setSelected(new Set());
          setSelecting(true);
        },
      },
      {
        text: t('c.all'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(t('c.all'), t('c.allConfirm'), [
            { text: t('c.cancel'), style: 'cancel' },
            {
              text: t('c.all'),
              style: 'destructive',
              onPress: () => {
                setEntries([]);
                clearHistory();
              },
            },
          ]),
      },
    ]);

  const deleteSelected = () => {
    setEntries((es) => es.filter((e) => !selected.has(e.id)));
    setSelected(new Set());
    setSelecting(false);
  };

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
    const update = (patch: Partial<Entry>) => setEntries((es) => es.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    try {
      const r = await translate(source, from, to, (tx) => update({ target: tx }), history);
      update({ target: r.text, mtMs: r.ms, tps: r.tokensPerSec, memMB: memoryMB(), check: r.check, pending: false, checking: !!r.refine });
      if (autoSpeak && r.text) speak(r.text, to).then((msg) => msg && notifyError(msg));
      // 첫 번역은 바로 보여 주고, 검증·재번역은 뒤에서 돌린다
      if (r.refine) {
        const x = await r.refine().catch(() => null);
        if (x?.changed) {
          update({ target: x.text, check: x.check, revised: true, checking: false });
          if (autoSpeak) speak(x.text, to).then((msg) => msg && notifyError(msg));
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
        setStatus(t('t.transcribing'));
        try {
          const r = await stopAndTranscribe(speaker);
          if (!r.text) {
            notify(t('t.noSpeech'));
            return;
          }
          setStatus(t('t.translating'));
          await runTranslation(r.text, speaker, listener, r.ms);
        } catch (e: any) {
          notifyError(String(e?.message ?? e));
        } finally {
          setStatus('');
        }
      });
      return;
    }
    if (busyRef.current || recFor) return;
    if (!(await ensureMicPermission())) {
      notifyError(t('t.micPerm'));
      return;
    }
    stopSpeaking();
    try {
      setLiveText('');
      await startRecording(speaker, setLiveText);
      setRecFor(speaker);
    } catch (e: any) {
      notifyError(`${t('t.recFail')} (${e?.message ?? e})`);
    }
  };

  const copy = async (text: string, key: string) => {
    await Clipboard.setStringAsync(text);
    notify(t(key));
  };

  const chooseUiLang = (l: UiLang) => {
    setUiLang(l);
    saveSettings({ uiLang: l });
  };

  // 튜토리얼: 각 칸의 화면 위치를 재서 그 칸을 강조하고 설명을 띄운다
  const tutRefs = {
    list: useRef<ComponentRef<typeof View>>(null),
    mic: useRef<ComponentRef<typeof View>>(null),
    input: useRef<ComponentRef<typeof View>>(null),
    switches: useRef<ComponentRef<typeof View>>(null),
    tools: useRef<ComponentRef<typeof View>>(null),
  };
  const TUT: { ref: keyof typeof tutRefs; key: string }[] = [
    { ref: 'mic', key: 'tut.mic' },
    { ref: 'input', key: 'tut.input' },
    { ref: 'switches', key: 'tut.switch' },
    { ref: 'tools', key: 'tut.tools' },
    { ref: 'list', key: 'tut.list' },
  ];
  const [tutBox, setTutBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useEffect(() => {
    if (tutStep === null) return;
    setTutBox(null);
    const r = tutRefs[TUT[tutStep].ref].current;
    r?.measureInWindow((x, y, w, h) => setTutBox({ x, y, w, h }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tutStep]);
  const endTutorial = () => {
    setTutStep(null);
    setTutorialDone(true);
    saveSettings({ tutorialDone: true });
  };

  const noticeView = notice && (
    <Pressable onPress={() => setNotice(null)} style={[s.notice, { top: insets.top + 8 }, notice.kind === 'error' && s.noticeErr]}>
      <Text style={s.noticeText}>
        {notice.kind === 'error' ? '⚠️ ' : ''}
        {notice.text}
      </Text>
    </Pressable>
  );

  // ---------- 화면: 화면 언어 고르기 (처음 실행) ----------
  if (phase === 'pickLang') {
    return (
      <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <StatusBar style="dark" />
        <Animated.View style={[{ flex: 1, justifyContent: 'center', paddingHorizontal: 28 }, fadeStyle]}>
          <Text style={[s.splashTitle, { fontSize: 24 }]}>{t('pick.title')}</Text>
          <Text style={[s.meta, { marginTop: 8, marginBottom: 24 }]}>{t('pick.note')}</Text>
          {UI_LANGS.map((l) => (
            <Pressable key={l.id} onPress={() => setUiLang(l.id)} style={[s.card, { marginHorizontal: 0 }, uiLang === l.id && s.cardOn]}>
              <Text style={s.cardTitle}>
                {uiLang === l.id ? '● ' : '○ '}
                {l.label}
              </Text>
            </Pressable>
          ))}
          <Pressable
            style={[s.bigBtn, { marginHorizontal: 0 }]}
            onPress={async () => {
              chooseUiLang(uiLang);
              const h = await refresh();
              if (h[asrModel.id] && h[mtModel.id]) setAutoStart(true);
              else setPhase('welcome');
            }}>
            <Text style={s.bigBtnText}>{t('pick.next')}</Text>
          </Pressable>
        </Animated.View>
      </View>
    );
  }

  // ---------- 화면: 처음 실행 ----------
  if (phase === 'welcome') {
    const totalMB = needed.filter((m) => !have[m.id]).reduce((a, m) => a + m.sizeMB, 0) + (dictReady ? 0 : DICT_SIZE_MB);
    return (
      <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <StatusBar style="dark" />
        <Animated.View style={[{ flex: 1, justifyContent: 'center', paddingHorizontal: 28 }, fadeStyle]}>
          <Text style={s.splashTitle}>{t('appName')}</Text>
          <Text style={s.tagline}>{t('tagline')}</Text>
          <Text style={[s.splashSub, { marginBottom: 24 }]}>한국어 ⇄ 日本語</Text>
          <Text style={s.welcomeItem}>{t('w.f1')}</Text>
          <Text style={s.welcomeItem}>{t('w.f2')}</Text>
          <Text style={s.welcomeItem}>{t('w.f3')}</Text>
          <Text style={s.welcomeItem}>{t('w.f4')}</Text>
          <Text style={[s.meta, { marginTop: 24 }]}>{t('w.need', { size: sizeText(totalMB) })}</Text>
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
              <Text style={s.bigBtnText}>{t('w.start')}</Text>
            </Pressable>
          )}
          {!quick && (
            <Pressable onPress={() => setPhase('setup')} style={{ alignSelf: 'center', padding: 8 }}>
              <Text style={s.link}>{t('w.manual')}</Text>
            </Pressable>
          )}
        </Animated.View>
        {noticeView}
      </View>
    );
  }

  // ---------- 화면: 시작 로딩 ----------
  if (phase === 'checking' || phase === 'loading') {
    return (
      <View style={[s.root, s.splash, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <StatusBar style="dark" />
        <Animated.View style={[{ alignItems: 'center' }, fadeStyle]}>
          <Text style={s.splashTitle}>{t('appName')}</Text>
          <Text style={s.tagline}>{t('tagline')}</Text>
        </Animated.View>
        <ActivityIndicator size="large" color="#2F6FED" style={{ marginTop: 32 }} />
        <Text style={[s.meta, { marginTop: 16, textAlign: 'center' }]}>{phase === 'checking' ? t('l.checking') : loadStep || t('l.loading')}</Text>
        <Text style={[s.meta, { marginTop: 4, textAlign: 'center' }]}>{t('l.offline')}</Text>
      </View>
    );
  }

  // ---------- 화면: 설정 ----------
  if (phase !== 'ready') {
    const LIC: { key: string; text: string }[] = [
      { key: 'lic.mt', text: 'Gemma 4 E2B — Google, Apache License 2.0' },
      { key: 'lic.asr', text: 'Whisper — OpenAI, MIT License' },
      { key: 'lic.engine', text: 'llama.cpp · whisper.cpp · llama.rn · whisper.rn — MIT License' },
      { key: 'lic.furigana', text: 'kuromoji.js — Apache License 2.0\nIPADIC — NAIST / IPA License' },
      { key: 'lic.app', text: 'React Native · Expo · pako — MIT License' },
    ];
    return (
      <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <StatusBar style="dark" />
        <ScrollView>
          {loadedMtId && (
            <Pressable
              style={s.backBtn}
              onPress={() => {
                setMtId(loadedMtId);
                if (loadedAsrId) setAsrId(loadedAsrId);
                setPhase('ready');
              }}>
              <Text style={s.backText}>{t('s.back')}</Text>
            </Pressable>
          )}
          <Text style={s.title}>{t('s.title')}</Text>
          <Text style={s.sub}>{t('s.sub')}</Text>

          <Text style={s.section}>{t('s.uiLang')}</Text>
          <View style={[s.row, { marginHorizontal: 20, gap: 8 }]}>
            {UI_LANGS.map((l) => (
              <Pressable key={l.id} onPress={() => chooseUiLang(l.id)} style={[s.seg, uiLang === l.id && s.segOn]}>
                <Text style={[s.segText, uiLang === l.id && s.segTextOn]}>{l.label}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={s.section}>{t('s.asr')}</Text>
          {MODELS.filter((m) => m.kind === 'asr').map((m) => (
            <Pressable key={m.id} onPress={() => setAsrId(m.id)} style={[s.card, asrId === m.id && s.cardOn]}>
              <Text style={s.cardTitle}>
                {asrId === m.id ? '● ' : '○ '}
                {mlabel(m)}
              </Text>
              <Text style={s.meta}>
                {m.url ? `${t('m.size', { mb: m.sizeMB })} · ${m.license} ${have[m.id] ? '· ' + t('s.have') : ''}` : t('m.builtin')}
              </Text>
            </Pressable>
          ))}

          {asrId === 'device-asr' && Platform.OS === 'android' && (
            <View style={[s.row, { marginHorizontal: 20, flexWrap: 'wrap' }]}>
              <Text style={[s.meta, { width: '100%', marginBottom: 6 }]}>{t('s.voiceNote')}</Text>
              {LANG_ORDER.map((l) => (
                <Pressable
                  key={l}
                  style={[s.smallBtn, { marginLeft: 0, marginRight: 8 }]}
                  onPress={async () => {
                    try {
                      const r = await downloadDeviceLanguage(l);
                      notify(
                        r.status === 'download_success'
                          ? t('s.voiceOk', { lang: langName(l) })
                          : r.status === 'download_scheduled'
                            ? t('s.voiceBg', { lang: langName(l) })
                            : t('s.voiceWin', { lang: langName(l) }),
                      );
                    } catch (e: any) {
                      notifyError(`${t('s.voiceFail', { lang: langName(l) })} (${e?.message ?? e})`);
                    }
                  }}>
                  <Text style={s.smallBtnText}>{t('s.voiceGet', { lang: langName(l) })}</Text>
                </Pressable>
              ))}
            </View>
          )}

          <Text style={s.section}>{t('s.mt')}</Text>
          {MODELS.filter((m) => m.kind === 'mt').map((m) => (
            <Pressable key={m.id} onPress={() => setMtId(m.id)} style={[s.card, mtId === m.id && s.cardOn]}>
              <Text style={s.cardTitle}>
                {mtId === m.id ? '● ' : '○ '}
                {mlabel(m)}
              </Text>
              <Text style={s.meta}>
                {t('m.size', { mb: m.sizeMB })} · {m.license} {have[m.id] ? '· ' + t('s.have') : ''}
              </Text>
            </Pressable>
          ))}

          <Text style={s.section}>{t('s.needed')}</Text>
          {needed.map((m) => (
            <View key={m.id} style={[s.row, { marginHorizontal: 20 }]}>
              <Text style={[s.meta, { flex: 1 }]}>
                {mlabel(m)} ({sizeText(m.sizeMB)})
              </Text>
              {have[m.id] ? (
                <Text style={s.ok}>{t('s.ready')}</Text>
              ) : progress[m.id] !== undefined ? (
                <Text style={s.meta}>{Math.round(progress[m.id] * 100)}%</Text>
              ) : (
                <Pressable style={s.smallBtn} onPress={() => download(m)}>
                  <Text style={s.smallBtnText}>{t('s.get')}</Text>
                </Pressable>
              )}
            </View>
          ))}
          <View style={[s.row, { marginHorizontal: 20 }]}>
            <Text style={[s.meta, { flex: 1 }]}>{t('s.dict', { mb: DICT_SIZE_MB })}</Text>
            {dictReady ? (
              <Text style={s.ok}>{t('s.ready')}</Text>
            ) : dictProgress !== null ? (
              <Text style={s.meta}>{Math.round(dictProgress * 100)}%</Text>
            ) : (
              <Pressable style={s.smallBtn} onPress={getDict}>
                <Text style={s.smallBtnText}>{t('s.get')}</Text>
              </Pressable>
            )}
          </View>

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
            <Text style={s.bigBtnText}>{t('s.start')}</Text>
          </Pressable>

          <View style={[s.row, { marginHorizontal: 20 }]}>
            <Text style={[s.meta, { flex: 1 }]}>{t('s.keep')}</Text>
            <Switch
              value={keepHistory}
              onValueChange={(v) => {
                setKeepHistory(v);
                saveSettings({ keepHistory: v });
                if (!v) clearHistory();
              }}
            />
          </View>
          <View style={[s.row, { marginHorizontal: 20 }]}>
            <Text style={[s.meta, { flex: 1 }]}>{t('s.devInfo')}</Text>
            <Switch
              value={devInfo}
              onValueChange={(v) => {
                setDevInfo(v);
                saveSettings({ devInfo: v });
              }}
            />
          </View>
          {loadedMtId && (
            <Pressable
              style={{ marginHorizontal: 20, paddingVertical: 10 }}
              onPress={() => {
                setTutorialDone(false);
                saveSettings({ tutorialDone: false });
                setPhase('ready');
              }}>
              <Text style={s.link}>{t('s.tutorial')}</Text>
            </Pressable>
          )}

          <Text style={s.section}>{t('s.manage')}</Text>
          {MODELS.filter((m) => m.url && sizes[m.id] > 0).map((m) => {
            const inUse = m.id === asrId || m.id === mtId || m.id === loadedMtId || m.id === loadedAsrId;
            return (
              <View key={m.id} style={[s.row, { marginHorizontal: 20 }]}>
                <Text style={[s.meta, { flex: 1 }]}>
                  {mlabel(m)} · {sizeText(sizes[m.id])}
                </Text>
                {inUse ? (
                  <Text style={s.meta}>{t('s.inUse')}</Text>
                ) : (
                  <Pressable
                    style={s.smallBtn}
                    onPress={async () => {
                      try {
                        await deleteModel(m);
                        notify(t('s.deleted', { name: mlabel(m), mb: sizes[m.id] }));
                      } catch (e: any) {
                        notifyError(`${t('s.delFail')} (${e?.message ?? e})`);
                      }
                      refresh();
                    }}>
                    <Text style={s.smallBtnText}>{t('s.delete')}</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
          {stray.length > 0 && (
            <View style={[s.row, { marginHorizontal: 20 }]}>
              <Text style={[s.meta, { flex: 1 }]}>{t('s.stray', { n: stray.length, mb: stray.reduce((a, f) => a + f.mb, 0) })}</Text>
              <Pressable
                style={s.smallBtn}
                onPress={async () => {
                  await deleteStrayFiles().catch((e) => notifyError(`${t('s.delFail')} (${e?.message ?? e})`));
                  refresh();
                }}>
                <Text style={s.smallBtnText}>{t('s.delete')}</Text>
              </Pressable>
            </View>
          )}
          <Text style={[s.meta, { marginHorizontal: 20, marginTop: 4 }]}>{t('s.protect')}</Text>

          <Text style={s.section}>{t('s.about')}</Text>
          <View style={[s.card, { paddingVertical: 10 }]}>
            <Text style={[s.meta, { lineHeight: 19, color: '#374151' }]}>{t('s.privacy')}</Text>
          </View>
          <View style={[s.card, { paddingVertical: 4 }]}>
            {LIC.map((l, i) => (
              <View key={l.key} style={[s.licRow, i > 0 && s.licDivider]}>
                <Text style={s.licLabel}>{t(l.key)}</Text>
                <Text style={s.licText}>{l.text}</Text>
              </View>
            ))}
            <View style={[s.licRow, s.licDivider, { flexDirection: 'row', gap: 16 }]}>
              <Text style={s.link} onPress={() => Linking.openURL('https://www.apache.org/licenses/LICENSE-2.0')}>
                Apache License 2.0 ↗
              </Text>
              <Text style={s.link} onPress={() => Linking.openURL('https://opensource.org/license/mit')}>
                MIT License ↗
              </Text>
            </View>
          </View>
          <Text style={[s.meta, { marginHorizontal: 20, marginBottom: 32, lineHeight: 18 }]}>{t('s.warn')}</Text>
        </ScrollView>
        {noticeView}
      </View>
    );
  }

  // ---------- 화면: 번역 ----------
  const tutCur = tutStep !== null ? TUT[tutStep] : null;
  return (
    <Animated.View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom }, fadeStyle]}>
      <StatusBar style="dark" />
      <View ref={tutRefs.tools} collapsable={false} style={[s.row, { paddingHorizontal: 16, paddingTop: 8 }]}>
        <Text style={s.headTitle}>{t('appName')}</Text>
        <Pressable style={s.toolBtn} onPress={confirmClear} disabled={!entries.length || selecting}>
          <Text style={[s.toolText, (!entries.length || selecting) && { opacity: 0.35 }]}>{t('t.clear')}</Text>
        </Pressable>
        <Pressable style={s.toolBtn} onPress={() => setPhase('setup')}>
          <Text style={s.toolText}>{t('t.settings')}</Text>
        </Pressable>
      </View>
      <View ref={tutRefs.switches} collapsable={false} style={[s.row, { paddingHorizontal: 16, justifyContent: 'flex-end' }]}>
        {dictReady && (
          <>
            <Text style={s.meta}>{t('t.furigana')} </Text>
            <Switch
              value={furigana}
              onValueChange={(v) => {
                setFurigana(v);
                saveSettings({ furigana: v });
              }}
            />
          </>
        )}
        <Text style={s.meta}> {t('t.speak')} </Text>
        <Switch
          value={autoSpeak}
          onValueChange={(v) => {
            setAutoSpeak(v);
            saveSettings({ autoSpeak: v });
          }}
        />
        <Text style={s.meta}> {t('t.context')} </Text>
        <Switch
          value={useContext}
          onValueChange={(v) => {
            setUseContext(v);
            saveSettings({ useContext: v });
          }}
        />
      </View>

      <View ref={tutRefs.list} collapsable={false} style={{ flex: 1 }}>
        <FlatList
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          data={entries}
          keyExtractor={(e) => e.id}
          extraData={[selecting, selected, uiLang]}
          ListEmptyComponent={<Text style={[s.sub, { textAlign: 'center', marginTop: 40 }]}>{t('t.empty')}</Text>}
          renderItem={({ item }) => {
            const isSel = selected.has(item.id);
            const toggle = () =>
              setSelected((cur) => {
                const n = new Set(cur);
                if (n.has(item.id)) n.delete(item.id);
                else n.add(item.id);
                return n;
              });
            return (
              <Pressable
                onPress={selecting ? toggle : undefined}
                onLongPress={() => {
                  if (item.pending) return;
                  setSelecting(true);
                  setSelected(new Set([item.id]));
                }}
                style={[s.bubble, item.from === langB && s.bubbleB, selecting && isSel && s.bubbleSel]}>
                <View style={s.row}>
                  {selecting && <Text style={[s.check, isSel && s.checkOn]}>{isSel ? '●' : '○'}</Text>}
                  <Text style={[s.srcText, { flex: 1, marginBottom: 0 }]}>{langName(item.from)}</Text>
                </View>
                {furigana && dictReady && item.from === 'ja' ? (
                  <RubyText text={item.source} style={s.srcText} />
                ) : (
                  <Text style={s.srcText} selectable={!selecting}>
                    {item.source}
                  </Text>
                )}
                {furigana && dictReady && item.to === 'ja' && !item.pending && item.target ? (
                  <RubyText text={item.target} style={s.tgtText} />
                ) : (
                  <Text style={s.tgtText} selectable={!selecting}>
                    {item.target || '…'}
                  </Text>
                )}
                <View style={s.row}>
                  <Text style={[s.meta, { flex: 1 }]}>
                    {item.pending ? t('t.pending') : ''}
                    {devInfo && item.asrMs !== undefined ? t('t.asrS', { s: (item.asrMs / 1000).toFixed(1) }) : ''}
                    {devInfo && item.mtMs !== undefined ? t('t.mtS', { s: (item.mtMs / 1000).toFixed(1) }) : ''}
                    {devInfo && item.tps ? ` · ${item.tps.toFixed(0)} tok/s` : ''}
                    {devInfo && item.memMB ? t('t.mem', { mb: item.memMB }) : ''}
                    {devInfo && item.checking ? t('t.checking') : ''}
                    {item.revised ? t('t.revised') : ''}
                    {item.check !== undefined && item.check < 0.15 ? t('t.unsure') : ''}
                  </Text>
                  {!item.pending && !selecting && (
                    <>
                      <Pressable style={s.chip} onPress={() => copy(item.source, 't.copiedSrc')}>
                        <Text style={s.chipText}>{t('t.copySrc')}</Text>
                      </Pressable>
                      <Pressable style={s.chip} onPress={() => copy(item.target, 't.copiedTgt')}>
                        <Text style={s.chipText}>{t('t.copyTgt')}</Text>
                      </Pressable>
                      <Pressable onPress={() => speak(item.target, item.to).then((msg) => msg && notifyError(msg))}>
                        <Text style={s.speaker}>🔊</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </Pressable>
            );
          }}
        />
      </View>

      {selecting ? (
        <View style={s.selBar}>
          <Text style={[s.meta, { flex: 1 }]}>{t('c.selHint')}</Text>
          <Pressable
            style={[s.toolBtn, { paddingVertical: 10 }]}
            onPress={() => {
              setSelecting(false);
              setSelected(new Set());
            }}>
            <Text style={s.toolText}>{t('c.cancel')}</Text>
          </Pressable>
          <Pressable style={[s.smallBtn, { backgroundColor: '#DC2626' }, !selected.size && s.disabled]} disabled={!selected.size} onPress={deleteSelected}>
            <Text style={s.smallBtnText}>{t('c.delN', { n: selected.size })}</Text>
          </Pressable>
        </View>
      ) : (
        <KeyboardAvoidingView behavior="padding">
          <View ref={tutRefs.input} collapsable={false} style={s.inputRow}>
            <Pressable
              accessibilityLabel={t('t.dirHint')}
              style={s.dirBtn}
              onPress={() => {
                setLangA(langB);
                setLangB(langA);
              }}>
              <Text style={s.dirText}>
                {t(`short.${langA}`)}→{t(`short.${langB}`)}
              </Text>
            </Pressable>
            <TextInput style={s.input} value={input} onChangeText={setInput} placeholder={t('t.placeholder', { lang: langName(langA) })} multiline />
            <Pressable style={[s.smallBtn, busy && s.disabled]} disabled={busy} onPress={onTranslateText}>
              <Text style={s.smallBtnText}>{t('t.translate')}</Text>
            </Pressable>
          </View>
          <View ref={tutRefs.mic} collapsable={false} style={s.micRow}>
            {[langA, langB].map((l) => (
              <Pressable
                key={l}
                disabled={(busy || (recFor !== null && recFor !== l)) && recFor !== l}
                onPress={() => onMicPress(l)}
                style={[s.mic, recFor === l && s.micOn, busy && recFor !== l && s.disabled]}>
                <Text style={s.micText}>{recFor === l ? t('t.stop') : `🎤 ${langName(l)}`}</Text>
              </Pressable>
            ))}
          </View>
          {(busy || recFor) && (
            <View style={[s.row, { justifyContent: 'center', paddingBottom: 6, paddingHorizontal: 12 }]}>
              {!recFor && <ActivityIndicator style={{ marginRight: 6 }} />}
              <Text style={s.meta}>{recFor ? liveText || t('t.sayNow', { lang: langName(recFor) }) : status}</Text>
            </View>
          )}
        </KeyboardAvoidingView>
      )}

      {noticeView}

      <Modal transparent visible={tutStep !== null} animationType="fade" statusBarTranslucent onRequestClose={endTutorial}>
        <View style={s.tutDim}>
          {tutBox && <View pointerEvents="none" style={[s.tutHole, { left: tutBox.x - 6, top: tutBox.y - 6, width: tutBox.w + 12, height: tutBox.h + 12 }]} />}
          {tutCur && tutBox && (
            <View
              style={[
                s.tutCard,
                tutBox.h > Dimensions.get('screen').height * 0.4
                  ? { top: tutBox.y + 40 }
                  : tutBox.y > Dimensions.get('screen').height / 2
                  ? { bottom: Math.max(24, Dimensions.get('screen').height - tutBox.y + 18) }
                  : { top: tutBox.y + tutBox.h + 18 },
              ]}>
              <Text style={s.tutStep}>
                {(tutStep ?? 0) + 1} / {TUT.length}
              </Text>
              <Text style={s.tutText}>{t(tutCur.key)}</Text>
              <View style={[s.row, { marginTop: 12 }]}>
                <Pressable onPress={endTutorial} style={{ paddingVertical: 8, flex: 1 }}>
                  <Text style={[s.meta, { fontSize: 14 }]}>{t('tut.skip')}</Text>
                </Pressable>
                <Pressable
                  style={s.smallBtn}
                  onPress={() => (tutStep !== null && tutStep < TUT.length - 1 ? setTutStep(tutStep + 1) : endTutorial())}>
                  <Text style={s.smallBtnText}>{tutStep !== null && tutStep < TUT.length - 1 ? t('tut.next') : t('tut.done')}</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </Modal>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F6F7F9' },
  backBtn: { paddingHorizontal: 16, paddingTop: 12 },
  backText: { fontSize: 16, color: '#2F6FED', fontWeight: '600' },
  link: { color: '#2F6FED', fontWeight: '600' },
  title: { fontSize: 26, fontWeight: '700', marginHorizontal: 20, marginTop: 16 },
  headTitle: { flex: 1, fontSize: 17, fontWeight: '700', color: '#111827' },
  toolBtn: { paddingHorizontal: 10, paddingVertical: 6, marginLeft: 6, borderRadius: 8, backgroundColor: '#EEF2FB' },
  toolText: { fontSize: 13, color: '#2F6FED', fontWeight: '600' },
  welcomeItem: { fontSize: 16, color: '#222', marginVertical: 5 },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: '#E3E5E8', overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: '#2F6FED' },
  splash: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  splashTitle: { fontSize: 30, fontWeight: '800', color: '#111' },
  tagline: { fontSize: 18, fontWeight: '600', color: '#2F6FED', marginTop: 8 },
  splashSub: { fontSize: 15, color: '#666', marginTop: 8 },
  sub: { fontSize: 14, color: '#555', marginHorizontal: 20, marginTop: 6 },
  section: { fontSize: 15, fontWeight: '600', marginHorizontal: 20, marginTop: 24, marginBottom: 8 },
  card: { marginHorizontal: 20, marginBottom: 8, padding: 14, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E3E5E8' },
  cardOn: { borderColor: '#2F6FED' },
  cardTitle: { fontSize: 15, fontWeight: '600' },
  seg: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#E3E5E8', backgroundColor: '#fff', alignItems: 'center' },
  segOn: { borderColor: '#2F6FED', backgroundColor: '#EEF4FF' },
  segText: { fontSize: 14, color: '#374151' },
  segTextOn: { color: '#2F6FED', fontWeight: '700' },
  licRow: { paddingVertical: 10 },
  licDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E3E5E8' },
  licLabel: { fontSize: 12, color: '#6B7280', marginBottom: 2 },
  licText: { fontSize: 13, color: '#111827', lineHeight: 19 },
  meta: { fontSize: 12, color: '#6B7280' },
  ok: { fontSize: 13, color: '#16A34A', fontWeight: '600' },
  notice: { position: 'absolute', left: 16, right: 16, backgroundColor: '#1F2937', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, elevation: 6, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  noticeErr: { backgroundColor: '#7F1D1D' },
  noticeText: { color: '#fff', fontSize: 14, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 0, paddingVertical: 4 },
  smallBtn: { backgroundColor: '#2F6FED', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, marginLeft: 8 },
  smallBtnText: { color: '#fff', fontWeight: '600' },
  bigBtn: { margin: 20, backgroundColor: '#2F6FED', padding: 16, borderRadius: 14, alignItems: 'center' },
  bigBtnText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  bubble: { backgroundColor: '#fff', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#E3E5E8' },
  bubbleB: { backgroundColor: '#EEF4FF' },
  bubbleSel: { borderColor: '#DC2626', borderWidth: 2 },
  check: { fontSize: 16, color: '#9CA3AF', marginRight: 8 },
  checkOn: { color: '#DC2626' },
  srcText: { fontSize: 13, color: '#6B7280', marginBottom: 4 },
  tgtText: { fontSize: 19, color: '#111' },
  speaker: { fontSize: 18, marginLeft: 8 },
  chip: { borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, marginLeft: 6 },
  chipText: { fontSize: 12, color: '#374151' },
  selBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: '#E3E5E8', backgroundColor: '#fff' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, paddingTop: 8 },
  dirBtn: { backgroundColor: '#EEF2FB', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 11, marginRight: 8 },
  dirText: { color: '#2F6FED', fontWeight: '700', fontSize: 15 },
  input: { flex: 1, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#E3E5E8', paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, maxHeight: 110 },
  micRow: { flexDirection: 'row', gap: 12, padding: 12 },
  mic: { flex: 1, backgroundColor: '#111827', paddingVertical: 20, borderRadius: 16, alignItems: 'center' },
  micOn: { backgroundColor: '#DC2626' },
  micText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  tutDim: { flex: 1, backgroundColor: 'rgba(17,24,39,0.6)' },
  tutHole: { position: 'absolute', borderRadius: 14, borderWidth: 3, borderColor: '#FFD66B', backgroundColor: 'rgba(255,255,255,0.12)' },
  tutCard: { position: 'absolute', left: 20, right: 20, backgroundColor: '#fff', borderRadius: 16, padding: 18 },
  tutStep: { fontSize: 12, color: '#6B7280', marginBottom: 6 },
  tutText: { fontSize: 16, color: '#111827', lineHeight: 23 },
});
