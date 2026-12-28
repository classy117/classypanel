#!/usr/bin/env python3
"""Starts the Minecraft version and mode chosen in the panel: Fabric, NeoForge, Forge, Mojang's own server, or Paper. minecraft.service runs this.

The command itself, with its memory limit, comes from minecraft.service: install.sh copies it to
/opt/classypanel/minecraft-command. Only the jar is swapped here. The choice is kept inside the
server folder, so a backup always goes with the version it was made on.

  start.py --print     show the command instead of running it
"""
import glob
import json
import os
import re
import shlex
import subprocess
import sys

BASE = os.environ.get("MC_BASE", "/opt/minecraft")
COMMAND = os.environ.get("MC_COMMAND", "/opt/classypanel/minecraft-command")
CHOICE = ".classypanel.json"
JVMS = os.environ.get("JVMS", "/usr/lib/jvm")
LAUNCHER = re.compile(r"fabric-server-mc\.([0-9A-Za-z.-]+?)-loader\.([0-9][0-9A-Za-z.+-]*?)-launcher\.([0-9][0-9.]*)\.jar")
PAPER = re.compile(r"paper-([0-9][0-9A-Za-z.-]*?)-([0-9]{1,6})\.jar")  # Paper's own name for its file: version, then build
NEOFORGE = re.compile(r"neoforge-(\d{1,3}(?:\.\d{1,5}){2,3}(?:-beta)?)-installer\.jar")  # it puts the real files in "libraries", see install()
# Forge's own name for its installer: Minecraft's version, then Forge's, and in some old ones Minecraft's again. The panel never downloads it:
# Forge asks programs not to, because the ads on its page pay for it. Whoever runs the server gets it there and gives it to the panel.
FORGE = re.compile(r"forge-(1(?:\.\d{1,2}){1,2}|\d{2}(?:\.\d{1,2}){1,2})-(\d{1,3}(?:\.\d{1,5}){1,3})(?:-[0-9A-Za-z._]{1,20})?-installer\.jar")
VERSION = re.compile(r"[0-9][0-9A-Za-z.-]{0,39}")
# A Paper server stays one: Paper keeps the nether and the end in their own folders, which Fabric and Mojang's server don't read.
MODES = ("modded", "neoforge", "forge", "datapacks", "plain", "paper")
JARS = {"modded": LAUNCHER, "neoforge": NEOFORGE, "forge": FORGE, "paper": PAPER}
WITH_INSTALLER = {"neoforge": "NeoForge", "forge": "Forge"}
MODDED = ("modded", "neoforge", "forge")  # the ones that run mods


def original():
    with open(COMMAND) as f:
        args = shlex.split(f.read())
    return args, args.index("-jar") + 1


def find_java(major):
    """An older Java next to the usual one, for a modpack that needs it. classypanel-java@.service installs those."""
    found = sorted(glob.glob(os.path.join(JVMS, f"java-{int(major)}-openjdk*", "bin", "java")))
    return found[0] if found else None


def java_for(choice):
    """The Java that starts this: the one in minecraft.service, unless a modpack needs another."""
    if not choice or not choice.get("java"):
        return original()[0][0]
    found = find_java(choice["java"])
    if not found:
        raise ValueError(f"java {choice['java']} is missing")
    return found


def vanilla_jar(version):
    """Fabric's launcher keeps Mojang's own server file here, so both can share it."""
    return os.path.join(".fabric", "server", f"{version}-server.jar")


def neoforge_game(version):
    """The Minecraft a NeoForge version is for: 26.4.1.7 is for 26.4.1, 26.4.0.3 for 26.4, and before 26, 21.1.5 was for 1.21.1."""
    parts = version.split("-")[0].split(".")
    game = parts[:3] if len(parts) == 4 else ["1", *parts[:2]]
    return ".".join(game[:-1] if game[-1] == "0" else game)


def loader(choice):
    """Whose mods this server uses. With mods turned off, it's still the one it had."""
    if choice["mode"] in ("neoforge", "forge"):
        return choice["mode"]
    return next((whose for whose in ("neoforge", "forge") if choice["mode"] != "modded" and JARS[whose].fullmatch(choice.get("launcher") or "")), "fabric")


def neoforge_files(launcher):
    """NeoForge has no jar to start. Its installer writes this list of what Java needs to know instead."""
    return os.path.join("libraries", "net", "neoforged", "neoforge", NEOFORGE.fullmatch(launcher)[1], "unix_args.txt")


def forge_start(server, launcher):
    """What Forge's installer left to start: a list for Java since Minecraft 1.17, and a jar before that and since 1.20.3. None if it didn't run yet."""
    game, version = FORGE.fullmatch(launcher).groups()
    listed = os.path.join("libraries", "net", "minecraftforge", "forge", launcher.removeprefix("forge-").removesuffix("-installer.jar"), "unix_args.txt")
    if os.path.isfile(os.path.join(server, listed)):
        return ["@" + listed]
    jars = [n for n in os.listdir(server) if n.startswith(f"forge-{game}-{version}") and n.endswith(".jar") and not n.endswith("-installer.jar")]
    best = max(jars, key=lambda n: ("-shim" in n, "-universal" in n, n), default=None)
    return ["-jar", best] if best else None


def installed(server, choice):
    """What to start Java with, for the two that come with an installer. None if that didn't run yet."""
    if choice["mode"] == "forge":
        return forge_start(server, choice["launcher"])
    listed = neoforge_files(choice["launcher"])
    return ["@" + listed] if os.path.isfile(os.path.join(server, listed)) else None


def install(server):
    """The installer of NeoForge or Forge downloads its files and Minecraft, once for each version."""
    choice = current(server)
    if choice["mode"] not in WITH_INSTALLER or installed(server, choice):
        return
    print(f"Installing {WITH_INSTALLER[choice['mode']]} {choice['loader']}", flush=True)
    subprocess.run([java_for(choice), "-Xmx1G", "-jar", choice["launcher"], "--install-server" if choice["mode"] == "neoforge" else "--installServer"], cwd=server,
                   stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, timeout=600, check=True)
    if not installed(server, choice):
        raise ValueError(f"{WITH_INSTALLER[choice['mode']]}'s installer didn't finish")


def current(server):
    """The version and mode this server folder is set to."""
    try:
        with open(os.path.join(server, CHOICE)) as f:
            choice = json.load(f)
    except FileNotFoundError:  # nothing was ever chosen: what minecraft.service says
        args, at = original()
        if match := PAPER.fullmatch(args[at]):
            return {"version": match[1], "loader": None, "launcher": args[at], "mode": "paper"}
        if match := NEOFORGE.fullmatch(args[at]):
            return {"version": neoforge_game(match[1]), "loader": match[1], "launcher": args[at], "mode": "neoforge"}
        if match := FORGE.fullmatch(args[at]):
            return {"version": match[1], "loader": match[2], "launcher": args[at], "mode": "forge"}
        match = LAUNCHER.fullmatch(args[at])
        if not match:
            raise ValueError("minecraft.service doesn't start a fabric launcher or paper")
        return {"version": match[1], "loader": match[2], "launcher": args[at], "mode": "modded"}
    if choice["mode"] not in MODES or not VERSION.fullmatch(choice["version"]):
        raise ValueError(f"{CHOICE} is damaged")
    if choice["mode"] in JARS:
        match = JARS[choice["mode"]].fullmatch(choice["launcher"] or "")
        if not match or choice["mode"] in ("paper", "forge") and match[1] != choice["version"] or choice["mode"] == "neoforge" and neoforge_game(match[1]) != choice["version"]:
            raise ValueError(f"{CHOICE} is damaged")
    return choice


def jar(choice):
    """The file that starts this version and mode, inside the server folder."""
    return choice["launcher"] if choice["mode"] in JARS else vanilla_jar(choice["version"])


def command(server):
    choice = current(server)
    args, at = original()
    args[0] = java_for(choice)
    args[at] = jar(choice)
    ready = installed(server, choice) if choice["mode"] in WITH_INSTALLER else None
    if not ready and not os.path.isfile(os.path.join(server, args[at])):
        raise ValueError(f"{args[at]} is missing")
    if choice["mode"] == "neoforge":  # where its installer puts it is known before it ran
        ready = ["@" + neoforge_files(choice["launcher"])]
    if ready:
        args[at - 1:at + 1] = ready
    args[1:1] = old_logging(choice)
    return args + ["--safeMode"] * (choice["mode"] == "plain" and safe_mode(choice["version"]))  # Minecraft's own "no datapacks" switch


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
        if sys.argv[1:] != ["--print"]:
            install(server)
        args = command(server)
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        sys.exit(f"ERROR: can't tell which minecraft version to start: {error}")
    if sys.argv[1:] == ["--print"]:
        return print(shlex.join(args))
    if current(server)["mode"] == "modded":
        os.makedirs(os.path.join(server, "config"), exist_ok=True)  # some older mods stop when it isn't there yet
    os.chdir(server)
    os.execv(args[0], args)


if __name__ == "__main__":
    main()
