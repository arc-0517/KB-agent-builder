"""생성된 에이전트 코드를 별도 프로세스에서 불러와 그래프를 확인하고 실행합니다.

    python runner.py build <agent.py>   그래프 구조를 JSON 한 줄로 출력
    python runner.py run   <agent.py>   표준입력으로 명령을 받고, 실행 과정을 JSON 줄로 출력

앱 서버가 subprocess로 부릅니다. 생성된 코드 안의 print는 {"type": "log"} 줄로 바뀌어 전달됩니다.
이 파일은 app 패키지를 import하지 않습니다 (따로 실행되는 스크립트).
"""

from __future__ import annotations

import ast
import dataclasses
import importlib.util
import inspect
import io
import json
import os
import re
import sys
import traceback

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except AttributeError:
    pass

PROTO = sys.stdout   # 프로토콜 전용 출력 — 생성 코드의 print와 섞이지 않게 따로 잡아 둡니다
API_MARK = "[API 교체 지점]"


def emit(obj: dict) -> None:
    PROTO.write(json.dumps(obj, ensure_ascii=False, default=str) + "\n")
    PROTO.flush()


class LogWriter(io.TextIOBase):
    """생성 코드의 print를 한 줄씩 log 이벤트로 바꿉니다."""

    def __init__(self, sink=None):
        self.buf = ""
        self.sink = sink

    def write(self, s):
        self.buf += s
        while "\n" in self.buf:
            line, self.buf = self.buf.split("\n", 1)
            self._out(line)
        return len(s)

    def flush(self):
        if self.buf:
            self._out(self.buf)
            self.buf = ""

    def _out(self, line):
        if self.sink is not None:
            self.sink.append(line)
        else:
            emit({"type": "log", "text": line})


# ── 값 변환 ─────────────────────────────────────────────────────────────
def _msg_text(m) -> str:
    t = getattr(m, "text", None)
    if callable(t):
        try:
            t = t()
        except TypeError:
            t = None
    if isinstance(t, str):
        return t
    c = getattr(m, "content", "")
    return c if isinstance(c, str) else json.dumps(c, ensure_ascii=False, default=str)


def to_jsonable(x, depth: int = 0):
    if depth > 8:
        return repr(x)[:300]
    if x is None or isinstance(x, (bool, int, float)):
        return x
    if isinstance(x, str):
        return x if len(x) <= 6000 else x[:6000] + "…"
    if isinstance(x, dict):
        return {str(k): to_jsonable(v, depth + 1) for k, v in x.items()}
    if isinstance(x, (list, tuple, set)):
        return [to_jsonable(v, depth + 1) for v in x]
    cls = type(x).__name__
    # LangChain 메시지
    if hasattr(x, "type") and hasattr(x, "content") and cls.endswith(("Message", "MessageChunk")):
        out = {"_msg": getattr(x, "type", "message"), "content": _msg_text(x)}
        name = getattr(x, "name", None)
        if name:
            out["name"] = name
        tcs = getattr(x, "tool_calls", None)
        if tcs:
            out["tool_calls"] = [{"name": tc.get("name"), "args": to_jsonable(tc.get("args"), depth + 1)} for tc in tcs]
        return out
    if cls == "Interrupt":
        return {"_interrupt": to_jsonable(getattr(x, "value", None), depth + 1)}
    if cls == "Send":
        return {"_send": getattr(x, "node", ""), "arg": to_jsonable(getattr(x, "arg", None), depth + 1)}
    if hasattr(x, "model_dump"):
        try:
            return to_jsonable(x.model_dump(), depth + 1)
        except Exception:  # noqa: BLE001
            pass
    if dataclasses.is_dataclass(x) and not isinstance(x, type):
        return to_jsonable(dataclasses.asdict(x), depth + 1)
    return repr(x)[:500]


# ── 모듈 불러오기 ───────────────────────────────────────────────────────
def load_module(path: str):
    spec = importlib.util.spec_from_file_location("generated_agent", path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules["generated_agent"] = mod
    spec.loader.exec_module(mod)
    return mod


def _is_compiled_graph(obj) -> bool:
    return hasattr(obj, "get_graph") and hasattr(obj, "invoke") and hasattr(obj, "builder")


def _assign_lines(tree: ast.Module, name: str):
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            for t in node.targets:
                if isinstance(t, ast.Name) and t.id == name:
                    return [node.lineno, node.end_lineno]
    return None


def _graph_tools(g) -> list[str]:
    tools = []
    try:
        for n in g.get_graph().nodes.values():
            tools.extend((n.metadata or {}).get("__tools", []) or [])
    except Exception:  # noqa: BLE001
        pass
    if not tools:
        spec = getattr(getattr(g, "builder", None), "nodes", {}).get("tools")
        r = getattr(spec, "runnable", None)
        tools = list(getattr(r, "tools_by_name", {}) or {})
    return tools


def friendly_error(e: BaseException) -> tuple[str, str]:
    name = type(e).__name__
    raw = str(e)
    if name == "GraphRecursionError":
        return "recursion", "최대 단계 수(recursion_limit)를 넘었습니다. 루프가 끝나지 않았습니다 — 종료 조건이나 RECURSION_LIMIT를 확인하세요."
    if name == "AuthenticationError":
        return "auth", "API Key가 올바르지 않습니다. 설정에서 키를 확인하세요."
    if name == "RateLimitError":
        return "rate", "API 요청 한도에 걸렸습니다. 잠시 뒤에 다시 실행하세요."
    if name in ("APIConnectionError", "APITimeoutError"):
        return "network", "AI 서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요."
    if name == "NotFoundError":
        return "model", "에이전트 모델을 찾을 수 없습니다. 설정의 '에이전트 코드 모델'을 확인하세요."
    if name == "KeyError":
        return "state", f"State에 없는 칸을 읽었습니다: {raw}. SAMPLE_INPUT에 모든 칸의 초기값이 있는지 확인하세요."
    return "code", f"{name}: {raw[:400]}"


# ── build: 그래프 구조 확인 ─────────────────────────────────────────────
def build(path: str) -> None:
    for env in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY"):
        os.environ.setdefault(env, "sk-build-check-not-a-real-key")
    logs: list[str] = []
    source = open(path, encoding="utf-8").read()  # noqa: SIM115 — 짧은 스크립트
    source_lines = source.splitlines()
    tree = ast.parse(source)

    old_stdout = sys.stdout
    sys.stdout = LogWriter(sink=logs)
    try:
        try:
            mod = load_module(path)
        except BaseException as e:  # noqa: BLE001
            sys.stdout.flush()
            sys.stdout = old_stdout
            tb = traceback.format_exc()
            emit({"type": "build", "ok": False, "stage": "import", "error": f"{type(e).__name__}: {e}",
                  "line": _error_line(tb, path), "traceback": _trim_tb(tb), "logs": logs[-20:]})
            return
    finally:
        if sys.stdout is not old_stdout:
            sys.stdout.flush()
            sys.stdout = old_stdout

    app = getattr(mod, "app", None)
    if app is None or not _is_compiled_graph(app):
        emit({"type": "build", "ok": False, "stage": "graph",
              "error": "컴파일한 그래프를 담은 `app` 변수가 없습니다 (app = builder.compile(...)).", "logs": logs[-20:]})
        return

    try:
        g = app.get_graph()
    except BaseException as e:  # noqa: BLE001
        emit({"type": "build", "ok": False, "stage": "graph", "error": f"{type(e).__name__}: {e}",
              "traceback": _trim_tb(traceback.format_exc()), "logs": logs[-20:]})
        return

    # 모듈 안의 Agent/Subgraph(컴파일된 그래프) 찾기
    graphs = {name: obj for name, obj in vars(mod).items() if _is_compiled_graph(obj) and obj is not app}
    graph_info = {}
    for name, obj in graphs.items():
        inner = []
        try:
            inner = [k for k in obj.get_graph().nodes if not k.startswith("__")]
        except Exception:  # noqa: BLE001
            pass
        graph_info[name] = {"tools": _graph_tools(obj), "inner_nodes": inner,
                            "is_agent": "model" in inner, "lines": _assign_lines(tree, name)}

    nodes = []
    for nid, n in g.nodes.items():
        item = {"id": nid, "interrupt": (n.metadata or {}).get("__interrupt"), "type": "function",
                "fn": None, "lines": None, "agents": [], "tools": []}
        if nid in ("__start__", "__end__"):
            item["type"] = "terminal"
            nodes.append(item)
            continue
        spec = app.builder.nodes.get(nid)
        r = getattr(spec, "runnable", None)
        func = getattr(r, "func", None)
        if _is_compiled_graph(r):
            var = next((k for k, v in graphs.items() if v is r), None)
            item["type"] = "graph"
            item["fn"] = var
            if var:
                item["lines"] = graph_info[var]["lines"]
                item["agents"] = [var] if graph_info[var]["is_agent"] else []
                item["tools"] = graph_info[var]["tools"]
                item["inner_nodes"] = graph_info[var]["inner_nodes"]
        elif func is not None and inspect.isfunction(func):
            item["fn"] = func.__name__
            try:
                lines, start = inspect.getsourcelines(func)
                item["lines"] = [start, start + len(lines) - 1]
                body = "".join(lines)
                for var, info in graph_info.items():
                    if re.search(rf"\b{re.escape(var)}\b", body):
                        if info["is_agent"]:
                            item["agents"].append(var)
                        item["tools"].extend(t for t in info["tools"] if t not in item["tools"])
            except (OSError, TypeError):
                pass
        nodes.append(item)

    edges = []
    for e in g.edges:
        label = e.data if isinstance(e.data, str) else ("" if e.data is None else str(e.data))
        edges.append({"source": e.source, "target": e.target, "conditional": bool(e.conditional), "label": label})

    # Tool 정보와 [API 교체 지점] 위치
    tools = []
    try:
        from langchain_core.tools import BaseTool
        for name, obj in vars(mod).items():
            if isinstance(obj, BaseTool):
                func = getattr(obj, "func", None)
                lines = None
                if func is not None:
                    try:
                        src, start = inspect.getsourcelines(func)
                        lines = [start, start + len(src) - 1]
                    except (OSError, TypeError):
                        pass
                api_line = None
                if lines:
                    for i in range(lines[0], min(lines[1], len(source_lines)) + 1):
                        if API_MARK in source_lines[i - 1]:
                            api_line = i
                            break
                args = {}
                try:
                    args = {k: {"type": v.get("type", ""), "description": v.get("description", "")} for k, v in obj.args.items()}
                except Exception:  # noqa: BLE001
                    pass
                tools.append({"name": obj.name, "var": name, "description": obj.description,
                              "args": args, "lines": lines, "api_line": api_line})
    except ImportError:
        pass

    sample = getattr(mod, "SAMPLE_INPUT", None)
    warnings = []
    sample_json = None
    if sample is None:
        warnings.append("SAMPLE_INPUT이 없습니다.")
    else:
        try:
            sample_json = json.loads(json.dumps(sample, ensure_ascii=False))
        except (TypeError, ValueError):
            warnings.append("SAMPLE_INPUT에 JSON으로 바꿀 수 없는 값이 있습니다 (메시지 객체 대신 {\"role\": \"user\", \"content\": ...} 를 쓰세요).")
            sample_json = to_jsonable(sample)

    state_keys = []
    try:
        schema = app.builder.schema
        state_keys = list(getattr(schema, "__annotations__", {}) or {})
        if hasattr(schema, "model_fields"):
            state_keys = list(schema.model_fields)
    except Exception:  # noqa: BLE001
        pass
    if isinstance(sample, dict) and state_keys:
        missing = [k for k in state_keys if k not in sample]
        if missing:
            warnings.append("SAMPLE_INPUT에 초기값이 없는 State 칸: " + ", ".join(missing))

    emulated = getattr(mod, "EMULATED_TOOLS", None)
    emit({
        "type": "build", "ok": True,
        "nodes": nodes, "edges": edges, "tools": tools,
        "emulated_tools": list(emulated) if isinstance(emulated, (list, tuple, set)) else None,
        "sample_input": sample_json,
        "state_keys": state_keys,
        "checkpointer": getattr(app, "checkpointer", None) is not None,
        "store": getattr(app, "store", None) is not None,
        "interrupt_before": list(getattr(app, "interrupt_before_nodes", []) or []),
        "recursion_limit": getattr(mod, "RECURSION_LIMIT", None),
        "warnings": warnings,
        "logs": logs[-20:],
    })


def _trim_tb(tb: str, n: int = 2500) -> str:
    # 생성 코드 부분만 남기고 라이브러리 내부 줄은 줄입니다
    lines = tb.strip().splitlines()
    keep = [ln for ln in lines if "site-packages" not in ln] or lines
    text = "\n".join(keep)
    return text[-n:]


def _error_line(tb: str, path: str):
    base = os.path.basename(path)
    found = None
    for m in re.finditer(r'File "([^"]+)", line (\d+)', tb):
        if os.path.basename(m.group(1)) == base:
            found = int(m.group(2))
    return found


# ── run: 실행 ──────────────────────────────────────────────────────────
def run(path: str) -> None:
    first = sys.stdin.readline()
    if not first:
        return
    cmd = json.loads(first)
    sys.stdout = LogWriter()
    try:
        mod = load_module(path)
        from langgraph.types import Command
        app = mod.app
        limit = getattr(mod, "RECURSION_LIMIT", None) or 25
        config = {"configurable": {"thread_id": cmd.get("thread_id") or "builder-run"}, "recursion_limit": int(limit)}
        payload = cmd.get("input") or {}
        has_cp = getattr(app, "checkpointer", None) is not None
        last_values = None
        emit({"type": "started", "recursion_limit": int(limit), "checkpointer": has_cp})
        while True:
            for item in app.stream(payload, config, stream_mode=["updates", "values"], subgraphs=True):
                ns, mode, data = item
                if mode == "values":
                    if not ns:
                        last_values = data
                    continue
                for node, upd in (data or {}).items():
                    if node == "__interrupt__":
                        continue
                    sys.stdout.flush()
                    emit({"type": "step", "ns": [str(x) for x in ns], "node": node, "update": to_jsonable(upd)})
            sys.stdout.flush()
            if has_cp:
                st = app.get_state(config)
                if st.next:
                    ints = []
                    for t in st.tasks:
                        for it in (getattr(t, "interrupts", None) or ()):
                            ints.append(to_jsonable(getattr(it, "value", None)))
                    emit({"type": "paused", "next": list(st.next), "interrupts": ints,
                          "static": not ints, "values": to_jsonable(st.values)})
                    line = sys.stdin.readline()
                    if not line:
                        return
                    msg = json.loads(line)
                    if msg.get("action") == "stop":
                        emit({"type": "stopped"})
                        return
                    payload = Command(resume=msg.get("value")) if ints else None
                    continue
                last_values = st.values
            emit({"type": "done", "state": to_jsonable(last_values)})
            return
    except BaseException as e:  # noqa: BLE001
        try:
            sys.stdout.flush()
        except Exception:  # noqa: BLE001
            pass
        kind, message = friendly_error(e)
        tb = traceback.format_exc()
        emit({"type": "error", "kind": kind, "error": message, "line": _error_line(tb, path), "traceback": _trim_tb(tb)})


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("build", "run"):
        print("사용법: python runner.py build|run <agent.py>", file=sys.stderr)
        sys.exit(2)
    if sys.argv[1] == "build":
        build(sys.argv[2])
    else:
        run(sys.argv[2])
