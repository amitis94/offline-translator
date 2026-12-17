# オフライン翻訳 (韓国語 · 日本語)

<div align="center">

[한국어](./README.md) | **日本語** | [English](./README.en.md)

</div>

インターネットなしで、**スマホの中だけ**で話し言葉と文章を翻訳するアプリです。
韓国の友だちと向かい合って話すときや、手紙をやり取りするときに、機内モードでも使えるように作りました。

- 話すと文字に起こして翻訳し、読み上げます。2人がそれぞれ自分の言語のボタンを押して話すだけです。
- 長い手紙も貼り付ければまとめて翻訳します。
- 日本語の漢字の上に読み方(ふりがな)を表示します。
- 入力した内容はスマホの外に出ません。
- 表示言語は 한국어 · 日本語 · English から選べます。

| スマホ | ダウンロードするもの |
|---|---|
| **Android** (Galaxyなど) | [Releases](https://github.com/amitis94/offline-translator/releases/latest) から `offline-translator.apk` → 下の [インストール](#2-インストール-android) へ |
| **iPhone** | まだインストール用ファイルはありません(準備中)。App Storeにもありません。 |

---

## 1. 自分のスマホで使える? (動作環境の確認)

翻訳モデルがスマホの中で直接動くため、**メモリ(RAM)に余裕のあるスマホ**が必要です。
翻訳中、アプリは**約5GB**のメモリを使います(Galaxy S25 Ultraで計測)。

| メモリ(RAM) | Android | iPhone |
|---|---|---|
| **12GB以上** | ✅ 推奨。快適に使えます | ✅ 動く見込み(実機は未確認) |
| **8GB** | ⭕ 最低条件。ほかのアプリを閉じて使ってください | △ 動く可能性あり(未確認) |
| **6GB以下** | ❌ 翻訳モデルが落ちる可能性が高いです | ❌ 難しい |

そのほかの条件
- 空き容量: **約4GB** (翻訳モデル3.2GB + 辞書・音声データ)
- Android: Android 8.0以上、64ビット(arm64)のスマホ。ここ数年に発売された機種はほぼ該当します。
- iPhone: 現在は**Android用APKのみ配布**しています。iPhoneはMacのシミュレーターでのみ動作を確認しており、実機向けの配布は準備中です。

### 代表的な機種の例

**Samsung Galaxy** (RAMはすべてSamsungの公式資料による)

| 機種 | RAM | 判定 | 出典 |
|---|---|---|---|
| Galaxy S26 / S26+ | 12GB | ✅ 推奨 | [Samsung Newsroom](https://news.samsung.com/us/samsung-unveils-galaxy-s26-series-the-most-intuitive-galaxy-ai-phone-yet/) |
| Galaxy S26 Ultra | 12GB (1TBモデルは16GB) | ✅ 推奨 | [Samsung Newsroom](https://news.samsung.com/us/samsung-unveils-galaxy-s26-series-the-most-intuitive-galaxy-ai-phone-yet/) |
| Galaxy S25 / S25+ | 12GB | ✅ 推奨 | [Samsungサポート](https://www.samsung.com/uk/support/mobile-devices/what-are-the-differences-between-the-galaxy-s25-ultra-s25-plus-and-s25/) |
| Galaxy S25 Ultra | 12GB (韓国Samsung.com限定の1TBモデルは16GB) | ✅ 推奨 (S25 Ultraで開発・テスト) | [Samsungサポート](https://www.samsung.com/uk/support/mobile-devices/what-are-the-differences-between-the-galaxy-s25-ultra-s25-plus-and-s25/)、[韓国Samsung.com 16GBモデル](https://org-sec-b2c.samsung.com/sec/smartphones/galaxy-s25-ultra-s938-16-cpo/SM-S938NAKVKOO) |
| Galaxy S24 | 8GB | ⭕ 最低条件 | [Samsungサポート](https://www.samsung.com/us/support/answer/ANS10000756/) |
| Galaxy S24+ / S24 Ultra | 12GB | ✅ 推奨 | [Samsungサポート](https://www.samsung.com/us/support/answer/ANS10000756/) |
| Galaxy S23 / S23+ | 8GB | ⭕ 最低条件 | [Samsungサポート](https://www.samsung.com/ae/support/mobile-devices/what-is-ram-memory-size-and-internal-memory-of-various-s23-series-variants/) |
| Galaxy S23 Ultra | 256GBモデル8GB、512GB・1TBモデル12GB | ⭕ / ✅ | [Samsungサポート](https://www.samsung.com/ae/support/mobile-devices/what-is-ram-memory-size-and-internal-memory-of-various-s23-series-variants/) |
| Galaxy Z Fold7 | 12GB (1TBモデルは16GB) | ✅ 推奨 | [Samsungサポート](https://www.samsung.com/us/support/answer/ANS10006876/) |
| Galaxy Z Flip7 | 12GB | ✅ 推奨 | [Samsungサポート](https://www.samsung.com/us/support/answer/ANS10006876/) |
| Galaxy Z Flip7 FE | 8GB | ⭕ 最低条件 | [Samsungサポート](https://www.samsung.com/us/support/answer/ANS10006876/) |

Galaxy Aシリーズなど他の機種はモデルごとにRAMが違うため、表には入れていません。SamsungもRAM構成は国や容量によって異なる場合があるとしているので、下の方法で自分のスマホのRAMを確認してください。

**iPhone**

AppleはiPhoneのRAM容量を公式スペックで公開していません ([参考](https://www.intego.com/mac-security-blog/how-much-ram-is-in-an-iphone-why-apple-doesnt-give-specs/))。ネットで見かけるiPhoneのRAMの数字は、多くが発売前の報道や分解結果なので、このREADMEには載せていません。iPhone版はまだ実機向けに配布しておらず、実機で確認できたら対応機種を記載します。

### 自分のスマホのRAMを確認する方法
- **Galaxy:** 設定 → **バッテリーとデバイスケア** → **メモリ** で総容量(例: 12GB)を確認できます。または 設定 → 端末情報 で**モデル名**を見て上の表で探してください。
- **ほかのAndroid:** 設定 → デバイス情報 (メーカーによってメニュー名が少し違います)
- **iPhone:** RAMは設定に表示されず、Appleも公式スペックで公開していません。

---

## 2. インストール (Android)

1. スマホで **[Releasesページ](https://github.com/amitis94/offline-translator/releases/latest)** を開きます。
2. いちばん上の最新バージョンから `offline-translator.apk` をタップしてダウンロードします。
3. ダウンロードしたファイルを開きます。ストア以外から入手したアプリなので **「提供元不明のアプリ」** の警告が出ます。警告画面の **設定** をタップし、**この提供元を許可** をオンにして戻ります。
   - 警告が出ずにブロックされる場合: 設定 → アプリ → (右上の ⋮) 特別なアクセス → **不明なアプリのインストール** → ダウンロードしたアプリ(マイファイルまたはChrome)を許可
4. **インストール** をタップします。
   - 「Playプロテクト」の警告が出たら、**詳細 → インストールする** をタップしてください。このアプリはインターネットに何も送信しません。
5. インストールが終わったら、同じ設定で **この提供元を許可** をオフに戻しておくと安全です。

> Releasesページで「Pre-release(テスト版)」と表示されているものは開発中のバージョンです。一般の方は **Latest** と表示されたバージョンをダウンロードしてください。

## 3. はじめて起動する

1. 表示言語(한국어 · 日本語 · English)を選びます。
2. **はじめる** を押すと翻訳モデル(約3.2GB)をダウンロードします。**Wi-Fiで**ダウンロードしてください。10〜20分ほどかかることがあります。
   - 途中で切れても、もう一度押せば続きからダウンロードします。
3. 終わると簡単な使い方の案内が出ます。その後は**インターネットなしで**使えます。

## 4. 使い方

- **会話:** 話す人の言語ボタン(🎤 韓国語 / 🎤 日本語)を押して話し、もう一度押すと相手の言語に翻訳されます。
- **文章の翻訳:** 下の欄に入力して **翻訳** を押します。左の `日→韓` ボタンで向きを切り替えます。
- **スイッチ:** ふりがな(読み方を表示) · 読み上げ(訳文を声で読む) · 文脈(前の会話を参考に、より自然に)
- **消去:** 選んで消すか、すべて消すことができます。会話を長押ししても選べます。
- **設定:** 表示言語、音声認識の方式、翻訳モデル、使い方をもう一度見る

### よくある質問
- **翻訳が遅い。** 長い手紙は1〜2分かかることがあります(Galaxy S25 Ultraで手紙1通 約86秒)。短い文なら数秒です。
- **アプリが突然落ちる。** メモリ不足のときに起こります。ほかのアプリをすべて閉じてから再起動してください。RAM 8GB未満のスマホではよく起こる可能性があります。
- **うまく聞き取ってくれない。** 機内モードで使うには、スマホに言語ごとの音声データが必要です。設定の「韓国語の音声を入手 / 日本語の音声を入手」をWi-Fiで一度押してください。
- **会話の履歴はどこに保存される?** スマホの中だけに保存されます。設定で保存をオフにできます。

## ご注意
- 翻訳は間違うことがあります。医療・法律・安全など大切な場面では、必ず人に確認してください。

---

## 開発者向け情報

| 機能 | 使用技術 | モデル (ライセンス) |
|---|---|---|
| アプリ | React Native + Expo (開発ビルド) | |
| 翻訳 | llama.cpp (`llama.rn`) | Gemma 4 E2B 日韓特化 LoRA Q4_K_M 3.2GB が標準、Gemma 4 E2B オリジナルも選択可 (Apache-2.0) |
| 音声認識 | 端末内蔵のオンデバイス認識(`expo-speech-recognition`)が標準、代替として whisper.cpp(`whisper.rn`) | Whisper base / small / large-v3-turbo (MIT) |
| 音声出力 | OS内蔵TTS (`expo-speech`) | |
| ふりがな | kuromoji.js | IPADIC辞書 |

- 翻訳品質の工夫(用語集、例文、出力文字の制限、重複の除去など): `src/quality.ts`, `src/translator.ts`
- 翻訳モデルの変更: `src/models.ts` の `MODELS` に項目を追加し、`DEFAULT_MT` を変更します。
- 翻訳品質の評価: `eval/` に旅行場面の300文テストセットと採点ツールがあります。[eval/README.md](eval/README.md)
- iOS: GitHub ActionsがMacのiPhoneシミュレーター用アプリ(`ios-sim-*` リリース)を作ります。実機用は署名が必要なため、まだありません。

## ライセンス
アプリのソースコードは [MIT](LICENSE) です。アプリがダウンロードするモデルはそれぞれのライセンスに従います:
Gemma 4 (Apache-2.0)、Whisper (MIT)。推論エンジン llama.cpp・whisper.cpp は MIT です。

