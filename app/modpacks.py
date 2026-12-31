"""Modpacks from Modrinth: what's in one, and changing between a pack and the server's own mods.

A pack is made for one Minecraft version and brings its own mods and their settings, so it comes with a world of its own. What isn't
played waits in server/.classypanel-sets, so every backup has it too:

  worlds.json          which pack a world belongs to: {"world": {"id", "name", "page", "version"}}. Worlds that aren't in it are the owner's own
  moving.json          only while it changes from one set to another: what goes where
  ID/ or own/          the folders of a set that isn't played, such as mods and config, and in choice.json its Minecraft version and world

files.py calls this, as the server's own user. trial.py does the same in a copy first.
"""
import json
import os
import re
import shutil
import zipfile

SETS = ".classypanel-sets"
OWN = "own"
FOLDERS = ("mods", "config", "defaultconfigs", "kubejs", "scripts")  # these belong to a set. A pack can bring more of its own
SETTINGS = ("config", "defaultconfigs", "kubejs", "scripts")  # what a pack may bring for a world that's here already
# Never from a pack: what the panel, the game itself or the owner looks after, and what's only for someone's own game.
KEEP_OUT = {"libraries", "versions", "logs", "crash-reports", "cache", "plugins", "panel-files", "resourcepacks", "shaderpacks", "screenshots", "saves", "world"}
MAX_FILES, MAX_INDEX, MAX_ALL, MAX_SETTINGS = 3000, 20_000_000, 4_000_000_000, 300_000_000
IDENT = re.compile(r"[A-Za-z0-9_-]{1,64}")


class Refused(ValueError):
    """Shown to the user."""


def plain_path(path):
    """A path that stays inside the folder it's put in."""
    parts = path.split("/") if isinstance(path, str) and len(path) < 300 else []
    return bool(parts) and all(p and p not in (".", "..") and "\\" not in p and ":" not in p and p.isprintable() for p in parts)


def good_path(path):
    """Only files inside folders, with plain names. A pack can't touch the server's own files that way."""
    parts = path.split("/") if plain_path(path) else []
    return len(parts) > 1 and all(p[0] != "." for p in parts) and \
        parts[0].lower() not in KEEP_OUT and not re.search(r"(?i)\.(exe|dll|so|sh|bat|cmd|ps1)$", path)


def read(source):
    """What a .mrpack says about itself. https://support.modrinth.com/en/articles/8802351-modrinth-modpack-format-mrpack"""
    try:
        with zipfile.ZipFile(source) as z:
            if z.getinfo("modrinth.index.json").file_size > MAX_INDEX or len(z.infolist()) > 20_000 or sum(i.file_size for i in z.infolist()) > MAX_ALL:
                raise Refused("that modpack is too big for the panel.")
            index = json.loads(z.read("modrinth.index.json"))
        needs, files = index["dependencies"], []
        if index.get("formatVersion") != 1 or index.get("game") != "minecraft":
            raise ValueError
        for file in index["files"]:
            if (file.get("env") or {}).get("server") == "unsupported":
                continue  # only for the players' own game
            if plain_path(file["path"]) and not good_path(file["path"]):
                continue  # looks and shaders, which packs often list for servers too
            if not good_path(file["path"]) or not re.fullmatch(r"[0-9a-f]{128}", file["hashes"]["sha512"]) or not isinstance(file["fileSize"], int):
                raise ValueError
            files.append({"path": file["path"], "url": str(file["downloads"][0]), "size": file["fileSize"], "sha512": file["hashes"]["sha512"]})
        game = str(needs["minecraft"])
    except Refused:
        raise
    except Exception:  # damaged data raises all kinds
        raise Refused("that modpack is damaged, or isn't one from modrinth.")
    mode = next((mode for name, mode in (("fabric-loader", "modded"), ("neoforge", "neoforge"), ("forge", "forge")) if name in needs), None)
    if not mode:
        raise Refused("that modpack is made for " + ("quilt" if "quilt-loader" in needs else "something else") + ", and the panel runs fabric, neoforge and forge.")
    if len(files) > MAX_FILES or sum(f["size"] for f in files) > MAX_ALL:
        raise Refused("that modpack is too big for the panel.")
    return {"name": str(index.get("name") or "modpack")[:80], "version": str(index.get("versionId") or "")[:40], "game": game, "mode": mode,
            "loader": str(needs["fabric-loader" if mode == "modded" else mode]), "files": files}


def unpack(source, folder, only=None):
    """The settings and other files inside the pack itself. Those for servers go over the general ones. "only" are the folders to take, if it's
    not all of them. Returns how many it left out."""
    left = 0
    with zipfile.ZipFile(source) as z:
        if only and sum(i.file_size for i in z.infolist() if i.filename.partition("/")[2].partition("/")[0] in only) > MAX_SETTINGS:
            raise Refused("the settings of that modpack are too big for the panel.")
        for start in ("overrides/", "server-overrides/"):
            for item in z.infolist():
                if not item.filename.startswith(start) or item.is_dir():
                    continue
                path = item.filename.removeprefix(start)
                if not good_path(path) or only and path.split("/")[0] not in only:
                    left += 1
                    continue
                target = os.path.join(folder, path)
                os.makedirs(os.path.dirname(target), mode=0o750, exist_ok=True)
                with z.open(item) as data, open(target, "wb") as out:
                    shutil.copyfileobj(data, out)
                os.chmod(target, 0o640)
    return left


def load(server, *path, default=None):
    try:
        with open(os.path.join(server, SETS, *path)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def save(server, value, *path):
    target = os.path.join(server, SETS, *path)
    os.makedirs(os.path.dirname(target), mode=0o750, exist_ok=True)
    with open(target + ".new", "w") as f:
        json.dump(value, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(target + ".new", target)


def packs_of(server):
    """Which pack each world belongs to."""
    found = load(server, "worlds.json", default={})
    return found if isinstance(found, dict) else {}


def ident(choice):
    """The set that this choice of version is for."""
    return ((choice or {}).get("pack") or {}).get("id") or OWN


def waiting(server, which):
    """The version and world of a set that isn't played now, or None."""
    return load(server, which, "choice.json") if IDENT.fullmatch(which) else None


def belongs(choice):
    """The folders of this set."""
    return list(dict.fromkeys([*FOLDERS, *(((choice or {}).get("pack") or {}).get("folders") or [])]))


def folders_in(path):
    return sorted(n for n in (os.listdir(path) if os.path.isdir(path) else []) if n != "choice.json")


def change(server, now, new, world, fresh=None, copy=False, made=None):
    """From one set to another, while the game is off. "fresh" is the folder with a new pack's files; in a test they're copied, because
    the real start needs them. moving.json says what goes where before anything moves, so recover() can always put it back. Once the
    new version is chosen, finish() ends it."""
    sets, away, back = os.path.join(server, SETS), ident(now), fresh or os.path.join(server, SETS, ident(new))
    if ident(new) == away or not os.path.isdir(back):
        raise Refused("what belongs to that world isn't here any more")
    if folders_in(os.path.join(sets, away)):
        raise Refused("something is in the way in " + SETS + "/" + away)
    out = [n for n in belongs(now) if os.path.isdir(os.path.join(server, n)) and not os.path.islink(os.path.join(server, n))]
    coming = folders_in(back)
    if clash := next((n for n in coming if n not in out and os.path.lexists(os.path.join(server, n))), None):
        raise Refused(f"there's a folder called {clash} in the way")
    save(server, {"choice": now, "world": world}, away, "choice.json")
    save(server, {"world": world, "away": away, "new": ident(new), "back": back, "out": out, "in": coming, "copy": bool(copy and fresh), "made": made}, "moving.json")
    for name in out:
        os.rename(os.path.join(server, name), os.path.join(sets, away, name))
    for name in coming:
        if copy and fresh:
            shutil.copytree(os.path.join(back, name), os.path.join(server, name))
        else:
            os.rename(os.path.join(back, name), os.path.join(server, name))


def tidy(folder):
    """A set's folder that has nothing in it any more. Never one that does."""
    if os.path.isdir(folder) and not folders_in(folder):
        shutil.rmtree(folder)


def finish(server):
    moving = load(server, "moving.json")
    if moving:
        os.remove(os.path.join(server, SETS, "moving.json"))
        tidy(os.path.join(server, SETS, moving["new"]))


def recover(server, now):
    """Undo a change that didn't get to its end, because something failed or the power went out. Returns the world from before, or None."""
    moving = load(server, "moving.json")
    if not moving:
        return None
    if ident(now) == moving["new"]:  # it did get there
        finish(server)
        return None
    away, back = os.path.join(server, SETS, moving["away"]), moving["back"]
    left = [n for n in moving["out"] if os.path.isdir(os.path.join(away, n))]
    for name in moving["in"]:
        here = os.path.join(server, name)
        if name in moving["out"] and name not in left or not os.path.isdir(here):
            continue  # that one is still the old one, or never came
        if moving["copy"]:
            shutil.rmtree(here)
        else:
            os.makedirs(back, mode=0o750, exist_ok=True)
            os.rename(here, os.path.join(back, name))
    for name in left:
        os.rename(os.path.join(away, name), os.path.join(server, name))
    if moving["made"]:
        shutil.rmtree(os.path.join(server, moving["made"]), ignore_errors=True)  # only just made, and never played
        save(server, {world: pack for world, pack in packs_of(server).items() if world != moving["made"]}, "worlds.json")
    os.remove(os.path.join(server, SETS, "moving.json"))
    tidy(away)
    return moving["world"]
