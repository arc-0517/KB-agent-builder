"""수업 개념 읽기 자료와 AI 튜터.

- 읽기 자료: app/lessons.py (개념 설명 · 용어 · 단계별 코드 설명)
- 튜터 근거: app/course_kb.json (수업 노트북을 tools/build_course_kb.py로 변환) + 읽기 자료
- 튜터: 질문 → 수업 자료에서 후보 찾기(키워드) → 작은 모델이 근거 자료 고르기 → 대화 모델이 자료를 근거로 답하기
- 저장: data/tutor.json (튜터 대화)
"""

from __future__ import annotations

import json
import math
import os
import re
import threading
import time
from collections import Counter
from pathlib import Path
from typing import Iterator

from . import llm
from . import settings as settings_mod
from .course_scope import CONCEPT_INDEX, CONCEPTS, OUT_OF_SCOPE
from .lessons import LESSONS

KB_FILE = Path(__file__).resolve().parent / "course_kb.json"
TUTOR_FILE = settings_mod.DATA_DIR / "tutor.json"

_lock = threading.RLock()
_kb: dict | None = None
_index: "_Index | None" = None


# ── 학습 자료 ───────────────────────────────────────────────────────────
def _load_kb() -> dict:
    global _kb
    with _lock:
        if _kb is None:
            try:
                data = json.loads(KB_FILE.read_text(encoding="utf-8"))
            except FileNotFoundError:
                data = {"lessons": []}
            _kb = {l["id"]: l for l in data.get("lessons", [])}
        return _kb


def _lesson_label(cid: str) -> str:
    c = CONCEPT_INDEX[cid]
    return f"{c['week']}주차 {c['notebook'][:2]} {c['title']}"


def _plain(title: str) -> str:
    return re.sub(r"\*\*|`", "", title or "").strip()


def _section_label(cid: str, sec: dict) -> str:
    return f"{_lesson_label(cid)} › {_plain(sec['title'])}"


def _blocks_text(blocks: list[dict]) -> str:
    out = []
    for b in blocks:
        out.append(f"```python\n{b['s']}\n```" if b["t"] == "code" else b["s"])
    return "\n\n".join(out)


def lesson_list() -> list[dict]:
    out = []
    for c in CONCEPTS:
        card = LESSONS.get(c["id"], {})
        out.append({
            "id": c["id"], "week": c["week"], "no": c["notebook"][:2], "notebook": c["notebook"],
            "title": c["title"], "summary": c["summary"], "use_when": c["use_when"],
            "hook": card.get("hook", ""), "keywords": card.get("keywords", []),
        })
    return out


def lesson_detail(cid: str) -> dict | None:
    if cid not in CONCEPT_INDEX:
        return None
    base = next(x for x in lesson_list() if x["id"] == cid)
    card = LESSONS.get(cid, {})
    ids = [c["id"] for c in CONCEPTS]
    i = ids.index(cid)
    return {
        **base,
        "intro": card.get("intro", ""),
        "points": card.get("points", []),
        "terms": card.get("terms", []),
        "steps": [{"code": code, "text": text} for code, text in card.get("steps", [])],
        "pitfalls": card.get("pitfalls", []),
        "prev": ids[i - 1] if i > 0 else None,
        "next": ids[i + 1] if i < len(ids) - 1 else None,
    }


# ── 검색 (키워드 BM25) ──────────────────────────────────────────────────
_STOP = {"print", "return", "import", "from", "the", "and", "for", "in", "if", "else", "def", "class",
         "self", "none", "true", "false", "is", "not", "of", "to", "a", "an", "with", "as", "f"}
# 질문·설명에 흔한 어미 — 두 글자 묶음에서 뺍니다
_STOP_KO = {"하려", "려면", "어떻", "떻게", "나요", "는지", "합니", "니다", "습니", "있나", "되나", "으로", "에서",
            "하는", "해야", "하면", "해서", "에게", "이다", "있는", "없는", "하고", "그리", "리고", "까요", "인가",
            "가요", "세요", "주세", "해주", "알려", "려주", "무엇", "엇인", "인가", "되는", "있습", "였습", "했습",
            "입니", "됩니", "까지", "부터", "에서", "처럼", "같은", "이런", "그런", "다음", "해요", "어요", "을까"}


def _tokens(text: str) -> list[str]:
    text = text.lower()
    out: list[str] = []
    for w in re.findall(r"[a-z_][a-z0-9_]+", text):
        if w in _STOP:
            continue
        out.append(w)
        if "_" in w:
            out.extend(p for p in w.split("_") if len(p) > 2 and p not in _STOP)
    for run in re.findall(r"[가-힣]+", text):
        if len(run) == 1:
            continue
        out.extend(b for b in (run[i:i + 2] for i in range(len(run) - 1)) if b not in _STOP_KO)
    return out


class _Index:
    def __init__(self, chunks: list[dict]):
        self.chunks = chunks
        self.tf: list[Counter] = []
        self.len: list[int] = []
        df: Counter = Counter()
        for c in chunks:
            toks = _tokens(c["title"]) * 3 + _tokens(c["text"])
            tf = Counter(toks)
            self.tf.append(tf)
            self.len.append(len(toks) or 1)
            df.update(tf.keys())
        n = len(chunks) or 1
        self.avg = sum(self.len) / n
        self.idf = {t: math.log(1 + (n - d + 0.5) / (d + 0.5)) for t, d in df.items()}

    def search(self, query: str, k: int = 8, boost: dict[str, float] | None = None,
               only: set[str] | None = None) -> list[tuple[float, dict]]:
        q = Counter(_tokens(query))
        if not q:
            return []
        scored = []
        for i, c in enumerate(self.chunks):
            if only and c["cid"] not in only:
                continue
            tf, dl = self.tf[i], self.len[i]
            s = 0.0
            for t, qn in q.items():
                f = tf.get(t)
                if not f:
                    continue
                s += self.idf.get(t, 0) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * dl / self.avg)) * min(qn, 2)
            if s <= 0:
                continue
            s *= (boost or {}).get(c["cid"], 1.0) * c.get("weight", 1.0)
            scored.append((s, c))
        scored.sort(key=lambda x: -x[0])
        return scored[:k]


def _split_long(text: str, limit: int = 4500) -> list[tuple[str, str]]:
    """긴 섹션은 ### 소제목 기준으로 나눕니다. [(소제목, 본문)]"""
    if len(text) <= limit:
        return [("", text)]
    parts, head, buf, fence = [], "", [], False
    for line in text.split("\n"):
        if line.lstrip().startswith("```"):
            fence = not fence
        m = None if fence else re.match(r"^###\s+(.*)$", line)
        if m and buf:
            parts.append((head, "\n".join(buf)))
            head, buf = m.group(1).strip(), [line]
        else:
            if m:
                head = m.group(1).strip()
            buf.append(line)
    if buf:
        parts.append((head, "\n".join(buf)))
    return parts


def _build_index() -> _Index:
    chunks: list[dict] = []
    for cid, lesson in _load_kb().items():
        if cid not in CONCEPT_INDEX:
            continue
        for sec in lesson["sections"]:
            kind = sec["kind"]
            if kind in ("divider", "toc"):
                continue
            base = {"cid": cid, "sid": sec["id"], "kind": kind, "weight": 0.4 if kind == "setup" else 1.0}
            if kind == "exercise":
                for j, it in enumerate(sec.get("items", [])):
                    text = "\n\n".join(filter(None, [
                        it["q"], it["prompt"], *[f"```python\n{c}\n```" for c in it["code"]],
                        "정답: " + it["answer"] if it["answer"] else "",
                        *[f"```python\n{c}\n```" for c in it["answer_code"]]]))
                    chunks.append({**base, "id": f"{cid}:{sec['id']}.{j}",
                                   "title": f"{_lesson_label(cid)} › 직접 해보기 {_plain(it['q'])}", "text": text})
                continue
            if kind == "selfcheck":
                text = "\n\n".join(f"Q. {it['q']}\nA. {it['a']}" for it in sec.get("items", []))
                chunks.append({**base, "id": f"{cid}:{sec['id']}", "title": f"{_lesson_label(cid)} › Self-check", "text": text})
                continue
            if kind == "practice":
                for j, it in enumerate(sec.get("items", [])):
                    text = f"문제: {it['title']}\n\n{_blocks_text(it['problem'])}\n\n정답:\n\n{_blocks_text(it['answer'])}"
                    chunks.append({**base, "id": f"{cid}:{sec['id']}.{j}",
                                   "title": f"{_section_label(cid, sec)} › {_plain(it['title'])}", "text": text})
                continue
            text = _blocks_text(sec["blocks"])
            for j, (sub, body) in enumerate(_split_long(text)):
                title = _section_label(cid, sec) + (f" › {_plain(sub)}" if sub else "")
                cid_sid = f"{cid}:{sec['id']}" + (f".{j}" if j else "")
                chunks.append({**base, "id": cid_sid, "title": title, "text": body})
    # 개념 읽기 자료(핵심 정리 · 코드 설명)도 검색 대상
    for cid, card in LESSONS.items():
        text = "\n".join([card.get("hook", ""), card.get("intro", ""), *card.get("points", []),
                          *[f"{a}: {b}" for a, b in card.get("terms", [])],
                          *card.get("pitfalls", []),
                          *[f"```python\n{code}\n```\n{expl}" for code, expl in card.get("steps", [])]])
        chunks.append({"cid": cid, "sid": "card", "kind": "card", "weight": 1.1, "id": f"{cid}:card",
                       "title": f"{_lesson_label(cid)} › 핵심 정리", "text": text})
    return _Index(chunks)


def index() -> _Index:
    global _index
    with _lock:
        if _index is None:
            _index = _build_index()
        return _index


def _chunk_by_id(cid_sid: str) -> dict | None:
    return next((c for c in index().chunks if c["id"] == cid_sid), None)


# ── 저장 (튜터 대화) ────────────────────────────────────────────────────
def _read(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def _write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)


def get_messages() -> list[dict]:
    with _lock:
        return _read(TUTOR_FILE, {"messages": []}).get("messages", [])


def _save_messages(msgs: list[dict]) -> None:
    with _lock:
        _write(TUTOR_FILE, {"messages": msgs[-200:]})


def clear_messages() -> None:
    _save_messages([])


# ── 튜터 ────────────────────────────────────────────────────────────────
PLAN_SYSTEM = """당신은 LangChain·LangGraph 수업 자료의 사서입니다. 학생 질문에 답하는 데 필요한 수업 자료를 고릅니다.
JSON 한 개만 출력합니다. 설명 문장은 쓰지 않습니다.
{"concepts": ["W2-08"], "chunks": ["W2-08:s4"], "scope": "in", "query": "interrupt 재개 Command resume"}
- concepts: 관련 수업 개념 id 1~2개 (가장 관련 깊은 것 먼저)
- chunks: 아래 후보 자료 id 중 답의 근거로 쓸 것 0~4개 (후보에 없으면 비워 둠)
- scope: "in"(수업 내용) / "out"(수업 범위 밖) / "chat"(인사·잡담·학습 방법 상담)
- query: 자료를 더 찾을 검색어 (영어 API 이름 + 한국어 핵심어)"""

TUTOR_SYSTEM = """당신은 'KB 금융 실무자를 위한 LangChain·LangGraph 과정'의 AI 튜터입니다. 수강생은 개발자가 아닌 은행 실무자입니다.
수업 범위: 1주차 LangChain (01~06), 2주차 LangGraph (01~09). 아래 [수업 개념 목록] 참고.

답하는 원칙
1. 아래 [수업 자료]를 근거로 답합니다. 자료에 없는 API·옵션·수치를 지어내지 않습니다. 자료로 확인되지 않는 부분은 "수업 자료에서는 확인되지 않습니다"라고 말합니다.
2. 수업 범위 밖의 주제({out_of_scope})면 먼저 "수업에서 다루지 않은 내용"이라고 밝히고, 수업에서 배운 것으로 할 수 있는 방법을 안내합니다.
3. 기본 형식 (질문 성격에 맞게 줄여도 됩니다)
   - 첫 문단: 질문에 대한 핵심 답 2~3문장.
   - **수업 위치**: 어디서 배웠는지 목록으로. 형식: `2주차 08 Human-in-the-Loop › 4. 동적 Interrupt + Command`. [수업 자료]의 제목을 그대로 씁니다.
   - 코드가 이해에 도움이 되면 수업 노트북 코드를 바탕으로 짧은 ```python 블록(25줄 이내)을 보여 주고, 핵심 줄에 한국어 주석을 답니다. 수업 코드 스타일(TypedDict State, 노드는 바꿀 칸만 dict로 반환, init_chat_model, create_agent)을 따릅니다.
   - 은행 업무 예시나 비유로 풀어 줍니다. 전문 용어는 처음 나올 때 괄호로 짧게 설명합니다.
4. 코드 설명을 요청받으면: 코드를 몇 덩어리로 나눠 덩어리마다 무슨 일을 하는지, State의 어떤 칸이 바뀌는지 설명합니다.
5. 에이전트 빌더(이 앱)에 관한 질문이면 흐름도의 노드 종류(규칙·LLM·LLM 라우터·Agent·평가·사람 확인·오케스트레이터·워커·감독자·서브그래프)를 해당 수업 개념과 연결해 설명합니다.
6. 길이는 필요한 만큼만 (코드 제외 보통 300~700자). 비교할 때만 표를 씁니다. 이모지와 감탄사는 쓰지 않습니다. 존댓말로 씁니다.

[수업 개념 목록]
{catalog}"""


def _catalog() -> str:
    lines = []
    for c in CONCEPTS:
        kw = ", ".join(LESSONS.get(c["id"], {}).get("keywords", []))
        lines.append(f"- {c['id']} {c['week']}주차 {c['notebook'][:2]} {c['title']}: {kw}")
    return "\n".join(lines)


def _recent_text(msgs: list[dict], n: int = 4) -> str:
    out = []
    for m in msgs[-n:]:
        who = "학생" if m["role"] == "user" else "튜터"
        out.append(who + ": " + _oneline(m["content"])[:300])
    return "\n".join(out)


def _oneline(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def _parse_json(raw: str) -> dict | None:
    m = re.search(r"\{.*\}", raw, re.S)
    if not m:
        return None
    try:
        v = json.loads(m.group(0))
        return v if isinstance(v, dict) else None
    except json.JSONDecodeError:
        return None


def retrieve(s: dict, question: str, concept_id: str | None, history: list[dict]) -> tuple[list[dict], str]:
    """근거 자료를 고릅니다. (자료 목록, scope)"""
    idx = index()
    prev_user = next((m["content"] for m in reversed(history) if m["role"] == "user"), "")
    boost = {concept_id: 1.35} if concept_id else {}
    query = question + "\n" + prev_user[:200]
    cands = idx.search(query, k=12, boost=boost)
    # 직전 답의 근거 자료도 후보로 (이어지는 질문 대비)
    prev_sources = next((m.get("sources") for m in reversed(history) if m["role"] == "assistant" and m.get("sources")), []) or []
    cand_ids = [c["id"] for _, c in cands]
    for src in prev_sources[:3]:
        ch = _chunk_by_id(src.get("id", ""))
        if ch and ch["id"] not in cand_ids:
            cands.append((0.0, ch))
            cand_ids.append(ch["id"])

    scope = "in"
    chosen: list[dict] = []
    plan = None
    try:
        listing = "\n".join(f"- {c['id']} | {c['title']} | {_oneline(c['text'])[:90]}" for _, c in cands)
        user = (f"[수업 개념]\n{_catalog()}\n\n[후보 자료]\n{listing or '(없음)'}\n\n"
                f"[최근 대화]\n{_recent_text(history) or '(없음)'}\n\n"
                f"[학생이 보고 있는 개념] {concept_id or '없음'}\n\n[질문]\n{question}")
        raw = "".join(llm.stream_text(s, PLAN_SYSTEM, [{"role": "user", "content": user}],
                                      max_tokens=400, model=settings_mod.agent_model(s)))
        plan = _parse_json(raw)
    except llm.LLMError:
        plan = None

    if plan:
        scope = plan.get("scope") if plan.get("scope") in ("in", "out", "chat") else "in"
        for cid_sid in plan.get("chunks") or []:
            ch = _chunk_by_id(str(cid_sid))
            if ch and ch not in chosen:
                chosen.append(ch)
        concepts = [c for c in (plan.get("concepts") or []) if c in CONCEPT_INDEX][:2]
        if concepts and len(chosen) < 4:
            more = idx.search(f"{question} {plan.get('query', '')}", k=6, only=set(concepts))
            for _, ch in more:
                if len(chosen) >= 4:
                    break
                if ch not in chosen:
                    chosen.append(ch)
        # 주 개념의 핵심 정리 카드는 항상 곁들입니다
        if concepts:
            card = _chunk_by_id(f"{concepts[0]}:card")
            if card and card not in chosen:
                chosen.append(card)
    if not chosen and scope != "chat":
        chosen = [c for _, c in cands[:4]]
        if concept_id and not any(c["cid"] == concept_id for c in chosen):
            card = _chunk_by_id(f"{concept_id}:card")
            if card:
                chosen.append(card)
    return chosen[:5], scope


def _material(chunks: list[dict], limit_each: int = 3800, total: int = 15000) -> str:
    out, used = [], 0
    for i, c in enumerate(chunks, 1):
        text = c["text"]
        if len(text) > limit_each:
            text = text[:limit_each] + "\n…(이하 생략)"
        if used + len(text) > total:
            break
        used += len(text)
        out.append(f"[자료 {i}] {c['title']}\n{text}")
    return "\n\n---\n\n".join(out) if out else "(찾은 자료 없음)"


def source_info(c: dict) -> dict:
    concept = CONCEPT_INDEX[c["cid"]]
    title = c["title"].split(" › ", 1)[1] if " › " in c["title"] else c["title"]
    return {"id": c["id"], "cid": c["cid"], "sid": c["sid"], "kind": c["kind"],
            "label": f"{concept['week']}주차 {concept['notebook'][:2]}", "lesson": concept["title"], "title": title}


def chat(s: dict, content: str, concept_id: str | None, view: str | None) -> Iterator[dict]:
    """튜터 대화 한 턴. 이벤트 dict를 차례로 내보냅니다."""
    history = get_messages()
    if concept_id not in CONCEPT_INDEX:
        concept_id = None
    user_msg = {"role": "user", "content": content, "concept": concept_id, "ts": time.time()}
    history_for_llm = history[-12:]

    yield {"type": "status", "text": "수업 자료에서 찾는 중"}
    chunks, scope = retrieve(s, content, concept_id, history)
    sources = [source_info(c) for c in chunks if c["kind"] != "card"]
    yield {"type": "sources", "sources": sources}

    where = ""
    if concept_id:
        c = CONCEPT_INDEX[concept_id]
        where = f"\n\n[학생이 지금 보고 있는 화면] {c['week']}주차 {c['notebook'][:2]} {c['title']} 개념 페이지"
    elif view:
        where = f"\n\n[학생이 지금 보고 있는 화면] {view}"
    system = (TUTOR_SYSTEM.replace("{out_of_scope}", "; ".join(OUT_OF_SCOPE)).replace("{catalog}", _catalog())
              + where + ("\n\n[참고] 이 질문은 수업 범위 밖으로 보입니다." if scope == "out" else "")
              + "\n\n[수업 자료]\n" + _material(chunks))
    msgs = []
    for m in history_for_llm:
        text = m["content"]
        if m["role"] == "assistant" and len(text) > 2500:
            text = text[:2500] + "\n…"
        msgs.append({"role": m["role"], "content": text})
    msgs.append({"role": "user", "content": content})

    yield {"type": "status", "text": "답변을 쓰는 중"}
    answer = ""
    for chunk in llm.stream_text(s, system, msgs, max_tokens=4000):
        answer += chunk
        yield {"type": "delta", "text": chunk}
    answer = answer.strip() or "답변을 받지 못했습니다. 한 번 더 질문해 주세요."
    bot = {"role": "assistant", "content": answer, "sources": sources, "concept": concept_id,
           "model": settings_mod.chat_model(s), "ts": time.time()}
    with _lock:
        msgs_now = get_messages()
        msgs_now.extend([user_msg, bot])
        _save_messages(msgs_now)
    yield {"type": "done", "message": bot, "user": user_msg}
