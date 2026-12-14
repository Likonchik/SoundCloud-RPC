#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
target="${RUST_TARGET:-$(rustc -vV | sed -n 's/^host: //p')}"
cargo build --manifest-path native-host/Cargo.toml --release --locked --target "$target"
install -m 755 "native-host/target/$target/release/soundcloud-rpc" dist/soundcloud-rpc
if [[ ${1:-} == --windows ]]; then
  win_target=x86_64-pc-windows-gnullvm
  export CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER="${CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER:-x86_64-w64-mingw32-clang}"
  export CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_RUSTFLAGS="-C link-arg=-static -C target-feature=+crt-static"
  cargo build --manifest-path native-host/Cargo.toml --release --locked --target "$win_target"
  install -m 755 "native-host/target/$win_target/release/soundcloud-rpc.exe" dist/SoundCloud-RPC.exe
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
common = files + [Path("README.md"), Path("THIRD-PARTY-NOTICES.txt"), *sorted(Path("docs").glob("*.md")), *sorted(Path("docs").glob("*.png"))]
artifacts = [Path("dist/soundcloud-discord-rpc.xpi")]
platforms = {"linux": [Path("install.sh"), Path("dist/soundcloud-rpc")]}
if sys.argv[1] == "--windows":
    platforms["windows-x64"] = [Path("dist/SoundCloud-RPC.exe")]

for platform, extras in platforms.items():
    name = f"SoundCloud-RPC-{version}-{platform}"
    archive = Path("dist") / (name + ".zip")
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        for p in common:
            bundle.write(p, Path(name) / p)
        for p in extras:
            bundle.write(p, Path(name) / p.name)
    artifacts.append(archive)

with open("dist/SHA256SUMS", "w") as checksums:
    for artifact in artifacts:
        print(hashlib.sha256(artifact.read_bytes()).hexdigest(), artifact.name, sep="  ", file=checksums)
PY
