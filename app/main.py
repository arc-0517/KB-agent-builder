"""에이전트 빌더 웹 서버 (FastAPI). run.py가 띄웁니다: http://127.0.0.1:8765"""

from __future__ import annotations

import asyncio
import json
import queue
import re
import sys
import threading
import time
import traceback
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from urllib.parse import quote

from fastapi import Body, FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import __version__, codegen, design as design_mod, examples, llm, projects, prompts, run_manager, tutor
from . import settings as settings_mod
from .course_scope import CONCEPTS, OUT_OF_SCOPE

WEB_DIR = Path(__file__).resolve().parent.parent / "web"


@asynccontextmanager
async def lifespan(_app):
    yield
    run_manager.stop_all()   # 서버를 끌 때 실행 중인 에이전트 프로세스도 정리


app = FastAPI(title="에이전트 빌더", version=__version__, docs_url=None, redoc_url=None, lifespan=lifespan)

_generating: set[str] = set()       # 코드를 만드는 중인 프로젝트
_chatting: dict[str, float] = {}    # 설계 대화 응답을 받는 중인 프로젝트 (시작 시각)
_busy_lock = threading.Lock()


# ── 공통 ────────────────────────────────────────────────────────────────
def sse(obj: dict) -> str:
    return "data: " + json.dumps(obj, ensure_ascii=False, default=str) + "\n\n"


# 중간에서 응답을 모았다가 한꺼번에 보내는 프록시(예: Colab의 포트 연결)가 있어도 흘려보내도록
# 처음에 빈 주석을 한 번 크게 보내고, 보낼 것이 없는 동안에는 1초마다 주석(heartbeat)을 보냅니다.
# 화면(api.js)은 "data:"로 시작하지 않는 줄을 무시합니다.
_SSE_PAD = ":" + " " * 4096 + "\n\n"
_SSE_BEAT = ": ping" + " " * 1024 + "\n\n"


def sse_response(gen) -> StreamingResponse:
    async def body():
        loop = asyncio.get_running_loop()
        out: asyncio.Queue = asyncio.Queue()
        stop = threading.Event()
        done = object()

        def put(item):
            try:
                loop.call_soon_threadsafe(out.put_nowait, item)
            except RuntimeError:   # 서버가 꺼지는 중
                pass

        def pump():
            try:
                for item in gen:
                    put(item)
                    if stop.is_set():   # 브라우저가 연결을 끊음 → 다음 yield에서 멈춤 (예전과 같은 동작)
                        break
            except Exception as e:  # noqa: BLE001
                _log_exc("스트리밍")
                put(sse({"type": "error", "error": f"처리 중 오류가 났습니다: {type(e).__name__}: {e}"}))
            finally:
                try:
                    gen.close()
                except Exception:  # noqa: BLE001
                    pass
                put(done)

        threading.Thread(target=pump, daemon=True).start()
        try:
            yield _SSE_PAD
            while True:
                try:
                    item = await asyncio.wait_for(out.get(), timeout=1.0)
                except asyncio.TimeoutError:
                    yield _SSE_BEAT
                    continue
                if item is done:
                    break
                yield item
        finally:
            stop.set()

    return StreamingResponse(body(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"})


def _load(pid: str) -> dict:
    try:
        return projects.get(pid)
    except projects.NotFound:
        raise HTTPException(404, "프로젝트를 찾을 수 없습니다.")


def _log_exc(where: str) -> None:
    print(f"[에이전트 빌더] {where} 오류", file=sys.stderr)
    traceback.print_exc()


@app.middleware("http")
async def no_cache_static(request, call_next):
    resp = await call_next(request)
    if not request.url.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.get("/api/health")
def health():
    try:
        from importlib.metadata import version
        lg = version("langgraph")
        lc = version("langchain")
    except Exception:  # noqa: BLE001
        lg = lc = "?"
    return {"ok": True, "version": __version__, "python": sys.version.split()[0], "langgraph": lg, "langchain": lc}


# ── 설정 ────────────────────────────────────────────────────────────────
class SettingsIn(BaseModel):
    provider: str | None = None
    api_key: str | None = None
    clear_key: bool = False
    chat_model: str | None = None
    agent_model: str | None = None


class TestIn(BaseModel):
    provider: str
    api_key: str | None = None


def _real_key(value: str | None) -> str:
    v = (value or "").strip()
    return "" if (not v or "•" in v) else v


@app.get("/api/settings")
def get_settings():
    return settings_mod.public(settings_mod.load())


@app.post("/api/settings")
def post_settings(body: SettingsIn):
    s = settings_mod.load()
    provider = body.provider or s["provider"]
    if provider not in settings_mod.PROVIDERS:
        raise HTTPException(400, "알 수 없는 제공사입니다.")
    upd: dict = {"provider": provider}
    key = _real_key(body.api_key)
    if key:
        upd["api_keys"] = {provider: key}
    elif body.clear_key:
        upd["api_keys"] = {provider: ""}
    if body.chat_model:
        upd["chat_model"] = {provider: body.chat_model.strip()}
    if body.agent_model:
        upd["agent_model"] = {provider: body.agent_model.strip()}
    return settings_mod.public(settings_mod.save(upd))


@app.post("/api/settings/test")
def test_settings(body: TestIn):
    if body.provider not in settings_mod.PROVIDERS:
        raise HTTPException(400, "알 수 없는 제공사입니다.")
    s = settings_mod.load()
    key = _real_key(body.api_key) or settings_mod.api_key(s, body.provider)
    try:
        models = llm.list_models(body.provider, key)
    except llm.LLMError as e:
        return {"ok": False, "error": str(e)}
    if not models:
        return {"ok": False, "error": "이 키로 쓸 수 있는 대화 모델을 찾지 못했습니다."}
    return {"ok": True, "models": models,
            "recommended": {"chat": llm.recommend(body.provider, models, "chat"),
                            "agent": llm.recommend(body.provider, models, "agent")}}


# ── 수업 범위 ───────────────────────────────────────────────────────────
@app.get("/api/scope")
def scope():
    return {"concepts": CONCEPTS, "out_of_scope": OUT_OF_SCOPE}


# ── 수업 개념 학습 ─────────────────────────────────────────────────────
@app.get("/api/learn")
def learn_home():
    return {"lessons": tutor.lesson_list()}


@app.get("/api/learn/{cid}")
def learn_lesson(cid: str):
    d = tutor.lesson_detail(cid)
    if not d:
        raise HTTPException(404, "수업 개념을 찾을 수 없습니다.")
    return {"lesson": d}


# ── AI 튜터 ─────────────────────────────────────────────────────────────
class TutorIn(BaseModel):
    content: str
    concept_id: str | None = None
    view: str | None = None


_tutoring: dict[str, float] = {}


@app.get("/api/tutor")
def tutor_messages():
    return {"messages": tutor.get_messages(), "busy": bool(_tutoring)}


@app.delete("/api/tutor")
def tutor_clear():
    if _tutoring:
        raise HTTPException(409, "답변을 받는 중입니다. 끝난 뒤에 다시 시도해 주세요.")
    tutor.clear_messages()
    return {"messages": []}


@app.post("/api/tutor/chat")
def tutor_chat(body: TutorIn):
    content = (body.content or "").strip()

    def gen():
        if not content:
            yield sse({"type": "error", "error": "질문을 입력해 주세요."})
            return
        with _busy_lock:
            started = _tutoring.get("t")
            if started and time.time() - started < 300:
                yield sse({"type": "error", "error": "이전 답변을 아직 받는 중입니다.", "restore": content})
                return
            _tutoring["t"] = time.time()
        try:
            s = settings_mod.load()
            for ev in tutor.chat(s, content[:6000], body.concept_id, body.view):
                yield sse(ev)
        except llm.LLMError as e:
            yield sse({"type": "error", "error": str(e), "restore": content})
        except Exception as e:  # noqa: BLE001
            _log_exc("AI 튜터")
            yield sse({"type": "error", "error": f"처리 중 오류가 났습니다: {type(e).__name__}: {e}", "restore": content})
        finally:
            with _busy_lock:
                _tutoring.pop("t", None)

    return sse_response(gen())


# ── 프로젝트 ────────────────────────────────────────────────────────────
@app.get("/api/projects")
def list_projects():
    items = projects.list_all()
    for it in items:
        if it["id"] in _generating:
            it["stage"], it["stage_label"] = "generating", "코드 작성 중"
    return items


@app.post("/api/projects")
def create_project(intake: dict = Body(...)):
    goal = str(intake.get("goal") or "").strip()
    if not goal:
        raise HTTPException(400, "어떤 에이전트를 만들지 적어 주세요.")
    intake = {k: str(v).strip() for k, v in intake.items() if isinstance(v, (str, int, float)) and str(v).strip()}
    name = intake.get("name") or re.sub(r"\s+", " ", goal)[:24]
    p = projects.create(name, intake, prompts.intake_to_message(intake))
    p["name_auto"] = not intake.get("name")
    projects.save(p, touch=False)
    return projects.for_client(p)


@app.get("/api/projects/{pid}")
def get_project(pid: str):
    p = _load(pid)
    out = projects.for_client(p)
    out["generating"] = pid in _generating
    return out


@app.patch("/api/projects/{pid}")
def rename_project(pid: str, body: dict = Body(...)):
    p = _load(pid)
    name = str(body.get("name") or "").strip()
    if name:
        p["name"] = name[:60]
        p["name_auto"] = False
        projects.save(p)
    return projects.for_client(p)


@app.delete("/api/projects/{pid}")
def delete_project(pid: str):
    run_manager.stop(pid)
    projects.delete(pid)
    return {"ok": True}


# ── 설계 대화 ───────────────────────────────────────────────────────────
class ChatIn(BaseModel):
    content: str | None = None
    answers: list[dict] | None = None    # [{"question": ..., "answer": ...}]


def _history(p: dict) -> list[dict]:
    out = []
    for m in p["messages"]:
        if m["role"] == "user":
            out.append({"role": "user", "content": m["content"]})
        else:
            out.append({"role": "assistant", "content": design_mod.turn_for_history(m) or "(설계안 갱신)"})
    return out


def _repair_design(s: dict, system: str, history: list[dict], raw: str) -> dict | None:
    """설계 JSON이 깨졌을 때 한 번만 다시 받아 봅니다."""
    ask = history + [{"role": "assistant", "content": raw},
                     {"role": "user", "content": "방금 응답의 <design> 안 JSON이 올바르지 않습니다. "
                                                 "설명 없이 설계 JSON 전체만 다시 출력하세요."}]
    try:
        fixed = llm.complete_text(s, system, ask, max_tokens=8000)
        d = design_mod.loads_loose(fixed)
        return d if isinstance(d, dict) else None
    except (llm.LLMError, ValueError):
        return None


@app.post("/api/projects/{pid}/chat")
def chat(pid: str, body: ChatIn):
    p = _load(pid)

    def gen():
        if pid in _generating:
            yield sse({"type": "error", "error": "코드를 만드는 중입니다. 끝난 뒤에 이어서 이야기해 주세요."})
            return
        with _busy_lock:
            started = _chatting.get(pid)
            if started and time.time() - started < 300:
                yield sse({"type": "error", "error": "이전 응답을 아직 받는 중입니다."})
                return
            _chatting[pid] = time.time()
        added = False
        try:
            s = settings_mod.load()
            parts = []
            answers = [a for a in (body.answers or []) if isinstance(a, dict) and str(a.get("answer") or "").strip()]
            if answers:
                parts.append("질문에 대한 답:\n" + "\n".join(f"- {a.get('question', '')} → {a['answer']}" for a in answers))
            text = (body.content or "").strip()
            if text:
                parts.append(text)
            if parts:
                p["messages"].append({"role": "user", "content": "\n\n".join(parts), "text": text,
                                      "answers": answers, "ts": time.time()})
                projects.save(p)
                added = True
            elif not p["messages"] or p["messages"][-1]["role"] != "user":
                yield sse({"type": "error", "error": "보낼 내용이 없습니다."})
                return

            provider = s["provider"]
            system = prompts.design_system_prompt(p.get("design"), settings_mod.PROVIDERS[provider]["label"],
                                                  settings_mod.agent_model(s))
            history = _history(p)
            raw, sent, drawing, replied, shown = "", "", False, False, 0.0
            try:
                for chunk in llm.stream_text(s, system, history, max_tokens=8000):
                    raw += chunk
                    r = design_mod.reply_so_far(raw).lstrip()
                    if len(r) > len(sent) and r.startswith(sent):
                        yield sse({"type": "delta", "text": r[len(sent):]})
                        sent = r
                    # 보이는 답이 끝난 뒤에도 AI는 질문과 설계 JSON을 쓰고 있으니, 멈춘 것처럼 보이지 않게 진행 상황을 알립니다
                    if not replied and "</reply>" in raw:
                        replied = True
                        yield sse({"type": "status", "text": "질문과 설계안을 정리하는 중"})
                    if not drawing and "<design>" in raw:
                        drawing = True
                    if drawing and time.time() - shown > 0.8:
                        shown = time.time()
                        n = len(raw) - raw.find("<design>")
                        yield sse({"type": "status", "text": f"설계안을 그리는 중 · {n:,}자"})
            except llm.LLMError as e:
                if added:
                    p["messages"].pop()
                    projects.save(p)
                yield sse({"type": "error", "error": str(e), "restore": text if added else None,
                           "restore_answers": answers if added else None})
                return

            turn = design_mod.parse_turn(raw)
            new_design = turn["design"]
            if new_design is None and turn["design_error"]:
                yield sse({"type": "status", "text": "설계안을 다시 정리하는 중"})
                new_design = _repair_design(s, system, history, raw)

            changed = False
            if new_design:
                normalized = design_mod.normalize_design(new_design, p.get("design"))
                if normalized != p.get("design"):
                    p["design"] = normalized
                    p["design_version"] = int(p.get("design_version") or 0) + 1
                    changed = True
                    if p.get("name_auto") and normalized.get("name"):
                        p["name"] = normalized["name"][:60]

            reply = turn["reply"] or ("설계안을 갱신했습니다. 오른쪽 흐름도를 확인해 주세요." if changed
                                      else "응답을 해석하지 못했습니다. 한 번 더 보내 주세요.")
            msg = {"role": "assistant", "reply": reply, "questions": turn["questions"],
                   "status": turn["status"] if p.get("design") else "discussing",
                   "design_changed": changed, "design_version": p.get("design_version", 0), "ts": time.time()}
            p["messages"].append(msg)
            p["status"] = msg["status"]
            projects.save(p)
            out = projects.for_client(p)
            yield sse({"type": "turn", "message": msg, "project": out})
        except Exception as e:  # noqa: BLE001
            _log_exc("설계 대화")
            yield sse({"type": "error", "error": f"처리 중 오류가 났습니다: {type(e).__name__}: {e}"})
        finally:
            with _busy_lock:
                _chatting.pop(pid, None)

    return sse_response(gen())


# ── 코드 만들기 ─────────────────────────────────────────────────────────
@app.post("/api/projects/{pid}/generate")
def generate(pid: str):
    p = _load(pid)

    def gen():
        if not p.get("design"):
            yield sse({"type": "error", "error": "아직 설계안이 없습니다. 먼저 설계를 이야기해 주세요."})
            return
        s = settings_mod.load()
        if not settings_mod.api_key(s):
            yield sse({"type": "error", "error": "API Key가 없습니다. 왼쪽 아래 '설정'에서 키를 입력해 주세요."})
            return
        with _busy_lock:
            if pid in _generating:
                yield sse({"type": "error", "error": "이미 코드를 만드는 중입니다."})
                return
            _generating.add(pid)
        run_manager.stop(pid)
        q: "queue.Queue[dict | None]" = queue.Queue()

        def work():
            try:
                code = codegen.generate(p, s, q.put)
                code["design_version"] = p.get("design_version", 0)
                code["created"] = time.time()
                fresh = projects.get(pid)
                fresh["code"] = code
                projects.save(fresh)
                out = projects.for_client(fresh)
                q.put({"type": "done", "project": out})
            except llm.LLMError as e:
                q.put({"type": "error", "error": str(e)})
            except projects.NotFound:
                q.put({"type": "error", "error": "프로젝트가 삭제되었습니다."})
            except Exception as e:  # noqa: BLE001
                _log_exc("코드 생성")
                q.put({"type": "error", "error": f"코드 생성 중 오류가 났습니다: {type(e).__name__}: {e}"})
            finally:
                with _busy_lock:
                    _generating.discard(pid)
                q.put(None)

        threading.Thread(target=work, daemon=True).start()
        while True:
            try:
                ev = q.get(timeout=15)
            except queue.Empty:
                yield sse({"type": "ping"})
                continue
            if ev is None:
                break
            yield sse(ev)

    return sse_response(gen())


def _file_stem(p: dict) -> str:
    name = (p.get("design") or {}).get("name") or p.get("name") or "agent"
    name = re.sub(r'[\\/:*?"<>|\s]+', "_", name).strip("_.")
    return name[:60] or "agent"


@app.get("/api/projects/{pid}/download")
def download(pid: str, format: str = "py"):
    p = _load(pid)
    code = p.get("code")
    if not code:
        raise HTTPException(404, "아직 만든 코드가 없습니다.")
    stem = _file_stem(p)
    if format == "ipynb":
        content = json.dumps(code["ipynb"], ensure_ascii=False, indent=1)
        fname, mime = f"{stem}.ipynb", "application/x-ipynb+json"
    else:
        content = code["py"]
        fname, mime = f"{stem}.py", "text/x-python; charset=utf-8"
    disp = f"attachment; filename=\"agent.{format if format == 'ipynb' else 'py'}\"; filename*=UTF-8''{quote(fname)}"
    return Response(content.encode("utf-8"), media_type=mime, headers={"Content-Disposition": disp})


# ── 실행 ────────────────────────────────────────────────────────────────
class RunIn(BaseModel):
    input: dict | None = None


class ResumeIn(BaseModel):
    value: Any = None


@app.post("/api/projects/{pid}/run")
def run(pid: str, body: RunIn):
    p = _load(pid)

    def gen():
        code = p.get("code")
        if not code or not (code.get("build") or {}).get("ok"):
            yield sse({"type": "error", "kind": "setup", "error": "실행할 수 있는 코드가 없습니다. 먼저 코드를 만들어 주세요."})
            return
        s = settings_mod.load()
        provider = code["provider"]
        key = settings_mod.api_key(s, provider)
        if not key:
            label = settings_mod.PROVIDERS[provider]["label"]
            yield sse({"type": "error", "kind": "setup",
                       "error": f"이 코드는 {label} 모델로 만들었습니다. 설정에 {label} API Key를 넣거나, 지금 제공사로 코드를 다시 만들어 주세요."})
            return
        env = {settings_mod.PROVIDERS[provider]["env"]: key}
        run_input = body.input if body.input is not None else (code["build"].get("sample_input") or {})
        for ev in run_manager.start(pid, code["py"], run_input, env):
            yield sse(ev)

    return sse_response(gen())


@app.post("/api/projects/{pid}/run/resume")
def run_resume(pid: str, body: ResumeIn):
    _load(pid)

    def gen():
        for ev in run_manager.resume(pid, body.value):
            yield sse(ev)

    return sse_response(gen())


@app.post("/api/projects/{pid}/run/stop")
def run_stop(pid: str):
    return {"ok": run_manager.stop(pid)}


# ── 예시 ────────────────────────────────────────────────────────────────
@app.get("/api/examples")
def list_examples():
    return examples.list_examples()


@app.post("/api/examples/{eid}")
def load_example(eid: str):
    if eid not in examples.EXAMPLES:
        raise HTTPException(404, "예시를 찾을 수 없습니다.")
    try:
        p = examples.load(eid, settings_mod.load())
    except Exception as e:  # noqa: BLE001
        _log_exc("예시 불러오기")
        return JSONResponse({"detail": f"예시를 불러오지 못했습니다: {type(e).__name__}: {e}"}, status_code=500)
    return projects.for_client(p)


# ── 화면 ────────────────────────────────────────────────────────────────
@app.get("/")
def index():
    return FileResponse(WEB_DIR / "index.html")


app.mount("/", StaticFiles(directory=WEB_DIR, html=True), name="web")
