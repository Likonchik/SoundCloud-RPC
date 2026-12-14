#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
python3 - <<'PY'
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path("extension")
files = sorted(p for p in root.rglob("*") if p.is_file() and not p.name.startswith("."))
with ZipFile("dist/soundcloud-discord-rpc.xpi", "w", ZIP_DEFLATED) as xpi:
    for p in files:
        xpi.write(p, p.relative_to(root))

version = json.loads((root / "manifest.json").read_text())["version"]
name = f"SoundCloud-RPC-{version}-linux"
with ZipFile(f"dist/{name}.zip", "w", ZIP_DEFLATED) as bundle:
    for p in files + [Path("install.sh"), Path("native-host/soundcloud_rpc_host.py"),
                      Path("README.md"), *sorted(Path("docs").glob("*.md")), *sorted(Path("docs").glob("*.png"))]:
        bundle.write(p, Path(name) / p)
PY
(cd dist && sha256sum soundcloud-discord-rpc.xpi SoundCloud-RPC-*-linux.zip > SHA256SUMS)
