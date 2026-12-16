"""예시 프로젝트 — API Key 없이도 화면(흐름도, 코드, API 교체 가이드)을 먼저 둘러볼 수 있게 미리 만든 프로젝트."""

from __future__ import annotations

import json
from pathlib import Path

from . import codegen, projects
from . import settings as settings_mod
from .design import normalize_design

EXAMPLES_DIR = Path(__file__).resolve().parent.parent / "examples"

EXAMPLES = {
    "loan_limit_consult": {
        "meta": "loan_limit_consult.json",
        "body": "loan_limit_consult_body.py",
    },
}


def list_examples() -> list[dict]:
    out = []
    for eid, ex in EXAMPLES.items():
        meta = json.loads((EXAMPLES_DIR / ex["meta"]).read_text(encoding="utf-8"))
        out.append({"id": eid, "name": meta["name"], "summary": meta["design"].get("summary", "")})
    return out


def load(eid: str, s: dict) -> dict:
    ex = EXAMPLES[eid]
    meta = json.loads((EXAMPLES_DIR / ex["meta"]).read_text(encoding="utf-8"))
    body = (EXAMPLES_DIR / ex["body"]).read_text(encoding="utf-8")
    messages = meta["messages"]
    p = projects.create(meta["name"], meta["intake"], messages[0]["content"], example=True)
    p["messages"] = [dict(m, ts=p["created"]) for m in messages]
    p["design"] = normalize_design(meta["design"])
    p["design_version"] = 1
    p["status"] = "ready"

    # 본문은 고정이고, 환경 설정(API Key 변수, 모델 이름)은 지금 설정의 제공사·에이전트 모델로 붙입니다.
    provider = s["provider"]
    p["code"] = {
        "body": body,
        "provider": provider,
        "agent_model": settings_mod.agent_model(s),
        "chat_model": settings_mod.chat_model(s),
        "design_version": 1,
        "attempts": 0,
    }
    codegen.rebuild_artifacts(p)
    projects.save(p)
    return p
