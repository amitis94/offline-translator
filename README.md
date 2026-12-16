# 오프라인 번역기 (한국어 · 日本語 · English)

인터넷 없이 **휴대폰 안에서만** 말과 글을 번역하는 앱입니다.
일본 친구와 마주 앉아 대화하거나 편지를 주고받을 때, 비행기 모드에서도 쓸 수 있도록 만들었습니다.

## 📱 Android APK 받기
**[최신 APK 다운로드](https://github.com/amitis94/offline-translator/releases/latest/download/offline-translator.apk)**

받은 파일을 열고 "출처를 알 수 없는 앱 설치"를 허용하면 설치됩니다. 처음 실행할 때 '시작하기'를 누르면
번역 모델(약 3.2GB)을 한 번 받습니다. 와이파이에서 받아 주세요. 그 뒤로는 인터넷이 필요 없습니다.

## 특징
- **완전 오프라인**: 음성 인식과 번역 모두 기기 안에서 처리합니다. 입력한 내용은 어디에도 보내지 않습니다.
- **대면 대화**: 🎤 버튼을 누르고 말한 뒤 다시 누르면 받아쓰기 → 번역 → (선택) 읽어 주기. 양쪽 화자 버튼이 따로 있습니다.
- **앞 대화 문맥**: 같은 대화 안의 직전 몇 마디를 참고해 생략된 주어·지시어를 맞춥니다. 끌 수 있습니다.
- **긴 글**: 편지 같은 긴 글은 문단 단위로 흐름을 살려 번역합니다.
- **후리가나**: 일본어 한자 위에 읽는 법을 표시합니다.

## 구성
| 기능 | 사용 기술 | 모델 (라이선스) |
|---|---|---|
| 앱 | React Native + Expo (개발 빌드) | |
| 번역 | llama.cpp (`llama.rn`) | Gemma 4 E2B Q4_K_M 3.2GB 기본 (Apache-2.0) / 가벼운 기기용 Qwen3 1.7B Q8_0·Q4_K_M (Apache-2.0) |
| 음성 인식 | 기기 내장 온디바이스 인식(`expo-speech-recognition`) 기본, whisper.cpp(`whisper.rn`) 선택 | Whisper base / small / large-v3-turbo (MIT) |
| 음성 출력 | OS 내장 TTS (`expo-speech`) | |
| 후리가나 | kuromoji.js | IPADIC 사전 |

번역 품질을 높이기 위한 장치(용어집, 비슷한 예문 보여 주기, 출력 문자 제한, 반복 문장 제거 등)는 `src/quality.ts`, `src/translator.ts`에 있습니다.
번역 모델을 바꾸려면 `src/models.ts`의 `MODELS`에 항목을 하나 추가하고 `DEFAULT_MT`를 바꾸면 됩니다.

### 권장 사양
- 기본 모델(Gemma 4 E2B): RAM 8GB 이상 (갤럭시 S25 Ultra에서 편지 한 통 약 86초, 앱 메모리 약 5GB)
- RAM 4~6GB 기기: 모델 화면에서 Qwen3 1.7B를 고르세요.
- Android 8.0(API 26) 이상 arm64. iOS는 16.4 이상(직접 빌드 필요).

## 번역 품질 평가
`eval/`에 여행 상황 300문장 테스트셋과, 앱의 번역 코드를 그대로 PC에서 돌려 채점하는 도구가 있습니다.
`src/translator.ts` 등을 바꾸면 GitHub Actions가 자동으로 채점합니다. 자세한 내용은 [eval/README.md](eval/README.md).

## 빌드
네이티브 모듈을 쓰므로 Expo Go로는 실행되지 않습니다.
```sh
npm install
npx expo run:android --variant release   # Android (Android Studio, NDK 필요)
npx expo run:ios --device --configuration Release   # iOS (Mac + Xcode 필요)
```
`main`에 push하면 `.github/workflows/android-apk.yml`이 APK를 만들어 Releases에 올립니다.

## 주의
- 번역은 틀릴 수 있습니다. 병원·법률·안전처럼 중요한 상황에서는 꼭 사람에게 확인하세요.
- 대화 기록은 기기 안에만 저장되며, 앱의 '새 대화' 버튼이나 설정에서 지울 수 있습니다.

## 라이선스
앱 소스 코드는 [MIT](LICENSE)입니다. 앱이 내려받는 모델은 각자의 라이선스를 따릅니다:
Gemma 4 (Apache-2.0), Qwen3 (Apache-2.0), Whisper (MIT). 추론 엔진 llama.cpp·whisper.cpp는 MIT입니다.
