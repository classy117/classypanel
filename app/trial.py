#!/usr/bin/env python3
"""The test start: boots a throwaway copy of the server with the queued changes in it.

  trial.py prepare   unpack the newest backup, put the changes in, and let Fabric, NeoForge, Forge or Paper fetch their files
  trial.py run       start it without any network, wait until it's up, stop it, and delete the copy

Two steps, because the first needs the internet and the second must not have it: that way the copy
can't clash with the real server's ports, and nobody can join it. The real server folder is
read-only to both. The result goes to panel-files/test.json, the whole log to panel-files/test-log.txt.
"""
import fcntl
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compat  # noqa: E402
import files  # noqa: E402
import packs  # noqa: E402
import start  # noqa: E402

WORK = os.path.join(files.BASE, "panel-test", "copy")
COPY = os.path.join(WORK, "server")
BACKUPS = os.path.join(files.BASE, "backups")
HEAP = os.environ.get("TEST_HEAP", "-Xmx2G")
PACK_HEAP = 6  # gb at most. A modpack gets what the server has, because 2 isn't enough for most
START_SECONDS = int(os.environ.get("TEST_SECONDS", 900))
# Off in the copy, so it can't reach or be mistaken for the real server.
PROPERTIES = {"server-ip": "127.0.0.1", "enable-rcon": "false", "enable-query": "false", "management-server-enabled": "false"}
STAMP = re.compile(r"^\[[\d:]+\] \[[^\]]*\](?: \([^)]*\)| \[[^\]]*\])?:? ?|^\[[\d:]+ [A-Z]+\]:? ?")  # Mojang's and Fabric's, then Paper's
ERROR = re.compile(r"/(ERROR|FATAL)\]|^\[[\d:]+ (ERROR|FATAL)\]")


def fail(text, details=(), **more):
    finish({"ok": False, "reason": text, "details": list(details)[:12], **more})
    sys.exit(f"ERROR: the test start failed: {text}")


def finish(result):
    files.save("test.json", {**result, "mark": files.load("testing.json", None), "time": int(time.time() * 1000)})
    shutil.rmtree(WORK, ignore_errors=True)


def progress(stage, percent=None):
    """For the panel's progress display."""
    files.save("progress.json", {"stage": stage, "percent": percent, "time": time.time()})


def unpack(path):
    """Feed the backup to tar ourselves, so we know how far it is."""
    size, sent, shown = os.path.getsize(path), 0, -1
    tar = subprocess.Popen(["tar", "-xzp", "-C", WORK], stdin=subprocess.PIPE)
    try:
        with open(path, "rb") as f, tar.stdin:
            while chunk := f.read(1 << 20):
                tar.stdin.write(chunk)
                sent += len(chunk)
                if sent * 100 // size != shown:
                    shown = sent * 100 // size
                    progress("copy", shown)
    except BrokenPipeError:  # tar gave up, and has said why
        pass
    return tar.wait() == 0


def newest_backup():
    checked = [n for n in os.listdir(BACKUPS) if re.fullmatch(r"server-\d{4}(-\d\d){4}\.tar\.gz\.sha256", n)]
    if not checked:
        fail("there's no checked backup to test with")
    return max(checked).removesuffix(".sha256")


def keep(name):
    """Set this backup aside, so the usual clean-up doesn't delete it. A hard link takes no extra space."""
    os.makedirs(files.KEPT, mode=0o750, exist_ok=True)
    for file in (name, name + ".sha256"):
        target = os.path.join(files.KEPT, file)
        if not os.path.exists(target):
            os.link(os.path.join(BACKUPS, file), target)


def java(extra=()):
    args = start.command(COPY)
    heap, usual = HEAP, next((re.fullmatch(r"-Xmx(\d+)G", a) for a in args if a.startswith("-Xmx")), None)
    if usual and (start.current(COPY).get("pack") or {}).get("name") and "TEST_HEAP" not in os.environ:
        heap = f"-Xmx{max(2, min(PACK_HEAP, int(usual[1])))}G"
    args = [heap if a.startswith("-Xmx") else a for a in args if not a.startswith("-Xms")]
    return args + list(extra)


def prepare():
    files.save("test.json", None)
    progress("copy", 0)
    files.save("testing.json", files.mark())
    for old in (WORK, os.path.join(files.STORE, "ready")):
        shutil.rmtree(old, ignore_errors=True)
    if shutil.disk_usage(files.BASE).free < 4 * files.MIN_FREE:
        fail("the disk is too full for a test start")
    os.makedirs(WORK, mode=0o750)  # install.sh made the folder around it
    with open(os.path.join(BACKUPS, ".lock")) as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)
        except OSError:
            fail("a backup is running")
        name = newest_backup()
        print(f"Unpacking {name} for a test start", flush=True)
        if not unpack(os.path.join(BACKUPS, name)):
            fail("the backup couldn't be unpacked")
        if files.load("setup.json", None):
            keep(name)
    files.SERVER = COPY
    try:
        files.rehearse()
        path = os.path.join(COPY, "server.properties")
        with open(path, encoding="utf-8", errors="surrogateescape") as f:
            lines = [line for line in f.read().splitlines() if line.partition("=")[0].strip() not in PROPERTIES]
        with open(path, "w", encoding="utf-8", errors="surrogateescape") as f:
            f.write("\n".join(lines + [f"{k}={v}" for k, v in PROPERTIES.items()]) + "\n")
        start.install(COPY)
        command = java(["--help"])
    except subprocess.SubprocessError:
        fail(start.loader(start.current(COPY)) + " couldn't be installed")
    except (OSError, ValueError, files.Problem) as error:
        if isinstance(error, shutil.Error) and error.args and isinstance(error.args[0], list) and error.args[0]:
            error = error.args[0][-1][-1]  # it lists every file, and one says enough
        fail(f"the changes couldn't be put in: {error}")
    progress("boot")
    mode = start.current(COPY)["mode"]
    if mode == "paper":
        # Paper downloads Mojang's server and builds itself from it, then stops before Minecraft starts.
        command = java()
        command.insert(command.index("-jar"), "-Dpaperclip.patchonly=true")
    if mode in ("modded", "paper"):
        # Fabric's launcher downloads what it needs, then Minecraft prints its help and exits.
        # If that goes wrong, the real test start says why.
        try:
            subprocess.run(command, cwd=COPY, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=300)
        except subprocess.TimeoutExpired:
            print(("Paper" if mode == "paper" else "Fabric") + "'s files took too long", flush=True)


def why(lines):
    """The useful part of a failed start."""
    for i, line in enumerate(lines):
        if "Incompatible mods found" in line or "Some of your mods are incompatible" in line:
            found = [m.strip(" \t-") for m in lines[i + 1:i + 60] if m.strip().startswith("- ")]
            return "fabric says some mods don't fit together", found or lines[i:i + 8]
    if any("Missing or unsupported mandatory dependencies" in line for line in lines):
        try:
            says = start.loader(start.current(COPY))
        except (OSError, ValueError):
            says = "neoforge"
        return says + " says some mods don't fit together", list(dict.fromkeys(m[1] for m in (re.search(r"\]: (Mod \S+ (?:requires|is incompatible) .+)", line) for line in lines) if m)) or lines[-8:]
    if any("java.lang.OutOfMemoryError" in line for line in lines):
        return "it needs more memory than the server has", ["You can give it more in the settings, under memory."]
    errors = [STAMP.sub("", line).strip() for line in lines if ERROR.search(line) or re.search(r"^Caused by|Exception|^ERROR", line)]
    return "minecraft stopped before it was up", [e for e in dict.fromkeys(errors) if e] or [line.strip() for line in lines[-8:]]


def check_packs(lines, up):
    """Minecraft often starts without saying that part of a datapack doesn't work, except in its log."""
    files.SERVER = COPY
    now = packs.complaints(lines, files.home("datapacks"))
    files.SERVER = os.path.join(files.BASE, "server")
    found = packs.new_ones(now, packs.known(files.SERVER, files.home("datapacks"))) if up else \
        {pack: bad for pack, texts in now.items() if (bad := [t for t in texts if t.endswith("can't be read")])}
    if found:
        fail("minecraft starts, but not everything in these datapacks works" if up else "a datapack stops minecraft from starting",
             [f"{pack}: {', '.join(texts[:3])}{' and more' if len(texts) > 3 else ''}." for pack, texts in found.items()],
             up=up, packs={pack: texts[:5] for pack, texts in list(found.items())[:30]})


def plugin_complaints(lines, folder):
    """Paper starts without a plugin that doesn't load or turn on, and only says so in its log. {file: [what it said]}"""
    names = {}
    for entry in os.scandir(folder) if os.path.isdir(folder) else []:
        if entry.name.endswith(".jar"):
            name = compat.plugin(entry.path).get("name")
            if name:
                names[name.lower()] = entry.name
    found = {}
    for i, line in enumerate(lines):
        if not ERROR.search(line):
            continue
        file = re.search(r"plugins/([^'\"/\s]+\.jar)", line)
        enabling = re.search(r"Error occurred while enabling (\S+)", line)
        if file:
            file, text = file[1], "it didn't load"
        elif enabling and enabling[1].lower() in names:
            file, text = names[enabling[1].lower()], "it didn't turn on"
        else:
            continue
        cause = next((m[1] for m in (re.search(r"Exception: (.+)", l) for l in lines[i + 1:i + 4]) if m), None)
        texts = found.setdefault(file, [])
        texts.append(f"{text}: {cause.strip()[:200]}" if cause else text)
    return {file: list(dict.fromkeys(texts)) for file, texts in found.items()}


def check_plugins(lines):
    """Only plugins that come in with these changes count, unless the version changes: then all of them."""
    files.SERVER = COPY
    found = plugin_complaints(lines, files.home("plugins"))
    files.SERVER = os.path.join(files.BASE, "server")
    if not files.load("setup.json", None):
        coming = {c["file"] for c in files.load("pending.json", []) if c["kind"] == "plugins" and c["do"] in ("add", "on")}
        found = {file: texts for file, texts in found.items() if file in coming}
    if found:
        fail("minecraft starts, but some plugins didn't work", [f"{file}: {', '.join(texts[:2])}." for file, texts in found.items()],
             up=True, plugins={file: texts[:5] for file, texts in list(found.items())[:30]})


def run():
    if not os.path.isdir(COPY):
        fail("the copy of the server is missing")
    print("Test start: booting the copy", flush=True)
    began = time.time()
    server = subprocess.Popen(java(), cwd=COPY, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              text=True, errors="replace")
    slow = threading.Event()

    def give_up():
        slow.set()
        server.kill()
    timer = threading.Timer(START_SECONDS, give_up)
    timer.start()
    lines, up = [], False
    with open(os.path.join(files.STORE, "test-log.txt"), "w") as log:
        for line in server.stdout:
            log.write(line)
            if len(lines) < 20000:
                lines.append(line.rstrip("\n"))
            if not up and re.search(r"\]: Done \(", line):
                up = True
                timer.cancel()
                # Let it tick for a moment, then stop it like the real one.
                threading.Timer(float(os.environ.get("TEST_TICKS", 10)), lambda: server.send_signal(signal.SIGTERM)).start()
                timer = threading.Timer(120, server.kill)
                timer.start()
    server.wait()
    timer.cancel()
    if slow.is_set():
        fail("it wasn't up after " + str(START_SECONDS // 60) + " minutes", [STAMP.sub("", line) for line in lines[-5:]])
    if not up or any("This crash report has been saved to" in line for line in lines):
        if not up and any("Failed to load datapacks" in line for line in lines):
            check_packs(lines, False)
        fail(*why(lines))
    ready = os.path.join(files.STORE, "ready")
    if files.load("setup.json", None):  # so the real start needs no downloads
        for folder in (".fabric/server", "libraries", "versions", "cache"):  # cache: Paper's copy of Mojang's server
            if os.path.isdir(os.path.join(COPY, folder)):
                os.makedirs(os.path.dirname(os.path.join(ready, folder)), exist_ok=True)
                os.rename(os.path.join(COPY, folder), os.path.join(ready, folder))
        for name in os.listdir(COPY):  # older Forge starts from files next to its installer
            if start.current(COPY)["mode"] == "forge" and re.fullmatch(r"(forge-|minecraft_server\.).+\.jar", name):
                os.makedirs(ready, exist_ok=True)
                os.rename(os.path.join(COPY, name), os.path.join(ready, name))
    check_packs(lines, True)
    check_plugins(lines)
    finish({"ok": True, "seconds": int(time.time() - began)})
    print(f"OK: the test start worked, in {int(time.time() - began)} seconds", flush=True)


if __name__ == "__main__":
    if sys.argv[1:] not in (["prepare"], ["run"]):
        sys.exit("usage: trial.py prepare|run")
    try:
        prepare() if sys.argv[1] == "prepare" else run()
    except Exception as error:
        fail(f"something went wrong: {error!r}"[:300])
