# 오프라인 번역기 (한국어 · 日本語)

<div align="center">

**한국어** | [日本語](./README.ja.md) | [English](./README.en.md)

</div>

인터넷 없이 **휴대폰 안에서만** 말과 글을 번역하는 앱입니다.
일본 친구와 마주 앉아 대화하거나 편지를 주고받을 때, 비행기 모드에서도 쓸 수 있도록 만들었습니다.

- 말하면 받아쓰고 번역해서 읽어 줍니다. 두 사람이 각자 자기 언어 버튼을 누르고 말하면 됩니다.
- 긴 편지도 붙여 넣으면 한 번에 번역합니다.
- 일본어 한자 위에 읽는 법(후리가나)을 달아 줍니다.
- 입력한 내용은 폰 밖으로 나가지 않습니다.
- 화면 언어는 한국어 · 日本語 · English 중에서 고를 수 있습니다.

| 내 폰 | 받을 것 |
|---|---|
| **안드로이드** (갤럭시 등) | [Releases](https://github.com/amitis94/offline-translator/releases/latest)에서 `offline-translator.apk` → 아래 [설치하기](#2-설치하기-안드로이드) |
| **아이폰** | 아직 설치 파일이 없어요 (준비 중). 앱스토어에도 없습니다. |

---

## 1. 내 폰에서 쓸 수 있을까? (사양 확인)

번역 모델이 폰 안에서 직접 돌아가기 때문에 **메모리(RAM)가 넉넉한 폰**이 필요합니다.
앱이 번역하는 동안 메모리를 **약 5GB** 씁니다 (갤럭시 S25 Ultra에서 측정).

| 메모리(RAM) | 안드로이드 | 아이폰 |
|---|---|---|
| **12GB 이상** | ✅ 권장. 편하게 쓸 수 있어요 | ✅ 될 것으로 예상 (아직 실기기 미확인) |
| **8GB** | ⭕ 최소 사양. 다른 앱을 닫고 쓰면 됩니다 | △ 될 수도 있음 (미확인) |
| **6GB 이하** | ❌ 번역 모델이 꺼질 가능성이 높아요 | ❌ 어려움 |

그 밖의 조건
- 저장 공간: **약 4GB** 여유 (번역 모델 3.2GB + 사전·음성 데이터)
- 안드로이드: Android 8.0 이상, 64비트(arm64) 폰. 최근 몇 년 안에 나온 폰은 대부분 해당합니다.
- 아이폰: 지금은 **안드로이드용 APK만 배포**합니다. 아이폰은 Mac 시뮬레이터에서만 동작을 확인했고, 실제 아이폰용 배포는 준비 중입니다.

### 대표 기종 예시

**삼성 갤럭시** (RAM은 모두 삼성 공식 자료 기준)

| 기종 | RAM | 판정 | 출처 |
|---|---|---|---|
| 갤럭시 S26 / S26+ | 12GB | ✅ 권장 | [삼성 뉴스룸](https://news.samsung.com/us/samsung-unveils-galaxy-s26-series-the-most-intuitive-galaxy-ai-phone-yet/) |
| 갤럭시 S26 Ultra | 12GB (1TB 모델 16GB) | ✅ 권장 | [삼성 뉴스룸](https://news.samsung.com/us/samsung-unveils-galaxy-s26-series-the-most-intuitive-galaxy-ai-phone-yet/) |
| 갤럭시 S25 / S25+ | 12GB | ✅ 권장 | [삼성 고객지원](https://www.samsung.com/uk/support/mobile-devices/what-are-the-differences-between-the-galaxy-s25-ultra-s25-plus-and-s25/) |
| 갤럭시 S25 Ultra | 12GB (국내 삼성닷컴 전용 1TB 모델 16GB) | ✅ 권장 (S25 Ultra에서 개발·테스트) | [삼성 고객지원](https://www.samsung.com/uk/support/mobile-devices/what-are-the-differences-between-the-galaxy-s25-ultra-s25-plus-and-s25/), [삼성닷컴 16GB 모델](https://org-sec-b2c.samsung.com/sec/smartphones/galaxy-s25-ultra-s938-16-cpo/SM-S938NAKVKOO) |
| 갤럭시 S24 | 8GB | ⭕ 최소 사양 | [삼성 고객지원](https://www.samsung.com/us/support/answer/ANS10000756/) |
| 갤럭시 S24+ / S24 Ultra | 12GB | ✅ 권장 | [삼성 고객지원](https://www.samsung.com/us/support/answer/ANS10000756/) |
| 갤럭시 S23 / S23+ | 8GB | ⭕ 최소 사양 | [삼성 고객지원](https://www.samsung.com/ae/support/mobile-devices/what-is-ram-memory-size-and-internal-memory-of-various-s23-series-variants/) |
| 갤럭시 S23 Ultra | 256GB 모델 8GB, 512GB·1TB 모델 12GB | ⭕ / ✅ | [삼성 고객지원](https://www.samsung.com/ae/support/mobile-devices/what-is-ram-memory-size-and-internal-memory-of-various-s23-series-variants/) |
| 갤럭시 Z 폴드7 | 12GB (1TB 모델 16GB) | ✅ 권장 | [삼성 고객지원](https://www.samsung.com/us/support/answer/ANS10006876/) |
| 갤럭시 Z 플립7 | 12GB | ✅ 권장 | [삼성 고객지원](https://www.samsung.com/us/support/answer/ANS10006876/) |
| 갤럭시 Z 플립7 FE | 8GB | ⭕ 최소 사양 | [삼성 고객지원](https://www.samsung.com/us/support/answer/ANS10006876/) |

갤럭시 A 시리즈 등 다른 기종은 모델마다 RAM이 달라 표에 넣지 않았어요. 삼성도 RAM 구성이 나라·저장 용량에 따라 다를 수 있다고 밝히고 있으니, 아래 방법으로 내 폰의 RAM을 직접 확인해 주세요.

**아이폰**

애플은 아이폰의 RAM 용량을 공식 사양에 공개하지 않습니다 ([참고](https://www.intego.com/mac-security-blog/how-much-ram-is-in-an-iphone-why-apple-doesnt-give-specs/)). 인터넷에 도는 아이폰 RAM 수치는 대부분 출시 전 보도나 분해 결과라서 이 README에는 싣지 않았어요. 아이폰용은 아직 실기기 배포 전이고, 실제 아이폰에서 확인되면 지원 기종을 적겠습니다.

### 내 폰의 RAM 확인하는 법
- **갤럭시:** 설정 → **배터리 및 디바이스 케어** → **메모리**에서 전체 용량(예: 12GB)을 볼 수 있어요. 또는 설정 → 휴대전화 정보에서 **모델 이름**을 보고 위 표에서 찾아 주세요.
- **다른 안드로이드:** 설정 → 휴대전화 정보 (제조사마다 메뉴 이름이 조금 다름)
- **아이폰:** RAM은 설정에 나오지 않고, 애플도 공식 사양에 밝히지 않습니다.

---

## 2. 설치하기 (안드로이드)

1. 폰에서 **[Releases 페이지](https://github.com/amitis94/offline-translator/releases/latest)**를 엽니다.
2. 맨 위 최신 버전에서 `offline-translator.apk`를 눌러 받습니다.
3. 받은 파일을 엽니다. 스토어 밖에서 받은 앱이라 **"출처를 알 수 없는 앱"** 경고가 나옵니다. 경고 창의 **설정**을 누르고 **이 출처 허용**을 켠 뒤 뒤로 돌아갑니다.
   - 경고 창 없이 막히면: 설정 → 애플리케이션 → (오른쪽 위 ⋮) 특별한 접근 → **출처를 알 수 없는 앱 설치** → 파일을 받은 앱(내 파일 또는 Chrome)을 허용
4. **설치**를 누릅니다.
   - "Play 프로텍트" 경고가 뜨면 **세부정보 → 무시하고 설치**를 누르면 됩니다. 이 앱은 인터넷으로 아무것도 보내지 않습니다.
5. 설치가 끝나면 다시 같은 설정에서 **이 출처 허용**을 꺼 두는 게 안전합니다.

> Releases 페이지에 "Pre-release(테스트 빌드)"라고 표시된 것은 개발 중인 버전입니다. 일반 사용자는 **Latest** 표시가 붙은 버전을 받으세요.

## 3. 처음 실행하기

1. 화면 언어(한국어 · 日本語 · English)를 고릅니다.
2. **시작하기**를 누르면 번역 모델(약 3.2GB)을 받습니다. **와이파이에서** 받아 주세요. 10~20분쯤 걸릴 수 있어요.
   - 받는 도중 끊겨도 다시 누르면 받은 데부터 이어서 받습니다.
3. 다 받으면 간단한 사용법 안내가 나옵니다. 그다음부터는 **인터넷 없이** 쓸 수 있어요.

## 4. 쓰는 법

- **대화:** 말하는 사람의 언어 버튼(🎤 한국어 / 🎤 日本語)을 누르고 말한 뒤, 다시 누르면 상대 언어로 번역됩니다.
- **글 번역:** 아래 칸에 입력하고 **번역**을 누릅니다. 왼쪽의 `한→日` 버튼으로 방향을 바꿉니다.
- **스위치:** 후리가나(읽는 법 표시) · 읽기(번역문 소리 내어 읽기) · 문맥(앞 대화를 참고해 더 자연스럽게)
- **지우기:** 골라서 지우거나 전체를 지울 수 있어요. 대화를 길게 눌러도 고를 수 있습니다.
- **설정:** 화면 언어, 음성 인식 방식, 번역 모델, 사용법 다시 보기

### 자주 묻는 것
- **번역이 느려요.** 긴 편지는 1~2분 걸릴 수 있어요 (갤럭시 S25 Ultra에서 편지 한 통 약 86초). 짧은 문장은 몇 초면 됩니다.
- **앱이 갑자기 꺼져요.** 메모리가 부족할 때 생깁니다. 다른 앱을 모두 닫고 다시 실행해 보세요. RAM 8GB 미만 폰에서는 자주 생길 수 있어요.
- **말을 잘 못 알아들어요.** 비행기 모드에서 쓰려면 폰에 언어별 음성 데이터가 있어야 해요. 설정에서 "한국어 음성 받기 / 日本語 음성 받기"를 와이파이에서 한 번 눌러 주세요.
- **대화 기록은 어디에 저장되나요?** 폰 안에만 저장됩니다. 설정에서 저장을 끌 수 있어요.

## 주의
- 번역은 틀릴 수 있습니다. 병원·법률·안전처럼 중요한 상황에서는 꼭 사람에게 확인하세요.

---

## 개발자용 정보

| 기능 | 사용 기술 | 모델 (라이선스) |
|---|---|---|
| 앱 | React Native + Expo (개발 빌드) | |
| 번역 | llama.cpp (`llama.rn`) | Gemma 4 E2B 한일 특화 LoRA Q4_K_M 3.2GB 기본, Gemma 4 E2B 원본 선택 가능 (Apache-2.0) |
| 음성 인식 | 폰 내장 온디바이스 인식(`expo-speech-recognition`) 기본, 대안으로 whisper.cpp(`whisper.rn`) | Whisper base / small / large-v3-turbo (MIT) |
| 음성 출력 | OS 내장 TTS (`expo-speech`) | |
| 후리가나 | kuromoji.js | IPADIC 사전 |

- 번역 품질 장치(용어집, 예문, 출력 문자 제한, 반복 제거 등): `src/quality.ts`, `src/translator.ts`
- 번역 모델 바꾸기: `src/models.ts`의 `MODELS`에 항목을 추가하고 `DEFAULT_MT`를 바꿉니다.
- 번역 품질 평가: `eval/`에 여행 상황 300문장 테스트셋과 채점 도구가 있습니다. [eval/README.md](eval/README.md)
- iOS: GitHub Actions가 Mac의 iPhone 시뮬레이터용 앱(`ios-sim-*` 릴리스)을 만듭니다. 실기기용은 서명이 필요해 아직 없습니다.

## 라이선스
앱 소스 코드는 [MIT](LICENSE)입니다. 앱이 내려받는 모델은 각자의 라이선스를 따릅니다:
Gemma 4 (Apache-2.0), Whisper (MIT). 추론 엔진 llama.cpp·whisper.cpp는 MIT입니다.

