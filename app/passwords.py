#!/usr/bin/env python3
"""Gets each game server's console password ready for the panel. classypanel-passwords.service runs it, just before the panel starts.

systemd hands the panel those passwords, and it reads them as root. But each is in a folder of the game's own user, who could put a link in its
place that leads to a file only root may read. A mod that means harm could do that. So this reads each one as that game's user, who only gets
at what's theirs, and keeps a copy in /run/classypanel-passwords, which only root can open. That's where systemd finds them.

One that can't be read becomes an empty file: then only that server's console doesn't work, and the panel still starts.
"""
import json
import os
import pwd
import re
import subprocess
import sys

CONFIG = os.environ.get("CLASSYPANEL_CONFIG", "/etc/classypanel/servers.json")  # the tests point these elsewhere
OUT = os.environ.get("CLASSYPANEL_PASSWORDS", "/run/classypanel-passwords")


def place(server):
    """Where a server keeps it, and whose it is."""
    if server.get("players") == "zomboid":
        return f"{server.get('base') or '/opt/' + server['id']}/rcon.pass", server.get("user") or server["id"]
    return f"{server.get('base') or '/opt/minecraft'}/tools/rcon.pass", server.get("user") or "minecraft"


def read(path, user):
    who = {}
    if os.geteuid() == 0:
        found = pwd.getpwnam(user)
        who = {"user": found.pw_uid, "group": found.pw_gid, "extra_groups": []}
    # "timeout" runs as that user too, so it can stop one that never ends, like a pipe that nobody writes in.
    return subprocess.run(["timeout", "-k", "1", "5", "head", "-c", "1000", "--", path], stdin=subprocess.DEVNULL, capture_output=True, check=True, **who).stdout


def main():
    os.umask(0o077)
    try:
        with open(CONFIG) as f:
            servers = {s["rcon_credential"]: s for s in json.load(f)["servers"] if s.get("id") and re.fullmatch(r"[A-Za-z0-9_-]{1,60}", str(s.get("rcon_credential") or ""))}  # one that isn't installed has none
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        sys.exit(f"ERROR: can't read {CONFIG}: {error!r}")
    for name, server in servers.items():
        password = b""
        if server.get("unit"):
            try:
                password = read(*place(server))
            except (OSError, KeyError, subprocess.SubprocessError) as error:
                print(f"NOTE: the console password of {server['id']} can't be read, so its console won't work: {error}", flush=True)
        path = os.path.join(OUT, name)
        with open(path + ".new", "wb") as f:
            f.write(password)
        os.replace(path + ".new", path)


if __name__ == "__main__":
    main()
