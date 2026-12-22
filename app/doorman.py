#!/usr/bin/env python3
"""Answers on Minecraft's port while Minecraft is off, so players see a message instead of an error.

systemd starts it whenever Minecraft stops, and stops it before Minecraft starts, because only one
program can have the port (see deploy/classypanel-doorman.conf). Strangers can reach this, so it
reads a few bytes, sends one message, and hangs up. It can't see anything else on this machine.
"""
import json
import os
import socket
import struct
import sys
import threading
import time

PORT = int(os.environ.get("DOORMAN_PORT", 25565))
NOTICE = os.environ.get("NOTICE_FILE", "/run/classypanel-notice/notice")
FRESH = 1800  # after half an hour, the reason the panel gave is out of date
OFFLINE = "The server is offline right now. If you were just playing, it's probably restarting. Try again in a minute."
places = threading.BoundedSemaphore(40)


def notice():
    try:
        if time.time() - os.stat(NOTICE).st_mtime < FRESH:
            with open(NOTICE, encoding="utf-8") as f:
                return f.read(600).strip() or OFFLINE
    except (OSError, ValueError):
        pass
    return OFFLINE


def exact(conn, count):
    data = b""
    while len(data) < count:
        chunk = conn.recv(count - len(data))
        if not chunk:
            raise ConnectionError
        data += chunk
    return data


def read_number(read):
    value = 0
    for shift in range(0, 35, 7):
        byte = read(1)[0]
        value |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return value
    raise ValueError("bad number")


def number(value):
    out = b""
    while value > 0x7F:
        out += bytes([value & 0x7F | 0x80])
        value >>= 7
    return out + bytes([value])


def packet(conn):
    size = read_number(lambda n: exact(conn, n))
    if not 0 < size <= 1024:
        raise ValueError("bad size")
    return exact(conn, size)


def send(conn, ident, body):
    conn.sendall(number(len(body) + 1) + bytes([ident]) + body)


def text(value):
    data = json.dumps(value).encode()
    return number(len(data)) + data


def greet(conn):
    hello = packet(conn)
    place = 0

    def take(count):
        nonlocal place
        part = hello[place:place + count]
        if len(part) < count:
            raise ValueError("too short")
        place += count
        return part
    if read_number(take) != 0:
        return
    version = read_number(take)
    take(read_number(take) + 2)  # the address they typed, and the port
    if read_number(take) != 1:  # joining
        packet(conn)
        return send(conn, 0, text({"text": notice()}))
    for _ in range(2):  # the server list: one question, then a ping
        asked = packet(conn)
        if asked[0] == 0:
            send(conn, 0, text({"version": {"name": "offline", "protocol": version if version < 2 ** 31 else 0},
                                "players": {"max": 0, "online": 0}, "description": {"text": notice()}}))
        elif asked[0] == 1 and len(asked) == 9:
            return send(conn, 1, asked[1:])


def hang_up(conn):
    try:
        conn.shutdown(socket.SHUT_RDWR)
    except OSError:  # gone already
        pass


def serve(conn):
    try:
        with conn:
            conn.settimeout(5)
            # Nobody gets to hold a place by sending one byte at a time.
            timer = threading.Timer(10, hang_up, (conn,))
            timer.daemon = True
            timer.start()
            try:
                greet(conn)
            finally:
                timer.cancel()
    except (OSError, ValueError, IndexError, struct.error):
        pass
    finally:
        places.release()


def main():
    try:
        listener = socket.create_server(("", PORT), family=socket.AF_INET6, dualstack_ipv6=True)
    except OSError as error:
        sys.exit(f"not needed, or the port is taken: {error}")
    print("answering while Minecraft is off", flush=True)
    while True:
        conn, _ = listener.accept()
        if places.acquire(blocking=False):
            threading.Thread(target=serve, args=(conn,), daemon=True).start()
        else:
            conn.close()


if __name__ == "__main__":
    main()
