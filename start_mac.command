#!/bin/bash
# 에이전트 빌더 실행 (macOS) — Finder에서 더블클릭
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then
  python3 run.py
else
  echo ""
  echo "Python 3.10 이상이 필요합니다. https://www.python.org/downloads/ 에서 설치해 주세요."
  echo ""
  read -r -p "Enter 키를 누르면 창을 닫습니다."
fi