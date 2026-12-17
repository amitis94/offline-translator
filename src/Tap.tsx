import { useRef } from 'react';
import { Animated, Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** 짧은 진동 없이 눌림 모양만 (목록 항목처럼 자주 누르는 곳) */
  quiet?: boolean;
};

/**
 * 눌렀다는 걸 은은하게 알려 주는 버튼.
 * 누르는 동안 살짝 작아지고 어두워지며(종이를 꾹 누르는 느낌), 손을 떼면 부드럽게 돌아온다.
 * 기기 설정이 허용하면 아주 짧은 진동(선택 햅틱)도 함께 준다.
 */
// 줄 배치에 쓰이는 값(flex·바깥 여백·위치)은 바깥 눌림 영역에, 모양(배경·안쪽 여백 등)은 안쪽 움직이는 판에 준다
const OUTER = new Set(['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'margin', 'marginHorizontal', 'marginVertical', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginStart', 'marginEnd', 'position', 'top', 'bottom', 'left', 'right', 'zIndex']);
function split(style: StyleProp<ViewStyle>) {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(flat)) (OUTER.has(k) ? outer : inner)[k] = val;
  if (outer.flex !== undefined) inner.flex = 1;
  return { outer: outer as ViewStyle, inner: inner as ViewStyle };
}

export function Tap({ style, quiet, onPressIn, onPressOut, onPress, disabled, children, ...rest }: Props) {
  const { outer, inner } = split(style);
  const v = useRef(new Animated.Value(0)).current;
  const to = (x: number, ms: number) => Animated.timing(v, { toValue: x, duration: ms, useNativeDriver: true }).start();
  return (
    <Pressable
      {...rest}
      style={outer}
      disabled={disabled}
      onPressIn={(e) => {
        to(1, 90);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(0, 180);
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (!quiet) Haptics.selectionAsync().catch(() => {});
        onPress?.(e);
      }}>
      {(state) => (
        <Animated.View
          style={[
            inner,
            {
              transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) }],
              opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.78] }),
            },
          ]}>
          {typeof children === 'function' ? children(state) : children}
        </Animated.View>
      )}
    </Pressable>
  );
}
