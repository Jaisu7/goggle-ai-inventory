#!/bin/bash
# Every browser feature check, each stage on a fresh demo database. Linux build machine only:
# needs PostgreSQL on 127.0.0.1 (user postgres), Chrome, and Python with Playwright.
cd "$(dirname "$0")"
for s in stage1 stage2 stage3 stage4 stage5 stage6 stage7 motion; do
  bash reset.sh >/dev/null 2>&1 </dev/null
  [ "$s" = stage6 ] && python3 activity.py >/dev/null 2>&1 </dev/null   # a busy day first
  python3 $s.py > out/$s.log 2>&1 </dev/null
  echo "$s: $(grep -c '^PASS' out/$s.log) pass, $(grep -c '^FAIL' out/$s.log) fail"; grep '^FAIL' out/$s.log
done
pkill -f "node src/server.js" || true
