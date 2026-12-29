#!/usr/bin/env python3
"""Fills this computer's settings into the files in deploy/, for install.sh and uninstall.sh.

    python3 -I deploy/render.py SETTINGS DEFAULTS OUT   writes every unit, drop-in and rule, filled in, to the folder OUT
    python3 -I deploy/render.py --env SETTINGS DEFAULTS [ID]  prints the settings as shell lines, for eval
    python3 -I deploy/render.py --more SETTINGS DEFAULTS [zomboid]  prints the ids of the other Minecraft servers, one on each line, or of the other Zomboid ones
    python3 -I deploy/render.py --new SETTINGS DEFAULTS ID [PORT]  the same shell lines for one that's about to be built, with ports nothing else has.
        PORT is the one it would like. With "next" as ID it gets the next free number, and with "next-zomboid" one for another Zomboid server
    python3 -I deploy/render.py --add SETTINGS DEFAULTS ID GAME_PORT RCON_PORT NAME  adds that one to SETTINGS, once its files are there
    python3 -I deploy/render.py --fill SETTINGS DEFAULTS  adds settings that are new in this version to those servers in SETTINGS
    python3 -I deploy/render.py --zomboid ID RCON_PORT OUT  writes the units and the rule of another Zomboid server to the folder OUT, for zomboid/units.sh

SETTINGS is the servers.json in use (/etc/classypanel/servers.json), DEFAULTS the one in deploy/. A setting missing
from SETTINGS comes from DEFAULTS, the same way install.sh adds new settings. Nothing about one computer is written in
the files themselves: they say @BASE@, @USER@ and so on, and these are the only places those come from.

  @BASE@       the Minecraft folder ("base"), with server/, backups/ and tools/ in it
  @USER@       the user Minecraft runs as ("user")
  @UNIT@       Minecraft's own systemd unit ("unit")
  @GAME_PORT@  the port players join on ("game_port")
  @RCON_PORT@  the console port, on 127.0.0.1 only ("rcon_port")
  @PORT@       the panel's own port, on 127.0.0.1 only ("port", at the top)

There can be more Minecraft servers than one. The first is "minecraft", and its files are called what they always were. Another one has a
number in its id, like "minecraft2", and everything of its own is called after that: /opt/minecraft2, minecraft2.service,
minecraft2-backup.timer, classypanel-files-minecraft2.socket. Its units go in OUT with the others, and what goes with its own unit in OUT/minecraft2.d.

  @ID@         "minecraft", or that id
  @TAG@        nothing for the first one, and "-minecraft2" for that one: the end of its names in the journal and of its sockets
  @MORE@       nothing for the first one. For the others, where the scripts find what's theirs
  @BASES@, @UNITS@, @JOBS@ and @IDS@  every server's, for the files that all of them share

Zomboid's files, in deploy/zomboid, say what the first one's are called: /opt/zomboid, zomboid.service and so on. Another one's are the same files with its id
in place of "zomboid", and where its scripts find what's theirs.
"""
import glob
import json
import os
import re
import shlex
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ID = re.compile(r"minecraft([2-9]|[1-9][0-9])")  # another Minecraft server. app/games.py knows this shape too
ZOMBOID = re.compile(r"zomboid([2-9]|[1-9][0-9])")  # and another Zomboid server
TRASH = "/opt/classypanel-trash/"  # servers that were deleted and can still be put back, see trash.py
USED = "/var/lib/classypanel/trash.json"  # and the numbers of the ones that are gone for good
UNFINISHED = "/var/lib/classypanel/unfinished-"  # with its id: there while a big download still has to finish, so the next try goes on with that one
OWN = re.compile(r"minecraft-|classypanel-(files|download)[.@]")  # the units that each server has for itself
MORE_COPIES = "classypanel-more-copies"  # what hands another one's backups to the user that the copy keys sign in as
DROP_INS = ("classypanel-save.conf", "classypanel-mods.conf", "classypanel-doorman.conf", "classypanel-start.conf")  # and what goes with its own unit
FILLED = (".service", ".socket", ".timer", ".path", ".conf", ".rules")
CHECKS = {
    "BASE": r"/[A-Za-z0-9._/-]*[A-Za-z0-9._-]",
    "USER": r"[a-z_][a-z0-9_-]{0,30}",
    "UNIT": r"[A-Za-z0-9:_.-]+\.service",
    "GAME_PORT": r"[1-9][0-9]{0,4}",
    "RCON_PORT": r"[1-9][0-9]{0,4}",
    "PORT": r"[1-9][0-9]{0,4}",
}


def read(path, defaults):
    with open(defaults) as f:
        default = json.load(f)
    try:
        with open(path) as f:
            return json.load(f), default
    except FileNotFoundError:
        return default, default


def find(config, ident):
    return next((s for s in config.get("servers", []) if s.get("id") == ident), {})


def entry(default, ident):
    """What servers.json says about another Minecraft server, made from what it says about the first one. Its name and its ports are added by whoever makes it."""
    server, tag = dict(find(default, "minecraft")), "-" + ident
    name = "minecraft " + ident.removeprefix("minecraft")
    server.update(id=ident, tab=name, name=name, unit=f"{ident}.service", user=ident, base=f"/opt/{ident}", rcon_credential=f"{ident}-rcon",
                  backup_list=f"/var/lib/classypanel/{ident}-backups", files_socket=f"/run/classypanel-files{tag}.sock",
                  download_socket=f"/run/classypanel-download{tag}.sock", log_tags=[one + tag for one in server["log_tags"]])
    for key in ("backup_unit", "test_unit", "restore_unit", "delete_unit"):
        server[key] = server[key].replace("minecraft-", ident + "-", 1)
    for key in ("backup_tag", "copy_tag", "check_tag"):
        server[key] += tag
    del server["game_port"], server["rcon_port"]
    return server


def more(path, defaults, shape=ID):
    """The ids of the other servers that are built, Minecraft's or Zomboid's."""
    return [s["id"] for s in read(path, defaults)[0].get("servers", []) if shape.fullmatch(str(s.get("id"))) and s.get("unit")]


def settings(path, defaults, ident="minecraft"):
    """The values to fill in, checked so none of them can break a unit file or a shell line."""
    mine, default = read(path, defaults)
    return settings_of(find(mine, ident), find(default, "minecraft") if ident == "minecraft" else entry(default, ident), mine.get("port", default.get("port")))


def settings_of(server, fallback, panel_port):
    get = lambda key: server.get(key) if server.get(key) is not None else fallback.get(key)
    values = {"BASE": get("base"), "USER": get("user"), "UNIT": get("unit"), "GAME_PORT": get("game_port"),
              "RCON_PORT": get("rcon_port"), "PORT": panel_port}
    for key, value in values.items():
        value = str(value)
        if not re.fullmatch(CHECKS[key], value) or (key == "BASE" and "/.." in value + "/"):
            sys.exit(f"servers.json: {key.lower()} can't be {value!r}")
        if key.endswith("PORT") and int(value) > 65535:
            sys.exit(f"servers.json: {key.lower()} can't be {value}")
        values[key] = value.rstrip("/") if key == "BASE" else value
    return values


def own(values, ident):
    """What only one server's files need."""
    if ident == "minecraft":
        return {**values, "ID": ident, "TAG": "", "MORE": ""}
    return {**values, "ID": ident, "TAG": "-" + ident,
            "MORE": f" MC_TAG=-{ident} MC_COMMAND=/opt/classypanel/{ident}-command NOTICE_FILE=/run/classypanel-notice/{ident}/notice"}


def everyone(path, defaults):
    """Every server's settings, by id, and never two that share a folder, a user, a unit or a port."""
    found = {ident: settings(path, defaults, ident) for ident in ["minecraft", *more(path, defaults)]}
    for ident, values in found.items():
        for other, theirs in found.items():
            if other != ident:
                same = {values[key] for key in ("BASE", "USER", "UNIT", "GAME_PORT", "RCON_PORT")} & {theirs[key] for key in ("BASE", "USER", "UNIT", "GAME_PORT", "RCON_PORT", "PORT")}
                if same or (values["BASE"] + "/").startswith(theirs["BASE"] + "/"):
                    sys.exit(f"servers.json: {ident} and {other} can't both have {', '.join(sorted(same)) or values['BASE']}")
        if ident != "minecraft" and values["UNIT"] != ident + ".service":  # the panel may start what's called that, and nothing else
            sys.exit(f"servers.json: the unit of {ident} has to be {ident}.service")
    return found


def grow(path, defaults):
    """Settings that are new in this version, for the other servers. The ones they have stay."""
    config, default = read(path, defaults)
    before = json.dumps(config)
    for ident in more(path, defaults):
        server, new = find(config, ident), entry(default, ident)
        for key, value in new.items():
            server.setdefault(key, value)
        server["log_tags"] += [tag for tag in new["log_tags"] if tag not in server["log_tags"]]
    if json.dumps(config) != before:
        with open(path, "w") as f:
            f.write(json.dumps(config, indent=2) + "\n")


def deleted():
    """What servers.json said about each server in the trash, with its folder where it is now."""
    found = []
    for path in glob.glob(TRASH + "*/info.json"):
        with open(path) as f:
            server = json.load(f)["server"]
        found.append({**server, "base": os.path.join(os.path.dirname(path), "files")})
    return found


def numbers_used(config):
    """Ids a new server can't get: what's here, what's in the trash, and what was in it. Other computers may still have copies of its backups, in a folder called after it."""
    try:
        with open(USED) as f:
            gone = json.load(f).get("gone", [])
    except (OSError, ValueError):
        gone = []
    return {s.get("id") for s in [*config["servers"], *deleted()]} | set(gone)


def ports_taken(config, first):
    """Every port that a server here has, on or off or in the trash, and what this computer listens on right now."""
    taken = {int(first[key]) for key in ("GAME_PORT", "RCON_PORT", "PORT")}
    for server in config.get("servers", []) + deleted():
        taken |= {value for key, value in server.items() if key.endswith("port") and type(value) is int}
        try:  # someone may have changed one by hand
            with open(os.path.join(server.get("base") or "/nonexistent", "server/server.properties"), encoding="utf-8", errors="replace") as f:
                taken |= {int(port) for port in re.findall(r"(?m)^(?:server-port|rcon\.port|query\.port)=(\d{1,5})\s*$", f.read())}
        except OSError:
            pass
        if server.get("players") == "zomboid":
            for name in glob.glob(f"{server.get('base') or '/opt/' + server['id']}/data/Server/*.ini"):
                with open(name, encoding="utf-8", errors="replace") as f:
                    taken |= {int(port) for port in re.findall(r"(?m)^(?:DefaultPort|UDPPort|RCONPort)=(\d{1,5})\s*$", f.read())}
    listening = subprocess.run(["ss", "-Htuln"], capture_output=True, text=True).stdout
    return taken | {int(port) for port in re.findall(r"(?m)^(?:\S+\s+){4}\S*:(\d+)\s", listening)}


def new(path, defaults, ident, wish=None):
    """Where another server goes, and ports for it that nothing else has. Friends type the first one, so it's close to Minecraft's own."""
    config, default = read(path, defaults)
    if ident == "next-zomboid" or ZOMBOID.fullmatch(ident):
        return new_zomboid(path, defaults, ident)
    if not os.path.exists(path) or not find(config, "minecraft").get("unit"):
        sys.exit("There's no first Minecraft server yet, so build that one. It needs no number.")
    used = numbers_used(config)
    if ident == "next":
        ident = next(one for one in (f"minecraft{n}" for n in range(2, 100)) if one not in used and not os.path.exists(f"/opt/{one}"))
    if not ID.fullmatch(ident):
        sys.exit(f"another server is called minecraft2, minecraft3 and so on, not {ident!r}")
    if ident in used:
        sys.exit(f"{ident} is there already, or it was deleted. use --another for the next number")
    taken = ports_taken(config, settings(path, defaults))
    pick = lambda *ranges: next(port for one in ranges for port in one if port not in taken)  # noqa: E731
    game = int(wish) if wish and re.fullmatch(CHECKS["GAME_PORT"], wish) and int(wish) < 65536 and int(wish) not in taken else pick(range(25566, 25575), range(25600, 25700))
    server = {**entry(default, ident), "game_port": game, "rcon_port": pick(range(25576, 25600), range(25700, 25800))}
    return ident, settings_of(server, server, config.get("port", default.get("port")))


def new_zomboid(path, defaults, ident):
    """The same for Zomboid. Players need two ports that follow each other, and only type the first."""
    config, default = read(path, defaults)
    if not find(config, "zomboid").get("unit"):
        sys.exit("There's no first Zomboid server yet, so build that one. It needs no number.")
    used = numbers_used(config)
    if ident == "next-zomboid":
        ident = next(one for one in (f"zomboid{n}" for n in range(2, 100)) if one not in used and (not os.path.exists(f"/opt/{one}") or os.path.exists(UNFINISHED + one)))
    if ident in used:
        sys.exit(f"{ident} is there already, or it was deleted. use --another for the next number")
    taken = ports_taken(config, settings(path, defaults)) | {16261, 16262, 27015}
    game = next(port for port in (*range(16263, 16300, 2), *range(16363, 16500, 2)) if not {port, port + 1} & taken)
    return ident, {"PZ_GAME_PORT": str(game), "PZ_RCON_PORT": str(next(port for port in (*range(27025, 27050), *range(27100, 27200)) if port not in taken))}


def add(path, defaults, ident, game_port, rcon_port, name):
    """It's there, so the panel may know it. The file is replaced in one go, with the owner and rights it had."""
    config, default = read(path, defaults)
    if not ID.fullmatch(ident) or find(config, ident):
        sys.exit(f"{ident} can't be added")
    server = {**entry(default, ident), "game_port": int(game_port), "rcon_port": int(rcon_port)}
    if name:
        server.update(tab=name, name=name)
    config["servers"].append(server)
    old = os.stat(path)
    with open(os.open(path + ".part", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        f.write(json.dumps(config, indent=2) + "\n")
    try:
        everyone(path + ".part", defaults)  # it stops here if two of them share something
        os.chmod(path + ".part", old.st_mode & 0o777)
        os.chown(path + ".part", old.st_uid, old.st_gid)
        os.replace(path + ".part", path)
    finally:
        if os.path.exists(path + ".part"):
            os.unlink(path + ".part")


def fill(text, values):
    text = re.sub(r"@([A-Z_]+)@", lambda m: values[m[1]] if m[1] in values else m[0], text)
    left = re.findall(r"@[A-Z_]+@", text)
    if left:
        sys.exit(f"nothing to fill in for {', '.join(sorted(set(left)))}")
    return text


def own_name(name, ident):
    """minecraft-backup.timer is minecraft2-backup.timer for minecraft2, and classypanel-download@.service is classypanel-download-minecraft2@.service."""
    return name.replace("minecraft-", ident + "-", 1) if name.startswith("minecraft-") else re.sub(r"(?=[.@])", "-" + ident, name, count=1)


def render(servers, out):
    os.makedirs(out, exist_ok=True)
    first = servers["minecraft"]
    units, ids = [values["UNIT"] for values in servers.values()], list(servers)
    either = lambda names: " || ".join(f'unit == "{name}"' for name in names)  # noqa: E731
    shared = {"BASES": " ".join("-" + values["BASE"] for values in servers.values()), "UNITS": either(units) if len(ids) == 1 else f"({either(units)})",
              "JOBS": either(f"{ident}-{job}.service" for ident in ids for job in ("backup", "test")), "IDS": ids[0] if len(ids) == 1 else f"({'|'.join(ids)})"}

    def put(name, to, values):
        with open(os.path.join(HERE, name)) as f:
            text = f.read()
        if values["TAG"]:  # so a list of services says whose they are
            text = re.sub(r"(?m)^(Description=.*)$", lambda m: f"{m[1]} ({values['ID']})", text, count=1)
        text = fill(text, values)
        with open(os.path.join(out, to), "w") as f:
            f.write(text)

    names = sorted(n for n in os.listdir(HERE) if n.endswith(FILLED))
    for name in names:
        if name != "panel-console.conf" and not name.startswith(MORE_COPIES):  # the panel's own unit has the first one's
            put(name, name, {**own(first, "minecraft"), **shared})
    for ident, values in servers.items():
        if ident == "minecraft":
            continue
        os.makedirs(os.path.join(out, ident + ".d"), exist_ok=True)
        for name in names:
            if name.startswith(MORE_COPIES):
                put(name, name.replace(MORE_COPIES, f"classypanel-{ident}-copies"), {**own(values, ident), "COPIER": first["USER"]})
            elif OWN.match(name):
                put(name, own_name(name, ident), own(values, ident))
            elif name in DROP_INS or name == "panel-console.conf":
                put(name, os.path.join(ident + ".d", name), own(values, ident))
    return names


def render_zomboid(ident, rcon_port, out):
    """Another Zomboid server's own units, its rule, and what the panel's own unit needs for its console. What all of them use stays as it's called: the scripts in /opt/classypanel."""
    if not ZOMBOID.fullmatch(ident) or not re.fullmatch(CHECKS["RCON_PORT"], rcon_port):
        sys.exit(f"{ident!r} isn't another Zomboid server")

    def own(text):
        text = re.sub(r"(?<!/opt/classypanel/)(?<!COPIES_SIDE=)\bzomboid(?!\d)", ident, text)
        return re.sub(r"\bpz-[a-z]+", rf"\g<0>-{ident}", re.sub(r"classypanel-workshop(?=[.@])", rf"\g<0>-{ident}", text))
    os.makedirs(out, exist_ok=True)
    for name in sorted(os.listdir(os.path.join(HERE, "zomboid"))):
        if not name.endswith(FILLED) or name == "minecraft-room.conf":
            continue
        with open(os.path.join(HERE, "zomboid", name)) as f:
            text = own(f.read())
        text = re.sub(r"(?m)^(Description=.*)$", lambda m: f"{m[1]} ({ident})", text, count=1)
        if name.endswith(".service"):
            text = text.replace("[Service]\n", f"[Service]\nEnvironment=PZ_ID={ident} PZ_BASE=/opt/{ident} PZ_RCON_PORT={rcon_port} PZ_TAG=-{ident}\n", 1)
        with open(os.path.join(out, own(name)), "w") as f:
            f.write(text)


def shell(values):
    for key, value in values.items():
        if key.startswith("PZ_"):
            print(f"{key}={shlex.quote(value)}")
            continue
        print(f"MC_{key}={shlex.quote(value)}" if key != "PORT" else f"PANEL_PORT={shlex.quote(value)}")


if __name__ == "__main__":
    args = sys.argv[1:]
    if args[:1] == ["--env"] and len(args) in (3, 4):
        shell(settings(*args[1:]))
    elif args[:1] == ["--new"] and len(args) in (4, 5):
        ident, values = new(*args[1:])
        print(f"id={ident}")
        shell(values)
    elif args[:1] == ["--add"] and len(args) == 7:
        add(*args[1:])
    elif args[:1] == ["--more"] and len(args) == 3:
        everyone(*args[1:])
        print(*more(*args[1:]), sep="\n")
    elif args[:1] == ["--more"] and args[3:] == ["zomboid"]:
        print(*more(args[1], args[2], ZOMBOID), sep="\n")
    elif args[:1] == ["--zomboid"] and len(args) == 4:
        render_zomboid(*args[1:])
    elif args[:1] == ["--fill"] and len(args) == 3:
        grow(*args[1:])
    elif len(args) == 3:
        render(everyone(args[0], args[1]), args[2])
    else:
        sys.exit(__doc__)
