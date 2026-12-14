#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOST_SCRIPT="$ROOT_DIR/native-host/soundcloud_rpc_host.py"
chmod +x "$HOST_SCRIPT"

python3 - "$HOST_SCRIPT" <<'PY'
import json
from pathlib import Path
import sys

manifest = {
    "name": "soundcloud_discord_rpc",
    "description": "Native Messaging Host for SoundCloud Discord RPC",
    "path": sys.argv[1],
    "type": "stdio",
    "allowed_extensions": ["soundcloud-discord-rpc@zen.local"],
}
for browser in (".mozilla", ".config/zen"):
    folder = Path.home() / browser / "native-messaging-hosts"
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / (manifest["name"] + ".json")
    target.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print("Registered:", target)
PY

echo "Start Discord Desktop and open about:debugging#/runtime/this-firefox"
echo "Choose Load Temporary Add-on and select $ROOT_DIR/extension/manifest.json"
echo "Play a track on SoundCloud. The Discord Client ID is already configured."
