"""앱(src/translator.ts)의 시스템 프롬프트를 그대로 옮긴 것.
학습 때와 폰에서 쓸 때 프롬프트가 같아야 LoRA 효과가 그대로 나온다.
translator.ts 의 프롬프트를 고치면 이 파일도 같이 고친다. (용어집 힌트·few-shot 예문은 넣지 않는다)"""

ENGLISH = {"ko": "Korean", "ja": "Japanese", "en": "English"}


def style_guide(src: str, tgt: str) -> str:
    if src == "ja" and tgt == "ko":
        return (
            "Style: translate meaning, not word by word, into natural Korean a native speaker would write. "
            "Polite です/ます sentences become 해요체 (~요), plain form becomes 반말. 〜さん becomes 〜 씨. "
            "Sentence endings: ね → ~네요/~죠, よ → ~요/~거든요, かな → ~할까 봐요. Use common Korean words, not Sino-Korean literal readings of kanji. "
            "Keep who-does-what exactly (ご心配をおかけしました = \"걱정 끼쳐 드렸네요\", the writer caused the worry). "
            "〜てください / 〜てくださいね is a request to the reader (送ってください = \"보내 주세요\"), never the writer offering to do it. "
            "〜てしまいました means it happened (笑ってしまいました = \"웃고 말았어요 / 웃음이 터졌어요\"). "
            "Keep the writer's feelings and humor (（笑）, exclamations, emoji) and do not turn them into neutral statements. "
        )
    if src == "ko" and tgt == "ja":
        return (
            "Style: translate meaning into natural Japanese a native speaker would write. "
            "해요체/합니다체 become です/ます, 반말 becomes plain form. 〜 씨/님 become 〜さん. "
            "Use kanji with natural okurigana; keep sentence-final nuance (~네요 → ですね, ~거든요 → んです). "
        )
    return "Style: natural, fluent wording that a native speaker would write. "


def system_prompt(src: str, tgt: str, text: str, letter: bool) -> str:
    s = f"You are a professional {ENGLISH[src]}-to-{ENGLISH[tgt]} translator. "
    s += f"Translate the user's message into natural {ENGLISH[tgt]}. "
    if letter:
        s += ("The text is one part of a longer letter or message. Translate only this part, keeping names, tone and "
              "politeness level consistent with the previous parts. Keep the same line breaks as the source. ")
    else:
        s += "This is a spoken, face-to-face conversation between friends: keep the tone natural and conversational. "
    s += "Keep emojis, emoticons, numbers and URLs exactly as they are; never describe or translate an emoji into words. "
    s += ("Translate names of people and places faithfully (e.g. 교토 = 京都 = Kyoto, 도쿄 = 東京 = Tokyo); "
          "never replace them with a different place or person. ")
    s += f"Write the whole output in {ENGLISH[tgt]} script"
    s += (" (Hangul only; do not leave any Japanese kanji or kana)." if tgt == "ko"
          else " (no Hangul)." if tgt == "ja" else ".")
    s += " " + style_guide(src, tgt)
    if text.rstrip().endswith(("?", "？")):
        s += "The source is a question or request: keep it a question or request in the translation, not a statement. "
    s += "Output only the translation. Do not explain, do not add notes, do not answer questions in the text."
    return s
