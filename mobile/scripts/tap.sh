#!/usr/bin/env bash
# Dev helper for emulator checks: tap the centre of the first on-screen element whose text or
# content-desc equals "$1" (or contains it with -c). Uses uiautomator, so it follows the real layout.
set -euo pipefail
export PATH="$HOME/.cache/claude-android/sdk/platform-tools:$PATH"
mode=exact; [ "${1:-}" = "-c" ] && { mode=contains; shift; }
want="$1"; nth="${2:-1}"
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
adb exec-out cat /sdcard/ui.xml | python3 -c '
import sys, re, xml.etree.ElementTree as ET
want, mode, nth = sys.argv[1], sys.argv[2], int(sys.argv[3])
hits = []
for n in ET.fromstring(sys.stdin.read()).iter("node"):
    for label in (n.get("text", ""), n.get("content-desc", "")):
        if label and (label == want if mode == "exact" else want in label):
            x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds")))
            hits.append(((x1 + x2) // 2, (y1 + y2) // 2)); break
if len(hits) < nth: sys.exit(f"not found: {want}")
print(*hits[nth - 1])
' "$want" "$mode" "$nth" | { read -r x y; adb shell input tap "$x" "$y"; echo "tapped $want at $x,$y"; }
