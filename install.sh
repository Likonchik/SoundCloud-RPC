#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOST_SCRIPT="${ROOT_DIR}/native-host/soundcloud_rpc_host.py"
HOST_NAME="soundcloud_discord_rpc"
EXT_ID="soundcloud-discord-rpc@zen.local"

chmod +x "${HOST_SCRIPT}"

MANIFEST_JSON=$(cat <<EOF
{
  "name": "${HOST_NAME}",
  "description": "Native Messaging Host for SoundCloud Discord RPC",
  "path": "${HOST_SCRIPT}",
  "type": "stdio",
  "allowed_extensions": [
    "${EXT_ID}"
  ]
}
EOF
)

TARGETS=(
  "${HOME}/.mozilla/native-messaging-hosts"
  "${HOME}/.config/zen/native-messaging-hosts"
)

for dir in "${TARGETS[@]}"; do
  mkdir -p "${dir}"
  printf '%s\n' "${MANIFEST_JSON}" > "${dir}/${HOST_NAME}.json"
  echo "Installed native host manifest: ${dir}/${HOST_NAME}.json"
done

mkdir -p "${ROOT_DIR}/dist"
rm -f "${ROOT_DIR}/dist/soundcloud-discord-rpc.xpi"
(
  cd "${ROOT_DIR}/extension"
  zip -qr "${ROOT_DIR}/dist/soundcloud-discord-rpc.xpi" .
)

echo "Built XPI package: ${ROOT_DIR}/dist/soundcloud-discord-rpc.xpi"
echo ""
echo "Next steps in Zen Browser:"
echo "  1. Open about:debugging#/runtime/this-firefox -> 'Load Temporary Add-on...' -> select ${ROOT_DIR}/extension/manifest.json"
echo "     (Or if xpinstall.signatures.required is false in about:config, drag-and-drop dist/soundcloud-discord-rpc.xpi into Zen)"
echo "  2. Create an app named 'SoundCloud' at https://discord.com/developers/applications and copy its Application ID (Client ID)."
echo "  3. Click the extension icon in Zen, paste the Client ID, and press Save."
