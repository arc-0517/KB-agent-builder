"""확정한 설계를 코드로 — 작성, 검사, 그래프 조립 확인, 수정, 노트북 변환."""

from __future__ import annotations

import ast
import json
import os
import re
import subprocess
import sys
import tempfile
import textwrap
from pathlib import Path
from typing import Callable

from . import llm, prompts
from . import settings as settings_mod
from .course_scope import ALLOWED_IMPORTS, FORBIDDEN_NAMES

API_MARK = "[API 교체 지점]"
RUNNER = Path(__file__).resolve().parent / "runner.py"
MAX_FIX_ROUNDS = 2


# ── 머리말(환경 설정) — 앱이 결정적으로 만듭니다 ───────────────────────────
def model_string(provider: str, agent_model: str) -> str:
    if provider == "anthropic" and not agent_model.startswith("anthropic:"):
        return f"anthropic:{agent_model}"
    return agent_model


def header_py(design: dict, provider: str, agent_model: str) -> str:
    env = settings_mod.PROVIDERS[provider]["env"]
    install = settings_mod.PROVIDERS[provider]["install"]
    name = design.get("name") or "에이전트"
    summary = design.get("summary") or ""
    return f'''# %% [markdown]
# # {name}
# > {summary}
# > 에이전트 빌더로 만든 코드입니다. 1~2주차 실습에서 다룬 개념만 썼습니다.
# > 사내 API Tool은 지금 LLMToolEmulator가 결과를 대신 만듭니다. 실제 API로 바꿀 곳은 `[API 교체 지점]` 주석과 맨 아래 "API 교체 가이드"를 보세요.

# %% [markdown]
# ## 1. 환경 설정
# 패키지는 터미널에서 한 번만 설치합니다: `pip install -U langgraph {install}`
# API Key는 환경 변수 `{env}`에서 읽고, 없으면 입력받습니다.

# %%
# API Key 로딩
import os
from getpass import getpass

if not os.environ.get("{env}"):
    os.environ["{env}"] = getpass("{env}를 입력하세요: ")
print(f"API Key 로딩 완료 (앞 8자리: {{os.environ['{env}'][:8]}}...)")

# %%
# 모델 준비 — 노드와 LLMToolEmulator가 함께 씁니다
from langchain.chat_models import init_chat_model

MODEL_NAME = "{model_string(provider, agent_model)}"
model = init_chat_model(MODEL_NAME)
print("모델:", MODEL_NAME)

'''


def notebook_header_cells(design: dict, provider: str, agent_model: str) -> list[dict]:
    env = settings_mod.PROVIDERS[provider]["env"]
    install = settings_mod.PROVIDERS[provider]["install"]
    name = design.get("name") or "에이전트"
    summary = design.get("summary") or ""
    return [
        _md(f"# {name}\n\n> {summary}\n> 에이전트 빌더로 만든 노트북입니다. 1~2주차 실습에서 다룬 개념만 썼습니다.\n"
            "> 사내 API Tool은 지금 LLMToolEmulator가 결과를 대신 만듭니다. 실제 API로 바꿀 곳은 `[API 교체 지점]` 주석과 맨 아래 \"API 교체 가이드\"를 보세요."),
        _md("---\n## 1. 환경 설정\n\n"
            f"Colab에서는 왼쪽 열쇠 아이콘(보안 비밀)에 `{env}`를 등록하고 '노트북 액세스'를 켭니다."),
        _code(f"# 패키지 설치\n!pip install -qU langgraph {install}"),
        _code(f'''# API Key 로딩 — Colab이면 보안 비밀(Secrets)에서, 아니면 입력받습니다
import os

try:
    from google.colab import userdata
    try:
        os.environ["{env}"] = userdata.get("{env}")
    except userdata.SecretNotFoundError:
        print("에러: Colab 보안 비밀(Secrets)에 '{env}'가 설정되지 않았습니다.")
        print("왼쪽 메뉴의 열쇠 아이콘(보안 비밀)을 클릭하여 키를 등록하고 '노트북 액세스'를 켜주세요.")
except ImportError:
    from getpass import getpass
    if not os.environ.get("{env}"):
        os.environ["{env}"] = getpass("{env}를 입력하세요: ")

print(f"API Key 로딩 완료 (앞 8자리: {{os.environ.get('{env}', '')[:8]}}...)")'''),
        _code(f'''# 모델 준비 — 노드와 LLMToolEmulator가 함께 씁니다
from langchain.chat_models import init_chat_model

MODEL_NAME = "{model_string(provider, agent_model)}"
model = init_chat_model(MODEL_NAME)
print("모델:", MODEL_NAME)'''),
    ]


# ── 코드 블록 꺼내기 ────────────────────────────────────────────────────
def extract_code(raw: str) -> str:
    blocks = re.findall(r"```(?:python|py)?\s*\n(.*?)```", raw, re.S)
    if blocks:
        return max(blocks, key=len).strip("\n") + "\n"
    m = re.search(r"```(?:python|py)?\s*\n(.*)$", raw, re.S)   # 닫는 ``` 없이 끝난 경우
    if m:
        return m.group(1).strip("\n") + "\n"
    return raw.strip("\n") + "\n"


def assemble(design: dict, body: str, provider: str, agent_model: str) -> str:
    return header_py(design, provider, agent_model) + body.rstrip() + "\n"


# ── 정적 검사 ───────────────────────────────────────────────────────────
def _body_line(full_line: int, offset: int) -> int:
    return max(1, full_line - offset)


def static_check(full: str, body: str, design: dict) -> list[str]:
    """LLM에게 돌려줄 문제 목록 (줄 번호는 LLM이 쓴 본문 기준)."""
    issues: list[str] = []
    offset = full.count("\n") - body.count("\n")
    body_lines = body.splitlines()

    try:
        tree = ast.parse(full)
    except SyntaxError as e:
        ln = _body_line(e.lineno or 1, offset)
        text = body_lines[ln - 1].strip() if 0 < ln <= len(body_lines) else ""
        return [f"문법 오류 ({ln}행 `{text}`): {e.msg}"]

    # import 범위
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for a in node.names:
                # `import 모듈` 형태는 이름 제한이 없는 모듈(os, re, operator 등)만 허용
                if ALLOWED_IMPORTS.get(a.name, set()) is not None:
                    issues.append(f"수업 범위 밖 import: `import {a.name}` — 허용 import 목록만 씁니다.")
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            if mod not in ALLOWED_IMPORTS:
                issues.append(f"수업 범위 밖 import: `from {mod} import ...` — 허용 import 목록만 씁니다.")
                continue
            allowed = ALLOWED_IMPORTS[mod]
            if allowed is not None:
                bad = [a.name for a in node.names if a.name not in allowed]
                if bad:
                    issues.append(f"수업 범위 밖 import: `from {mod} import {', '.join(bad)}` — 허용: {', '.join(sorted(allowed))}")

    # 금지 이름
    seen_forbidden = set()
    for node in ast.walk(tree):
        name = None
        if isinstance(node, ast.Name):
            name = node.id
        elif isinstance(node, ast.Attribute):
            name = node.attr
        if name in FORBIDDEN_NAMES and name not in seen_forbidden:
            if name == "open" and not isinstance(node, ast.Name):
                continue
            seen_forbidden.add(name)
            issues.append(f"`{name}`는 쓰지 않습니다: {FORBIDDEN_NAMES[name]}")

    # 최상위 이름
    top_assigns = set()
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for t in node.targets:
                if isinstance(t, ast.Name):
                    top_assigns.add(t.id)
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            top_assigns.add(node.target.id)
    if "app" not in top_assigns:
        issues.append("컴파일한 그래프를 `app = builder.compile(...)` 로 모듈 최상위에 두세요.")
    if "SAMPLE_INPUT" not in top_assigns:
        issues.append("그래프 입력 예시 `SAMPLE_INPUT = {...}` 를 모듈 최상위에 두세요.")

    # model / MODEL_NAME 재정의 (머리말 이후)
    for node in tree.body:
        if isinstance(node, ast.Assign) and node.lineno > offset:
            for t in node.targets:
                if isinstance(t, ast.Name) and t.id in ("model", "MODEL_NAME"):
                    issues.append(f"`{t.id}`는 환경 설정에서 이미 정의했습니다. 다시 정의하지 말고 그대로 쓰세요 ({_body_line(node.lineno, offset)}행).")

    # 모듈 최상위에서 LLM 호출 금지 (import만으로 모델이 불리면 안 됨)
    for node in tree.body:
        if node.lineno <= offset:
            continue
        if isinstance(node, ast.If) and _is_main_guard(node):
            continue
        if isinstance(node, (ast.FunctionDef, ast.ClassDef, ast.Import, ast.ImportFrom)):
            continue
        for sub in ast.walk(node):
            if isinstance(sub, ast.Call) and isinstance(sub.func, ast.Attribute) and sub.func.attr in ("invoke", "stream", "batch"):
                issues.append(f"모듈 최상위에서 `.{sub.func.attr}(...)`를 부르고 있습니다 ({_body_line(node.lineno, offset)}행). "
                              "실행·테스트 코드는 `if __name__ == \"__main__\":` 안으로 옮기세요.")
                break

    # Tool 규칙
    tool_funcs = {}
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and any(_decorator_name(d) == "tool" for d in node.decorator_list):
            tool_funcs[node.name] = node
    design_tools = [t["name"] for t in design.get("tools", [])]
    if tool_funcs or design_tools:
        if "EMULATED_TOOLS" not in top_assigns:
            issues.append("Tool 정의 뒤에 `EMULATED_TOOLS = [Tool 이름들]` 목록을 두세요.")
        if "LLMToolEmulator" not in full:
            issues.append("Tool을 쓰는 create_agent에 `middleware=[LLMToolEmulator(tools=EMULATED_TOOLS, model=MODEL_NAME)]` 를 넣으세요.")
        for name, fn in tool_funcs.items():
            seg = "\n".join(full.splitlines()[fn.lineno - 1:fn.end_lineno])
            if API_MARK not in seg:
                issues.append(f"Tool `{name}` 함수 본문 첫 줄에 `# {API_MARK} <실제 API 이름>` 주석을 넣으세요.")
            if not ast.get_docstring(fn):
                issues.append(f"Tool `{name}`에 docstring(무엇을 조회하는지 + 반환 형식)을 쓰세요.")
        for t in design_tools:
            if t not in tool_funcs:
                issues.append(f"설계의 Tool `{t}`가 코드에 없습니다 (@tool 함수 이름을 설계와 같게).")
        # Tool을 노드 함수에서 직접 호출하는지
        for node in ast.walk(tree):
            if (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "invoke"
                    and isinstance(node.func.value, ast.Name) and node.func.value.id in tool_funcs):
                issues.append(f"Tool `{node.func.value.id}`를 직접 .invoke 하고 있습니다. Tool은 create_agent 안에서만 부르세요 (LLMToolEmulator가 가로챌 수 있게).")
                break

    # interrupt → checkpointer
    uses_interrupt = re.search(r"\binterrupt\s*\(", full) or "interrupt_before" in full
    if uses_interrupt and "InMemorySaver" not in full:
        issues.append("interrupt를 쓰면 `app = builder.compile(checkpointer=InMemorySaver())` 가 필요합니다.")

    # 노드 이름
    added = set(re.findall(r"\.add_node\(\s*[\"']([A-Za-z0-9_]+)[\"']", full))
    for n in design.get("nodes", []):
        if n["id"] not in added:
            issues.append(f"설계의 노드 `{n['id']}`가 add_node에 없습니다 (노드 이름을 설계 id와 같게).")
    return issues


def _decorator_name(d) -> str:
    if isinstance(d, ast.Name):
        return d.id
    if isinstance(d, ast.Call):
        return _decorator_name(d.func)
    if isinstance(d, ast.Attribute):
        return d.attr
    return ""


def _is_main_guard(node: ast.If) -> bool:
    t = node.test
    return (isinstance(t, ast.Compare) and isinstance(t.left, ast.Name) and t.left.id == "__name__")


# ── 그래프 조립 확인 (별도 프로세스) ─────────────────────────────────────
def subprocess_env(extra: dict | None = None) -> dict:
    env = dict(os.environ)
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONUTF8"] = "1"
    env.pop("PYTHONSTARTUP", None)
    if extra:
        env.update(extra)
    return env


def run_build(code: str, timeout: int = 90) -> dict:
    with tempfile.TemporaryDirectory(prefix="agent-build-") as d:
        path = Path(d) / "agent.py"
        path.write_text(code, encoding="utf-8")
        env = subprocess_env()
        for k in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY"):
            env.setdefault(k, "sk-build-check-not-a-real-key")
        try:
            p = subprocess.run([sys.executable, str(RUNNER), "build", str(path)], capture_output=True,
                               text=True, encoding="utf-8", errors="replace", timeout=timeout, env=env, cwd=d)
        except subprocess.TimeoutExpired:
            return {"ok": False, "stage": "timeout", "error": f"그래프를 불러오는 데 {timeout}초가 넘게 걸렸습니다 (모듈 최상위에서 모델을 부르고 있지 않은지 확인)."}
    for line in reversed(p.stdout.strip().splitlines()):
        try:
            obj = json.loads(line)
            if obj.get("type") == "build":
                return obj
        except json.JSONDecodeError:
            continue
    err = (p.stderr or p.stdout or "").strip()[-1500:]
    return {"ok": False, "stage": "runner", "error": f"검사 프로그램이 결과를 내지 못했습니다: {err}"}


# ── API 교체 지점 ───────────────────────────────────────────────────────
def api_points(full: str, design: dict, build: dict | None) -> list[dict]:
    lines = full.splitlines()
    by_name = {t["name"]: t for t in design.get("tools", [])}
    built = {t["name"]: t for t in (build or {}).get("tools", [])} if build and build.get("ok") else {}
    points = []
    names = list(dict.fromkeys(list(by_name) + list(built)))
    for name in names:
        info = by_name.get(name, {})
        b = built.get(name, {})
        def_line = b.get("lines")
        api_line = b.get("api_line")
        if not def_line:
            for i, ln in enumerate(lines, 1):
                if re.match(rf"\s*def {re.escape(name)}\(", ln):
                    start = i - 1 if i > 1 and lines[i - 2].strip().startswith("@") else i
                    end = i
                    while end < len(lines) and (lines[end].startswith((" ", "\t")) or not lines[end].strip()):
                        end += 1
                    def_line = [start, end]
                    break
        if def_line and not api_line:
            for i in range(def_line[0], min(def_line[1], len(lines)) + 1):
                if API_MARK in lines[i - 1]:
                    api_line = i
                    break
        used_by = info.get("used_by") or [n["id"] for n in (build or {}).get("nodes", []) if name in (n.get("tools") or [])]
        points.append({
            "name": name,
            "label": info.get("label") or name,
            "real_api": info.get("real_api") or "",
            "description": info.get("description") or b.get("description", ""),
            "returns": info.get("returns") or "",
            "args": info.get("args") or [{"name": k, "type": v.get("type", ""), "desc": v.get("description", "")}
                                         for k, v in (b.get("args") or {}).items()],
            "used_by": used_by,
            "lines": def_line,
            "api_line": api_line,
        })
    emulated_line = next((i for i, ln in enumerate(lines, 1) if ln.startswith("EMULATED_TOOLS")), None)
    for p in points:
        p["emulated_line"] = emulated_line
    return points


def api_guide_markdown(points: list[dict], with_lines: bool) -> str:
    if not points:
        return ("## API 교체 가이드\n\n이 에이전트에는 사내 API Tool이 없습니다. "
                "나중에 사내 시스템 조회가 필요해지면 @tool로 Tool을 만들고 LLMToolEmulator로 먼저 목업해 보세요.")
    rows = []
    for p in points:
        where = f"{p['api_line']}행" if with_lines and p.get("api_line") else "2. 사내 API Tool 셀"
        rows.append(f"| `{p['name']}` | {p['real_api'] or '-'} | {where} | {', '.join(p['used_by']) or '-'} |")
    emu = f" ({points[0]['emulated_line']}행)" if with_lines and points[0].get("emulated_line") else ""
    return "\n".join([
        "## API 교체 가이드",
        "",
        f"지금 사내 API Tool {len(points)}개는 `LLMToolEmulator`가 Tool 설명(docstring)을 보고 결과를 지어내고 있습니다. "
        "실제 시스템과 연결할 때는 Tool마다 아래 두 가지를 바꿉니다.",
        "",
        "1. 함수 본문의 `[API 교체 지점]` 아래를 실제 API 호출 코드로 바꾸고, 응답을 문자열로 반환합니다.",
        f"2. `EMULATED_TOOLS` 목록{emu}에서 그 Tool 이름을 지웁니다. 목록에서 빠진 Tool은 Emulator가 가로채지 않고 실제 함수가 실행됩니다.",
        "",
        "모든 Tool을 바꿨다면 `LLMToolEmulator(...)` 미들웨어를 지워도 됩니다. docstring의 인자·반환 형식은 실제 API 명세에 맞게 고칩니다.",
        "",
        "| Tool | 연결할 사내 API | 바꿀 곳 | 쓰는 노드 |",
        "|---|---|---|---|",
        *rows,
    ])


def with_api_guide(full: str, points: list[dict]) -> str:
    md = api_guide_markdown(points, with_lines=True)
    commented = "\n".join(("# " + ln) if ln else "#" for ln in md.splitlines())
    return full.rstrip() + "\n\n# %% [markdown]\n" + commented + "\n"


# ── 노트북(.ipynb) 변환 ────────────────────────────────────────────────
def _md(text: str) -> dict:
    return {"cell_type": "markdown", "metadata": {}, "source": _src(text)}


def _code(text: str) -> dict:
    return {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": _src(text)}


def _src(text: str) -> list[str]:
    lines = text.rstrip("\n").split("\n")
    return [ln + "\n" for ln in lines[:-1]] + [lines[-1]]


def split_cells(body: str) -> list[dict]:
    cells = []
    kind, buf = "code", []

    def flush():
        text = "\n".join(buf).strip("\n")
        if not text.strip():
            return
        if kind == "markdown":
            md_lines = []
            for ln in text.split("\n"):
                if ln.startswith("# "):
                    md_lines.append(ln[2:])
                elif ln.strip() == "#":
                    md_lines.append("")
                else:
                    md_lines.append(ln.lstrip("#").lstrip())
            md_text = "\n".join(md_lines).strip("\n")
            if md_text.startswith("## "):
                md_text = "---\n" + md_text
            cells.append(_md(md_text))
        else:
            cells.append(_code(_unwrap_main(text)))

    for line in body.split("\n"):
        if line.startswith("# %%"):
            flush()
            kind = "markdown" if "[markdown]" in line else "code"
            buf = []
        else:
            buf.append(line)
    flush()
    return cells


def _unwrap_main(text: str) -> str:
    """노트북에서는 `if __name__ == "__main__":` 블록을 풀어 바로 실행되게 합니다."""
    lines = text.split("\n")
    for i, ln in enumerate(lines):
        if re.match(r"""^if __name__ == ["']__main__["']:\s*$""", ln):
            before = lines[:i]
            after = textwrap.dedent("\n".join(lines[i + 1:]))
            return ("\n".join(before).rstrip() + "\n\n" + after).strip("\n")
    return text


def to_ipynb(design: dict, body: str, provider: str, agent_model: str, points: list[dict]) -> dict:
    cells = notebook_header_cells(design, provider, agent_model) + split_cells(body)
    cells.append(_md("---\n" + api_guide_markdown(points, with_lines=False)))
    return {
        "cells": cells,
        "metadata": {
            "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
            "language_info": {"name": "python"},
            "colab": {"provenance": []},
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }


# ── 생성 전체 흐름 ──────────────────────────────────────────────────────
def decisions_from_messages(messages: list[dict]) -> list[str]:
    out = []
    for m in messages[1:]:
        if m.get("role") == "user" and m.get("content"):
            out.append(re.sub(r"\s+", " ", m["content"]).strip()[:300])
    return out


def generate(project: dict, s: dict, on_event: Callable[[dict], None]) -> dict:
    """코드를 만들고 검사합니다. 결과 dict를 돌려주고, 진행 상황은 on_event로 알립니다."""
    design = project["design"]
    provider = s["provider"]
    agent_model = settings_mod.agent_model(s)
    system = prompts.codegen_system_prompt(model_string(provider, agent_model))
    intake_text = project["messages"][0]["content"] if project.get("messages") else ""
    first_user = prompts.codegen_user_message(design, intake_text, decisions_from_messages(project.get("messages", [])))
    convo = [{"role": "user", "content": first_user}]

    def step(sid, label, state, detail=""):
        on_event({"type": "step", "id": sid, "label": label, "state": state, "detail": detail})

    body, full, build, issues = "", "", None, []
    attempts = []
    for round_no in range(MAX_FIX_ROUNDS + 1):
        sid = "write" if round_no == 0 else f"fix{round_no}"
        label = "코드 작성" if round_no == 0 else f"문제 수정 ({round_no}/{MAX_FIX_ROUNDS})"
        step(sid, label, "active")
        raw = ""
        last_lines = -1
        for chunk in llm.stream_text(s, system, convo, max_tokens=16000):
            raw += chunk
            n = raw.count("\n")
            if n != last_lines and n % 5 == 0:
                last_lines = n
                step(sid, label, "active", f"{n}줄")
        body = extract_code(raw)
        full = assemble(design, body, provider, agent_model)
        step(sid, label, "done", f"{body.count(chr(10))}줄")

        step(f"check{round_no}", "문법·수업 범위 검사", "active")
        issues = static_check(full, body, design)
        if issues:
            step(f"check{round_no}", "문법·수업 범위 검사", "error", f"문제 {len(issues)}건")
        else:
            step(f"check{round_no}", "문법·수업 범위 검사", "done", "통과")

        syntax_ok = not any(i.startswith("문법 오류") for i in issues)
        build = None
        if syntax_ok:
            step(f"build{round_no}", "그래프 조립 확인", "active")
            build = run_build(full)
            if build.get("ok"):
                n_nodes = len([n for n in build["nodes"] if n["type"] != "terminal"])
                step(f"build{round_no}", "그래프 조립 확인", "done", f"노드 {n_nodes}개 · 엣지 {len(build['edges'])}개")
                for w in build.get("warnings", []):
                    issues.append(w)
            else:
                ln = build.get("line")
                where = f" (전체 {ln}행)" if ln else ""
                issues.append(f"코드를 불러오다 오류가 났습니다{where}: {build.get('error')}\n{build.get('traceback', '')[-800:]}")
                step(f"build{round_no}", "그래프 조립 확인", "error", build.get("error", "")[:120])

        attempts.append({"round": round_no, "issues": issues})
        if not issues:
            break
        if round_no < MAX_FIX_ROUNDS:
            convo += [{"role": "assistant", "content": f"```python\n{body}```"},
                      {"role": "user", "content": prompts.fix_user_message(body, issues)}]

    points = api_points(full, design, build)
    final_py = with_api_guide(full, points)
    notebook = to_ipynb(design, body, provider, agent_model, points)
    ok = bool(build and build.get("ok")) and not issues
    step("done", "완료" if ok else "완료 (확인 필요)", "done" if ok else "error",
         "" if ok else f"남은 문제 {len(issues)}건")
    return {
        "py": final_py,
        "body": body,
        "ipynb": notebook,
        "build": build,
        "issues": issues,
        "ok": ok,
        "api_points": points,
        "provider": provider,
        "agent_model": agent_model,
        "chat_model": settings_mod.chat_model(s),
        "attempts": len(attempts),
    }


def rebuild_artifacts(project: dict) -> dict:
    """저장된 코드로 빌드 정보·API 지점·노트북을 다시 계산합니다 (예시 프로젝트 불러오기 등)."""
    code = project["code"]
    design = project["design"]
    full = assemble(design, code["body"], code["provider"], code["agent_model"])
    build = run_build(full)
    points = api_points(full, design, build)
    code.update({
        "py": with_api_guide(full, points),
        "ipynb": to_ipynb(design, code["body"], code["provider"], code["agent_model"], points),
        "build": build,
        "api_points": points,
        "ok": bool(build.get("ok")),
        "issues": [] if build.get("ok") else [build.get("error", "")],
    })
    return code
