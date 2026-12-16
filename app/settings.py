"""설정 저장 — AI 제공사, API Key, 모델.

설정은 data/settings.json에 저장합니다. 이 폴더는 .gitignore에 들어 있어 git에 올라가지 않습니다.
"""

import json
import os
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SETTINGS_FILE = DATA_DIR / "settings.json"

PROVIDERS = {
    "openai": {
        "label": "OpenAI (GPT)",
        "env": "OPENAI_API_KEY",
        "key_prefix": "sk-",
        "install": '"langchain[openai]"',
        # 모델 목록을 불러오지 못할 때 보여줄 기본 목록
        "fallback_chat_models": ["gpt-4.1", "gpt-4o", "gpt-4.1-mini", "gpt-4o-mini"],
        "fallback_agent_models": ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4o", "gpt-4.1"],
        "default_agent_model": "gpt-4o-mini",
    },
    "anthropic": {
        "label": "Anthropic (Claude)",
        "env": "ANTHROPIC_API_KEY",
        "key_prefix": "sk-ant-",
        "install": '"langchain[anthropic]"',
        "fallback_chat_models": ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
        "fallback_agent_models": ["claude-haiku-5-5", "claude-sonnet-5-5"],
        "default_agent_model": "claude-haiku-5-5",
    },
}

DEFAULTS = {
    "provider": "openai",
    "api_keys": {"openai": "", "anthropic": ""},
    "chat_model": {"openai": "", "anthropic": ""},
    "agent_model": {"openai": "gpt-4o-mini", "anthropic": "claude-haiku-5-5"},
}

_lock = threading.Lock()


def _merge(base: dict, extra: dict) -> dict:
    out = json.loads(json.dumps(base))
    for k, v in (extra or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k].update({kk: vv for kk, vv in v.items() if vv is not None})
        elif v is not None:
            out[k] = v
    return out


def load() -> dict:
    with _lock:
        if SETTINGS_FILE.exists():
            try:
                saved = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, OSError):
                saved = {}
        else:
            saved = {}
    s = _merge(DEFAULTS, saved)
    if s["provider"] not in PROVIDERS:
        s["provider"] = "openai"
    return s


def save(new_values: dict) -> dict:
    s = _merge(load(), new_values)
    with _lock:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        SETTINGS_FILE.write_text(json.dumps(s, ensure_ascii=False, indent=2), encoding="utf-8")
    return s


def api_key(s: dict, provider: str | None = None) -> str:
    """저장된 키가 없으면 환경 변수(OPENAI_API_KEY 등)를 씁니다."""
    provider = provider or s["provider"]
    key = (s["api_keys"].get(provider) or "").strip()
    if not key:
        key = os.environ.get(PROVIDERS[provider]["env"], "").strip()
    return key


def chat_model(s: dict) -> str:
    p = s["provider"]
    return s["chat_model"].get(p) or PROVIDERS[p]["fallback_chat_models"][0]


def agent_model(s: dict) -> str:
    p = s["provider"]
    return s["agent_model"].get(p) or PROVIDERS[p]["default_agent_model"]


def mask(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 10:
        return "•" * len(key)
    return key[:6] + "•" * 6 + key[-4:]


def public(s: dict) -> dict:
    """브라우저에 보낼 설정 — 키는 가린 값만 보냅니다."""
    p = s["provider"]
    return {
        "provider": p,
        "providers": {k: {"label": v["label"], "key_prefix": v["key_prefix"]} for k, v in PROVIDERS.items()},
        "has_key": {k: bool(api_key(s, k)) for k in PROVIDERS},
        "key_masked": {k: mask(api_key(s, k)) for k in PROVIDERS},
        "key_from_env": {k: (not s["api_keys"].get(k)) and bool(os.environ.get(PROVIDERS[k]["env"])) for k in PROVIDERS},
        "chat_model": {k: s["chat_model"].get(k) or PROVIDERS[k]["fallback_chat_models"][0] for k in PROVIDERS},
        "agent_model": {k: s["agent_model"].get(k) or PROVIDERS[k]["default_agent_model"] for k in PROVIDERS},
        "fallback_models": {k: {"chat": v["fallback_chat_models"], "agent": v["fallback_agent_models"]} for k, v in PROVIDERS.items()},
    }
