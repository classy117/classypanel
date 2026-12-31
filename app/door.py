#!/usr/bin/env python3
"""The friends' door: the only part of classypanel that strangers on the internet can reach, and only while the owner has it on.

Tailscale's Funnel brings people here. This program reads what they send, refuses everything that isn't on the short list
below, and passes the rest on to the panel in its own words. The panel checks everything again, and lets only helpers in.

It has nothing worth taking and no way out: classypanel-door.service gives it no network, no files and no rights, only the
listening socket systemd opened for it (classypanel-door.socket) and the panel's own socket for this door. So even someone
who broke into it could ask the panel only what any stranger can ask. It sees what passes through, like doorman.py it
hangs up on anyone who dawdles, and it keeps nothing.
"""
import os
import re
import socket
import sys
import threading

PANEL = os.environ.get("DOOR_PANEL", "/run/classypanel-notice/door.sock")
PORT = int(os.environ.get("DOOR_PORT", 0))  # only for the tests. systemd hands over the real one
MAX_HEAD, MAX_BODY, MAX_ANSWER = 16_384, 8192, 20_000_000
ASK_SECONDS, ALL_SECONDS = 10, 60  # to ask something, and for all of it
MOST = 64  # visitors at once

# What can be asked for here. The panel has its own list (DOOR_GETS and DOOR_POSTS), and a test keeps the two the same.
GETS = re.compile(r"/|/[a-z0-9-]{1,40}\.(js|css|svg|png|webmanifest|md|woff2)|/here\.html|/api/(setup|about|state|alerts)|/api/[a-z0-9]{1,30}/(events|history|skin|search|person)")
POSTS = re.compile(r"/api/(invite|join|login|logout|name|passkey|two-step)|/api/[a-z0-9]{1,30}/(files|command|rules|player|cancel|start|restart|stop|whenempty)")
FIRST = re.compile(r"(GET|HEAD|POST) (/[!-~]{0,2000}) HTTP/1\.[01]")
LINE = re.compile(r"([A-Za-z0-9-]{1,100}):[ \t]*([\t -~\x80-\xff]*)")
PASS_ON = {"host", "cookie", "x-classypanel", "x-classypanel-app", "content-type", "content-length", "accept-encoding", "if-none-match"}
COOKIES = re.compile(r"classypanel-friend(-device)?(-app)?=[A-Za-z0-9_-]{1,100}")
SAYS = {400: "Bad Request", 403: "Forbidden", 404: "Not Found", 413: "Too Large", 503: "Unavailable"}
places = threading.BoundedSemaphore(MOST)


class No(Exception):
    pass


def refusal(status):
    body = b'{"error": "%s"}' % {404: b"not found", 503: b"the panel isn't answering. try again in a minute."}.get(status, b"bad request")
    return (f"HTTP/1.1 {status} {SAYS[status]}\r\nContent-Type: application/json\r\nContent-Length: {len(body)}\r\n"
            "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n").encode() + body


def read_head(conn):
    """Everything up to the empty line, and whatever came after it already."""
    data = b""
    while b"\r\n\r\n" not in data:
        if len(data) > MAX_HEAD:
            raise No(413)
        chunk = conn.recv(4096)
        if not chunk:
            raise ConnectionError
        data += chunk
    head, _, rest = data.partition(b"\r\n\r\n")
    if len(head) > MAX_HEAD:
        raise No(413)
    return head.decode("latin-1"), rest


def understand(head):
    """The request in the door's own words, and the size of its body. Anything unusual is refused rather than guessed at."""
    first, *lines = head.split("\r\n")
    match = FIRST.fullmatch(first)
    if not match:
        raise No(400)
    verb, target = match.groups()
    path = target.partition("?")[0]
    if not (POSTS if verb == "POST" else GETS).fullmatch(path):
        raise No(404)
    kept = {}
    for line in lines:
        header = LINE.fullmatch(line)
        if not header:
            raise No(400)
        name, value = header[1].lower(), header[2].strip()
        if name == "transfer-encoding":  # two ways to say where a request ends is how one hides inside another
            raise No(400)
        if name in PASS_ON:
            if name in kept or not value.isascii():
                raise No(400)
            kept[name] = value
    if "host" not in kept:
        raise No(400)
    size = kept.pop("content-length", "0")
    if not re.fullmatch(r"[0-9]{1,9}", size) or verb != "POST" and int(size):
        raise No(400)
    if int(size) > MAX_BODY:
        raise No(413)
    # The owner's own sign-in at home belongs to the same name, so a browser sends that cookie here too. It goes no further.
    mine = [part.strip() for part in kept.pop("cookie", "").split(";") if COOKIES.fullmatch(part.strip())]
    if mine:
        kept["cookie"] = "; ".join(mine)
    if verb == "POST":
        kept["content-length"] = str(int(size))
    said = [f"{verb} {target} HTTP/1.1"] + [f"{name}: {value}" for name, value in kept.items()] + ["connection: close"]
    return ("\r\n".join(said) + "\r\n\r\n").encode("ascii"), int(size)


def hang_up(*conns):
    for conn in conns:
        try:
            conn.shutdown(socket.SHUT_RDWR)
        except OSError:  # gone already
            pass


def after(seconds, *conns):
    timer = threading.Timer(seconds, hang_up, conns)
    timer.daemon = True
    timer.start()
    return timer


def visit(conn, panel, hurry):
    head, rest = read_head(conn)
    asked, size = understand(head)
    if len(rest) > size:  # a second request behind the first
        raise No(400)
    while len(rest) < size:
        chunk = conn.recv(size - len(rest))
        if not chunk:
            raise ConnectionError
        rest += chunk
    hurry.cancel()  # they've asked, so now it's up to the panel
    try:
        panel.connect(PANEL)
        panel.sendall(asked + rest)
        answer = panel.recv(65536)
    except OSError:
        answer = b""
    if not answer:
        raise No(503)
    conn.settimeout(ALL_SECONDS)
    sent = 0
    while answer and sent < MAX_ANSWER:
        conn.sendall(answer)
        sent += len(answer)
        answer = panel.recv(65536)


def serve(conn):
    try:
        with conn, socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as panel:
            conn.settimeout(ASK_SECONDS)
            panel.settimeout(ALL_SECONDS)
            # Nobody gets to hold a place by sending one byte at a time.
            timers = after(ASK_SECONDS, conn), after(ALL_SECONDS, conn, panel)
            try:
                visit(conn, panel, timers[0])
            except No as no:
                conn.sendall(refusal(no.args[0]))
            finally:
                for timer in timers:
                    timer.cancel()
    except OSError:
        pass
    finally:
        places.release()


def listener():
    if PORT:
        return socket.create_server(("127.0.0.1", PORT))
    if os.environ.get("LISTEN_PID") != str(os.getpid()) or os.environ.get("LISTEN_FDS") != "1":
        sys.exit("systemd starts this, through classypanel-door.socket")
    return socket.socket(fileno=3)


def main():
    door = listener()
    door.setblocking(True)
    print("the friends' door is answering", flush=True)
    while True:
        places.acquire()  # the ones who don't fit wait outside, in the socket's own queue
        try:
            conn, _ = door.accept()
        except OSError:
            places.release()
            continue
        threading.Thread(target=serve, args=(conn,), daemon=True).start()


if __name__ == "__main__":
    main()
