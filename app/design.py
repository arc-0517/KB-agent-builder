"""설계 대화 응답 해석과 설계안 정리."""

from __future__ import annotations

import json
import re

NODE_KINDS = {"rule", "llm", "router", "agent", "evaluator", "human", "orchestrator",
              "worker", "supervisor", "subgraph", "tools", "function"}
EDGE_TYPES = {"normal", "conditional", "command", "send"}
_IDENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


# ── 응답 태그 해석 ──────────────────────────────────────────────────────
def _between(raw: str, tag: str) -> str | None:
    m = re.search(rf"<{tag}>(.*?)</{tag}>", raw, re.S)
    if m:
        return m.group(1).strip()
    m = re.search(rf"<{tag}>(.*)$", raw, re.S)   # 닫는 태그가 잘린 경우
    if m:
        return m.group(1).strip()
    return None


def reply_so_far(raw: str) -> str:
    """스트리밍 중인 원문에서 지금까지의 <reply> 내용만 꺼냅니다."""
    start = raw.find("<reply>")
    if start < 0:
        # 태그 없이 바로 답하는 모델 대비: 다른 태그가 나오기 전까지를 답으로 봅니다
        if "<" in raw[:20] or not raw.strip():
            return ""
        cut = min([i for i in (raw.find("<questions>"), raw.find("<design>")) if i >= 0], default=len(raw))
        return raw[:cut]
    body = raw[start + len("<reply>"):]
    end = body.find("</reply>")
    if end >= 0:
        return body[:end]
    # 닫는 태그가 쓰이는 중일 수 있으니 끝의 '<'부터는 보류
    lt = body.rfind("<")
    if lt >= 0 and len(body) - lt < 9:
        body = body[:lt]
    return body


def loads_loose(text: str):
    """모델이 만든 JSON을 너그럽게 읽습니다 (코드 블록, 뒤에 붙은 쉼표 등)."""
    if text is None:
        return None
    t = text.strip()
    t = re.sub(r"^```(?:json)?\s*", "", t)
    t = re.sub(r"\s*```$", "", t)
    candidates = [t]
    for opener, closer in (("{", "}"), ("[", "]")):
        i, j = t.find(opener), t.rfind(closer)
        if i >= 0 and j > i:
            candidates.append(t[i:j + 1])
    for c in candidates:
        for attempt in (c, re.sub(r",\s*([}\]])", r"\1", c)):
            try:
                return json.loads(attempt)
            except (json.JSONDecodeError, TypeError):
                continue
    raise ValueError("JSON을 읽지 못했습니다")


def parse_turn(raw: str) -> dict:
    reply = _between(raw, "reply")
    if reply is None:
        # 형식을 지키지 않은 응답 — 태그가 나오기 전까지를 답으로 씁니다
        cut = min([i for i in (raw.find("<questions>"), raw.find("<design>"), raw.find("<status>")) if i >= 0],
                  default=len(raw))
        reply = raw[:cut].strip()

    questions = []
    q_raw = _between(raw, "questions")
    if q_raw:
        try:
            parsed = loads_loose(q_raw)
            if isinstance(parsed, list):
                questions = parsed
        except ValueError:
            questions = []

    design, design_error = None, None
    d_raw = _between(raw, "design")
    if d_raw and "unchanged" not in d_raw[:40].lower():
        try:
            parsed = loads_loose(d_raw)
            if isinstance(parsed, dict):
                design = parsed
        except ValueError as e:
            design_error = str(e)

    status_raw = (_between(raw, "status") or "").lower()
    status = "ready" if "ready" in status_raw else "discussing"
    return {
        "reply": reply.strip(),
        "questions": normalize_questions(questions),
        "design": design,
        "design_error": design_error,
        "status": status,
    }


def normalize_questions(questions: list) -> list[dict]:
    out = []
    for i, q in enumerate(questions[:3]):
        if not isinstance(q, dict) or not q.get("question"):
            continue
        options = [str(o) for o in (q.get("options") or []) if str(o).strip()][:5]
        rec = str(q.get("recommended") or "")
        out.append({
            "id": str(q.get("id") or f"q{i + 1}"),
            "question": str(q["question"]),
            "options": options,
            "recommended": rec if rec in options else "",
        })
    return out


# ── 설계안 정리 ─────────────────────────────────────────────────────────
def _end_id(x: str) -> str:
    s = str(x or "").strip()
    low = s.lower()
    if low in ("start", "__start__"):
        return "START"
    if low in ("end", "__end__"):
        return "END"
    return s


def _as_list(v) -> list:
    if v is None:
        return []
    if isinstance(v, list):
        return v
    return [v]


def normalize_design(d: dict, previous: dict | None = None) -> dict:
    d = dict(d or {})
    out = {
        "name": str(d.get("name") or (previous or {}).get("name") or "새 에이전트"),
        "summary": str(d.get("summary") or ""),
        "state_class": str(d.get("state_class") or "AgentState"),
        "state": [],
        "nodes": [],
        "edges": [],
        "tools": [],
        "memory": {"checkpointer": False, "store": False, "note": ""},
        "human_in_loop": [],
        "guardrails": [],
        "sample_input": d.get("sample_input") if isinstance(d.get("sample_input"), dict) else {},
        "flow": [str(x) for x in _as_list(d.get("flow")) if str(x).strip()],
        "open_questions": [str(x) for x in _as_list(d.get("open_questions")) if str(x).strip()],
    }
    if not _IDENT.match(out["state_class"]):
        out["state_class"] = "AgentState"

    for f in _as_list(d.get("state")):
        if not isinstance(f, dict) or not f.get("name"):
            continue
        out["state"].append({
            "name": str(f["name"]),
            "label": str(f.get("label") or ""),
            "type": str(f.get("type") or "str"),
            "reducer": str(f.get("reducer") or ""),
            "role": str(f.get("role") or "internal"),
            "desc": str(f.get("desc") or ""),
        })

    seen = set()
    for n in _as_list(d.get("nodes")):
        if not isinstance(n, dict) or not n.get("id"):
            continue
        nid = re.sub(r"[^A-Za-z0-9_]", "_", str(n["id"]).strip())
        if not nid or nid in seen or nid in ("START", "END"):
            continue
        seen.add(nid)
        kind = str(n.get("kind") or "llm").lower()
        if kind not in NODE_KINDS:
            kind = "llm"
        out["nodes"].append({
            "id": nid,
            "label": str(n.get("label") or nid),
            "kind": kind,
            "role": str(n.get("role") or ""),
            "decision": str(n.get("decision") or ""),
            "reads": [str(x) for x in _as_list(n.get("reads"))],
            "writes": [str(x) for x in _as_list(n.get("writes"))],
            "tools": [str(x) for x in _as_list(n.get("tools"))],
            "concepts": [str(x) for x in _as_list(n.get("concepts"))],
        })

    valid = seen | {"START", "END"}
    edge_keys = set()
    for e in _as_list(d.get("edges")):
        if not isinstance(e, dict):
            continue
        src, dst = _end_id(e.get("from") or e.get("source")), _end_id(e.get("to") or e.get("target"))
        if src not in valid or dst not in valid or src == "END" or dst == "START":
            continue
        etype = str(e.get("type") or "normal").lower()
        if etype not in EDGE_TYPES:
            etype = "conditional" if (e.get("condition") or e.get("label")) else "normal"
        key = (src, dst)
        if key in edge_keys:
            continue
        edge_keys.add(key)
        out["edges"].append({
            "from": src, "to": dst, "type": etype,
            "label": str(e.get("label") or ""),
            "condition": str(e.get("condition") or ""),
        })

    for t in _as_list(d.get("tools")):
        if not isinstance(t, dict) or not t.get("name"):
            continue
        name = re.sub(r"[^A-Za-z0-9_]", "_", str(t["name"]).strip())
        args = []
        for a in _as_list(t.get("args")):
            if isinstance(a, dict) and a.get("name"):
                args.append({"name": str(a["name"]), "type": str(a.get("type") or "str"), "desc": str(a.get("desc") or "")})
        out["tools"].append({
            "name": name,
            "label": str(t.get("label") or name),
            "description": str(t.get("description") or ""),
            "args": args,
            "returns": str(t.get("returns") or ""),
            "real_api": str(t.get("real_api") or ""),
            "used_by": [str(x) for x in _as_list(t.get("used_by"))],
        })

    mem = d.get("memory") if isinstance(d.get("memory"), dict) else {}
    out["memory"] = {
        "checkpointer": bool(mem.get("checkpointer")),
        "store": bool(mem.get("store")),
        "note": str(mem.get("note") or ""),
    }
    for h in _as_list(d.get("human_in_loop")):
        if isinstance(h, dict) and h.get("node"):
            out["human_in_loop"].append({"node": str(h["node"]), "type": str(h.get("type") or "dynamic"),
                                         "when": str(h.get("when") or "")})
    if out["human_in_loop"]:
        out["memory"]["checkpointer"] = True
    for g in _as_list(d.get("guardrails")):
        if isinstance(g, dict) and (g.get("type") or g.get("note")):
            out["guardrails"].append({"type": str(g.get("type") or ""), "target": str(g.get("target") or ""),
                                      "note": str(g.get("note") or "")})
    return out


def design_concepts(design: dict) -> list[str]:
    ids = []
    for n in design.get("nodes", []):
        for c in n.get("concepts", []):
            c = str(c).strip().upper()
            if re.match(r"^W[12]-0[1-9]$", c) and c not in ids:
                ids.append(c)
    return sorted(ids)


def turn_for_history(msg: dict) -> str:
    """이전 AI 응답을 다음 요청의 대화 기록으로 넣을 때 — 설계 JSON은 빼고 답과 질문만."""
    text = msg.get("reply", "")
    qs = msg.get("questions") or []
    if qs:
        text += "\n\n(질문)\n" + "\n".join(f"- {q['question']} 선택지: {', '.join(q['options'])}" for q in qs)
    return text
