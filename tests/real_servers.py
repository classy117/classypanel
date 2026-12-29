#!/usr/bin/env python3
"""Builds two real Minecraft servers and two real Project Zomboid servers next to each other, the way someone does it in the panel, and
looks if each only ever touches what's its own: ports, players' worlds, backups, copies on another computer, and taking one out again.

It's for a computer that's thrown away afterwards, like GitHub's (.github/workflows/several-servers.yml), and refuses to run anywhere else.
It needs root, about 45 GB of disk and 16 GB of memory. Building them agrees to Minecraft's EULA and to Steam's Subscriber Agreement."""
import http.client
import json
import os
import re
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALL = ("minecraft", "minecraft2", "zomboid", "zomboid2")
cookie, began = "", time.monotonic()


said = []


def say(*words):
    said.append(f"[{(time.monotonic() - began) / 60:5.1f} min] " + " ".join(map(str, words)))
    print(said[-1], flush=True)


def note(kind, title, text):
    """Shown on the run's own page, where anyone can read it without signing in to GitHub."""
    print(f"::{kind} title={title}::" + text[-3800:].replace("%", "%25").replace("\r", "").replace("\n", "%0A"), flush=True)


def sh(command, ok=True):
    ran = subprocess.run(["bash", "-c", command], capture_output=True, text=True)
    if ok and ran.returncode:
        raise SystemExit(f"FAILED: {command}\n{ran.stdout[-6000:]}\n{ran.stderr[-6000:]}")
    return ran.stdout.strip()


def ask(path, body=None, want=200):
    """The panel restarts itself while a server is built, so it gets a few tries."""
    global cookie
    for left in range(60, -1, -1):
        try:
            link = http.client.HTTPConnection("127.0.0.1", 8090, timeout=60)
            link.request("GET" if body is None else "POST", path, None if body is None else json.dumps(body), {"Cookie": cookie, "X-Classypanel": "1"})
            reply = link.getresponse()
            data = json.loads(reply.read())
            break
        except (OSError, http.client.HTTPException):
            if not left:
                raise
            time.sleep(2)
    if new := reply.headers["Set-Cookie"]:
        cookie = new.split(";")[0]
    if reply.status != want:
        raise SystemExit(f"FAILED: {path} {body} answered {reply.status}: {data}")
    return data


def state(ident):
    return ask(f"/api/state?server={ident}")


def until(what, check, minutes):
    end = time.monotonic() + minutes * 60
    while time.monotonic() < end:
        if found := check():
            say("ok:", what)
            return found
        time.sleep(5)
    raise SystemExit(f"FAILED: {what}, after {minutes} minutes")


def pid(ident):
    return sh(f"systemctl show {ident}.service -P MainPID")


def pids(*idents):
    return {ident: pid(ident) for ident in idents}


def same(what, before):
    now = pids(*before)
    if now != before or "0" in now.values():
        raise SystemExit(f"FAILED: {what}: a server that should have gone on didn't: {before} became {now}")
    say("ok:", what, "and the others went on")


def build(ident, answers, minutes):
    ask(f"/api/{ident}/build", {"eula": True, **answers})

    def done():
        now = state(ident)
        if now["installed"]:
            return True
        if now["building"]["failed"] and not now["building"]["running"]:
            raise SystemExit(f"FAILED: building {ident}: {now['building']['lines']}")
    until(f"{ident} is built", done, minutes)


def online(ident, minutes=15):
    if state(ident)["status"] == "offline":
        ask(f"/api/{ident}/start", {})
    until(f"{ident} is on, and its console answers", lambda: (now := state(ident))["status"] == "online" and now.get("players") is not None, minutes)


def marker(ident):
    return f"/opt/{ident}/" + ("server/world" if ident.startswith("minecraft") else "data") + "/marker.txt"


def mark(ident, text):
    sh(f"runuser -u {ident} -- sh -c 'echo {text} > {marker(ident)}'")


def marked(ident):
    return sh(f"cat {marker(ident)}")


def backup(ident):
    before = len(state(ident)["backups"]["items"])
    ask(f"/api/{ident}/backup", {})
    return until(f"{ident} has a checked backup", lambda: (items := state(ident)["backups"]["items"]) and len(items) > before and items[0]["id"], 10)


def trash(what, want, minutes=5):
    """Deletes one, puts it back or empties the trash, like the menu does: ask, and then look until it isn't busy any more."""
    ask("/api/servers", what)
    now = until(f"{what} is done", lambda: None if (now := ask("/api/servers", {}))["busy"] else now, minutes)
    got = [s["id"] for s in now["servers"]], [one["id"] for one in now["trash"]]
    if (sorted(got[0]), got[1]) != want:
        raise SystemExit(f"FAILED: {what}: {got} instead of {want}. {now['trouble']}")
    return now


def units_of(ident):
    return sh(f"ls -R /etc/systemd/system /etc/polkit-1/rules.d | grep {ident}; systemctl list-units --all --plain --no-legend '*{ident}*' | grep -vE 'classypanel-trash|\\.slice '", ok=False)  # systemd keeps an empty slice for a template until the next reboot


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.geteuid():
        sys.exit("This builds real servers and takes the panel out at the end. It only runs on GitHub's computers, as root.")
    say(sh("free -g | sed -n 2p; df -h /opt | tail -n 1; nproc"))
    sh(f"bash {ROOT}/install.sh")
    ask("/api/setup", {"code": sh("cat /etc/classypanel/setup-code"), "password": os.urandom(16).hex()})
    say("the panel is installed")

    build("minecraft", {"version": "latest", "mode": "datapacks", "memory": 2, "hours": [0, 12]}, 20)
    online("minecraft")
    build("zomboid", {"memory": 2, "hours": [0, 12]}, 60)
    first = pids("minecraft")
    for game in ("minecraft", "zomboid"):
        added = ask("/api/servers", {"add": game})["added"]
        assert added == game + "2", added
        room = state(added)["building"]["room"]
        say(added, "may get", room)
        if game == "minecraft":
            build(added, {"version": "latest", "mode": "modded", "memory": 1, "name": "sam's café"}, 20)
        else:
            build(added, {"memory": 2, "name": "knox nights"}, 60)
        same(f"built {added}", first)
    for ident in ("zomboid", "minecraft2", "zomboid2"):
        online(ident)
    same("started all four", first)

    # Ports, names, and who can read what.
    listening = sh("ss -Htulnp")
    for port in ("tcp.*:25565 ", "tcp.*:25566 ", "udp.*:16261 ", "udp.*:16262 ", "udp.*:16263 ", "udp.*:16264 "):
        assert re.search(port, listening), f"nothing listens on {port}\n{listening}"
    print(listening)
    assert [s["tab"] for s in ask("/api/state")["servers"]] == ["minecraft", "zomboid", "sam's café", "knox nights"], ask("/api/state")["servers"]
    for ident in ALL:
        assert sh(f"ps -o user:20= -p {pid(ident)}") == ident
        for other in ALL:
            if other != ident:
                assert not sh(f"runuser -u {ident} -- ls /opt/{other} 2>/dev/null", ok=False), f"{ident} can read {other}'s folder"
    say("ok: each has its own ports, user and folder")
    for ident in ALL:
        ask(f"/api/{ident}/command", {"command": "list" if ident.startswith("minecraft") else "players"})

    # A backup of each, and one put back. Only that one changes.
    for ident in ALL:
        mark(ident, "before")
    kept = {ident: backup(ident) for ident in ALL}
    for ident in ALL:
        mark(ident, "after")
    for ident in ("minecraft2", "zomboid2"):
        rest = pids(*(one for one in ALL if one != ident))
        old = pid(ident)
        ask(f"/api/{ident}/restore", {"backup": kept[ident]})
        until(f"{ident} went back to its backup", lambda: marked(ident) == "before" if sh(f"test -e {marker(ident)} && echo x", ok=False) else False, 10)  # noqa: B023
        until(f"{ident} started again", lambda: pid(ident) not in ("0", old), 10)  # noqa: B023
        online(ident)
        same(f"restored {ident}", rest)
    assert (marked("minecraft"), marked("zomboid")) == ("after", "after")

    # Copies on another computer, which is this one here.
    sh("systemctl start ssh; mkdir -p /root/.classypanel-copies; ssh-keygen -q -t ed25519 -N '' -C laptop -f /root/.classypanel-copies/key")
    sh("/opt/classypanel/copies.sh add laptop \"$(cat /root/.classypanel-copies/key.pub)\"")
    sh("printf 'SERVER=127.0.0.1\\nSERVER_USER=minecraft\\nFOLDER=/root/copies\\nNAME=laptop\\n' > /root/.classypanel-copies/settings")
    print(sh(f"HOME=/root COPIES_RESERVE=0 bash {ROOT}/mac-linux/classypanel-copies.sh copy"))
    for ident in ALL:
        folder = "/root/copies" + ("" if ident == "minecraft" else "/" + ident)
        name = sh(f"ls {folder}/daily/*.tar.gz")
        assert sh(f"sha256sum < {name}") == sh(f"sha256sum < /opt/{ident}/backups/{os.path.basename(name)}"), ident
        copy, = ask(f"/api/{ident}/copies", {"do": "list"})["copies"]
        assert copy["name"] == "laptop" and copy["time"] and not copy["failed"], (ident, copy)
    say("ok: another computer keeps copies of all four")

    # An update of the panel, memory, stopping one, and taking one out.
    every = pids(*ALL)
    sh(f"bash {ROOT}/install.sh")
    same("updated the panel", every)
    ask("/api/zomboid2/stop", {})
    until("zomboid2 is off", lambda: state("zomboid2")["status"] == "offline", 5)
    ask("/api/zomboid2/memory", {"gb": 3})
    assert (sh("cat /opt/zomboid2/heap"), sh("cat /opt/zomboid/heap")) == ("3g", "2g")
    three = {ident: every[ident] for ident in ALL if ident != "zomboid2"}
    same("stopped zomboid2 and gave it more memory", three)

    # Into the trash and back, as it was, for both games. The others go on.
    ask("/api/servers", {"delete": "minecraft2", "name": "sam's café"}, 409)  # it's on
    ask("/api/minecraft2/stop", {})
    until("minecraft2 is off", lambda: state("minecraft2")["status"] == "offline", 5)
    ask("/api/servers", {"delete": "minecraft2", "name": "sam"}, 400)
    ask("/api/servers", {"delete": "minecraft", "name": "minecraft"}, 400)
    others = {ident: every[ident] for ident in ("minecraft", "zomboid")}
    for ident, name in (("minecraft2", "Sam's Café"), ("zomboid2", "knox nights")):
        rest = sorted(set(ALL) - {ident})
        count = lambda: sh(f"cd /opt/{ident} && find . -path ./panel-files -prune -o -type f -printf '%p %s %u\\n' | sort | sha256sum")  # noqa: B023, E731
        files, old = count(), units_of(ident)
        one, = trash({"delete": ident, "name": name}, (rest, [ident]))["trash"]
        say(ident, "is in the trash:", one)
        assert one["size"] > 100_000_000 and not os.path.exists(f"/opt/{ident}") and not units_of(ident), units_of(ident)
        assert not sh(f"runuser -u {ident} -- ls /opt/classypanel-trash 2>/dev/null", ok=False)
        same(f"deleted {ident}", others)
        sh(f"bash {ROOT}/install.sh")  # an update of the panel doesn't touch the trash
        trash({"restore": ident}, (sorted(ALL), []))
        assert count() == files, f"{ident} came back with other files"
        assert sorted(re.findall(rf"(?m)^\S*{ident}\S*$", units_of(ident))) == sorted(re.findall(rf"(?m)^\S*{ident}\S*$", old)), (old, units_of(ident))
        assert [s["tab"] for s in ask("/api/servers", {})["servers"] if s["id"] == ident] == [name.lower()], ask("/api/servers", {})
        online(ident)
        assert marked(ident) == "before"
        backup(ident)
        same(f"put {ident} back", others)
    # And one of them for good.
    ask("/api/zomboid2/stop", {})
    until("zomboid2 is off", lambda: state("zomboid2")["status"] == "offline", 5)
    three = pids("minecraft", "minecraft2", "zomboid")
    trash({"delete": "zomboid2", "name": "knox nights"}, (["minecraft", "minecraft2", "zomboid"], ["zomboid2"]))
    trash({"empty": True}, (["minecraft", "minecraft2", "zomboid"], []))
    assert not os.listdir("/opt/classypanel-trash") and sh("id zomboid2 2>/dev/null", ok=False) == ""
    same("deleted zomboid2 for good", three)
    assert ask("/api/servers", {"add": "zomboid"})["added"] == "zomboid3"  # its number isn't used again
    ask("/api/servers", {"removed": ["zomboid3"]})
    every = pids("minecraft", "minecraft2")
    failed = sh("systemctl --failed --plain --no-legend | grep -E 'classypanel|minecraft|zomboid'", ok=False)
    assert not failed, failed
    sh(f"bash {ROOT}/uninstall.sh")
    same("took the panel out", {ident: every[ident] for ident in ("minecraft", "minecraft2")})
    say("all of it works")


if __name__ == "__main__":
    try:
        main()
    except BaseException as problem:
        trace = problem.__traceback__
        while trace.tb_next and trace.tb_next.tb_frame.f_code.co_name in ("main", "build", "online", "same"):
            trace = trace.tb_next
        note("error", "what went wrong", f"{type(problem).__name__} at line {trace.tb_lineno}: {problem}")
        for unit in ("mc-build", "pz-build"):
            note("warning", unit, sh(f"journalctl -t {unit} -o cat --no-pager | tail -n 40", ok=False))
        note("warning", "this computer", sh("systemctl --failed --no-pager --plain; free -m; df -h /opt; journalctl -u classypanel -o cat --no-pager | tail -n 15", ok=False))
        for ident in ALL:
            note("warning", ident, sh(f"journalctl -u {ident} -o cat --no-pager | tail -n 25", ok=False))
        raise
    finally:
        note("notice", "how it went", "\n".join(said))
