#!/usr/bin/env python3
"""The panel's helper for Steam: it looks up and downloads what's on Zomboid's Workshop, and new versions of the game. It runs as the
zomboid user, only the panel can reach its socket, and the world, the backups and the passwords are out of its reach.

Everything it makes goes in /opt/zomboid/steam. A mod is downloaded there first, so the page can say what's in it before the server
gets it. A new version of the game is put together next to the one that's running, so that one can stay on until it's ready.
zomboid.py puts both in their place, while the server is off.

It asks Steam without an account: its public list of what's on the Workshop, and steamcmd for the downloads.

Python standard library only, like the panel.
"""
import base64
import contextlib
import http.client
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

GAME, SERVER = "108600", "380870"  # Zomboid, and its dedicated server, as Steam numbers them
BASE = os.environ.get("PZ_BASE", "/opt/zomboid")
STEAM = os.path.join(BASE, "steam")
FRESH = os.path.join(STEAM, "workshop")  # mods that were downloaded, and aren't on the server yet
NEXT = os.path.join(STEAM, "next")  # a new version of the game
READY = os.path.join(STEAM, "next.json")  # is there once it's complete
PICTURES = os.path.join(STEAM, "pictures")
INSTALLED = os.path.join("steamapps", "workshop", "content", GAME)  # where Steam puts mods, in either
API = os.environ.get("STEAM_API", "https://api.steampowered.com")
COMMUNITY = os.environ.get("STEAM_COMMUNITY", "https://steamcommunity.com")
IMAGES = os.environ.get("STEAM_IMAGES", "https://images.steamusercontent.com/")
# Ubuntu's own, or the one install-zomboid.sh got from Valve
STEAMCMD = os.environ.get("STEAMCMD") or next((p for p in ("/usr/games/steamcmd", os.path.join(BASE, "steam", "cmd", "steamcmd.sh")) if os.path.exists(p)), "/usr/games/steamcmd")
HEADERS = {"User-Agent": "classypanel", "Accept-Language": "en"}
ITEM = re.compile(r"[1-9][0-9]{5,19}")
MAP = re.compile(r"[^;/\\\x00-\x1f\x7f=]{1,80}")
MOD = re.compile(r"[^;,/\\\x00-\x1f\x7f=]{1,120}")
MOST = 60  # items at a time
SPARE = int(os.environ.get("STEAM_SPARE", 3_000_000_000))  # what has to stay free on the disk
steam = threading.Lock()  # one steamcmd at a time


class Problem(Exception):
    def __init__(self, text, status=409):
        super().__init__(text)
        self.status = status


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


web = urllib.request.build_opener(NoRedirect)


def get(url, form=None, most=8_000_000):
    try:
        with web.open(urllib.request.Request(url, headers=HEADERS, data=form and urllib.parse.urlencode(form).encode()), timeout=20) as reply:
            return reply.read(most)
    except urllib.error.HTTPError as error:
        raise Problem("steam is busy. try again in a minute." if error.code == 429 else f"steam answered with an error ({error.code})", 502)
    except (OSError, http.client.HTTPException):
        raise Problem("can't reach steam right now", 502)


def ask(what, form):
    try:
        return json.loads(get(f"{API}/ISteamRemoteStorage/{what}/v1/", form))["response"]
    except (ValueError, KeyError, TypeError):
        raise Problem("steam's answer didn't make sense. try again in a minute.", 502)


# ---------- what's inside a mod ----------

def read_text(path, most=200_000):
    """A small file out of a mod. Whoever made it could have put a link in its place, so those aren't followed."""
    try:
        with open(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), "rb") as f:
            return f.read(most).decode("utf-8-sig", "replace")
    except OSError:
        return None


def listing(folder):
    try:
        with os.scandir(folder) as found:
            return sorted(one.name for one in found if one.is_dir(follow_symlinks=False))
    except OSError:
        return []


def number(version):
    """42.13.1 as something to compare. None if it isn't a version."""
    found = re.fullmatch(r"(\d{1,3})(?:\.(\d{1,3}))?(?:\.(\d{1,3}))?(?:\.\d+)*", str(version or "").strip())
    return tuple(int(part or 0) for part in found.groups()) if found else None


def read_mod(folder, game):
    """One mod out of an item, or None. Build 42 looks in its folders called 42 and up, for the highest that isn't newer than the
    game. What's in "common" counts for all of them. A mod without those was made for build 41, and the game skips it."""
    ours = number(game) or (999, 0, 0)
    fits = sorted((n, name) for name in listing(folder) for n in [number(name)] if n and (42, 0, 0) <= n <= ours)
    places = ([os.path.join(folder, fits[-1][1])] if fits else []) + [os.path.join(folder, "common")]
    text = next((t for t in (read_text(os.path.join(place, "mod.info")) for place in places) if t), None)
    old = text is None
    if old:
        text, places = read_text(os.path.join(folder, "mod.info")), [folder]
        if text is None:
            return None
    said = {}
    for line in text.splitlines():
        key, mark, value = line.partition("=")
        if mark:
            said.setdefault(key.strip(), value.strip())
    ident = said.get("id", "").replace("\\", "").strip()
    if not MOD.fullmatch(ident):
        return None

    def names(key):
        return [name for name in (one.strip() for one in said.get(key, "").replace("\\", "").split(",")) if MOD.fullmatch(name)][:60]
    maps = {}
    for place in places:
        for name in listing(os.path.join(place, "media", "maps")):
            inside = os.path.join(place, "media", "maps", name)
            about = read_text(os.path.join(inside, "map.info"))
            if about is None or name in maps or not MAP.fullmatch(name):
                continue
            title = re.search(r"^title=(.+)$", about, re.M)
            with contextlib.suppress(OSError):
                maps[name] = {"id": name, "name": (title[1].strip() if title else name)[:80],
                              "cells": sorted(n[:-10] for n in os.listdir(inside) if re.fullmatch(r"-?\d+_-?\d+\.lotheader", n))[:5000]}
    return {"id": ident, "name": (said.get("name") or ident)[:120], "old": old, "version": said.get("modversion", "")[:20], "java": "javaJarFile" in said, "least": said.get("versionMin", "")[:20],
            "most": said.get("versionMax", "")[:20], "needs": names("require"), "clashes": names("incompatible"), "maps": list(maps.values())}


def read_item(folder, game):
    """The mods in one Workshop item."""
    mods = os.path.join(folder, "mods")
    found = [read_mod(os.path.join(mods, name), game) for name in listing(mods)[:200]]
    return [mod for mod in found if mod]


# ---------- the Workshop ----------

def details(ids):
    """What the Workshop says about these, by their number. What isn't there, or isn't for Zomboid, is left out."""
    ids, found = [i for i in dict.fromkeys(map(str, ids)) if ITEM.fullmatch(i)], {}
    for at in range(0, len(ids), 100):
        part = ids[at:at + 100]
        reply = ask("GetPublishedFileDetails", {"itemcount": len(part), **{f"publishedfileids[{n}]": i for n, i in enumerate(part)}})
        for one in reply.get("publishedfiledetails") or []:
            if one.get("result") != 1 or str(one.get("consumer_app_id")) != GAME or str(one.get("publishedfileid")) not in part:
                continue
            tags = [str(tag.get("tag")) for tag in one.get("tags") or []]
            found[str(one["publishedfileid"])] = {
                "id": str(one["publishedfileid"]), "name": str(one.get("title") or "")[:150], "size": int(one.get("file_size") or 0),
                "updated": int(one.get("time_updated") or 0), "banned": bool(one.get("banned")), "map": "Map" in tags,
                # A mod can be for both. Without a tag nobody said.
                "old": "Build 41" in tags and "Build 42" not in tags, "mod": str(one.get("creator_app_id")) == GAME, "picture": str(one.get("preview_url") or "")[:500]}
    return found


def collections(ids):
    """A collection is a list of items. Here it's what's in it."""
    reply = ask("GetCollectionDetails", {"collectioncount": len(ids), **{f"publishedfileids[{n}]": i for n, i in enumerate(ids)}})
    inside = {str(one.get("publishedfileid")): [str(child.get("publishedfileid")) for child in one.get("children") or [] if child.get("filetype", 0) == 0]
              for one in reply.get("collectiondetails") or [] if one.get("result") == 1}
    return list(dict.fromkeys(i for ident in ids for i in inside.get(ident, [ident])))


def required(ident):
    """What else somebody needs for it, which only its page on the Workshop says. Nothing if that can't be read: once it's
    downloaded, the mod itself says which ones are missing."""
    with contextlib.suppress(Problem):
        page = get(f"{COMMUNITY}/sharedfiles/filedetails/?id={ident}").decode("utf-8", "replace")
        box = re.search(r'id="RequiredItems">(.*?)</div>\s*</div>\s*(?:<!--|</div>)', page, re.S)
        return re.findall(r'href="https://steamcommunity\.com/(?:workshop|sharedfiles)/filedetails/\?id=(\d+)"', box[1])[:MOST] if box else []
    return []


def look(text, have):
    """What somebody pasted: links, or the numbers in them. It says what they are, and what else those need."""
    wanted = list(dict.fromkeys(re.findall(r"[?&]id=(\d{6,20})", text) or re.findall(r"(?<!\d)\d{6,20}(?!\d)", text)))
    if not wanted:
        raise Problem("that isn't a workshop link. open the mod's page on steam, and copy its address.", 400)
    wanted = collections(wanted[:MOST])
    if len(wanted) > MOST:
        raise Problem(f"that's more than {MOST} mods. add them in smaller parts.", 400)
    found, todo, first = {}, wanted, True
    for _ in range(4):  # what they need can need something too
        new = details(i for i in todo if i not in found)
        found.update({i: {**one, "extra": not first} for i, one in new.items()})
        asks, first = [i for i in new if i not in have], False
        needs = {}
        threads = [threading.Thread(target=lambda i=i: needs.__setitem__(i, required(i))) for i in asks]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        for i in asks:
            found[i]["needs"] = needs.get(i, [])
        todo = [i for i in dict.fromkeys(n for i in asks for n in needs.get(i, [])) if i not in found and i not in have][:MOST]  # each is a question to Steam
        if not todo or len(found) > MOST:
            break
    items = [one for one in found.values() if one.pop("mod")]
    if not items:
        raise Problem("there's no zomboid mod behind that link. it may be private, or removed.", 404)
    remember(items)
    return {"found": items}


def info_file(ident):
    return os.path.join(STEAM, "items", ident + ".json")


def remember(items):
    """Keep what the Workshop said, so the page has it without asking again."""
    os.makedirs(os.path.join(STEAM, "items"), exist_ok=True)
    for one in items:
        write(info_file(one["id"]), {key: one[key] for key in ("id", "name", "size", "updated", "map", "old", "picture")})


def recall(ident):
    text = read_text(info_file(ident)) if ITEM.fullmatch(str(ident)) else None
    with contextlib.suppress(ValueError):
        return json.loads(text) if text else None


def write(path, data):
    if not isinstance(data, bytes):
        data = json.dumps(data).encode()
    with open(path + ".new", "wb") as f:
        f.write(data)
    os.replace(path + ".new", path)


def picture(ident):
    """An item's picture, small. Kept once it's here."""
    known = recall(ident)
    if not known or not known["picture"].startswith(IMAGES):
        raise Problem("no picture", 404)
    path = os.path.join(PICTURES, ident)
    data = None
    with contextlib.suppress(OSError):
        if os.stat(path).st_mtime >= known["updated"]:
            with open(path, "rb") as f:
                data = f.read()
    if data is None:
        data = get(known["picture"].split("?")[0] + "?imw=160&imh=160&ima=fit&impolicy=Letterbox&letterbox=false", most=2_000_000)
        os.makedirs(PICTURES, exist_ok=True)
        write(path, data)
    kind = next((kind for start, kind in ((b"\x89PNG", "image/png"), (b"\xff\xd8\xff", "image/jpeg"), (b"GIF8", "image/gif")) if data.startswith(start)), None)
    if not kind:
        raise Problem("no picture", 404)
    return {"kind": kind, "data": base64.b64encode(data).decode()}


# ---------- downloads ----------

def run_steam(folder, *steps, watch=lambda line: None):
    """steamcmd, without an account. Gives everything it said."""
    home = os.path.join(STEAM, "home")
    os.makedirs(home, exist_ok=True)
    os.makedirs(folder, exist_ok=True)
    command = [STEAMCMD, "+force_install_dir", folder, "+login", "anonymous", *steps, "+quit"]
    try:
        going = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace",
                                 cwd=home, env={"HOME": home, "PATH": "/usr/bin:/bin:/usr/games", "LANG": "C.UTF-8"})
    except OSError as error:
        raise Problem(f"steamcmd isn't there ({error.strerror}). it came with zomboid's install.", 500)
    said = []
    with going:
        for line in going.stdout:
            line = re.sub(r"\x1b\[[0-9;]*m", "", line).strip()
            if line:
                said.append(line)
                del said[:-4000]
                watch(line)
    print("steamcmd:", " ".join(steps)[:300], "->", said[-1][:200] if said else "nothing", file=sys.stderr, flush=True)
    return said


def size_of(folder):
    total = 0
    for at, _, names in os.walk(folder):
        for name in names:
            with contextlib.suppress(OSError):
                total += os.lstat(os.path.join(at, name)).st_size
    return total


def room(size):
    free = shutil.disk_usage(STEAM).free
    if free < size + SPARE:
        raise Problem(f"there isn't enough room on the disk: it needs {size / 1e9:.1f} gb, and {max(0, free - SPARE) / 1e9:.1f} gb is free for it.")


def fetch(ids, game, tell):
    """Download these items, and say what's in each."""
    ids = [i for i in dict.fromkeys(map(str, ids)) if ITEM.fullmatch(i)][:MOST]
    known = details(ids)
    gone = [i for i in ids if i not in known or known[i]["banned"]]
    if gone or not ids:
        raise Problem("steam doesn't have " + (", ".join((recall(i) or {}).get("name") or i for i in gone) or "that") + " any more.", 404)
    total = sum(one["size"] for one in known.values()) or 1
    room(2 * total)
    remember(known.values())
    done, items = 0, []
    for ident in ids:
        one, at = known[ident], os.path.join(FRESH, INSTALLED, ident)
        over = threading.Event()

        def count():
            while not over.wait(1):
                here = size_of(os.path.join(FRESH, "steamapps", "workshop", "downloads", GAME, ident)) or size_of(at)
                tell(min(99, (done + min(here, one["size"])) * 100 // total), one["name"])
        tell(done * 100 // total, one["name"])
        counting = threading.Thread(target=count, daemon=True)
        counting.start()
        try:
            for left in (2, 1, 0):  # Steam now and then says no at first
                said = run_steam(FRESH, "+workshop_download_item", GAME, ident)
                if any(f"Downloaded item {ident}" in line for line in said):
                    break
                if left:
                    time.sleep(float(os.environ.get("STEAM_PAUSE", 5)))
            else:
                raise Problem(f"steam didn't give {one['name']}. nothing was changed. try again in a minute.", 502)
        finally:
            over.set()
            counting.join()
        done += one["size"]
        items.append({"id": ident, "name": one["name"], "mods": read_item(at, game)})
    return {"items": items}


def newest():
    """The newest version of the server, as Steam numbers them."""
    said = "\n".join(run_steam(os.path.join(STEAM, "home"), "+app_info_update", "1", "+app_info_print", SERVER))
    found = re.search(r'"branches"\s*\{\s*"public"\s*\{(.*?)\}', said, re.S)
    build = found and re.search(r'"buildid"\s*"(\d+)"', found[1])
    if not build:
        raise Problem("steam didn't say which version is the newest. try again in a minute.", 502)
    when = re.search(r'"timeupdated"\s*"(\d+)"', found[1])
    return {"build": build[1], "time": int(when[1]) if when else 0}


def build_of(folder):
    found = re.search(r'"buildid"\s*"(\d+)"', read_text(os.path.join(folder, "steamapps", f"appmanifest_{SERVER}.acf")) or "")
    return found and found[1]


def get_game(tell):
    """Put the newest version of the server together, next to the one that's there."""
    now = os.path.join(BASE, "server")
    with contextlib.suppress(FileNotFoundError):
        os.unlink(READY)
    if build_of(NEXT) is None or not os.path.exists(os.path.join(NEXT, "start-server.sh")):  # one that stopped halfway goes on where it was
        shutil.rmtree(NEXT, ignore_errors=True)
        size = size_of(now)
        room(size)
        over = threading.Event()

        def count():
            while not over.wait(2):
                tell(min(25, size_of(NEXT) * 25 // max(1, size)), "copying the game")
        counting = threading.Thread(target=count, daemon=True)
        counting.start()
        try:
            shutil.copytree(now, NEXT, symlinks=True, ignore=lambda at, names: {"workshop"} if at == os.path.join(now, "steamapps") else set())
        except (OSError, shutil.Error) as error:
            print(f"copy: {error}", file=sys.stderr, flush=True)
            raise Problem("the game couldn't be copied, so nothing was changed. details are in: journalctl -u classypanel-workshop", 500)
        finally:
            over.set()
            counting.join()

    def watch(line):
        found = re.search(r"Update state \(0x\w+\) (\w+), progress: (\d+)", line)
        if found:  # it looks through all it has, then downloads, and then looks again
            part, low, high = {"downloading": ("downloading", 35, 90), "verifying": ("checking every file", 25, 35)}.get(found[1], ("putting it in place", 90, 99))
            tell(low + (high - low) * min(100, int(found[2])) // 100, part)
    for left in (2, 1, 0):
        said = run_steam(NEXT, "+app_update", SERVER, "validate", watch=watch)
        if any(f"Success! App '{SERVER}'" in line for line in said):
            break
        if left:
            time.sleep(float(os.environ.get("STEAM_PAUSE", 5)))
    else:
        raise Problem("steam didn't finish the download. nothing was changed. try again in a minute.", 502)
    ready = {"build": build_of(NEXT), "time": int(time.time())}
    if not ready["build"] or not os.path.exists(os.path.join(NEXT, "start-server.sh")):
        raise Problem("the download isn't complete, so nothing was changed. try again.", 502)
    write(READY, ready)
    return ready


def handle(request, tell):
    op, game = request.get("op"), str(request.get("game") or "")
    have = [str(i) for i in request.get("have") or []]
    if op == "look":
        return look(str(request.get("text") or "")[:8000], have)
    if op == "details":
        found = details(have)
        remember(found.values())
        return {"items": {i: {"updated": one["updated"], "banned": one["banned"]} for i, one in found.items()}}
    if op == "picture":
        return picture(str(request.get("id")))
    if op not in ("fetch", "newest", "game"):
        raise Problem("unknown action", 404)
    if not steam.acquire(timeout=100):
        raise Problem("steam is still busy with the last download. try again when it's done.")
    try:
        return newest() if op == "newest" else get_game(tell) if op == "game" else fetch(request.get("ids") or [], game, tell)
    finally:
        steam.release()


def serve_one(conn):
    """The answer is one line. Before it can come lines that say how far a download is."""
    with conn:
        conn.settimeout(60)
        sending = threading.Lock()

        def send(data):
            with contextlib.suppress(OSError), sending:
                conn.sendall(json.dumps(data).encode() + b"\n")
        try:
            request = json.loads(conn.makefile("rb").readline(200_000))
            reply = handle(request, lambda percent, about: send({"percent": int(percent), "about": about}))
        except Problem as problem:
            reply = {"error": str(problem), "status": problem.status}
        except Exception as error:
            print(f"error: {error!r}", file=sys.stderr, flush=True)
            reply = {"error": "something went wrong with steam. details are in: journalctl -u classypanel-workshop", "status": 500}
        send(reply)


def main():
    if os.environ.get("LISTEN_FDS"):
        listener = socket.socket(fileno=3)
    else:
        listener = socket.socket(socket.AF_UNIX)
        listener.bind(os.environ["WORKSHOP_SOCKET"])
        listener.listen()
    os.umask(0o027)
    print("ready", flush=True)
    while True:
        conn, _ = listener.accept()
        threading.Thread(target=serve_one, args=(conn,), daemon=True).start()


if __name__ == "__main__":
    main()
