#!/usr/bin/python3 -I
"""Sends commands to Minecraft's console (RCON) and prints the answers. new-minecraft.sh installs it as
tools/mcrcon/mcrcon, in place of the mcrcon program, and takes the same settings, so the backup and the
panel's scripts work the same on either:

  MCRCON_HOST=127.0.0.1 MCRCON_PORT=25575 MCRCON_PASS=... mcrcon "save-all flush" "list"

It exits with 1 if Minecraft isn't running or the password is wrong. It changes nothing by itself.
"""
import os
import re
import socket
import struct
import sys


def packet(ident, kind, text):
    body = struct.pack("<ii", ident, kind) + text.encode() + b"\0\0"
    return struct.pack("<i", len(body)) + body


def exactly(sock, size):
    data = b""
    while len(data) < size:
        chunk = sock.recv(size - len(data))
        if not chunk:
            raise ConnectionError("the console closed")
        data += chunk
    return data


def answer(sock):
    size, = struct.unpack("<i", exactly(sock, 4))
    if not 10 <= size <= 4106:
        raise ConnectionError("that isn't an answer from the console")
    data = exactly(sock, size)
    ident, kind = struct.unpack("<ii", data[:8])
    return ident, kind, data[8:-2].decode(errors="replace")


def main(commands):
    host, port = os.environ.get("MCRCON_HOST", "127.0.0.1"), int(os.environ.get("MCRCON_PORT", "25575"))
    try:
        with socket.create_connection((host, port), timeout=60) as sock:  # "save-all flush" can take a while
            sock.sendall(packet(1, 3, os.environ.get("MCRCON_PASS", "")))
            ident, kind, _ = answer(sock)
            if kind == 0 and ident == 1:  # Zomboid sends an empty packet first, and every answer would come one too late
                ident, _, _ = answer(sock)
            if ident == -1:
                sys.exit("the console refused the password")
            for n, command in enumerate(commands, 2):
                sock.sendall(packet(n, 2, command))
                text = answer(sock)[2]
                if text:
                    print(re.sub("\u00a7.", "", text))  # without Minecraft's colour codes
    except (OSError, ValueError, struct.error) as error:
        sys.exit(f"couldn't reach the console: {error}")


if __name__ == "__main__":
    main(sys.argv[1:])
