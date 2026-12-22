#!/usr/bin/env python3
"""Fills this computer's settings into the files in deploy/, for install.sh and uninstall.sh.

    python3 -I deploy/render.py SETTINGS DEFAULTS OUT   writes every unit, drop-in and rule, filled in, to the folder OUT
    python3 -I deploy/render.py --env SETTINGS DEFAULTS  prints the settings as shell lines, for eval

SETTINGS is the servers.json in use (/etc/classypanel/servers.json), DEFAULTS the one in deploy/. A setting missing
from SETTINGS comes from DEFAULTS, the same way install.sh adds new settings. Nothing about one computer is written in
the files themselves: they say @BASE@, @USER@ and so on, and these are the only places those come from.

  @BASE@       the Minecraft folder ("base"), with server/, backups/ and tools/ in it
  @USER@       the user Minecraft runs as ("user")
  @UNIT@       Minecraft's own systemd unit ("unit")
  @GAME_PORT@  the port players join on ("game_port")
  @RCON_PORT@  the console port, on 127.0.0.1 only ("rcon_port")
  @PORT@       the panel's own port, on 127.0.0.1 only ("port", at the top)
"""
import json
import os
import re
import shlex
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
FILLED = (".service", ".socket", ".timer", ".path", ".conf", ".rules")
CHECKS = {
    "BASE": r"/[A-Za-z0-9._/-]*[A-Za-z0-9._-]",
    "USER": r"[a-z_][a-z0-9_-]{0,30}",
    "UNIT": r"[A-Za-z0-9:_.-]+\.service",
    "GAME_PORT": r"[1-9][0-9]{0,4}",
    "RCON_PORT": r"[1-9][0-9]{0,4}",
    "PORT": r"[1-9][0-9]{0,4}",
}


def settings(path, defaults):
    """The values to fill in, checked so none of them can break a unit file or a shell line."""
    with open(defaults) as f:
        default = json.load(f)
    try:
        with open(path) as f:
            mine = json.load(f)
    except FileNotFoundError:
        mine = default
    pick = lambda config: next((s for s in config.get("servers", []) if s.get("id") == "minecraft"), {})
    server, fallback = pick(mine), pick(default)
    get = lambda key: server.get(key) if server.get(key) is not None else fallback.get(key)
    values = {"BASE": get("base"), "USER": get("user"), "UNIT": get("unit"), "GAME_PORT": get("game_port"),
              "RCON_PORT": get("rcon_port"), "PORT": mine.get("port", default.get("port"))}
    for key, value in values.items():
        value = str(value)
        if not re.fullmatch(CHECKS[key], value) or (key == "BASE" and "/.." in value + "/"):
            sys.exit(f"servers.json: {key.lower()} can't be {value!r}")
        if key.endswith("PORT") and int(value) > 65535:
            sys.exit(f"servers.json: {key.lower()} can't be {value}")
        values[key] = value.rstrip("/") if key == "BASE" else value
    return values


def fill(text, values):
    text = re.sub(r"@([A-Z_]+)@", lambda m: values[m[1]] if m[1] in values else m[0], text)
    left = re.findall(r"@[A-Z_]+@", text)
    if left:
        sys.exit(f"nothing to fill in for {', '.join(sorted(set(left)))}")
    return text


def render(values, out):
    os.makedirs(out, exist_ok=True)
    names = sorted(n for n in os.listdir(HERE) if n.endswith(FILLED))
    for name in names:
        with open(os.path.join(HERE, name)) as f:
            text = fill(f.read(), values)
        with open(os.path.join(out, name), "w") as f:
            f.write(text)
    return names


if __name__ == "__main__":
    args = sys.argv[1:]
    if args[:1] == ["--env"] and len(args) == 3:
        for key, value in settings(args[1], args[2]).items():
            print(f"MC_{key}={shlex.quote(value)}" if key != "PORT" else f"PANEL_PORT={shlex.quote(value)}")
    elif len(args) == 3:
        render(settings(args[0], args[1]), args[2])
    else:
        sys.exit(__doc__)
