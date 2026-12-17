"""에이전트 빌더 실행.

    python run.py

처음 실행하면 이 폴더 안에 가상환경(.venv)을 만들고 필요한 패키지를 설치합니다 (몇 분 걸립니다).
그다음부터는 바로 서버를 띄우고 브라우저를 엽니다. 끄려면 이 창에서 Ctrl+C를 누르거나 창을 닫습니다.
"""

import hashlib
import os
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def pick_venv() -> Path:
    """같은 폴더를 Windows와 WSL(리눅스)에서 번갈아 열어도 가상환경이 섞이지 않게 합니다."""
    base = ROOT / ".venv"
    if os.name == "nt":
        if (base / "bin").exists() and not (base / "Scripts").exists():
            return ROOT / ".venv-win"
        return base
    if (base / "Scripts").exists():  # Windows에서 만든 .venv가 이미 있음 → 리눅스용은 따로
        return ROOT / ".venv-linux"
    return base


VENV = pick_venv()
REQ = ROOT / "requirements.txt"
STAMP = VENV / ".requirements.sha256"
DEFAULT_PORT = 8765
MIN_PY = (3, 10)


def say(msg: str = "") -> None:
    print(msg, flush=True)


def venv_python() -> Path:
    if os.name == "nt":
        return VENV / "Scripts" / "python.exe"
    return VENV / "bin" / "python"


def in_our_venv() -> bool:
    try:
        return Path(sys.prefix).resolve() == VENV.resolve()
    except OSError:
        return False


def check_python() -> None:
    if sys.version_info < MIN_PY:
        say(f"Python {MIN_PY[0]}.{MIN_PY[1]} 이상이 필요합니다. 지금 버전: {sys.version.split()[0]}")
        say("https://www.python.org/downloads/ 에서 새 버전을 설치한 뒤 다시 실행해 주세요.")
        sys.exit(1)


def create_venv() -> None:
    say(f"처음 실행이라 가상환경({VENV.name})을 만듭니다...")
    import venv
    try:
        venv.EnvBuilder(with_pip=True, clear=False).create(VENV)
    except Exception as e:  # noqa: BLE001
        say(f"가상환경을 만들지 못했습니다: {e}")
        if sys.platform.startswith("linux"):
            say("리눅스라면 'sudo apt install python3-venv' 를 먼저 실행해 주세요.")
        sys.exit(1)


def requirements_hash() -> str:
    # 운영체제와 Python 버전까지 넣어, 다른 환경에서 설치한 기록을 내 것으로 착각하지 않게 합니다.
    tag = f"{sys.platform}-{sys.version_info[0]}.{sys.version_info[1]}"
    return hashlib.sha256(REQ.read_bytes() + tag.encode()).hexdigest()


def ensure_packages() -> None:
    want = requirements_hash()
    if STAMP.exists() and STAMP.read_text().strip() == want:
        return
    say("필요한 패키지를 설치합니다 (처음 한 번, 몇 분 걸립니다)...")
    cmd = [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "-r", str(REQ)]
    r = subprocess.run(cmd)
    if r.returncode != 0:
        say()
        say("패키지 설치에 실패했습니다.")
        say("- 인터넷 연결을 확인해 주세요. 사내망이면 프록시 설정이 필요할 수 있습니다.")
        say("  예) set HTTPS_PROXY=http://프록시주소:포트  (맥: export HTTPS_PROXY=...)")
        say("- 다시 실행하면 이어서 설치합니다.")
        sys.exit(1)
    STAMP.write_text(want)
    say("설치 완료.")


def free_port(start: int) -> int:
    for port in range(start, start + 30):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    say("빈 포트를 찾지 못했습니다. 다른 프로그램을 닫고 다시 실행해 주세요.")
    sys.exit(1)


def open_browser_when_ready(url: str, port: int) -> None:
    def wait_and_open():
        for _ in range(120):
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                    break
            except OSError:
                time.sleep(0.25)
        if os.environ.get("AGENT_BUILDER_NO_BROWSER") != "1":
            webbrowser.open(url)

    threading.Thread(target=wait_and_open, daemon=True).start()


def serve() -> None:
    sys.path.insert(0, str(ROOT))
    import uvicorn

    port = free_port(int(os.environ.get("AGENT_BUILDER_PORT", DEFAULT_PORT)))
    url = f"http://127.0.0.1:{port}"
    say()
    say("─" * 52)
    say("  에이전트 빌더가 실행되었습니다")
    say(f"  브라우저 주소: {url}")
    say("  끄려면 이 창에서 Ctrl+C 를 누르거나 창을 닫으세요")
    say("─" * 52)
    say()
    open_browser_when_ready(url, port)
    uvicorn.run("app.main:app", host="127.0.0.1", port=port, log_level="warning")


def main() -> None:
    check_python()
    os.chdir(ROOT)
    if not in_our_venv():
        if not venv_python().exists():
            create_venv()
        env = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
        try:
            r = subprocess.run([str(venv_python()), str(ROOT / "run.py")], env=env)
        except KeyboardInterrupt:
            return
        sys.exit(r.returncode)
    ensure_packages()
    try:
        serve()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
