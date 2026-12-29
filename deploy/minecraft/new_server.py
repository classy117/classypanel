#!/usr/bin/env python3
"""Makes the files of a new Minecraft server in one folder. new-minecraft.sh runs this as the server's own user,
after it has made the user and the folder; nothing here needs root, so the tests run it as anyone.

  new_server.py java VERSION [MODE]
      print the Java that Minecraft VERSION needs ("latest" for the newest release), as one number
  new_server.py make BASE VERSION MODE MEMORY JAVA GAME_PORT RCON_PORT NAME USER UNIT_OUT
      download the server into BASE/server and write everything around it; minecraft.service goes to UNIT_OUT
  new_server.py look SERVER
      say what a server that's already there is: its version, its kind, its port, the memory it was given, the
      Java it needs and whether its EULA was agreed to, as one line of JSON. Nothing is changed
  new_server.py adopt BASE VERSION MODE MEMORY JAVA GAME_PORT RCON_PORT USER UNIT_OUT
      for a server copied into BASE/server: download checked files for its version and kind, turn on its console
      for the panel, and write everything around it. Its world, settings, mods and plugins stay as they are

MODE is "modded" (Fabric, so mods work), "neoforge" (NeoForge, for its mods), "datapacks" (Mojang's server as it comes) or "paper" (Paper, so plugins
work). The panel can switch between the first three later, and between versions; a Paper server stays one. Every file
from Mojang, NeoForge and Paper is checked against its fingerprint. A folder that already has a server in it is never touched.
"""
import gzip
import hashlib
import json
import os
import re
import secrets
import struct
import sys
import urllib.request
import zipfile
from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "app"))
import updates  # noqa: E402  the panel's own way of asking Mojang and Fabric
from start import vanilla_jar  # noqa: E402

MODES = ("modded", "neoforge", "datapacks", "paper")
MEMORY = re.compile(r"[1-9][0-9]{0,2}[MG]")
NAME = re.compile(r"[^\x00-\x1f\\]{1,59}")


def version_info(version, mode="modded"):
    if mode == "paper":  # Paper's newest stable build. The newest Minecraft is often a little ahead of it.
        return updates.paper(None if version == "latest" else version)
    if mode == "neoforge":
        return updates.neoforge(None if version == "latest" else version)
    return updates.versions(None if version == "latest" else version)


def fetch(url, path, size=None, sha1=None, sha256=None):
    """Download to path, through a file beside it, so a cut-off download never looks finished."""
    request = urllib.request.Request(url, headers={"User-Agent": updates.HEADERS["User-Agent"]})
    part, digest, got = path + ".part", hashlib.sha256() if sha256 else hashlib.sha1(), 0
    try:
        with updates.web.open(request, timeout=30) as reply, open(part, "wb") as out:
            while chunk := reply.read(262144):
                got += len(chunk)
                if got > (size or 20_000_000):
                    raise SystemExit(f"the download from {url} is bigger than it should be")
                digest.update(chunk)
                out.write(chunk)
    except OSError as error:
        raise SystemExit(f"the download from {url} didn't work: {error}")
    if size is not None and got != size or (sha256 or sha1) is not None and digest.hexdigest() != (sha256 or sha1):
        os.unlink(part)
        raise SystemExit(f"the download from {url} didn't match its fingerprint. Nothing was kept, so run this again.")
    os.replace(part, path)


def fetch_neoforge(server, info):
    """NeoForge's installer. start.py runs it before the first start, and it gets the rest."""
    print(f"Downloading NeoForge {info['loader']}.", flush=True)
    url = f"{updates.NEOFORGE}/{info['loader']}/{info['file']}"
    try:
        with updates.web.open(urllib.request.Request(url + ".sha256", headers={"User-Agent": updates.HEADERS["User-Agent"]}), timeout=30) as reply:
            sha256 = reply.read(200).decode("ascii", "replace").strip()
    except OSError as error:
        raise SystemExit(f"NeoForge's fingerprint couldn't be read: {error}")
    fetch(url, os.path.join(server, info["file"]), sha256=sha256)
    return {"version": info["game"], "loader": info["loader"], "launcher": info["file"], "mode": "neoforge"}


def write(path, text, mode=0o640):
    with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode), "w") as f:
        f.write(text)


def tag(user):
    """The end of its name in the logs. Another server than the first has a number, and a user that's called after it: see deploy/render.py."""
    return "-" + user if re.fullmatch(r"minecraft([2-9]|[1-9][0-9])", user) else ""


def fill(name, values):
    with open(os.path.join(HERE, name)) as f:
        text = f.read()
    for key, value in values.items():
        text = text.replace(f"@{key}@", value)
    if re.search(r"@[A-Z_]+@", text):
        raise SystemExit(f"{name} has a setting I don't know")
    return text


def make(base, version, mode, memory, java, game_port, rcon_port, name, user, unit_out):
    if mode not in MODES or not MEMORY.fullmatch(memory) or not NAME.fullmatch(name) or \
            not all(re.fullmatch(r"[1-9][0-9]{0,4}", p) for p in (game_port, rcon_port)) or \
            not re.fullmatch(r"[a-z_][a-z0-9_-]{0,31}", user) or not re.fullmatch(r"/[A-Za-z0-9/._-]+", java) or not re.fullmatch(r"/[A-Za-z0-9/._-]+", base):
        raise SystemExit("one of the settings isn't one I can use")
    server = os.path.join(base, "server")
    if os.path.exists(os.path.join(server, "server.properties")) or os.path.exists(os.path.join(server, "world")):
        raise SystemExit(f"{server} already has a server in it. Nothing was changed.")
    info = version_info(version, mode)
    version = info["game"]
    if mode == "paper":
        return make_paper(base, server, info, memory, java, game_port, rcon_port, name, user, unit_out)
    if mode == "neoforge":
        for folder in (server, os.path.join(server, "mods"), os.path.join(base, "tools", "mcrcon"), os.path.join(base, "backups")):
            os.makedirs(folder, mode=0o750, exist_ok=True)
        write(os.path.join(server, ".classypanel.json"), json.dumps(fetch_neoforge(server, info)) + "\n")
        surroundings(base, server, info["file"], memory, java, game_port, rcon_port, name, user, unit_out)
        return print(json.dumps({"version": version, "java": info["java"], "mode": mode}))
    if mode == "modded" and not info["loader"]:
        raise SystemExit(f"Fabric doesn't support Minecraft {version} yet, so mods can't run on it. "
                         "Choose plain Minecraft, or an older version.")
    for folder in (server, os.path.join(server, ".fabric", "server"), os.path.join(base, "tools", "mcrcon"),
                   os.path.join(base, "backups")):
        os.makedirs(folder, mode=0o750, exist_ok=True)

    print(f"Downloading Minecraft {version} from Mojang.", flush=True)
    jar = vanilla_jar(version)
    fetch(info["server"]["url"], os.path.join(server, jar), info["server"]["size"], info["server"]["sha1"])
    launcher, loader = None, info["loader"]
    if loader:  # Fabric's launcher too, even for plain Minecraft, so mods can be turned on from the panel later
        launcher = f"fabric-server-mc.{version}-loader.{loader}-launcher.{info['launcher']}.jar"
        print(f"Downloading Fabric {loader}.", flush=True)
        fetch(f"{updates.FABRIC}/v2/versions/loader/{quote(version)}/{quote(loader)}/{quote(info['launcher'])}/server/jar",
              os.path.join(server, launcher))
    choice = {"version": version, "loader": loader if launcher else None, "launcher": launcher, "mode": mode}
    write(os.path.join(server, ".classypanel.json"), json.dumps(choice) + "\n")
    surroundings(base, server, launcher or jar, memory, java, game_port, rcon_port, name, user, unit_out)
    print(json.dumps({"version": version, "java": info["java"], "mode": mode}))


def make_paper(base, server, info, memory, java, game_port, rcon_port, name, user, unit_out):
    """Paper's one file. On its first start it gets Mojang's server and builds itself from it."""
    for folder in (server, os.path.join(server, "plugins"), os.path.join(base, "tools", "mcrcon"), os.path.join(base, "backups")):
        os.makedirs(folder, mode=0o750, exist_ok=True)
    print(f"Downloading Paper {info['game']}, build {info['build']}.", flush=True)
    fetch(info["url"], os.path.join(server, info["file"]), info["size"], sha256=info["sha256"])
    choice = {"version": info["game"], "loader": None, "launcher": info["file"], "mode": "paper"}
    write(os.path.join(server, ".classypanel.json"), json.dumps(choice) + "\n")
    surroundings(base, server, info["file"], memory, java, game_port, rcon_port, name, user, unit_out)
    print(json.dumps({"version": info["game"], "java": info["java"], "mode": "paper"}))


def surroundings(base, server, start, memory, java, game_port, rcon_port, name, user, unit_out):
    """Everything around the server: console password, EULA, settings, backup script and the unit."""
    password = secrets.token_urlsafe(24)
    write(os.path.join(base, "tools", "rcon.pass"), password + "\n", 0o600)
    write(os.path.join(server, "eula.txt"), "# Agreed to by the owner of this computer when new-minecraft.sh asked.\n"
                                            "# https://aka.ms/MinecraftEULA\neula=true\n")
    # The rest of server.properties Minecraft fills in itself on its first start, and keeps these.
    motd = json.dumps(name.replace("\\", ""))[1:-1]  # \u00e9 for é, which every version reads
    write(os.path.join(server, "server.properties"), "\n".join([
        f"motd={motd}", f"server-port={game_port}", "enable-rcon=true", f"rcon.port={rcon_port}",
        f"rcon.password={password}", "broadcast-rcon-to-ops=false", "white-list=true", "enforce-whitelist=true",
        *([f"query.port={game_port}"] if tag(user) else []), ""]))  # off, but it would be the first server's
    write(os.path.join(base, "tools", "backup.sh"), fill("backup.sh", {"BASE": base, "RCON_PORT": rcon_port, "TAG": tag(user)}), 0o750)
    write(os.path.join(base, "tools", "mcrcon", "mcrcon"), fill("rcon.py", {}), 0o750)
    # The panel's start.py swaps the jar for the version and mode in .classypanel.json.
    write(unit_out, fill("minecraft.service", {"BASE": base, "USER": user, "JAVA": java, "MEMORY": memory, "JAR": start}), 0o644)


# ---------- a server that's already there ----------

class Nbt:
    """Just enough of Minecraft's own file format to read which version last saved a world, from level.dat."""
    LIMIT = 16 * 1024 * 1024

    def __init__(self, data):
        self.data, self.at = data, 0

    def take(self, size):
        if size < 0 or self.at + size > len(self.data):
            raise ValueError("level.dat is cut short")
        part = self.data[self.at:self.at + size]
        self.at += size
        return part

    def number(self, form):
        return struct.unpack(">" + form, self.take(struct.calcsize(form)))[0]

    def text(self):
        return self.take(self.number("H")).decode("utf-8", "replace")

    def value(self, kind, depth=0):
        if depth > 32:
            raise ValueError("level.dat nests too deep")
        simple = {1: "b", 2: "h", 3: "i", 4: "q", 5: "f", 6: "d"}
        if kind in simple:
            return self.number(simple[kind])
        if kind in (7, 11, 12):  # arrays of numbers: their size is all that's needed
            self.take(self.number("i") * {7: 1, 11: 4, 12: 8}[kind])
            return None
        if kind == 8:
            return self.text()
        if kind == 9:
            inner, count = self.number("b"), self.number("i")
            return [self.value(inner, depth + 1) for _ in range(count)]
        if kind == 10:
            found = {}
            while (inner := self.number("b")) != 0:
                name = self.text()  # before its value: Python works out the right side of = first
                found[name] = self.value(inner, depth + 1)
            return found
        raise ValueError("level.dat has something in it I don't know")

    @classmethod
    def read(cls, path):
        with gzip.open(path) as f:
            data = f.read(cls.LIMIT + 1)
        if len(data) > cls.LIMIT:
            raise ValueError("level.dat is bigger than any I know")
        nbt = cls(data)
        if nbt.number("b") != 10:
            raise ValueError("level.dat doesn't start the way it should")
        nbt.text()
        return nbt.value(10)


def properties(path):
    """server.properties as a dict. Minecraft writes it itself, one key=value a line."""
    found = {}
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                found[key.strip()] = value.strip()
    return found


def jar_version(path):
    """Mojang's server files say their own version inside, in version.json (since 1.14). Paper's do too."""
    try:
        with zipfile.ZipFile(path) as jar:
            if "version.json" in jar.namelist() and jar.getinfo("version.json").file_size < 65536:
                said = json.loads(jar.read("version.json"))
                found = said.get("id") if isinstance(said, dict) else None
                if isinstance(found, str) and updates.VERSION.fullmatch(found):
                    return found
    except (OSError, zipfile.BadZipFile, ValueError, KeyError):
        pass
    return None


def listing(path):
    return os.listdir(path) if os.path.isdir(path) else []


def look(server):
    """What a server folder is, from its own files. Running Java isn't needed, and nothing is changed."""
    if not os.path.isfile(os.path.join(server, "server.properties")):
        raise SystemExit(f"{server} has no server.properties, so it isn't a Minecraft server folder.")
    settings = properties(os.path.join(server, "server.properties"))
    names = set(os.listdir(server))
    jars = sorted(n for n in names if n.endswith(".jar") and os.path.isfile(os.path.join(server, n)))
    low = " ".join(jars).lower()
    neoforge = "neoforge" in low or os.path.isdir(os.path.join(server, "libraries", "net", "neoforged", "neoforge"))
    if not neoforge and ("forge" in low or os.path.isdir(os.path.join(server, "libraries", "net", "minecraftforge"))):
        raise SystemExit("This is a Forge server. classypanel runs Fabric, NeoForge, Paper and Mojang's own server, not Forge.")
    if "quilt" in low:
        raise SystemExit("This is a Quilt server. classypanel runs Fabric, NeoForge, Paper and Mojang's own server, not Quilt.")
    if neoforge:
        mode = "neoforge"
    elif re.search(r"\b(paper|purpur|spigot|craftbukkit|bukkit|pufferfish|folia)", low) or {"bukkit.yml", "spigot.yml"} & names or \
            os.path.isfile(os.path.join(server, "config", "paper-global.yml")):
        mode = "paper"  # Paper runs Spigot and Bukkit plugins, and keeps the nether and the end where they do
    elif "fabric" in low or ".fabric" in names or any(n.endswith(".jar") for n in listing(os.path.join(server, "mods"))):
        mode = "modded"
    else:
        mode = "datapacks"
    world = settings.get("level-name") or "world"
    version = None
    if re.fullmatch(r"[^/\\\x00]{1,80}", world) and os.path.isfile(os.path.join(server, world, "level.dat")):
        try:
            saved = Nbt.read(os.path.join(server, world, "level.dat")).get("Data", {}).get("Version", {}).get("Name")
            version = saved if isinstance(saved, str) and updates.VERSION.fullmatch(saved) else None
        except (OSError, ValueError, EOFError, AttributeError, struct.error):
            version = None
    inside = [os.path.join(".fabric", "server", n) for n in listing(os.path.join(server, ".fabric", "server")) if n.endswith(".jar")]
    jar_says = next((v for v in (jar_version(os.path.join(server, n)) for n in jars + inside) if v), None)
    memory = None
    for name in sorted(names):  # how it was started: a start script, or Forge-style user_jvm_args.txt
        if name.endswith((".sh", ".bat", ".cmd", ".command")) or name == "user_jvm_args.txt":
            try:
                with open(os.path.join(server, name), encoding="utf-8", errors="replace") as f:
                    found = re.search(r"-Xmx([1-9][0-9]{0,5})([MmGg])\b", f.read(65536))
            except OSError:
                continue
            if found:
                size, unit = int(found[1]), found[2].upper()
                if unit == "M" and size >= 1024:
                    size, unit = max(1, round(size / 1024)), "G"
                memory = f"{size}{unit}" if MEMORY.fullmatch(f"{size}{unit}") else None
                break
    eula = False
    try:
        eula = properties(os.path.join(server, "eula.txt")).get("eula", "").lower() == "true"
    except OSError:
        pass
    port = settings.get("server-port") or "25565"
    return {"version": version or jar_says, "world_version": version, "mode": mode, "world": world,
            "world_there": os.path.isdir(os.path.join(server, world)), "port": port if re.fullmatch(r"[1-9][0-9]{0,4}", port) else "25565",
            "memory": memory, "eula": eula, "name": settings.get("motd", "")[:59]}


def set_properties(path, changes):
    """Change a few lines of server.properties and keep every other line as it was, comments too."""
    with open(path, encoding="utf-8", errors="replace") as f:
        lines = f.read().splitlines()
    left = dict(changes)
    for i, line in enumerate(lines):
        key = line.split("=", 1)[0].strip() if "=" in line and not line.lstrip().startswith("#") else None
        if key in left:
            lines[i] = f"{key}={left.pop(key)}"
    lines += [f"{key}={value}" for key, value in left.items()]
    with open(path + ".new", "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    os.chmod(path + ".new", os.stat(path).st_mode & 0o777)
    os.replace(path + ".new", path)


def adopt(base, version, mode, memory, java, game_port, rcon_port, user, unit_out):
    if mode not in MODES or not MEMORY.fullmatch(memory) or not updates.VERSION.fullmatch(version) or \
            not all(re.fullmatch(r"[1-9][0-9]{0,4}", p) for p in (game_port, rcon_port)) or \
            not re.fullmatch(r"[a-z_][a-z0-9_-]{0,31}", user) or not re.fullmatch(r"/[A-Za-z0-9/._-]+", java) or not re.fullmatch(r"/[A-Za-z0-9/._-]+", base):
        raise SystemExit("one of the settings isn't one I can use")
    server = os.path.join(base, "server")
    if not os.path.isfile(os.path.join(server, "server.properties")):
        raise SystemExit(f"{server} has no server in it.")
    if os.path.exists(os.path.join(server, ".classypanel.json")) or os.path.exists(os.path.join(base, "tools")):
        raise SystemExit(f"{base} is already set up for the panel. Nothing was changed.")
    info = version_info(version, mode)
    if info["game"] != version:
        raise SystemExit(f"Asked for {version}, but got {info['game']}. Nothing was changed.")
    for folder in (os.path.join(base, "tools", "mcrcon"), os.path.join(base, "backups")):
        os.makedirs(folder, mode=0o750, exist_ok=True)
    if mode == "paper":
        os.makedirs(os.path.join(server, "plugins"), mode=0o750, exist_ok=True)
        print(f"Downloading Paper {version}, build {info['build']}.", flush=True)
        if not os.path.exists(os.path.join(server, info["file"])):
            fetch(info["url"], os.path.join(server, info["file"]), info["size"], sha256=info["sha256"])
        start, choice = info["file"], {"version": version, "loader": None, "launcher": info["file"], "mode": "paper"}
    elif mode == "neoforge":
        start, choice = info["file"], fetch_neoforge(server, info)
    else:
        if mode == "modded" and not info["loader"]:
            raise SystemExit(f"Fabric doesn't support Minecraft {version}, which this world is on. "
                             "Run it as plain Minecraft with --plain, or ask its mods' makers.")
        os.makedirs(os.path.join(server, ".fabric", "server"), mode=0o750, exist_ok=True)
        print(f"Downloading Minecraft {version} from Mojang.", flush=True)
        jar = vanilla_jar(version)
        if os.path.exists(os.path.join(server, jar)):
            os.unlink(os.path.join(server, jar))  # an old download in the same place: this one is checked
        fetch(info["server"]["url"], os.path.join(server, jar), info["server"]["size"], info["server"]["sha1"])
        launcher, loader = None, info["loader"]
        if loader:
            launcher = f"fabric-server-mc.{version}-loader.{loader}-launcher.{info['launcher']}.jar"
            print(f"Downloading Fabric {loader}.", flush=True)
            if not os.path.exists(os.path.join(server, launcher)):
                fetch(f"{updates.FABRIC}/v2/versions/loader/{quote(version)}/{quote(loader)}/{quote(info['launcher'])}/server/jar",
                      os.path.join(server, launcher))
        start = launcher if mode == "modded" else jar
        choice = {"version": version, "loader": loader if launcher else None, "launcher": launcher, "mode": mode}
    write(os.path.join(server, ".classypanel.json"), json.dumps(choice) + "\n")
    password = secrets.token_urlsafe(24)
    write(os.path.join(base, "tools", "rcon.pass"), password + "\n", 0o600)
    eula = os.path.join(server, "eula.txt")
    if not os.path.exists(eula) or properties(eula).get("eula", "").lower() != "true":  # new-minecraft.sh asked, and they agreed
        with open(eula, "w") as f:
            f.write("# Agreed to by the owner of this computer when new-minecraft.sh asked.\n# https://aka.ms/MinecraftEULA\neula=true\n")
    # The panel talks to it through its console, on this computer only. Everything else in it stays.
    set_properties(os.path.join(server, "server.properties"), {"enable-rcon": "true", "rcon.port": rcon_port, "rcon.password": password,
                                                               "broadcast-rcon-to-ops": "false", "server-port": game_port})
    write(os.path.join(base, "tools", "backup.sh"), fill("backup.sh", {"BASE": base, "RCON_PORT": rcon_port, "TAG": tag(user)}), 0o750)
    write(os.path.join(base, "tools", "mcrcon", "mcrcon"), fill("rcon.py", {}), 0o750)
    write(unit_out, fill("minecraft.service", {"BASE": base, "USER": user, "JAVA": java, "MEMORY": memory, "JAR": start}), 0o644)
    print(json.dumps({"version": version, "java": info["java"], "mode": mode}))


def main(args):
    if args[:1] == ["java"] and len(args) in (2, 3):
        return print(version_info(*args[1:])["java"])
    if args[:1] == ["make"] and len(args) == 11:
        return make(*args[1:])
    if args[:1] == ["look"] and len(args) == 2:
        return print(json.dumps(look(args[1])))
    if args[:1] == ["adopt"] and len(args) == 10:
        return adopt(*args[1:])
    raise SystemExit(__doc__)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except updates.Problem as problem:
        raise SystemExit(str(problem))
