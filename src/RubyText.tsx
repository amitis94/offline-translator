import { useEffect, useState } from 'react';
import { Text, View, type TextStyle } from 'react-native';
import { toRuby, type RubySeg } from './furigana';

/** 일본어 문장의 한자 위에 히라가나 읽기를 작게 띄워 보여 준다. 사전이 없으면 일반 텍스트로 보인다. */
export function RubyText({ text, style }: { text: string; style: TextStyle }) {
  const [segs, setSegs] = useState<RubySeg[] | null>(null);

  useEffect(() => {
    let alive = true;
    setSegs(null);
    toRuby(text)
      .then((r) => alive && setSegs(r))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [text]);

  if (!segs) return <Text style={style}>{text}</Text>;
  const size = (style.fontSize as number) ?? 16;
  const base = Math.round(size * 0.5);
  const lineH = Math.round(size * 0.6);
  const rubyStyle: TextStyle = { fontSize: base, color: '#6B7280', lineHeight: lineH };
  // 읽기가 한자보다 길면(예: 頑張 → がんば) 글자를 줄여 한자 폭 안에 넣는다.
  // 그래도 넘치면 양옆으로 살짝 걸치게 해서 한자 사이 간격이 벌어지지 않게 한다.
  const fitRuby = (ruby: string, baseText: string): TextStyle => {
    const baseW = baseText.length * size; // 한자는 글자 폭 ≈ 글자 크기
    const fs = Math.max(Math.round(size * 0.32), Math.min(base, Math.floor(baseW / ruby.length)));
    const over = Math.max(0, ruby.length * fs - baseW);
    return { ...rubyStyle, fontSize: fs, marginHorizontal: -over / 2, textAlign: 'center' };
  };

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' }}>
      {segs.flatMap((seg, i) =>
        seg.ruby
          ? [
              <View key={i} style={{ alignItems: 'center' }}>
                <Text style={fitRuby(seg.ruby, seg.base)} numberOfLines={1}>
                  {seg.ruby}
                </Text>
                <Text style={style}>{seg.base}</Text>
              </View>,
            ]
          : // 가나 덩어리는 글자 단위로 쪼개 줄바꿈이 자연스럽게 되도록 한다
            Array.from(seg.base).map((ch, j) => (
              <View key={`${i}-${j}`}>
                <Text style={rubyStyle}> </Text>
                <Text style={style}>{ch}</Text>
              </View>
            )),
      )}
    </View>
  );
}
