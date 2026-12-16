#!/bin/sh
# 에이전트 빌더 실행 (macOS / Linux 터미널): sh start.sh
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then
  exec python3 run.py
else
  echo "Python 3.10 이상이 필요합니다. https://www.python.org/downloads/"
  exit 1
fi