#!/usr/bin/env python3
"""Deletes a server that was added in the panel, the way a file is deleted: it goes in the trash, and can be put back until that's emptied.

    sudo python3 -I /opt/classypanel/trash.py delete-minecraft2     takes it out of the panel, and its whole folder goes in the trash
    sudo python3 -I /opt/classypanel/trash.py restore-minecraft2    puts it back as it was, and off
    sudo python3 -I /opt/classypanel/trash.py empty                 deletes everything in the trash for good

classypanel-trash@.service runs it as root; the panel itself can only start that unit, for exactly these things. It only takes servers with a
number, like minecraft2 or zomboid3: the panel's own setup counts on the first of each game. The server has to be off.

The trash is /opt/classypanel-trash, which only root can read. It's on the same disk as /opt, so nothing is copied and it takes no extra room.
For each server it has a folder with
  files/     its /opt folder, as it was, still of its own user, who stays too until the trash is emptied
  units/     its own service, with what goes with it (all the others are made again from this version's files when it's put back)
  info.json  its name, when it was deleted, how big it is, and what servers.json said about it
/var/lib/classypanel/trash.json tells the panel what's in there, and which numbers are used up: a number never comes back, because other computers
keep the copies of a server's backups in a folder that's called after it.
If this is cut off halfway, by a power cut for example, the next run finishes it first. Progress: journalctl -t classypanel-trash
"""
import fcntl
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

ID = re.compile(r"(minecraft|zomboid)([2-9]|[1-9][0-9])")  # another server. render.py and the panel know this shape too
SERVERS = "/opt/"
TRASH = "/opt/classypanel-trash/"
PANEL = "/opt/classypanel/"
UNITS = "/etc/systemd/system/"
SETTINGS = "/etc/classypanel/servers.json"
KNOWN = "/var/lib/classypanel/"
LIST = KNOWN + "trash.json"
NOTICES = "/run/classypanel-notice/"
SHARED = ("classypanel-updates.service", "classypanel-router.service", "classypanel-lists@.service")  # these name every server's folder


class Stop(Exception):
    """What went wrong, for the panel to show."""


def run(*args, **more):
    return subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, text=True, errors="replace", **more)


def systemctl(*args):
    return run("systemctl", *args)


def source():
    with open(PANEL + "source") as f:
        return f.read().strip()


def read(path, default=None):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        if default is None:
            raise
        return default


def write(path, value, mode=0o644):
    """In one go. A file that's there keeps its owner and its rights."""
    with open(os.open(path + ".part", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        f.write(json.dumps(value, indent=2) + "\n")
        f.flush()
        os.fsync(f.fileno())
    if os.path.exists(path):
        old = os.stat(path)
        os.chown(path + ".part", old.st_uid, old.st_gid)
        mode = old.st_mode & 0o777
    os.chmod(path + ".part", mode)
    os.replace(path + ".part", path)


def find(ident):
    return next((s for s in read(SETTINGS)["servers"] if s.get("id") == ident), None)


def inside():
    """What's in the trash, by id: what is known about each."""
    names = sorted(os.listdir(TRASH)) if os.path.isdir(TRASH) else []
    return {name: info for name in names if ID.fullmatch(name) and (info := read(f"{TRASH}{name}/info.json", {}))}


def tell(gone=()):
    """The panel can't look in the trash, so this says what's there."""
    before = read(LIST, {}).get("gone", [])
    write(LIST, {"trash": [{key: info.get(key) for key in ("id", "tab", "size", "deleted")} for ident, info in inside().items() if not os.path.exists(f"{TRASH}{ident}/gone")], "gone": sorted({*before, *gone})})


def busy():
    """Something else that changes the panel's files or a server right now."""
    going = systemctl("list-units", "--plain", "--no-legend", "--state=active,activating", "classypanel-build*.service", "classypanel-self-update.service").stdout.strip()
    return bool(going or glob.glob(NOTICES + "busy-*") or glob.glob(NOTICES + "*/busy-*"))


def own_units(ident):
    """The units that only this Minecraft server has, like uninstall.sh. Zomboid's own script knows its."""
    return [ident + rest for rest in ("-backup.service", "-backup.timer", "-check.service", "-check.timer", "-test.service", "-test-files.service", "-doorman.service", "-restore@.service",
                                      "-delete@.service", "-backup-list.service", "-backup-list.path")] + \
        [f"classypanel-{kind}" for kind in (f"download-{ident}.socket", f"files-{ident}.socket", f"download-{ident}@.service", f"files-{ident}.service", f"{ident}-copies.socket", f"{ident}-copies@.service")]


def take_out(ident, server):
    """Out of the panel and off this computer's services, with its folder still where it was."""
    systemctl("disable", ident + ".service")  # or a link to it would stay
    if ident.startswith("zomboid"):
        if os.path.exists(f"{UNITS}{ident}.service"):
            done = run("bash", source() + "/deploy/zomboid/uninstall-zomboid.sh", ident, env={**os.environ, "PANEL_LATER": "yes"})
            if done.returncode:
                raise Stop(f"it couldn't be taken out of the panel: {(done.stdout + done.stderr).strip()[-300:]}")
    else:
        names = own_units(ident)
        systemctl("stop", ident + "-doorman.service", f"classypanel-files-{ident}.service")
        systemctl("disable", "--now", *(name for name in names if name.endswith((".timer", ".socket", ".path"))), ident + "-backup-list.service")
        for name in (ident + ".service", *names, f"classypanel.service.d/{ident}.conf"):
            if os.path.exists(UNITS + name):
                os.unlink(UNITS + name)
        for path in (KNOWN + ident + "-backups", PANEL + ident + "-command"):
            if os.path.exists(path):
                os.unlink(path)
        if port := (server or {}).get("game_port"):
            if shutil.which("ufw"):
                run("ufw", "delete", "allow", f"{int(port)}/tcp")
    for name in (ident + ".service.d", ident + "-backup.timer.d"):
        shutil.rmtree(UNITS + name, ignore_errors=True)
    config = read(SETTINGS)
    if any(s.get("id") == ident for s in config["servers"]):
        config["servers"] = [s for s in config["servers"] if s.get("id") != ident]
        write(SETTINGS, config)
    # With one server left, nothing has to look if there's enough memory for two.
    if not any(ID.fullmatch(str(s.get("id"))) for s in config["servers"]) and not os.path.exists(UNITS + "zomboid.service"):
        for path in glob.glob(UNITS + "minecraft.service.d/classypanel-room.conf"):
            os.unlink(path)
    share()
    systemctl("daemon-reload")
    systemctl("reset-failed", ident + "*", f"classypanel-*{ident}*")


def share():
    """The files that name every server, written again without this one. If that doesn't work, the ones that are there do no harm."""
    with tempfile.TemporaryDirectory() as out:
        folder = source() + "/deploy/"
        if run(sys.executable, "-I", folder + "render.py", SETTINGS, folder + "servers.json", out).returncode:
            return
        for name in SHARED:
            if os.path.exists(UNITS + name):
                shutil.copyfile(f"{out}/{name}", UNITS + name)
        shutil.copyfile(out + "/50-classypanel.rules", UNITS.replace("systemd/system", "polkit-1/rules.d") + "50-classypanel.rules")


def finish():
    """What an earlier run was cut off in: its folder still has to go in the trash, or be deleted."""
    for ident, info in inside().items():
        if os.path.exists(f"{TRASH}{ident}/gone"):
            purge(ident)
        elif not os.path.exists(f"{TRASH}{ident}/files") and os.path.isdir(SERVERS + ident) and not is_on(ident):
            print(f"{ident} was on its way to the trash. Finishing that first.")
            take_out(ident, info.get("server"))
            os.rename(SERVERS + ident, f"{TRASH}{ident}/files")


def is_on(ident):
    return systemctl("show", ident + ".service", "-p", "ActiveState", "--value").stdout.strip() not in ("inactive", "failed", "")


def delete(ident):
    server, folder, bin_ = find(ident), SERVERS + ident, TRASH + ident
    if not server or not server.get("unit"):
        raise Stop("there's no such server")
    if server["unit"] != ident + ".service" or server.get("base", folder) != folder or os.path.islink(folder) or not os.path.isdir(folder) or os.path.ismount(folder):
        raise Stop(f"its files aren't in {folder}, so someone set it up by hand. it has to be taken out by hand too")
    if is_on(ident):
        raise Stop("it's on. stop it first")
    jobs = [f"{ident}-{job}.service" for job in ("backup", "check", "test", "test-files", "restore@*", "delete@*")]
    if systemctl("list-units", "--plain", "--no-legend", "--state=active,activating", *jobs).stdout.strip():
        raise Stop("something is still being done with it, like a backup. wait until that's done")
    if os.path.exists(bin_ + "/files"):
        raise Stop("there's one like it in the trash")
    os.makedirs(TRASH, mode=0o700, exist_ok=True)
    os.chmod(TRASH, 0o700)
    if os.stat(TRASH).st_dev != os.stat(folder).st_dev:
        raise Stop(f"{folder} is on another disk than /opt")
    shutil.rmtree(bin_, ignore_errors=True)  # what was left of one that got put back
    os.makedirs(bin_ + "/units", mode=0o700)
    for name in (ident + ".service", ident + ".service.d", ident + "-backup.timer.d"):
        if os.path.isdir(UNITS + name):
            shutil.copytree(UNITS + name, f"{bin_}/units/{name}")
        elif os.path.exists(UNITS + name):
            shutil.copy2(UNITS + name, f"{bin_}/units/{name}")
    size = run("du", "-sxB1", "--", folder).stdout.split()
    write(bin_ + "/info.json", {"id": ident, "tab": server.get("tab") or ident, "size": int(size[0]) if size else 0, "deleted": int(time.time() * 1000),
                                "boot": systemctl("is-enabled", ident + ".service").stdout.strip() == "enabled", "server": server}, 0o600)
    tell()
    try:
        take_out(ident, server)
        os.rename(folder, bin_ + "/files")
    except Exception as problem:
        if not put_in_place(ident, read(bin_ + "/info.json")):
            raise Stop(f"{problem}. its files are all in {folder}, but its services aren't back. what they were is in {bin_}")
        shutil.rmtree(bin_)
        tell()
        raise Stop(f"{problem}. nothing was deleted")
    tell()
    systemctl("restart", "classypanel.service")
    print(f"OK: {ident} is in the trash")


def put_in_place(ident, info):
    """Its units, what the panel knows about it, and then install.sh, which makes everything else from this version's files. True if that worked."""
    kept = f"{TRASH}{ident}/units/"
    for name in os.listdir(kept):
        if os.path.isdir(kept + name):
            shutil.copytree(kept + name, UNITS + name, dirs_exist_ok=True)
        else:
            shutil.copy2(kept + name, UNITS + name)
    config = read(SETTINGS)
    if not any(s.get("id") == ident for s in config["servers"]):
        config["servers"].append(info["server"])
        write(SETTINGS, config)
    systemctl("daemon-reload")
    done = run("bash", source() + "/install.sh")
    print(done.stdout + done.stderr, flush=True)
    if done.returncode or re.search(rf"NOTE: {ident}(?!\d)", done.stdout) or not os.path.exists(f"{UNITS}classypanel.service.d/{ident}.conf"):
        return False
    if ident.startswith("zomboid"):
        systemctl("start", ident + "-backup-list.service")
        systemctl("enable", "--now", ident + "-backup.timer", ident + "-backup-list.path")
    port = info["server"].get("game_port")
    if port and shutil.which("ufw") and "Status: active" in run("ufw", "status").stdout:
        zomboid = ident.startswith("zomboid")
        run("ufw", "allow", f"{port}:{port + 1}/udp" if zomboid else f"{port}/tcp", "comment", "Project Zomboid" if zomboid else "Minecraft")
    if info.get("boot") and run(sys.executable, "-I", PANEL + "room.py", "--all", ident + ".service").returncode == 0:
        systemctl("enable", ident + ".service")
    return True


def restore(ident):
    info, folder, bin_ = inside().get(ident), SERVERS + ident, TRASH + ident
    if not info or not os.path.isdir(bin_ + "/files"):
        raise Stop("it isn't in the trash")
    if find(ident) or os.path.exists(folder) or os.path.exists(f"{UNITS}{ident}.service"):
        raise Stop(f"there's something called {ident} already")
    if run("id", ident).returncode:
        raise Stop(f"its user on this computer, {ident}, is gone")
    os.rename(bin_ + "/files", folder)
    try:
        if not put_in_place(ident, info):
            raise Stop("the panel couldn't take it in again")
    except Exception as problem:
        take_out(ident, info["server"])
        os.rename(folder, bin_ + "/files")
        tell()
        systemctl("restart", "classypanel.service")
        raise Stop(f"{problem}. it's still in the trash")
    shutil.rmtree(bin_)
    tell()
    print(f"OK: {ident} is back")


def purge(ident):
    """For good. "gone" is what "files" is called from the moment that starts, so half a server is never put back."""
    done = run("rm", "-rf", "--one-file-system", "--", f"{TRASH}{ident}/gone")
    if done.returncode:
        raise Stop(f"some of {ident} couldn't be deleted: {done.stderr.strip()[-200:]}")
    shutil.rmtree(TRASH + ident)
    if run("userdel", ident).returncode:
        print(f"NOTE: the user {ident} is still there. To remove it: sudo userdel {ident}")


def empty():
    gone = [ident for ident in inside() if os.path.isdir(f"{TRASH}{ident}/files") and not find(ident)]
    tell(gone)  # their numbers are used up from now on, also if this stops halfway
    for ident in gone:
        os.rename(f"{TRASH}{ident}/files", f"{TRASH}{ident}/gone")
    tell()
    for ident in gone:
        purge(ident)
    print("OK: the trash is empty")


def main(what):
    do, _, ident = what.partition("-")
    if not (what == "empty" or do in ("delete", "restore") and ID.fullmatch(ident)):
        raise Stop("I can only delete-ID, restore-ID or empty, with an ID like minecraft2")
    if run("id", "-u").stdout.strip() != "0":
        raise Stop("run this with sudo")
    with open(KNOWN + "trash.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if busy():
            raise Stop("the panel is in the middle of something else. try again when that's done")
        finish()
        {"delete": lambda: delete(ident), "restore": lambda: restore(ident), "empty": empty}[do]()


if __name__ == "__main__":
    try:
        main(sys.argv[1] if len(sys.argv) == 2 else "")
    except Stop as problem:
        sys.exit(f"ERROR: {problem}")
