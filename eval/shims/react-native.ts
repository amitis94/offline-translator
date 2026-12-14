// 평가용: 앱 코드가 쓰는 react-native 기능 중 번역 경로에 필요한 것만 흉내 낸다.
// 휴대폰과 같은 설정(Android 분기: n_threads 6, GPU 0)을 타도록 OS는 android로 둔다.
export const Platform = { OS: (process.env.EVAL_PLATFORM as 'android' | 'ios') || 'android' };
