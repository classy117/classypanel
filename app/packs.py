"""Datapacks: which version a file is, what's in a Vanilla Tweaks download, and which packs Minecraft
complained about in its log."""
import glob
import gzip
import os
import re
import zipfile

# Vanilla Tweaks names its packs like this: "fast leaf decay v2.0.24 (MC 26.4).zip"
NAME = re.compile(r"(.+?) v(\d+(?:\.\d+)*) \(MC (\d+(?:\.\d+)*)(?:\.x)?\)\.zip", re.I)
MAX_PACKS = 300
FILE = r"file/([^/]+?\.zip)"


def label(file):
    """The name, the version, and the Minecraft version it was made for, as far as the file name says."""
    match = NAME.fullmatch(file)
    return {"name": match[1], "version": match[2], "made": match[3]} if match else {}


def ident(file):
    """The same for every version of one pack."""
    return label(file).get("name", "").lower() or None


def numbers(version):
    return [int(n) for n in version.split(".")]


def older(a, b):
    """Is file a an older version of the same pack than file b?"""
    a, b = label(a), label(b)
    return bool(a and b) and [numbers(a["made"]), numbers(a["version"])] < [numbers(b["made"]), numbers(b["version"])]


def behind(file, game):
    """Was this pack made for an older Minecraft? Small versions, like 26.4.1 after 26.4, don't count."""
    made = label(file).get("made")
    try:
        return bool(made) and numbers(made)[:2] < numbers(game)[:2]
    except ValueError:  # a snapshot
        return False


def same(a, b):
    """Do two zips hold the same files? The zips themselves differ for every download."""
    def inside(path):
        with zipfile.ZipFile(path) as z:
            return sorted((i.filename, i.CRC, i.file_size) for i in z.infolist() if not i.is_dir())
    try:
        return inside(a) == inside(b)
    except (OSError, ValueError, zipfile.BadZipFile):
        return False


def bundle(path):
    """The packs in a zip of packs, or nothing if it's a pack itself."""
    try:
        with zipfile.ZipFile(path) as z:
            if "pack.mcmeta" in z.namelist():
                return []
            return [i for i in z.infolist() if i.filename.lower().endswith(".zip") and not i.filename.startswith("__MACOSX")]
    except (OSError, ValueError, zipfile.BadZipFile):
        return []


# ---------- what the log says ----------

def functions(folder):
    """Which pack has which function. The log leaves that out."""
    found = {}
    for path in glob.glob(os.path.join(glob.escape(folder), "*.zip")):
        try:
            with zipfile.ZipFile(path) as z:
                for name in z.namelist():
                    match = re.fullmatch(r"(?:.+/)?data/([^/]+)/functions?/(.+)\.mcfunction", name)
                    if match:
                        found.setdefault(f"{match[1]}:{match[2]}", []).append(os.path.basename(path))
        except (OSError, ValueError, zipfile.BadZipFile):
            continue
    return found


def complaints(lines, folder):
    """{pack: [what's wrong]} from a server log. What mods bring themselves isn't in here."""
    found, owners, registry = {}, None, ""

    def add(pack, text):
        if text not in found.setdefault(pack, []):
            found[pack].append(text)
    for line in lines:
        if match := re.match(r"> Errors in registry (?:minecraft:)?(.+):$", line):
            registry = match[1].rpartition("/")[2].replace("_", " ")
        elif match := re.search(rf"Failed to parse (\S+) from pack {FILE}$", line):
            add(match[2], f"{registry} {match[1]} can't be read".strip())
        elif match := re.search(r"Couldn't load tag (\S+) as it is missing following references: (.*)", line):
            for missing, pack in re.findall(rf"([^\s,(]+) \(from {FILE}\)", match[2]):
                add(pack, f"{match[1]} needs {missing}, which isn't there")
        elif match := re.search(r"Failed to load function (\S+)", line):
            owners = functions(folder) if owners is None else owners
            for pack in owners.get(match[1], []):
                add(pack, f"function {match[1]} can't be read")
        elif match := re.search(rf"/ERROR\].*?: (.*{FILE}.*)", line):
            add(match[2], match[1][:200])
    return found


def known(server, folder):
    """What the real server already complained about when it last started, so that's nothing new."""
    logs = os.path.join(server, "logs")
    old = sorted(glob.glob(os.path.join(glob.escape(logs), "*.log.gz")), key=os.path.getmtime, reverse=True)
    for path in [os.path.join(logs, "latest.log"), *old[:60]]:
        try:
            with (gzip.open if path.endswith(".gz") else open)(path, "rt", errors="replace") as f:
                lines = f.read(20_000_000).splitlines()
        except (OSError, EOFError):
            continue
        if any("Starting minecraft server version" in line for line in lines):
            return complaints(lines, folder)
    return {}


def new_ones(now, before):
    """Leave out what was there already, also if the pack has a newer version now."""
    old = {(ident(pack) or pack, text) for pack, texts in before.items() for text in texts}
    left = {pack: [t for t in texts if (ident(pack) or pack, t) not in old] for pack, texts in now.items()}
    return {pack: texts for pack, texts in left.items() if texts}
