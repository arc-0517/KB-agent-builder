"""생성된 에이전트 실행 — 프로젝트마다 runner.py 프로세스 하나를 띄워 두고 이벤트를 주고받습니다.

interrupt로 멈추면 프로세스를 살려 둔 채 사람의 답(resume)을 기다립니다.
"""

from __future__ import annotations

import json
import queue
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Iterator

from .codegen import RUNNER, subprocess_env

IDLE_TIMEOUT = 180       # 이벤트 없이 이만큼 지나면 멈춘 것으로 봅니다 (초)
PAUSED_TTL = 30 * 60     # interrupt로 멈춘 실행을 이만큼 기다린 뒤 정리합니다 (초)
END_TYPES = {"paused", "done", "error", "stopped"}


class RunSession:
    def __init__(self, code: str, env_extra: dict):
        self.dir = Path(tempfile.mkdtemp(prefix="agent-run-"))
        self.path = self.dir / "agent.py"
        self.path.write_text(code, encoding="utf-8")
        self.events: "queue.Queue[dict]" = queue.Queue()
        self.stderr: list[str] = []
        self.state = "starting"     # starting → running → paused → finished
        self.last_active = time.time()
        self.proc = subprocess.Popen(
            [sys.executable, str(RUNNER), "run", str(self.path)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", errors="replace", bufsize=1,
            env=subprocess_env(env_extra), cwd=str(self.dir),
        )
        threading.Thread(target=self._read_stdout, daemon=True).start()
        threading.Thread(target=self._read_stderr, daemon=True).start()

    def _read_stdout(self):
        for line in self.proc.stdout:
            line = line.rstrip("\n")
            if not line.strip():
                continue
            try:
                obj = json.loads(line)
                if not isinstance(obj, dict) or "type" not in obj:
                    raise ValueError
            except ValueError:
                obj = {"type": "log", "text": line}
            self.events.put(obj)
        self.events.put({"type": "_exit"})

    def _read_stderr(self):
        for line in self.proc.stderr:
            self.stderr.append(line.rstrip("\n"))
            if len(self.stderr) > 200:
                del self.stderr[:100]

    def send(self, obj: dict) -> None:
        try:
            self.proc.stdin.write(json.dumps(obj, ensure_ascii=False) + "\n")
            self.proc.stdin.flush()
        except (BrokenPipeError, OSError, ValueError):
            pass

    def stream(self) -> Iterator[dict]:
        """다음 멈춤(paused)·끝(done/error/stopped)까지의 이벤트."""
        self.state = "running"
        while True:
            try:
                ev = self.events.get(timeout=IDLE_TIMEOUT)
            except queue.Empty:
                self.kill()
                yield {"type": "error", "kind": "timeout",
                       "error": f"{IDLE_TIMEOUT}초 동안 진행이 없어 실행을 멈췄습니다. 모델 응답이 늦거나 코드가 멈춰 있을 수 있습니다."}
                return
            self.last_active = time.time()
            if ev["type"] == "_exit":
                self.state = "finished"
                err = "\n".join(self.stderr[-30:]).strip()
                yield {"type": "error", "kind": "crash",
                       "error": "실행 프로세스가 예기치 않게 끝났습니다.", "traceback": err[-2500:]}
                return
            yield ev
            if ev["type"] in END_TYPES:
                self.state = "paused" if ev["type"] == "paused" else "finished"
                if self.state == "finished":
                    self.kill()
                return

    def kill(self) -> None:
        self.state = "finished"
        try:
            if self.proc.poll() is None:
                self.proc.kill()
                self.proc.wait(timeout=5)
        except (OSError, subprocess.TimeoutExpired):
            pass
        shutil.rmtree(self.dir, ignore_errors=True)


_sessions: dict[str, RunSession] = {}
_lock = threading.Lock()


def _cleanup() -> None:
    now = time.time()
    with _lock:
        for pid, s in list(_sessions.items()):
            if s.state == "finished" or (s.state == "paused" and now - s.last_active > PAUSED_TTL):
                s.kill()
                _sessions.pop(pid, None)


def start(pid: str, code: str, run_input: dict, env_extra: dict) -> Iterator[dict]:
    _cleanup()
    stop(pid)
    s = RunSession(code, env_extra)
    with _lock:
        _sessions[pid] = s
    s.send({"input": run_input, "thread_id": f"{pid}-{int(time.time())}"})
    yield from s.stream()


def resume(pid: str, value) -> Iterator[dict]:
    with _lock:
        s = _sessions.get(pid)
    if not s or s.state != "paused":
        yield {"type": "error", "kind": "session", "error": "멈춘 실행이 없습니다. 처음부터 다시 실행해 주세요."}
        return
    s.send({"action": "resume", "value": value})
    yield from s.stream()


def stop(pid: str) -> bool:
    with _lock:
        s = _sessions.pop(pid, None)
    if s:
        if s.state == "paused":
            s.send({"action": "stop"})
        s.kill()
        return True
    return False


def stop_all() -> None:
    with _lock:
        items = list(_sessions.items())
        _sessions.clear()
    for _, s in items:
        s.kill()
