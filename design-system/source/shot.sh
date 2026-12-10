#!/bin/sh
# shot.sh page.html out.png W H : headless Edge screenshot, retried with a fresh profile
rm -f "$2"
for i in 1 2 3 4; do
  timeout 60 "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --disable-gpu --hide-scrollbars --no-first-run \
    --force-device-scale-factor=1.5 --user-data-dir="$TEMP/csc-shot-$$-$i" --window-size=$3,$4 --virtual-time-budget=1500 \
    --screenshot="$(cygpath -w "$PWD/$2")" "file:///$(cygpath -m "$PWD/$1")" >/dev/null 2>&1
  [ -f "$2" ] && { echo "ok $2"; exit 0; }
done
echo "FAILED $2"; exit 1
