#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
if [[ ${1:-} == --windows ]]; then
  (cd native-host/windows && GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build \
    -trimpath -buildvcs=false -ldflags="-s -w -H windowsgui" -o ../../dist/SoundCloud-RPC.exe .)
fi
python3 - "${1:-}" <<'PY'
import hashlib
import sys
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path("extension")
files = sorted(p for p in root.rglob("*") if p.is_file() and not p.name.startswith("."))
with ZipFile("dist/soundcloud-discord-rpc.xpi", "w", ZIP_DEFLATED) as xpi:
    for p in files:
        xpi.write(p, p.relative_to(root))

version = json.loads((root / "manifest.json").read_text())["version"]
common = files + [Path("README.md"), *sorted(Path("docs").glob("*.md")), *sorted(Path("docs").glob("*.png"))]
artifacts = [Path("dist/soundcloud-discord-rpc.xpi")]
platforms = {"linux": [Path("install.sh"), Path("native-host/soundcloud_rpc_host.py")]}
if sys.argv[1] == "--windows":
    platforms["windows-x64"] = [Path("dist/SoundCloud-RPC.exe"), Path("native-host/windows/GO-LICENSE.txt")]

for platform, extras in platforms.items():
    name = f"SoundCloud-RPC-{version}-{platform}"
    archive = Path("dist") / (name + ".zip")
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        for p in common:
            bundle.write(p, Path(name) / p)
        for p in extras:
            bundle.write(p, Path(name) / (p.name if platform == "windows-x64" else p))
    artifacts.append(archive)

with open("dist/SHA256SUMS", "w") as checksums:
    for artifact in artifacts:
        print(hashlib.sha256(artifact.read_bytes()).hexdigest(), artifact.name, sep="  ", file=checksums)
PY
