#!/usr/bin/env python3
"""Starts the Minecraft version and mode chosen in the panel: Fabric, Mojang's own server, or Paper. minecraft.service runs this.

The command itself, with its memory limit, comes from minecraft.service: install.sh copies it to
/opt/classypanel/minecraft-command. Only the jar is swapped here. The choice is kept inside the
server folder, so a backup always goes with the version it was made on.

  start.py --print     show the command instead of running it
"""
import json
import os
import re
import shlex
import sys

BASE = os.environ.get("MC_BASE", "/opt/minecraft")
COMMAND = os.environ.get("MC_COMMAND", "/opt/classypanel/minecraft-command")
CHOICE = ".classypanel.json"
LAUNCHER = re.compile(r"fabric-server-mc\.([0-9A-Za-z.-]+?)-loader\.([0-9][0-9A-Za-z.+-]*?)-launcher\.([0-9][0-9.]*)\.jar")
PAPER = re.compile(r"paper-([0-9][0-9A-Za-z.-]*?)-([0-9]{1,6})\.jar")  # Paper's own name for its file: version, then build
VERSION = re.compile(r"[0-9][0-9A-Za-z.-]{0,39}")
# A Paper server stays one: Paper keeps the nether and the end in their own folders, which Fabric and Mojang's server don't read.
MODES = ("modded", "datapacks", "plain", "paper")
JARS = {"modded": LAUNCHER, "paper": PAPER}


def original():
    with open(COMMAND) as f:
        args = shlex.split(f.read())
    return args, args.index("-jar") + 1


def vanilla_jar(version):
    """Fabric's launcher keeps Mojang's own server file here, so both can share it."""
    return os.path.join(".fabric", "server", f"{version}-server.jar")


def current(server):
    """The version and mode this server folder is set to."""
    try:
        with open(os.path.join(server, CHOICE)) as f:
            choice = json.load(f)
    except FileNotFoundError:  # nothing was ever chosen: what minecraft.service says
        args, at = original()
        if match := PAPER.fullmatch(args[at]):
            return {"version": match[1], "loader": None, "launcher": args[at], "mode": "paper"}
        match = LAUNCHER.fullmatch(args[at])
        if not match:
            raise ValueError("minecraft.service doesn't start a fabric launcher or paper")
        return {"version": match[1], "loader": match[2], "launcher": args[at], "mode": "modded"}
    if choice["mode"] not in MODES or not VERSION.fullmatch(choice["version"]):
        raise ValueError(f"{CHOICE} is damaged")
    if choice["mode"] in JARS:
        match = JARS[choice["mode"]].fullmatch(choice["launcher"] or "")
        if not match or choice["mode"] == "paper" and match[1] != choice["version"]:
            raise ValueError(f"{CHOICE} is damaged")
    return choice


def jar(choice):
    """The file that starts this version and mode, inside the server folder."""
    return choice["launcher"] if choice["mode"] in JARS else vanilla_jar(choice["version"])


def command(server):
    choice = current(server)
    args, at = original()
    args[at] = jar(choice)
    if not os.path.isfile(os.path.join(server, args[at])):
        raise ValueError(f"{args[at]} is missing")
    args[1:1] = old_logging(choice)
    return args + ["--safeMode"] * (choice["mode"] == "plain" and safe_mode(choice["version"]))


def safe_mode(version):
    """Minecraft's own "no datapacks" switch came with 1.16. Older servers don't start with it."""
    return not re.fullmatch(r"1\.(\d|1[0-5])(\.\d+)?", version)


def old_logging(choice):
    """What Mojang says to start servers from before 1.18.1 with. Paper looks after its own."""
    parts = [int(p) for p in choice["version"].split(".") if p.isdigit()]
    if choice["mode"] == "paper" or parts >= [1, 18, 1] or not re.fullmatch(r"1(\.\d+){1,2}", choice["version"]):
        return []
    flags = ["-Dlog4j2.formatMsgNoLookups=true"]
    return flags if parts >= [1, 17] else flags + ["-Dlog4j.configurationFile=" + os.path.join(os.path.dirname(os.path.abspath(__file__)), "old-logging.xml")]


def main():
    # Never fall back to another version here: an older one could damage a newer world.
    try:
        server = os.path.join(BASE, "server")
        args = command(server)
    except (OSError, ValueError, KeyError, TypeError) as error:
        sys.exit(f"ERROR: can't tell which minecraft version to start: {error}")
    if sys.argv[1:] == ["--print"]:
        return print(shlex.join(args))
    if current(server)["mode"] == "modded":
        os.makedirs(os.path.join(server, "config"), exist_ok=True)  # some older mods stop when it isn't there yet
    os.chdir(server)
    os.execv(args[0], args)


if __name__ == "__main__":
    main()
