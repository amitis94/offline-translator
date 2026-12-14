# 오프라인 번역기 데모 (한국어 · 日本語 · English)

인터넷 없이 휴대폰 안에서만 음성/텍스트를 번역하는 데모 앱입니다.
처음 실행할 때 모델을 한 번 내려받고, 이후에는 비행기 모드에서도 동작합니다.

## 📱 Android 테스트 APK 받기
**[최신 APK 다운로드](https://github.com/amitis94/offline-translator/releases/latest/download/offline-translator.apk)**

폰의 크롬이나 삼성 인터넷에서 github.com에 로그인한 상태로 위 링크를 누르면 바로 받아집니다(비공개 저장소라 GitHub 앱에서는 안 열립니다). 받은 파일을 열고 "출처를 알 수 없는 앱 설치"를 허용하면 설치됩니다. 지난 빌드는 [Releases](https://github.com/amitis94/offline-translator/releases)에 있습니다.

## 구성
| 기능 | 사용 기술 | 모델 (라이선스) |
|---|---|---|
| 앱 | React Native 0.88 + Expo SDK 58 (개발 빌드) | |
| 음성 인식 | 기기 내장 온디바이스 인식(`expo-speech-recognition`) 또는 whisper.cpp (`whisper.rn`) | Whisper base 57MB 기본 / small 190MB / large-v3-turbo 574MB 선택 (MIT) |
| 번역 | llama.cpp (`llama.rn`) | Qwen3-1.7B Q4_K_M, 1.28GB (Apache-2.0) 기본 / 고사양 비교용: Gemma 4 E2B 3.2GB, Qwen3 4B 2.5GB (모두 Apache-2.0) |
| 음성 출력 | OS 내장 TTS (`expo-speech`) | 기기에 한·일·영 음성 데이터 필요 |

타깃: 2024년 엔트리급 (예: 갤럭시 A15/A25, RAM 4~6GB / iPhone SE 3, RAM 4GB). iOS 16.4 이상, Android 8.0(API 26) 이상, arm64.

## 사용법
- 상단에서 두 언어(A, B)를 고릅니다. 누르면 언어가 바뀌고 ⇄ 로 맞바꿉니다.
- 아래 🎤 버튼을 **한 번 누르고** 말한 뒤 **다시 누르면** 받아쓰기 → 번역 → 읽어주기 순으로 진행됩니다. 왼쪽 버튼은 A 언어 화자, 오른쪽은 B 언어 화자용입니다.
- 텍스트 입력은 A → B 방향으로 번역합니다.
- 각 결과에 인식/번역 소요 시간이 표시되어 기기별 속도를 비교할 수 있습니다.

## 빌드
네이티브 모듈을 쓰므로 Expo Go로는 실행되지 않습니다.

### Android
```sh
npm install
npx expo run:android --variant release   # USB로 연결한 폰에 설치
```
Android Studio(SDK, NDK)가 필요합니다. GitHub에 올리면 `.github/workflows/android-apk.yml`이 APK를 만들어 줍니다.

### iOS (Mac + Xcode 필요)
```sh
npm install
npx expo run:ios --device --configuration Release
```
무료 Apple ID로도 본인 기기에 7일간 설치할 수 있습니다. Xcode에서 Signing Team을 지정해야 합니다.

## 알려진 제약
- "실시간"은 문장 단위입니다. 말을 마친 뒤 받아쓰기와 번역이 진행됩니다.
- Android 엔트리급(Mali GPU)은 CPU로 추론합니다. iOS는 Metal GPU를 씁니다.
- 기기에 해당 언어 TTS 음성이 없으면 읽어주기가 동작하지 않습니다 (설정 > 텍스트 음성 변환에서 오프라인 음성 설치).
