// 앱 화면 글자 (한국어 · 日本語 · English). 번역 언어(한↔일)와는 별개로, 화면을 어떤 언어로 보여 줄지 정한다.
export type UiLang = 'ko' | 'ja' | 'en';
export const UI_LANGS: { id: UiLang; label: string }[] = [
  { id: 'ko', label: '한국어' },
  { id: 'ja', label: '日本語' },
  { id: 'en', label: 'English' },
];

type Dict = Record<string, [ko: string, ja: string, en: string]>;

const D: Dict = {
  appName: ['오프라인 번역기', 'オフライン翻訳', 'Offline Translator'],
  tagline: ['인터넷 없이도 통하는 번역', 'ネットがなくても通じる翻訳', 'Translate without the internet'],
  'lang.ko': ['한국어', '韓国語', 'Korean'],
  'lang.ja': ['일본어', '日本語', 'Japanese'],
  'short.ko': ['한', '韓', 'KO'],
  'short.ja': ['日', '日', 'JA'],

  // 화면 언어 고르기
  'pick.title': ['화면 언어를 골라 주세요', '表示する言語を選んでください', 'Choose the app language'],
  'pick.note': ['설정에서 언제든 바꿀 수 있어요.', '設定でいつでも変えられます。', 'You can change this any time in Settings.'],
  'pick.next': ['계속', '次へ', 'Continue'],

  // 첫 화면
  'w.f1': ['✈︎  인터넷 없이 폰 안에서만 번역해요', '✈︎  ネットなしでスマホの中だけで翻訳', '✈︎  Translates entirely on your phone, offline'],
  'w.f2': ['🎤  말하면 바로 번역해요', '🎤  話すとすぐに翻訳', '🎤  Speak and get an instant translation'],
  'w.f3': ['✉︎  긴 편지도 자연스럽게 번역해요', '✉︎  長い手紙も自然に翻訳', '✉︎  Handles long letters naturally'],
  'w.f4': ['🔒  입력한 내용은 기기 밖으로 나가지 않아요', '🔒  入力した内容は端末の外に出ません', '🔒  Nothing you type ever leaves the device'],
  'w.need': [
    '처음 한 번 번역 모델을 받아야 해요. 약 {size}이니 와이파이에서 받아 주세요.',
    '最初に一度だけ翻訳モデルをダウンロードします。約{size}なのでWi-Fiでどうぞ。',
    'The translation model is downloaded once, about {size}. Please use Wi-Fi.',
  ],
  'w.start': ['시작하기', 'はじめる', 'Get started'],
  'w.manual': ['모델 직접 고르기', 'モデルを自分で選ぶ', 'Choose models manually'],
  'w.getting': ['{name} 받는 중', '{name} をダウンロード中', 'Downloading {name}'],
  'w.dict': ['후리가나 사전 받는 중', 'ふりがな辞書をダウンロード中', 'Downloading the furigana dictionary'],
  'w.voice': ['{lang} 음성 데이터 준비 중', '{lang}の音声データを準備中', 'Preparing {lang} voice data'],
  'w.stopped': [
    '받기가 멈췄어요. 와이파이를 확인하고 다시 눌러 주세요. 받은 부분부터 이어서 받아요.',
    'ダウンロードが止まりました。Wi-Fiを確認してもう一度押してください。続きから再開します。',
    'The download stopped. Check Wi-Fi and tap again; it will continue where it left off.',
  ],
  'w.resuming': ['앱으로 돌아와서 이어서 받는 중…', 'アプリに戻ったので続きをダウンロード中…', 'Back in the app, resuming the download…'],

  // 로딩
  'l.checking': ['모델 확인 중…', 'モデルを確認中…', 'Checking models…'],
  'l.loading': ['불러오는 중…', '読み込み中…', 'Loading…'],
  'l.asr': ['음성 인식 준비 중', '音声認識を準備中', 'Preparing speech recognition'],
  'l.mt': ['번역 모델 불러오는 중', '翻訳モデルを読み込み中', 'Loading the translation model'],
  'l.offline': ['인터넷 없이 기기 안에서만 번역해요', 'ネットなしで端末の中だけで翻訳します', 'Everything runs on your device, offline'],

  // 설정
  's.back': ['‹ 번역 화면으로 돌아가기', '‹ 翻訳画面に戻る', '‹ Back to translation'],
  's.title': ['설정', '設定', 'Settings'],
  's.sub': [
    '처음 한 번만 모델을 내려받으면 이후에는 인터넷 없이 동작해요.',
    '最初に一度モデルをダウンロードすれば、その後はネットなしで動きます。',
    'Download the models once; after that everything works offline.',
  ],
  's.uiLang': ['화면 언어', '表示言語', 'App language'],
  's.asr': ['음성 인식', '音声認識', 'Speech recognition'],
  's.mt': ['번역 모델', '翻訳モデル', 'Translation model'],
  's.voiceNote': [
    '인터넷 없이 쓰려면 폰에 언어별 음성 데이터가 있어야 해요. 처음 한 번 와이파이에서 받아 주세요.',
    'ネットなしで使うには、端末に言語ごとの音声データが必要です。最初に一度Wi-Fiでダウンロードしてください。',
    'For offline use, your phone needs voice data for each language. Download it once on Wi-Fi.',
  ],
  's.voiceGet': ['{lang} 음성 받기', '{lang}の音声を入手', 'Get {lang} voice'],
  's.voiceOk': ['{lang} 음성 데이터 준비 완료', '{lang}の音声データの準備ができました', '{lang} voice data is ready'],
  's.voiceBg': ['{lang} 음성 데이터를 받는 중이에요 (와이파이 필요)', '{lang}の音声データをダウンロード中です（Wi-Fiが必要）', 'Downloading {lang} voice data (Wi-Fi needed)'],
  's.voiceWin': ['{lang} 다운로드 창을 열었어요', '{lang}のダウンロード画面を開きました', 'Opened the {lang} download screen'],
  's.voiceFail': ['{lang} 음성 데이터를 받지 못했어요', '{lang}の音声データを取得できませんでした', 'Could not get {lang} voice data'],
  's.needed': ['필요한 파일', '必要なファイル', 'Required files'],
  's.have': ['받음 ✓', '取得済み ✓', 'Downloaded ✓'],
  's.ready': ['준비됨', '準備OK', 'Ready'],
  's.get': ['받기', '入手', 'Get'],
  's.dict': ['일본어 후리가나 사전 ({mb}MB, 선택)', '日本語ふりがな辞書（{mb}MB・任意）', 'Japanese furigana dictionary ({mb} MB, optional)'],
  's.start': ['이 모델로 시작하기', 'このモデルではじめる', 'Start with these models'],
  's.manage': ['받아 둔 모델 정리', 'ダウンロード済みモデルの整理', 'Downloaded models'],
  's.inUse': ['사용 중', '使用中', 'In use'],
  's.delete': ['삭제', '削除', 'Delete'],
  's.deleted': ['{name} 삭제함 ({mb}MB 확보)', '{name} を削除しました（{mb}MB 空き）', 'Deleted {name} ({mb} MB freed)'],
  's.delFail': ['삭제하지 못했어요', '削除できませんでした', 'Could not delete'],
  's.stray': ['예전 버전의 모델·받다 만 파일 {n}개 · {mb}MB', '以前のモデル・途中のファイル {n}個・{mb}MB', '{n} old or partial files · {mb} MB'],
  's.protect': [
    '지금 고른 모델과 쓰고 있는 모델은 지울 수 없어요. 지운 모델은 다시 고르면 새로 받아요.',
    '選択中・使用中のモデルは削除できません。削除したモデルは選び直すと再ダウンロードします。',
    'Models in use can’t be deleted. Deleted models download again when selected.',
  ],
  's.devInfo': ['개발자 정보 표시 (인식·번역 시간, 속도, 메모리)', '開発者情報を表示（認識・翻訳時間、速度、メモリ）', 'Show developer info (timings, speed, memory)'],
  's.keep': ['대화 기록 저장 (앱을 꺼도 이어서 보기, 기기 안에만 저장)', '会話履歴を保存（アプリを閉じても続きから・端末内のみ）', 'Keep chat history (on this device only)'],
  's.tutorial': ['사용법 다시 보기', '使い方をもう一度見る', 'Show the tutorial again'],
  's.about': ['정보 · 오픈소스 라이선스', '情報・オープンソースライセンス', 'About · Open-source licenses'],
  's.privacy': [
    '모든 번역과 음성 인식은 기기 안에서만 처리되고, 입력한 내용은 어디에도 보내지 않아요.',
    '翻訳と音声認識はすべて端末の中で処理され、入力した内容はどこにも送信されません。',
    'All translation and speech recognition run on the device. Nothing you enter is sent anywhere.',
  ],
  's.warn': [
    '번역 결과는 틀릴 수 있어요. 병원·법률·안전처럼 중요한 상황에서는 꼭 사람에게 확인해 주세요.',
    '翻訳は間違うことがあります。医療・法律・安全など大切な場面では必ず人に確認してください。',
    'Translations can be wrong. For medical, legal or safety matters, always check with a person.',
  ],
  'lic.mt': ['번역 모델', '翻訳モデル', 'Translation model'],
  'lic.asr': ['음성 인식 모델', '音声認識モデル', 'Speech model'],
  'lic.engine': ['추론 엔진', '推論エンジン', 'Inference engines'],
  'lic.furigana': ['일본어 후리가나', '日本語ふりがな', 'Japanese furigana'],
  'lic.app': ['앱 프레임워크', 'アプリフレームワーク', 'App framework'],
  'lic.fulltext': ['라이선스 전문', 'ライセンス全文', 'Full license texts'],

  // 번역 화면
  't.clear': ['🗑 지우기', '🗑 消去', '🗑 Clear'],
  't.settings': ['⚙︎ 설정', '⚙︎ 設定', '⚙︎ Settings'],
  't.furigana': ['후리가나', 'ふりがな', 'Furigana'],
  't.speak': ['읽기', '読み上げ', 'Read aloud'],
  't.context': ['문맥', '文脈', 'Context'],
  't.empty': [
    '🎤 버튼을 누르고 말한 뒤 다시 누르거나, 아래에 문장을 입력하세요.',
    '🎤 ボタンを押して話し、もう一度押すと翻訳します。下に文章を入力することもできます。',
    'Tap 🎤, speak, then tap again. Or type a sentence below.',
  ],
  't.pending': ['번역 중', '翻訳中', 'Translating'],
  't.asrS': ['인식 {s}s · ', '認識 {s}s · ', 'ASR {s}s · '],
  't.mtS': ['번역 {s}s', '翻訳 {s}s', 'MT {s}s'],
  't.mem': [' · 메모리 {mb}MB', ' · メモリ {mb}MB', ' · memory {mb} MB'],
  't.checking': ['  · 검증 중', '  · 確認中', '  · checking'],
  't.revised': ['  · ✎ 검증 후 고침', '  · ✎ 確認して修正', '  · ✎ revised after check'],
  't.unsure': ['  ⚠️ 뜻이 다를 수 있음', '  ⚠️ 意味が違うかも', '  ⚠️ meaning may differ'],
  't.copySrc': ['원문 복사', '原文コピー', 'Copy source'],
  't.copyTgt': ['번역 복사', '訳文コピー', 'Copy translation'],
  't.copiedSrc': ['원문을 복사했어요', '原文をコピーしました', 'Source copied'],
  't.copiedTgt': ['번역문을 복사했어요', '訳文をコピーしました', 'Translation copied'],
  't.placeholder': ['{lang}로 입력', '{lang}で入力', 'Type in {lang}'],
  't.dirHint': ['번역 방향 바꾸기', '翻訳の向きを切り替え', 'Switch direction'],
  't.translate': ['번역', '翻訳', 'Translate'],
  't.stop': ['■ 말 끝내기', '■ 話し終わり', '■ Done'],
  't.sayNow': ['{lang}로 말하세요… 끝나면 버튼을 다시 누르세요', '{lang}で話してください… 終わったらもう一度押してください', 'Speak in {lang}… tap again when done'],
  't.transcribing': ['받아쓰는 중…', '文字起こし中…', 'Transcribing…'],
  't.translating': ['번역 중…', '翻訳中…', 'Translating…'],
  't.noSpeech': ['말소리를 알아듣지 못했어요. 조금 더 크게 다시 말해 주세요.', '聞き取れませんでした。もう少し大きな声でもう一度どうぞ。', 'Didn’t catch that. Please speak a bit louder.'],
  't.micPerm': ['마이크 권한이 필요해요. 설정 > 앱에서 마이크를 허용해 주세요.', 'マイクの許可が必要です。設定 > アプリでマイクを許可してください。', 'Microphone permission is needed. Allow it in Settings > Apps.'],
  't.recFail': [
    '녹음을 시작하지 못했어요. 설정에서 음성 인식을 Whisper로 바꿔 보세요.',
    '録音を開始できませんでした。設定で音声認識をWhisperに変えてみてください。',
    'Couldn’t start recording. Try switching speech recognition to Whisper in Settings.',
  ],

  // 지우기
  'c.title': ['대화 지우기', '会話を消去', 'Clear conversation'],
  'c.msg': ['골라서 지우거나 전체를 지울 수 있어요.', '選んで消すか、すべて消すことができます。', 'Delete selected items or everything.'],
  'c.pick': ['골라서 지우기', '選んで消去', 'Select items'],
  'c.all': ['전체 지우기', 'すべて消去', 'Delete all'],
  'c.cancel': ['취소', 'キャンセル', 'Cancel'],
  'c.allConfirm': ['화면의 대화와 저장된 기록을 모두 지울까요?', '画面の会話と保存された履歴をすべて消しますか？', 'Delete all messages and saved history?'],
  'c.selHint': ['지울 대화를 눌러서 고르세요', '消したい会話をタップして選んでください', 'Tap messages to select them'],
  'c.delN': ['{n}개 지우기', '{n}件を消去', 'Delete {n}'],

  // 튜토리얼
  'tut.mic': [
    '말하는 사람의 언어 버튼을 누르고 말한 뒤, 다시 누르면 상대 언어로 번역돼요.',
    '話す人の言語ボタンを押して話し、もう一度押すと相手の言語に翻訳されます。',
    'Tap the speaker’s language, talk, then tap again to translate into the other language.',
  ],
  'tut.input': [
    '글로 입력해도 돼요. 왼쪽 버튼(예: 한→日)을 누르면 번역 방향이 바뀌어요.',
    '文字で入力してもOK。左のボタン（例：日→韓）で翻訳の向きを切り替えます。',
    'You can also type. The left button (e.g. KO→JA) switches the direction.',
  ],
  'tut.switch': [
    '후리가나: 일본어 한자 위에 읽는 법 표시\n읽기: 번역문을 소리 내어 읽기\n문맥: 앞 대화를 참고해 더 자연스럽게 번역',
    'ふりがな：漢字の上に読み方を表示\n読み上げ：訳文を声で読む\n文脈：前の会話を参考に自然に翻訳',
    'Furigana: show readings above kanji\nRead aloud: speak the translation\nContext: use earlier messages for more natural results',
  ],
  'tut.tools': [
    '대화 지우기와 설정이에요. 설정에서 화면 언어, 모델, 이 안내를 다시 볼 수 있어요.',
    '会話の消去と設定です。設定で表示言語やモデルの変更、この案内の再表示ができます。',
    'Clear and Settings. In Settings you can change the language and models, or replay this guide.',
  ],
  'tut.list': [
    '번역 기록이 여기에 쌓여요. 복사·듣기 버튼이 있고, 길게 누르면 골라서 지울 수 있어요.',
    '翻訳の履歴がここに並びます。コピー・再生ボタンがあり、長押しで選んで消せます。',
    'Your translations appear here, with copy and play buttons. Long-press to select and delete.',
  ],
  'tut.next': ['다음', '次へ', 'Next'],
  'tut.skip': ['건너뛰기', 'スキップ', 'Skip'],
  'tut.done': ['시작하기', 'はじめる', 'Start'],

  // 모델 이름
  'm.device-asr': ['기기 내장 음성 인식 (기본 · 빠름)', '端末内蔵の音声認識（標準・高速）', 'Built-in speech recognition (default · fast)'],
  'm.whisper-base-q5': ['Whisper base (가벼움)', 'Whisper base（軽量）', 'Whisper base (light)'],
  'm.whisper-small-q5': ['Whisper small', 'Whisper small', 'Whisper small'],
  'm.whisper-turbo-q5': ['Whisper large-v3-turbo (고정확도)', 'Whisper large-v3-turbo（高精度）', 'Whisper large-v3-turbo (accurate)'],
  'm.gemma4-e2b-ko-lora-q4': ['Gemma 4 E2B 한일 특화 (기본 · 권장)', 'Gemma 4 E2B 日韓特化（標準・おすすめ）', 'Gemma 4 E2B Korean–Japanese tuned (default)'],
  'm.gemma4-e2b-q4': ['Gemma 4 E2B 원본', 'Gemma 4 E2B オリジナル', 'Gemma 4 E2B original'],
  'm.size': ['약 {mb}MB', '約{mb}MB', 'about {mb} MB'],
  'm.builtin': ['기기 제공 · 받을 파일 없음', '端末に内蔵・ダウンロード不要', 'Built into the phone · nothing to download'],
};

export type T = (key: string, vars?: Record<string, string | number>) => string;

export function makeT(lang: UiLang): T {
  const i = lang === 'ja' ? 1 : lang === 'en' ? 2 : 0;
  return (key, vars) => {
    let s = D[key]?.[i] ?? D[key]?.[0] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
}

/** 폰에 설정된 언어로 화면 언어 기본값을 고른다 */
export function deviceUiLang(): UiLang {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
    if (loc.startsWith('ko')) return 'ko';
    if (loc.startsWith('ja')) return 'ja';
    return 'en';
  } catch {
    return 'ko';
  }
}

/** 크기 표시 (MB → GB) */
export const sizeText = (mb: number) => (mb >= 1000 ? `${(mb / 1000).toFixed(1)}GB` : `${mb}MB`);
