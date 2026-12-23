#!/usr/bin/env python3
"""Saves the world and closes Zomboid, over its console. zomboid.service runs this to stop it.
If the console doesn't answer, systemd stops the server itself after 3 minutes. If there's no console at all, the world isn't open:
the server is still loading, or a mod kept it from loading and it hangs. Then it's just closed."""
import os
import signal
import socket
import struct
import sys
import time

PORT = int(os.environ.get("PZ_RCON_PORT", 27015))
with open(os.path.join(os.environ.get("PZ_BASE", "/opt/zomboid"), "rcon.pass")) as f:
    PASSWORD = f.read().strip()
pid = int(os.environ.get("MAINPID") or 0)


def packet(ident, kind, text):
    body = struct.pack("<ii", ident, kind) + text.encode() + b"\0\0"
    return struct.pack("<i", len(body)) + body


def read(sock):
    size, = struct.unpack("<i", sock.recv(4))
    data = b""
    while len(data) < size:
        data += sock.recv(size - len(data))
    return struct.unpack("<i", data[:4])[0]


def game():
    """The game itself. MAINPID is the script that started it."""
    for one in filter(str.isdigit, os.listdir("/proc")):
        try:
            with open(f"/proc/{one}/stat") as f:
                name, rest = f.read().split("(", 1)[1].rsplit(")", 1)
            if name.startswith("ProjectZomboid") and int(rest.split()[1]) == pid:
                return int(one)
        except (OSError, ValueError, IndexError):
            pass
    return pid


def close():
    """Ask it, and after half a minute don't ask."""
    for how, seconds in ((signal.SIGTERM, 30), (signal.SIGKILL, 10)):
        try:
            os.kill(game(), how)
        except ProcessLookupError:
            return
        for _ in range(seconds):
            if not os.path.exists(f"/proc/{pid}"):
                return
            time.sleep(1)


try:
    with socket.create_connection(("127.0.0.1", PORT), timeout=90) as sock:  # a save can take a while
        sock.sendall(packet(1, 3, PASSWORD))
        if read(sock) == -1:
            sys.exit("the console refused the password")
        sock.sendall(packet(2, 2, "save"))
        read(sock)
        sock.sendall(packet(3, 2, "quit"))
        try:
            read(sock)  # hanging up before this answer leaves an error in Zomboid's log
        except (OSError, struct.error):
            pass  # it may close the console as it quits
except ConnectionRefusedError:
    if pid:
        close()
    sys.exit()
except OSError as error:
    sys.exit(f"couldn't reach the console: {error}")
for _ in range(170):  # quit saves too; wait for the server to close
    if not pid or not os.path.exists(f"/proc/{pid}"):
        break
    time.sleep(1)
