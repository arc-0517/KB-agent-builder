"""프로젝트(만들고 있는 에이전트) 저장 — data/projects/<id>.json 파일 하나에 하나씩.

한 프로젝트에 담기는 것
- intake: 처음 입력한 요구사항
- messages: 설계 대화 (user / assistant)
- design: 지금 설계안 (JSON), design_version: 설계가 바뀔 때마다 1씩 증가
- code: 마지막으로 만든 코드와 검사 결과 (만든 시점의 design_version을 함께 저장)
"""

from __future__ import annotations

import json
import os
import secrets
import threading
import time
from pathlib import Path

from .settings import DATA_DIR

PROJECTS_DIR = DATA_DIR / "projects"
_lock = threading.RLock()


class NotFound(Exception):
    pass


def _path(pid: str) -> Path:
    if not pid or not all(c.isalnum() or c in "-_" for c in pid):
        raise NotFound(pid)
    return PROJECTS_DIR / f"{pid}.json"


def _now() -> float:
    return round(time.time(), 3)


def new_id() -> str:
    return "p" + secrets.token_hex(5)


def stage(p: dict) -> str:
    """사이드바·머리글에 보여줄 단계."""
    code = p.get("code")
    if code:
        if code.get("design_version") != p.get("design_version"):
            return "stale"
        return "code" if code.get("ok") else "code_issue"
    if p.get("design"):
        return "ready" if p.get("status") == "ready" else "design"
    return "intake"


STAGE_LABELS = {
    "intake": "요구사항",
    "design": "설계 협의 중",
    "ready": "설계 확정 가능",
    "code": "코드 완료",
    "code_issue": "코드 확인 필요",
    "stale": "설계 변경됨",
}


def summary(p: dict) -> dict:
    st = stage(p)
    return {"id": p["id"], "name": p.get("name") or "새 에이전트", "updated": p.get("updated"),
            "created": p.get("created"), "stage": st, "stage_label": STAGE_LABELS[st],
            "example": bool(p.get("example"))}


def create(name: str, intake: dict, first_message: str, example: bool = False) -> dict:
    now = _now()
    p = {
        "id": new_id(),
        "name": name.strip()[:60] or "새 에이전트",
        "created": now,
        "updated": now,
        "intake": intake,
        "messages": [{"role": "user", "content": first_message, "intake": True, "ts": now}],
        "design": None,
        "design_version": 0,
        "status": "discussing",
        "code": None,
        "example": example,
    }
    save(p)
    return p


def get(pid: str) -> dict:
    path = _path(pid)
    with _lock:
        if not path.exists():
            raise NotFound(pid)
        return json.loads(path.read_text(encoding="utf-8"))


def save(p: dict, touch: bool = True) -> dict:
    if touch:
        p["updated"] = _now()
    path = _path(p["id"])
    with _lock:
        PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(p, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, path)
    return p


def delete(pid: str) -> None:
    path = _path(pid)
    with _lock:
        if path.exists():
            path.unlink()


def list_all() -> list[dict]:
    out = []
    with _lock:
        if not PROJECTS_DIR.exists():
            return []
        for f in PROJECTS_DIR.glob("*.json"):
            try:
                out.append(summary(json.loads(f.read_text(encoding="utf-8"))))
            except (json.JSONDecodeError, OSError, KeyError):
                continue
    out.sort(key=lambda x: x.get("updated") or 0, reverse=True)
    return out


def for_client(p: dict) -> dict:
    """브라우저로 보낼 프로젝트 — 노트북(ipynb)처럼 큰 값은 뺍니다 (다운로드로 받음)."""
    out = dict(p)
    if p.get("code"):
        code = dict(p["code"])
        code.pop("ipynb", None)
        out["code"] = code
    s = summary(p)
    out["stage"] = s["stage"]
    out["stage_label"] = s["stage_label"]
    return out
