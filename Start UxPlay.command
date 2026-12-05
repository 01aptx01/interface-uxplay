#!/bin/zsh
cd "$(dirname "$0")"
if /usr/bin/curl -fsS http://127.0.0.1:8765/api/status >/dev/null 2>&1; then
  /usr/bin/open http://127.0.0.1:8765
  exit 0
fi
python3 server.py
