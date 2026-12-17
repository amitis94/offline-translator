"""학생 모델별 채팅 템플릿. 앱(llama.rn)은 GGUF에 들어 있는 템플릿으로 enable_thinking=false 로 부르므로
학습 때도 같은 템플릿·같은 설정으로 글을 만든다. 정답(모델 차례) 부분만 학습하도록 사용자/모델 차례 표시도 돌려준다."""


def family(name: str) -> str:
    n = name.lower()
    if "gemma-4" in n or "gemma4" in n:
        return "gemma-4"
    if "gemma-3" in n or "gemma3" in n:
        return "gemma-3"
    if "qwen" in n:
        return "qwen"
    raise SystemExit(f"모르는 모델 계열: {name} (template.py 에 추가)")


MARKERS = {
    "gemma-4": ("<|turn>user\n", "<|turn>model\n"),
    "gemma-3": ("<start_of_turn>user\n", "<start_of_turn>model\n"),
    "qwen": ("<|im_start|>user\n", "<|im_start|>assistant\n"),
}


def setup_template(name: str, tok):
    fam = family(name)
    if fam.startswith("gemma"):
        from unsloth.chat_templates import get_chat_template
        tok = get_chat_template(tok, chat_template=fam)  # 비사고 템플릿. Gemma 3은 system을 첫 user 차례에 붙인다

    def render(messages):
        kw = {"enable_thinking": False} if fam == "qwen" else {}  # Qwen: 빈 <think></think>가 들어간 앱과 같은 형태
        text = tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=False, **kw)
        return text.removeprefix("<bos>")  # 학습기가 bos를 다시 붙인다

    def prompt(messages):  # 06_ckpt_eval.py: 모델 차례 직전까지
        kw = {"enable_thinking": False} if fam == "qwen" else {}
        return tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True, **kw)

    render.prompt = prompt
    return tok, render, MARKERS[fam]
