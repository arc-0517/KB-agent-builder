"""GPT / Claude 호출 — 설계 대화와 코드 작성에 쓰는 앱 자체의 AI.

두 제공사의 공식 SDK(openai, anthropic)를 쓰고, 응답은 글자 단위로 흘려보냅니다(스트리밍).
"""

from __future__ import annotations

import re
from typing import Iterator

from . import settings as settings_mod


class LLMError(Exception):
    """사용자에게 그대로 보여줄 수 있는 한국어 오류."""


def _friendly_error(e: Exception, provider: str, model: str) -> LLMError:
    name = type(e).__name__
    raw = str(e)
    label = settings_mod.PROVIDERS[provider]["label"]
    if name == "AuthenticationError":
        return LLMError(f"{label} API Key가 올바르지 않습니다. 설정에서 키를 다시 확인해 주세요.")
    if name == "PermissionDeniedError":
        return LLMError(f"이 API Key로는 '{model}' 모델을 쓸 권한이 없습니다. 설정에서 다른 모델을 골라 주세요.")
    if name == "NotFoundError":
        return LLMError(f"'{model}' 모델을 찾을 수 없습니다. 설정에서 모델 목록을 다시 불러와 골라 주세요.")
    if name == "RateLimitError":
        if "quota" in raw.lower() or "credit" in raw.lower() or "billing" in raw.lower():
            return LLMError("API 사용 한도(크레딧)를 모두 썼습니다. 결제·한도 설정을 확인해 주세요.")
        return LLMError("요청이 너무 많아 잠시 막혔습니다. 30초쯤 뒤에 다시 시도해 주세요.")
    if name in ("APIConnectionError", "APITimeoutError"):
        return LLMError("AI 서버에 연결하지 못했습니다. 인터넷 연결(사내망이면 외부 접속 허용 여부)을 확인해 주세요.")
    if name == "OverloadedError" or "overloaded" in raw.lower():
        return LLMError("AI 서버가 혼잡합니다. 잠시 뒤에 다시 시도해 주세요.")
    if name == "BadRequestError":
        return LLMError(f"요청이 거절되었습니다: {_short(raw)}")
    return LLMError(f"AI 호출 중 오류가 났습니다 ({name}): {_short(raw)}")


def _short(text: str, n: int = 220) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= n else text[:n] + "…"


def _normalize_messages(messages: list[dict]) -> list[dict]:
    """user/assistant가 번갈아 오도록 같은 역할이 이어지면 합칩니다 (Claude API 규칙)."""
    out: list[dict] = []
    for m in messages:
        role = "assistant" if m["role"] == "assistant" else "user"
        content = m["content"] if isinstance(m["content"], str) else str(m["content"])
        if not content.strip():
            continue
        if out and out[-1]["role"] == role:
            out[-1]["content"] += "\n\n" + content
        else:
            out.append({"role": role, "content": content})
    if out and out[0]["role"] != "user":
        out.insert(0, {"role": "user", "content": "(이어서)"})
    return out


# ── 모델 목록 ─────────────────────────────────────────────────────────
_OPENAI_EXCLUDE = ("audio", "realtime", "tts", "transcribe", "image", "search", "instruct",
                   "embedding", "moderation", "dall-e", "whisper", "davinci", "babbage", "codex", "computer-use")
_DATED = re.compile(r"-\d{4}-\d{2}-\d{2}$|-\d{4}$")


def list_models(provider: str, key: str) -> list[str]:
    if not key:
        raise LLMError("API Key를 먼저 입력해 주세요.")
    try:
        if provider == "openai":
            from openai import OpenAI
            client = OpenAI(api_key=key, timeout=20, max_retries=1)
            ids = [m.id for m in client.models.list()]
            ids = [i for i in ids if i.startswith(("gpt-", "o1", "o3", "o4", "chatgpt-"))]
            ids = [i for i in ids if not any(x in i for x in _OPENAI_EXCLUDE)]
            ids = [i for i in ids if not _DATED.search(i)]
            return sorted(set(ids), key=_openai_sort_key)
        else:
            from anthropic import Anthropic
            client = Anthropic(api_key=key, timeout=20, max_retries=1)
            ids = [m.id for m in client.models.list(limit=100).data]
            return ids  # 최신 모델이 앞에 옵니다
    except LLMError:
        raise
    except Exception as e:  # noqa: BLE001 — SDK 오류를 한국어로 바꿉니다
        raise _friendly_error(e, provider, "") from e


def _openai_sort_key(model_id: str):
    # 많이 쓰는 이름을 앞으로
    order = ["gpt-4.1", "gpt-4o", "gpt-4.1-mini", "gpt-4o-mini", "gpt-5", "gpt-5-mini"]
    if model_id in order:
        return (0, order.index(model_id), model_id)
    return (1, 0, model_id)


CHAT_PREFERENCE = {
    "openai": ["gpt-4.1", "gpt-5.1", "gpt-5", "gpt-4o"],
    "anthropic": ["claude-sonnet-5-5", "claude-opus-5-5", "claude-sonnet-4-6", "claude-sonnet-4-5"],
}
AGENT_PREFERENCE = {
    "openai": ["gpt-4o-mini", "gpt-4.1-mini", "gpt-5-mini"],
    "anthropic": ["claude-haiku-5-5", "claude-haiku-4-5"],
}


def recommend(provider: str, models: list[str], kind: str) -> str:
    prefs = (CHAT_PREFERENCE if kind == "chat" else AGENT_PREFERENCE)[provider]
    for p in prefs:
        if p in models:
            return p
    word = "sonnet" if kind == "chat" else "haiku"
    if provider == "anthropic":
        for m in models:
            if word in m:
                return m
    return models[0] if models else ""


# ── 스트리밍 호출 ───────────────────────────────────────────────────────
def stream_text(s: dict, system: str, messages: list[dict], max_tokens: int = 8000,
                model: str | None = None) -> Iterator[str]:
    provider = s["provider"]
    key = settings_mod.api_key(s)
    model = model or settings_mod.chat_model(s)
    if not key:
        raise LLMError("API Key가 없습니다. 왼쪽 아래 '설정'에서 키를 입력해 주세요.")
    msgs = _normalize_messages(messages)
    if provider == "openai":
        yield from _openai_stream(key, model, system, msgs)
    else:
        yield from _anthropic_stream(key, model, system, msgs, max_tokens)


def complete_text(s: dict, system: str, messages: list[dict], max_tokens: int = 8000) -> str:
    return "".join(stream_text(s, system, messages, max_tokens=max_tokens))


def _openai_stream(key: str, model: str, system: str, msgs: list[dict]) -> Iterator[str]:
    from openai import OpenAI
    client = OpenAI(api_key=key, timeout=300, max_retries=2)
    try:
        stream = client.chat.completions.create(
            model=model,
            messages=[{"role": "system", "content": system}] + msgs,
            stream=True,
        )
        for chunk in stream:
            if chunk.choices and chunk.choices[0].delta and chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content
    except Exception as e:  # noqa: BLE001
        raise _friendly_error(e, "openai", model) from e


def _anthropic_stream(key: str, model: str, system: str, msgs: list[dict], max_tokens: int) -> Iterator[str]:
    from anthropic import Anthropic
    client = Anthropic(api_key=key, timeout=300, max_retries=2)
    budgets = [max_tokens] + [b for b in (8192, 4096) if b < max_tokens]
    for i, budget in enumerate(budgets):
        sent_any = False
        try:
            with client.messages.stream(model=model, max_tokens=budget, system=system, messages=msgs) as stream:
                for text in stream.text_stream:
                    sent_any = True
                    yield text
            return
        except Exception as e:  # noqa: BLE001
            # 모델의 최대 출력 길이보다 큰 max_tokens를 주면 거절됩니다 — 줄여서 다시 시도
            if (not sent_any and type(e).__name__ == "BadRequestError"
                    and "max_tokens" in str(e) and i < len(budgets) - 1):
                continue
            raise _friendly_error(e, "anthropic", model) from e
