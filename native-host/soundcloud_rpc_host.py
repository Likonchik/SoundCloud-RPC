#!/usr/bin/env python3
"""Native Messaging host that bridges Zen Browser extension to Discord IPC."""

import json
import os
import socket
import struct
import sys
import uuid


OP_HANDSHAKE = 0
OP_FRAME = 1
OP_CLOSE = 2


def find_ipc_sockets():
    """Return candidate Discord IPC socket paths in priority order."""
    search_dirs = []
    for env_var in ("XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"):
        val = os.environ.get(env_var)
        if val:
            search_dirs.append(val)
    search_dirs.append("/tmp")

    runtime_dir = os.environ.get("XDG_RUNTIME_DIR")
    if runtime_dir:
        search_dirs.extend([
            os.path.join(runtime_dir, "app", "com.discordapp.Discord"),
            os.path.join(runtime_dir, "snap.discord"),
            os.path.join(runtime_dir, ".flatpak", "com.discordapp.Discord", "xdg-run"),
        ])

    seen = set()
    candidates = []
    for base in search_dirs:
        if not base or base in seen:
            continue
        seen.add(base)
        for i in range(10):
            path = os.path.join(base, f"discord-ipc-{i}")
            if os.path.exists(path):
                candidates.append(path)
    return candidates


class DiscordIPCClient:
    """Minimal synchronous Discord Rich Presence IPC client."""

    def __init__(self):
        self.sock = None
        self.client_id = None
        self.socket_path = None

    def close(self):
        if self.sock is not None:
            try:
                self._send_raw(OP_CLOSE, {})
            except OSError:
                pass
            try:
                self.sock.close()
            except OSError:
                pass
        self.sock = None
        self.client_id = None
        self.socket_path = None

    def _send_raw(self, opcode, payload):
        data = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        header = struct.pack("<II", opcode, len(data))
        self.sock.sendall(header + data)

    def _recv_exact(self, size):
        buf = bytearray()
        while len(buf) < size:
            chunk = self.sock.recv(size - len(buf))
            if not chunk:
                raise ConnectionError("Discord IPC closed connection")
            buf.extend(chunk)
        return bytes(buf)

    def _recv_raw(self):
        header = self._recv_exact(8)
        opcode, length = struct.unpack("<II", header)
        body = self._recv_exact(length) if length > 0 else b"{}"
        return opcode, json.loads(body.decode("utf-8", errors="replace"))

    def ensure_connected(self, client_id):
        if not client_id:
            raise ValueError("Missing Discord client_id")

        if self.sock is not None and self.client_id == client_id:
            return

        self.close()
        last_err = None
        for path in find_ipc_sockets():
            sock = None
            try:
                sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
                sock.settimeout(2.5)
                sock.connect(path)
                self.sock = sock
                self.client_id = client_id
                self.socket_path = path

                self._send_raw(OP_HANDSHAKE, {"v": 1, "client_id": str(client_id)})
                op, resp = self._recv_raw()
                if op == OP_CLOSE or resp.get("evt") == "ERROR":
                    raise ConnectionError(resp.get("data", {}).get("message", "Handshake rejected"))
                return
            except Exception as exc:
                last_err = exc
                if sock is not None:
                    try:
                        sock.close()
                    except OSError:
                        pass
                self.sock = None
                self.client_id = None
                self.socket_path = None

        raise ConnectionError(str(last_err) if last_err else "No discord-ipc socket found")

    def set_activity(self, client_id, activity):
        for attempt in range(2):
            try:
                self.ensure_connected(client_id)
                payload = {
                    "cmd": "SET_ACTIVITY",
                    "args": {
                        "pid": os.getpid(),
                        "activity": activity,
                    },
                    "nonce": str(uuid.uuid4()),
                }
                self._send_raw(OP_FRAME, payload)
                op, resp = self._recv_raw()
                if resp.get("evt") == "ERROR":
                    msg = resp.get("data", {}).get("message", "SET_ACTIVITY error")
                    return {"ok": False, "error": msg}
                return {"ok": True, "socket_path": self.socket_path, "response_evt": resp.get("evt")}
            except Exception as exc:
                self.close()
                if attempt == 1:
                    return {"ok": False, "error": str(exc)}
        return {"ok": False, "error": "Failed to update Discord activity"}

    def clear_activity(self, client_id=None):
        if self.sock is None:
            if not client_id:
                return {"ok": True, "cleared": False}
            try:
                self.ensure_connected(client_id)
            except Exception as exc:
                return {"ok": False, "error": str(exc)}

        try:
            payload = {
                "cmd": "SET_ACTIVITY",
                "args": {
                    "pid": os.getpid(),
                    "activity": None,
                },
                "nonce": str(uuid.uuid4()),
            }
            self._send_raw(OP_FRAME, payload)
            self._recv_raw()
            return {"ok": True, "cleared": True}
        except Exception as exc:
            self.close()
            return {"ok": False, "error": str(exc)}


def read_native_message():
    raw_len = sys.stdin.buffer.read(4)
    if not raw_len or len(raw_len) < 4:
        return None
    msg_len = struct.unpack("<I", raw_len)[0]
    if msg_len == 0:
        return {}
    raw_msg = sys.stdin.buffer.read(msg_len)
    if len(raw_msg) < msg_len:
        return None
    return json.loads(raw_msg.decode("utf-8"))


def write_native_message(obj):
    encoded = json.dumps(obj, separators=(",", ":")).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("<I", len(encoded)))
    sys.stdout.buffer.write(encoded)
    sys.stdout.buffer.flush()


def main():
    ipc = DiscordIPCClient()
    last_client_id = None

    try:
        while True:
            msg = read_native_message()
            if msg is None:
                break

            action = msg.get("action")
            client_id = msg.get("client_id") or last_client_id
            if msg.get("client_id"):
                last_client_id = msg["client_id"]

            if action == "ping":
                sockets = find_ipc_sockets()
                resp = {
                    "ok": True,
                    "connected": ipc.sock is not None,
                    "socket_path": ipc.socket_path,
                    "available_sockets": sockets,
                }
                if client_id:
                    if ipc.socket_path not in sockets or ipc.client_id != client_id:
                        ipc.close()
                        resp.update(connected=False, socket_path=None)
                    try:
                        ipc.ensure_connected(client_id)
                        resp["connected"] = True
                        resp["socket_path"] = ipc.socket_path
                    except Exception as exc:
                        resp["connect_error"] = str(exc)
                write_native_message(resp)

            elif action == "set_activity":
                activity = msg.get("activity")
                if not client_id:
                    write_native_message({"ok": False, "error": "Discord Client ID is not configured"})
                elif not isinstance(activity, dict):
                    write_native_message({"ok": False, "error": "Invalid activity payload"})
                else:
                    write_native_message(ipc.set_activity(client_id, activity))

            elif action == "clear_activity":
                write_native_message(ipc.clear_activity(client_id))

            else:
                write_native_message({"ok": False, "error": f"Unknown action: {action}"})
    finally:
        if last_client_id:
            ipc.clear_activity(last_client_id)
        ipc.close()


if __name__ == "__main__":
    main()
