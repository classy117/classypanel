#!/usr/bin/env python3
"""Saves the world and closes Zomboid, over its console. zomboid.service runs this to stop it.
If the console doesn't answer, systemd stops the server itself after 3 minutes."""
import os
import socket
import struct
import sys
import time

PORT, PASSWORD = 27015, open("/opt/zomboid/rcon.pass").read().strip()


def packet(ident, kind, text):
    body = struct.pack("<ii", ident, kind) + text.encode() + b"\0\0"
    return struct.pack("<i", len(body)) + body


def read(sock):
    size, = struct.unpack("<i", sock.recv(4))
    data = b""
    while len(data) < size:
        data += sock.recv(size - len(data))
    return struct.unpack("<i", data[:4])[0]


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
except OSError as error:
    sys.exit(f"couldn't reach the console: {error}")
pid = int(os.environ.get("MAINPID") or 0)
for _ in range(170):  # quit saves too; wait for the server to close
    if not pid or not os.path.exists(f"/proc/{pid}"):
        break
    time.sleep(1)
