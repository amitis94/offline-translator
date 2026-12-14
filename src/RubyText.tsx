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
  const rubyStyle: TextStyle = { fontSize: Math.round(size * 0.5), color: '#6B7280', lineHeight: Math.round(size * 0.6) };

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' }}>
      {segs.flatMap((seg, i) =>
        seg.ruby
          ? [
              <View key={i} style={{ alignItems: 'center' }}>
                <Text style={rubyStyle}>{seg.ruby}</Text>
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
