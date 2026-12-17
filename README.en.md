# Offline Translator (Korean · Japanese)

<div align="center">

[한국어](./README.md) | [日本語](./README.ja.md) | **English**

</div>

An app that translates speech and text between Korean and Japanese **entirely on your phone**, with no internet connection.
It was made for talking face to face with a friend or exchanging letters, and it works even in airplane mode.

- Speak and it transcribes, translates and reads the result aloud. Each person taps their own language button and talks.
- Paste a long letter and it translates the whole thing.
- Shows readings (furigana) above Japanese kanji.
- Nothing you enter ever leaves the phone.
- The app can be shown in 한국어 · 日本語 · English.

| Your phone | What to download |
|---|---|
| **Android** (Galaxy etc.) | `offline-translator.apk` from [Releases](https://github.com/amitis94/offline-translator/releases/latest) → see [Install](#2-install-android) below |
| **iPhone** | No install file yet (in preparation). It isn't on the App Store either. |

---

## 1. Will it run on my phone? (Requirements)

The translation model runs directly on the phone, so you need a phone with **plenty of memory (RAM)**.
While translating, the app uses **about 5 GB** of memory (measured on a Galaxy S25 Ultra).

| Memory (RAM) | Android | iPhone |
|---|---|---|
| **12 GB or more** | ✅ Recommended. Runs comfortably | ✅ Expected to work (not yet tested on a real device) |
| **8 GB** | ⭕ Minimum. Close other apps before use | △ May work (untested) |
| **6 GB or less** | ❌ The translation model is likely to crash | ❌ Unlikely |

Other requirements
- Free storage: **about 4 GB** (3.2 GB translation model + dictionary and voice data)
- Android: Android 8.0 or later, 64-bit (arm64). Almost every phone from the last few years qualifies.
- iPhone: for now **only the Android APK is released**. The iPhone version has only been checked in the Mac simulator; a real-device release is in preparation.

### Example devices

**Samsung Galaxy**

| Model | RAM | Verdict |
|---|---|---|
| Galaxy S25 / S25+ / S25 Ultra | 12 GB (some Ultra 16 GB) | ✅ Recommended (developed and tested on S25 Ultra) |
| Galaxy S24 Ultra | 12 GB | ✅ Recommended |
| Galaxy S24 / S24+ | 8 GB / 12 GB | ⭕ / ✅ |
| Galaxy S23 series | 8 GB (some Ultra 12 GB) | ⭕ Minimum |
| Recent Galaxy Z Fold / Flip | 8–12 GB | Check the RAM of your model |
| Galaxy A series | Mostly 4–8 GB | Only 8 GB models ⭕, lower ❌ |

RAM can differ within the same model (for example by storage size), so please check your own phone's RAM as shown below.

**iPhone** (for reference; not yet released for real devices)

| Model | RAM | Expected |
|---|---|---|
| iPhone 17 Pro / Pro Max / Air, iPhone 18 Pro / Pro Max | 12 GB | ✅ |
| iPhone 15 Pro / Pro Max, all iPhone 16 models, iPhone 17 | 8 GB | △ |
| iPhone 14 series, iPhone 15 / 15 Plus, iPhone 12 / 13 Pro | 6 GB | ❌ |
| iPhone 12 / 13 (standard and mini), iPhone SE (3rd gen) | 4 GB | ❌ |

On iPhone, each app has its own separate memory limit, so RAM size alone can't settle it. This table will be updated once it has been tested on real devices.

### How to check your phone's RAM
- **Galaxy:** Settings → **Battery and device care** → **Memory** shows the total (for example 12 GB). Or check the **model name** under Settings → About phone and find it in the table above.
- **Other Android phones:** Settings → About phone (menu names vary by manufacturer)
- **iPhone:** RAM isn't shown in Settings. Look up the **model name** under Settings → General → About and find it in the table above.

---

## 2. Install (Android)

1. On your phone, open the **[Releases page](https://github.com/amitis94/offline-translator/releases/latest)**.
2. Under the newest version at the top, tap `offline-translator.apk` to download it.
3. Open the downloaded file. Because the app doesn't come from a store, you'll see an **"unknown apps"** warning. Tap **Settings** in the warning, turn on **Allow from this source**, then go back.
   - If it's blocked with no warning: Settings → Apps → (⋮ top right) Special access → **Install unknown apps** → allow the app you downloaded with (My Files or Chrome)
4. Tap **Install**.
   - If a "Play Protect" warning appears, tap **More details → Install anyway**. This app sends nothing over the internet.
5. When it's installed, it's safer to turn **Allow from this source** back off in the same setting.

> Releases marked "Pre-release" are test builds still in development. Most people should download the version marked **Latest**.

## 3. First launch

1. Choose the app language (한국어 · 日本語 · English).
2. Tap **Get started** to download the translation model (about 3.2 GB). Please use **Wi-Fi**. It can take 10–20 minutes.
   - If the download is interrupted, tap again and it continues where it left off.
3. When it's done, a short guide shows how to use the app. From then on it works **without the internet**.

## 4. How to use

- **Conversation:** tap the speaker's language button (🎤 Korean / 🎤 Japanese), talk, then tap again to translate into the other language.
- **Text:** type in the box at the bottom and tap **Translate**. The `KO→JA` button on the left switches the direction.
- **Switches:** Furigana (show readings) · Read aloud (speak the translation) · Context (use earlier messages for more natural results)
- **Clear:** delete selected messages or everything. You can also long-press a message to start selecting.
- **Settings:** app language, speech recognition, translation model, replay the guide

### FAQ
- **Translation is slow.** A long letter can take 1–2 minutes (about 86 seconds for one letter on a Galaxy S25 Ultra). Short sentences take a few seconds.
- **The app suddenly closes.** This happens when memory runs out. Close all other apps and try again. It can happen often on phones with less than 8 GB of RAM.
- **It doesn't understand my speech well.** To use it in airplane mode, the phone needs voice data for each language. In Settings, tap "Get Korean voice / Get Japanese voice" once while on Wi-Fi.
- **Where is my chat history stored?** Only on the phone. You can turn saving off in Settings.

## Please note
- Translations can be wrong. For medical, legal or safety matters, always check with a person.

---

## For developers

| Part | Technology | Model (license) |
|---|---|---|
| App | React Native + Expo (development build) | |
| Translation | llama.cpp (`llama.rn`) | Gemma 4 E2B Korean–Japanese LoRA, Q4_K_M 3.2 GB (default); original Gemma 4 E2B selectable (Apache-2.0) |
| Speech recognition | Built-in on-device recognition (`expo-speech-recognition`) by default, whisper.cpp (`whisper.rn`) as an alternative | Whisper base / small / large-v3-turbo (MIT) |
| Speech output | OS text-to-speech (`expo-speech`) | |
| Furigana | kuromoji.js | IPADIC dictionary |

- Translation quality aids (glossary, examples, output script limits, duplicate removal, etc.): `src/quality.ts`, `src/translator.ts`
- Changing the translation model: add an entry to `MODELS` in `src/models.ts` and change `DEFAULT_MT`.
- Quality evaluation: `eval/` holds a 300-sentence travel test set and scoring tools. See [eval/README.md](eval/README.md).
- iOS: GitHub Actions builds an app for the Mac iPhone Simulator (`ios-sim-*` releases). A real-device build needs signing and isn't available yet.

## License
The app's source code is [MIT](LICENSE). The models the app downloads follow their own licenses:
Gemma 4 (Apache-2.0), Whisper (MIT). The inference engines llama.cpp and whisper.cpp are MIT.

RAM sources: [iPhone RAM list (9to5Mac)](https://9to5mac.com/2023/11/18/iphone-ram-list/),
[iPhone 16 (MacRumors)](https://www.macrumors.com/2024/09/09/all-iphone-16-models-have-8gb-ram/),
[iPhone 17 (MacRumors)](https://www.macrumors.com/2025/09/09/iphone-17-pro-iphone-air-ram-amounts/),
[iPhone 18 Pro (MacRumors)](https://macrumors.com/2026/09/09/iphone-18-pro-and-pro-max-ram/)
