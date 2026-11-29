#!/usr/bin/env bash
# Package web assets on Linux/macOS (and optionally build Windows binary if cargo-xwin / mingw target is installed).
# For native Windows Release builds, run scripts/build.ps1 on Windows (or GitHub Actions windows-latest).
# Usage: scripts/build.sh [version]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
VER="${1:-$(sed -n 's/^version = "\([^"]*\)"/\1/p' src-tauri/Cargo.toml | head -1)}"
OUT="$ROOT/dist"
rm -rf "$OUT"; mkdir -p "$OUT"

zipdir() {
  if command -v zip >/dev/null; then zip -qr -9 "$1" "$2"
  else python3 - "$1" "$2" <<'PY'
import sys, os, zipfile
z = zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED, compresslevel=9)
for r, _, fs in os.walk(sys.argv[2]):
    for f in sorted(fs):
        z.write(os.path.join(r, f))
PY
  fi
}

# Verify web assets & JSON integrity
python3 - <<'PY'
import json, pathlib, sys
root = pathlib.Path(".")
required = [
    "web/index.html",
    "web/css/style.css",
    "web/js/main.js",
    "web/js/themes.js",
    "web/js/nebula-baker.js",
    "web/js/meridian-topology.js",
    "web/js/body-renderer.js",
    "web/js/dial-renderer.js",
    "web/js/camera-controller.js",
    "web/js/landmark-overlay.js",
    "web/js/acupoint-picker.js",
    "web/js/ui-controller.js",
    "web/data/ziwu-data.json",
    "web/data/acupoints.json",
    "web/LivelyInfo.json",
    "web/LivelyProperties.json",
    "web/lib/three.module.js",
    "web/models/body.bin",
    "web/models/body.json",
    "web/models/meridians3d.json",
]
for rel in required:
    if not (root / rel).is_file():
        sys.exit(f"Missing required asset: {rel}")
ziwu = json.loads((root / "web/data/ziwu-data.json").read_text(encoding="utf-8"))
acu = json.loads((root / "web/data/acupoints.json").read_text(encoding="utf-8"))
assert len(ziwu["order"]) == 12, "Expected 12 meridians"
assert len(acu) >= 48, f"Expected >=48 acupoints, got {len(acu)}"
print(f"Verified {len(required)} web assets, 12 meridians, {len(acu)} acupoints.")
PY

zipdir "$OUT/ZiwuMeridianClock-v$VER-web.zip" web
( cd "$OUT" && sha256sum "ZiwuMeridianClock-v$VER-web.zip" > SHA256SUMS.txt && cat SHA256SUMS.txt )
echo "done (web package): $OUT"
