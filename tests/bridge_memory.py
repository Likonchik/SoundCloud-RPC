"""Measure Linux host RSS and private pages against a local mock Discord socket."""
import json
import os
from pathlib import Path
import socket
import struct
import subprocess
import sys
import tempfile


def encode(body):
    raw = json.dumps(body).encode()
    return struct.pack("<I", len(raw)) + raw


def read(stream):
    size, = struct.unpack("<I", stream.read(4))
    return json.loads(stream.read(size))


def report(pid, step):
    data = {}
    for line in Path(f"/proc/{pid}/smaps_rollup").read_text().splitlines()[1:]:
        key, value, *_ = line.split()
        data[key] = int(value)
    print(step, "RSS", data["Rss:"], "private", data["Private_Dirty:"] + data["Private_Clean:"], "KiB")


def bench(command):
    print(command)
    with tempfile.TemporaryDirectory() as runtime, socket.socket(socket.AF_UNIX) as server:
        server.settimeout(4)
        server.bind(runtime + "/discord-ipc-0")
        server.listen()
        with subprocess.Popen([command], env=dict(os.environ, XDG_RUNTIME_DIR=runtime),
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
            try:
                def send(action, **extra):
                    proc.stdin.write(encode(dict(action=action, client_id="1579880361859612772", **extra)))
                    proc.stdin.flush()

                send("ping")
                conn, _ = server.accept()
                conn.settimeout(5)
                with conn, conn.makefile("rb") as stream:
                    assert stream.read(4) == bytes(4)
                    assert read(stream)["client_id"] == "1579880361859612772"
                    conn.sendall(struct.pack("<I", 1) + encode({"evt": "READY"}))
                    assert read(proc.stdout)["connected"]
                    report(proc.pid, "idle")
                    for i in range(1, 10002):
                        activity = {"details": f"Трек {i}", "state": "Artist", "type": 2,
                                    "assets": {"large_image": "https://example.org/cover.jpg"},
                                    "timestamps": {"start": i, "end": i+100000}}
                        if i <= 10000:
                            send("set_activity", activity=activity)
                        else:
                            send("clear_activity")
                            activity = None
                        assert stream.read(4) == struct.pack("<I", 1)
                        msg = read(stream)
                        assert msg["cmd"] == "SET_ACTIVITY" and msg["args"]["activity"] == activity
                        conn.sendall(struct.pack("<I", 1) + encode({"nonce": msg["nonce"]}))
                        assert read(proc.stdout)["ok"]
                        if i in (100, 1000, 5000, 10000):
                            report(proc.pid, i)
            finally:
                proc.stdin.close()
                proc.wait(timeout=5)


for host in sys.argv[1:]:
    bench(host)
