#!/usr/bin/env python3
"""The part of the panel that goes online for Minecraft. It asks Modrinth about mods and plugins, and Mojang, Fabric and Paper
about Minecraft versions, and downloads them. It can't see the server's files: the panel hands it fingerprints, and hands what it downloads
to files.py, which checks the fingerprint again before queueing anything.
"""
import base64
import hashlib
import http.client
import ipaddress
import json
import math
import os
import re
import socket
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote, unquote, urlencode

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import push  # noqa: E402
import release  # noqa: E402
import start as starting  # noqa: E402

API = os.environ.get("MODRINTH_API", "https://api.modrinth.com/v2")
CDN = os.environ.get("MODRINTH_CDN", "https://cdn.modrinth.com")
MOJANG = os.environ.get("MOJANG_META", "https://piston-meta.mojang.com")
MOJANG_FILES = os.environ.get("MOJANG_FILES", "https://piston-data.mojang.com")
MOJANG_OLD = "https://launcher.mojang.com"  # where it still says some of the oldest are
PROFILES = os.environ.get("MOJANG_PROFILES", "https://sessionserver.mojang.com")
TEXTURES = os.environ.get("MOJANG_TEXTURES", "https://textures.minecraft.net")
FABRIC = os.environ.get("FABRIC_META", "https://meta.fabricmc.net")
PAPER = os.environ.get("PAPER_API", "https://fill.papermc.io")
MY_ADDRESS = os.environ.get("MY_ADDRESS", "https://api.ipify.org")
KNOCK = os.environ.get("KNOCK_API", "https://api.mcstatus.io/v2")
PAPER_FILES = os.environ.get("PAPER_FILES", "https://fill-data.papermc.io")
FORGE = os.environ.get("FORGE_MAVEN", "https://maven.minecraftforge.net/net/minecraftforge/forge")  # only for fingerprints, see forge()
NEOFORGE = os.environ.get("NEOFORGE_MAVEN", "https://maven.neoforged.net/releases/net/neoforged/neoforge")
# Paper and Modrinth both ask for a name that says what's asking, and where to find out more.
HEADERS = {"User-Agent": "classypanel (+https://github.com/classy117/classypanel)", "Content-Type": "application/json"}
LOADERS = {"mods": ["fabric"], "datapacks": ["datapack"], "plugins": ["paper", "spigot", "bukkit"]}


def loaders_for(kind, loader):
    """Whose mods this server runs. Datapacks and plugins don't have that choice."""
    if loader not in ("fabric", "neoforge", "forge"):
        raise Problem("bad request")
    return [loader] if kind == "mods" else LOADERS[kind]


PAGES = {"mods": "mod", "datapacks": "datapack", "plugins": "plugin", "modpacks": "modpack"}
# Mods often ask for a library by another name than its page on Modrinth has.
PAGE_OF = {"cloth": "cloth-config", "cloth-config2": "cloth-config", "geckolib3": "geckolib", "geckolib4": "geckolib", "architectury": "architectury-api", "owo": "owo-lib",
           "puzzleslib": "puzzles-lib", "forgeconfigapiport": "forge-config-api-port", "yet_another_config_lib_v3": "yacl", "yet-another-config-lib": "yacl", "bookshelf": "bookshelf-lib",
           "fabric-permissions-api-v0": "fabric-permissions-api"}
FABRIC_API = re.compile(r"fabric(-api(-base)?|-[a-z-]+-v\d+)?")  # Fabric API itself, or one of the parts it's made of
PAPER_JAR = re.compile(r"paper-([0-9][0-9A-Za-z.-]*?)-([0-9]{1,6})\.jar")
# Full releases only, unless the installed file is already a test version.
ALLOWED = {"release": {"release"}, "beta": {"release", "beta"}, "alpha": {"release", "beta", "alpha"}}
MAX_SIZE = 1_000_000_000
MOST_FILES = 1000  # mods, plugins and datapacks at once. Big modpacks have 400
JAVAS = (8, 11, 17, 21, 25)  # the ones that are kept up to date
VERSION = re.compile(r"[0-9][0-9A-Za-z.+-]{0,39}")
PROJECT = re.compile(r"[A-Za-z0-9_-]{2,64}")
HASH = re.compile(r"[0-9a-f]{128}")
ENDS = {"mods": ".jar", "datapacks": ".zip", "plugins": ".jar", "modpacks": ".mrpack"}
LINK = re.compile(r"(?:https?://)?(?:www\.)?modrinth\.com/(mod|plugin|datapack|modpack|resourcepack|shader|project)/([A-Za-z0-9_-]{2,64})(?:[/?#]\S*)?")
SHOWN = 10  # found at a time
MOST_NEEDED = 20  # other mods that come along with one
PICTURES = ((b"\x89PNG\r\n\x1a\n", "image/png"), (b"\xff\xd8\xff", "image/jpeg"), (b"GIF8", "image/gif"))
pictures = {}  # where each project's picture is, so the page only has to name the project
projects = {}  # which project a file is from. None if modrinth doesn't know it


class Problem(Exception):
    def __init__(self, text, code=None):
        super().__init__(text)
        self.code = code


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


web = urllib.request.build_opener(NoRedirect)


def api(path, body=None):
    return fetch(f"{API}/{path}", "modrinth", body)


def fetch(url, who, body=None):
    request = urllib.request.Request(url, headers=HEADERS, data=None if body is None else json.dumps(body).encode())
    try:
        with web.open(request, timeout=20) as reply:
            return json.loads(reply.read(20_000_000) or b"null")
    except urllib.error.HTTPError as error:
        raise Problem(f"{who} is busy. try again in a minute." if error.code == 429
                      else f"{who} answered with an error ({error.code})", error.code)
    except (OSError, ValueError, http.client.HTTPException):  # the last one when the answer is cut off
        raise Problem(f"can't reach {who} right now")


def main_file(version):
    files = version.get("files") or []
    return next((f for f in files if f.get("primary")), files[0] if files else None)


def newest(current, versions):
    allowed = ALLOWED.get(current.get("version_type"), {"release"})
    good = [v for v in versions if v.get("version_type") in allowed and main_file(v)
            and v.get("status", "listed") == "listed"]
    return max(good, key=lambda v: v["date_published"], default=None)


def offer(version, kind):
    """What the panel needs to show and download one version of a mod."""
    file = main_file(version)
    page = PAGES[kind]
    return {"version": str(version["version_number"])[:80], "type": version["version_type"],
            "file": re.sub(r"[^A-Za-z0-9 ._+()\[\]-]", "-", file["filename"])[:120],
            "url": file["url"], "size": file["size"], "sha512": file["hashes"]["sha512"],
            "page": f"https://modrinth.com/{page}/{quote(version['project_id'], safe='')}/version/{quote(version['id'], safe='')}"}


def find(project, game, loader="fabric"):
    """The newest release of a missing mod. Most projects are named after the mod's id."""
    if not re.fullmatch(r"[A-Za-z0-9_.-]{2,64}", str(project)) or not VERSION.fullmatch(str(game)):
        raise Problem("bad request")
    project = PAGE_OF.get(project) or ("fabric-api" if loader == "fabric" and FABRIC_API.fullmatch(project) else project)
    query = urlencode({"loaders": json.dumps(loaders_for("mods", loader)), "game_versions": json.dumps([game])})
    try:
        versions = api(f"project/{project}/version?{query}")
    except Problem as problem:
        if problem.code != 404:
            raise
        versions = []
    best = newest({}, versions)
    if not best:
        raise Problem(f"i couldn't find {project} for minecraft {game} on modrinth. add it by hand, or disable the mod that needs it.")
    return offer(best, "mods")


# ---------- finding something new ----------

def remember(known, key, value):
    if len(known) > 5000:
        known.clear()
    known[key] = value


def which(hashes):
    """The projects that these files are from."""
    hashes = [h for h in hashes if isinstance(h, str) and HASH.fullmatch(h)][:MOST_FILES]
    unknown = [h for h in hashes if h not in projects]
    if unknown:
        found = api("version_files", {"hashes": unknown, "algorithm": "sha512"})
        for mark in unknown:
            remember(projects, mark, (found.get(mark) or {}).get("project_id"))
    return {projects.get(h) for h in hashes} - {None}


def pages(files):
    """Where to read about each file: its page on Modrinth, by its fingerprint. None if Modrinth doesn't know the file."""
    kinds = {f["hash"]: f["kind"] for f in files if f["kind"] in LOADERS}
    which(list(kinds))
    return {mark: f"https://modrinth.com/{PAGES[kind]}/{quote(projects[mark], safe='')}" if projects.get(mark) else None for mark, kind in kinds.items()}


def friends(client, server):
    """What a mod means for the people who play: do they have to install it too?"""
    if client == "required":
        return "own" if server == "optional" else "all"
    return {"unsupported": "none", "optional": "free"}.get(client)


def shown(project, kind, have):
    """One project, the way the page shows it."""
    ident = project.get("project_id") or project["id"]
    remember(pictures, ident, project.get("icon_url"))
    downloads = project.get("downloads")
    return {"id": ident, "name": str(project["title"]).strip()[:80], "about": str(project.get("description") or "")[:300], "by": str(project.get("author") or "")[:60],
            "downloads": downloads if isinstance(downloads, int) else 0, "picture": bool(project.get("icon_url")), "have": ident in have,
            "friends": friends(project.get("client_side"), project.get("server_side")) if kind == "mods" else None,
            "page": f"https://modrinth.com/{PAGES[kind]}/{quote(str(project.get('slug') or ident), safe='')}"}


def search(kind, game, text="", start=0, easy=False, hashes=(), loader="fabric"):
    """What's on Modrinth for this server, the most used first. "easy" leaves out what players have to install too."""
    packs = kind == "modpacks"  # they bring their own version, so they don't have to fit this one
    if kind not in LOADERS and not packs or not VERSION.fullmatch(str(game)) or not isinstance(text, str) or len(text) > 200 or not isinstance(start, int) or not 0 <= start <= 1000:
        raise Problem("bad request")
    text, have = text.strip(), which(hashes)
    if link := LINK.fullmatch(text):
        if packs and link[1] not in ("modpack", "project"):
            raise Problem("that isn't a modpack. add it with \"add mods\".")
        if link[1] in ("resourcepack", "shader") or link[1] == "modpack" and not packs:
            raise Problem({"modpack": "that's a whole modpack. press \"add modpacks\" to add those.", "resourcepack": "that's a resource pack. those go in your own game, not on the server.",
                           "shader": "that's a shader. those go in your own game, not on the server."}[link[1]])
        try:
            project = api(f"project/{link[2]}")
        except Problem as problem:
            raise Problem("modrinth doesn't have that one. check the link.") if problem.code == 404 else problem
        return {"items": [shown(project, kind, have)], "more": False}
    facets = [[f"project_type:{PAGES[kind]}"], *([] if packs else [[f"versions:{game}"]])]
    if packs:
        facets += [["categories:fabric", "categories:neoforge", "categories:forge"], ["server_side!=unsupported"]]
    elif kind != "datapacks":
        facets.append([f"categories:{one}" for one in loaders_for(kind, loader)])
    if kind == "mods":
        facets.append(["server_side!=unsupported"])
        if easy:
            facets.append(["client_side!=required"])
        elif not text:  # what's only for someone's own game doesn't belong among the suggestions
            facets.append(["server_side:required", "client_side!=required"])
    if not text:
        facets.append(["categories!=library"])  # those come along with what needs them
    found = api("search?" + urlencode({"query": text, "facets": json.dumps(facets), "index": "relevance" if text else "downloads", "offset": start, "limit": SHOWN}))
    return {"items": [shown(hit, kind, have) for hit in found["hits"]], "more": found["total_hits"] > start + SHOWN}


def take(kind, project, game, hashes=(), loader="fabric"):
    """The newest release of a mod for this server, and of everything it needs that isn't here yet. What it needs comes first."""
    if kind not in LOADERS or not PROJECT.fullmatch(str(project)) or not VERSION.fullmatch(str(game)):
        raise Problem("bad request")
    have, chosen, waiting = which(hashes), {}, [(project, None, None)]
    query = urlencode({"loaders": json.dumps(loaders_for(kind, loader)), "game_versions": json.dumps([game])})

    def names(idents):
        return {p["id"]: str(p["title"])[:80] for p in api("projects?" + urlencode({"ids": json.dumps(sorted(idents))}))}

    def pinned(exact):
        """The very file that a mod says it needs. That one counts, also when it's only marked for a version next to this one."""
        found = api(f"version/{quote(str(exact), safe='')}") if exact else {}
        return [found] if set(loaders_for(kind, loader)) & set(found.get("loaders") or []) else []
    while waiting:
        ident, wanted_by, exact = waiting.pop(0)
        if ident in chosen or wanted_by and ident in have:
            continue
        if len(chosen) > MOST_NEEDED:
            raise Problem("that one needs too many other mods to add in one go. add what it needs first.")
        found = api(f"project/{quote(str(ident), safe='')}/version?{query}")
        listed = [v for v in found if str((main_file(v) or {}).get("filename")).lower().endswith(ENDS[kind])]
        best = newest({}, listed) or newest({"version_type": "alpha"}, listed)  # some only ever make test versions
        if not best and wanted_by:
            if api(f"project/{quote(str(ident), safe='')}").get("project_type") in ("resourcepack", "shader"):
                continue  # that's for the players' own game
            best = newest({"version_type": "alpha"}, [v for v in pinned(exact) if str((main_file(v) or {}).get("filename")).lower().endswith(ENDS[kind])])
        if not best:
            name = names([ident]).get(ident, "that one")
            raise Problem(f"{names([wanted_by]).get(wanted_by, 'it')} needs {name}, and there's none for minecraft {game}." if wanted_by else
                          f"there's no {name} for minecraft {game}.")
        chosen[ident] = best
        waiting += [(d["project_id"], ident, d.get("version_id")) for d in best.get("dependencies", []) if d.get("project_id") and d.get("dependency_type") == "required"]
    all_of_them = have | set(chosen)
    clash = next(((ident, d["project_id"]) for ident, v in chosen.items() for d in v.get("dependencies", [])
                  if d.get("dependency_type") == "incompatible" and d.get("project_id") in all_of_them - {ident}), None)
    known = names(set(chosen) | set(clash or ()))
    if clash:
        raise Problem(f"{known.get(clash[0], 'that one')} doesn't work together with {known.get(clash[1], 'something')}" + (", which you have. turn that off first." if clash[1] in have else "."))
    return {"files": [{**offer(v, kind), "name": known.get(ident, ident)} for ident, v in reversed(chosen.items())]}


def modpack(project, number=None, game=None, loader=None):
    """The newest release of a modpack that a server of this panel can run, or the one with this version number. With a game and a loader,
    the newest one for those goes first: "fits" says if there is one, and "newest" is what a new world gets."""
    if not PROJECT.fullmatch(str(project)):
        raise Problem("bad request")
    about = api(f"project/{quote(str(project), safe='')}")
    if about.get("project_type") != "modpack":
        raise Problem("that isn't a modpack")
    listed = [v for v in api(f"project/{quote(str(project), safe='')}/version") if {"fabric", "neoforge", "forge"} & set(v.get("loaders") or []) and
              str((main_file(v) or {}).get("filename")).lower().endswith(".mrpack")]
    if number:
        best = next((v for v in listed if str(v["version_number"]) == str(number)), None)
        if not best:
            raise Problem("modrinth doesn't have that version of the modpack any more, so the panel can't look inside it.")
    else:
        best = newest({}, listed) or newest({"version_type": "alpha"}, listed)
    if not best:
        raise Problem("that modpack is only out for quilt, and the panel runs fabric, neoforge and forge.")

    def runs(version, whose=None):
        return {"version": str(version["version_number"])[:80], "game": (version.get("game_versions") or [""])[-1], "loader": whose or next(one for one in ("fabric", "neoforge", "forge") if one in version["loaders"])}
    top, fitting = runs(best), [v for v in ([best] if number else listed) if game in (v.get("game_versions") or []) and loader in v["loaders"]]
    fits = newest({}, fitting) or newest({"version_type": "alpha"}, fitting)
    best = fits or best
    return {**offer(best, "modpacks"), "fits": bool(fits), "newest": top, "exact": best["id"], "id": str(about["id"]), "name": str(about["title"]).strip()[:80], "page": f"https://modrinth.com/modpack/{quote(str(about.get('slug') or about['id']), safe='')}",
            **{k: v for k, v in (runs(best, loader) if fits else runs(best)).items() if k != "version"}, **({"game": game} if fits else {})}


def several(what, idents):
    """Many projects or versions at once, a part at a time, because their names go in the address."""
    idents = sorted(set(idents))
    return [one for i in range(0, len(idents), 300) for one in api(f"{what}?" + urlencode({"ids": json.dumps(idents[i:i + 300])}))]


def plain_number(version):
    """A mod's own version number, the way the mod itself says it. On Modrinth many have the game and the loader in it too:
    "mc1.21.1-0.15.4-fabric" is 0.15.4."""
    text, games = str(version.get("version_number") or "").strip()[:80], {str(game) for game in version.get("game_versions") or []}
    games |= {".".join(game.split(".")[:2]) for game in games}
    names = "|".join([*(re.escape(game) + r"(?:\.x)?" for game in sorted(games, key=len, reverse=True)), "fabric", "neoforge", "neo", "forge", "quilt", "mc", "minecraft"])
    left = re.sub(rf"(?i)(?<![0-9a-z.])(?:(?:mc|minecraft)[ ._-]?)?(?:{names})(?![0-9a-z.])", " ", text)
    left = re.sub(r"(?i)^v(?=\d)", "", re.sub(r"[ +_-]*[ +][ +_-]*", " ", left).strip(" +_-")).replace(" ", "-")
    return (left if re.search(r"\d", left) else text)[:40]


def from_file(file, game):
    """The name and the version of a mod that a pack only names by its file: "smoothchunk-1.20.1-4.1.jar"."""
    stem = file.removesuffix(".jar")
    parts = re.fullmatch(r"(.*?[A-Za-z].*?)[ _+-]+((?:v|mc)?\d.*)", stem)
    if not parts:
        return stem[:80], ""
    return re.sub(r"(?i)([ _+-]+(neoforge|forge|fabric|mc|all))+$", "", parts[1])[:80] or stem[:80], plain_number({"version_number": parts[2], "game_versions": [game]})


# In nearly every Fabric mod, and mods often don't say on Modrinth that they need it.
FABRIC_API_ID = "P7dR8mSH"


def spare(files, about, others):
    """The libraries of a modpack that nothing seems to use: they do nothing by themselves, and only have a point next to a mod that needs them.
    Not if players have to have it, and not if anything that comes along or is here even names it."""
    libraries = {ident for ident in files if ident != FABRIC_API_ID and about[ident].get("categories") == ["library"] and friends(about[ident].get("client_side"), about[ident].get("server_side")) != "all"}
    look_at = [v for ident, v in files.items() if ident not in libraries] + list(others)
    while look_at:
        named = {d.get("project_id") for d in look_at.pop().get("dependencies") or [] if d.get("dependency_type") in ("required", "optional")} & libraries
        libraries -= named
        look_at += [files[ident] for ident in named]
    return libraries


def inside(project, number=None, hashes=(), game=None, loader=None, after=(), brief=False):
    """Which mods a modpack brings, and how the ones this server has go with it: "in" the pack too, a "clash" that a mod's maker names,
    it "fits", there's "none" for the pack's version, or "unknown".

    With the game and the loader of the server, "go" says what each mod would do in the world that's here: "add", "update" an older one, "on" for one
    that's turned off, or nothing. "files" has the downloads for that, and "here" the fingerprints of the ones that are here already. "after" are the mods that are on after the restart. "spare" are the libraries that nothing seems to use: they're in "files" too, because only the mods
    themselves say it for sure. "brief" skips what's only for the page."""
    pack = modpack(project, number, game, loader)
    parts = [d for d in api(f"version/{quote(pack['exact'], safe='')}").get("dependencies") or [] if d.get("dependency_type") == "embedded"][:2000]
    about = {p["id"]: p for p in several("projects", [d["project_id"] for d in parts if d.get("project_id")])}
    files = {v["project_id"]: v for v in several("versions", [d["version_id"] for d in parts if d.get("version_id")])}
    hashes = [h for h in hashes if isinstance(h, str) and HASH.fullmatch(h)][:MOST_FILES]
    after = [h for h in after if isinstance(h, str) and HASH.fullmatch(h)][:MOST_FILES]
    known = api("version_files", {"hashes": sorted({*hashes, *after}), "algorithm": "sha512"}) if hashes or after else {}
    mine = {known[h]["project_id"]: known[h] for h in after if h in known} | {known[h]["project_id"]: known[h] for h in hashes if h in known}
    more = {p["id"]: p for p in several("projects", mine)} if mine else {}
    name = lambda ident: str((about.get(ident) or more.get(ident) or {}).get("title") or "a mod").strip()[:80]  # noqa: E731

    def against(version, others):
        """Which of the others this one says it doesn't work with."""
        return {d["project_id"] for d in version.get("dependencies") or [] if d.get("dependency_type") == "incompatible" and d.get("project_id") in others and
                d.get("version_id") in (None, others[d["project_id"]].get("id"))}
    clashes = {(ident, other) for ident, version in mine.items() for other in against(version, files)} | \
        {(other, ident) for ident, version in files.items() for other in against(version, mine)}
    clashes = {(ours, theirs) for ours, theirs in clashes if ours not in files}

    def state(ident):
        if ident in about:
            return "in"
        if any(ours == ident for ours, _ in clashes):
            return "clash"
        project = more.get(ident) or {}
        if pack["game"] not in (project.get("game_versions") or []) or pack["loader"] not in (project.get("loaders") or []):
            return "none"
        query = urlencode({"loaders": json.dumps([pack["loader"]]), "game_versions": json.dumps([pack["game"]])})
        return "fits" if api(f"project/{quote(ident, safe='')}/version?{query}") else "none"
    with ThreadPoolExecutor(6) as pool:
        states = {} if brief else dict(zip(mine, pool.map(state, mine)))

    def belongs(ident):
        """A server's part of the pack. What clashes with a mod that's here isn't, and neither is what only runs in the players' own game."""
        return ident in files and (about.get(ident) or {}).get("project_type") == "mod" and about[ident].get("server_side") != "unsupported" and not any(theirs == ident for _, theirs in clashes)

    unused = spare({ident: v for ident, v in files.items() if belongs(ident)}, about, [known[h] for h in after if h in known])

    def goes(ident):
        """What this mod of the pack would do in the world that's here. One that's newer there stays."""
        if not pack["fits"] or not belongs(ident):
            return ""
        on = [known[h] for h in after if h in known and known[h]["project_id"] == ident]
        if ident in unused and not on:
            return ""
        if ident not in mine:
            return "add"
        return "on" if not on else "update" if all(str(one.get("date_published") or "~") < str(files[ident].get("date_published") or "") for one in on) else ""

    def made_for(ident, file):
        """The Minecraft that this file of a mod is for: the pack's own if it's among them, or else the newest it names. "" if nothing says so."""
        if ident in files:
            games = [str(game) for game in files[ident].get("game_versions") or []]
            return pack["game"] if pack["game"] in games else next((game for game in reversed(games) if re.fullmatch(r"[\d.]+", game)), "")
        return pack["game"] if re.search(rf"(?<![\d.]){re.escape(pack['game'])}(?!\.?\d)", file) else ""
    mods, other = [], 0
    for part in parts:
        ident, project = part.get("project_id"), about.get(part.get("project_id"))
        file = str(part.get("file_name") or "")
        if project and project.get("project_type") == "mod":
            side = "player" if project.get("server_side") == "unsupported" else "server" if project.get("client_side") == "unsupported" else "both"
            mods.append({"name": name(ident), "version": plain_number(files[ident]) if ident in files else from_file(file, pack["game"])[1], "game": made_for(ident, file), "side": side, "page": f"https://modrinth.com/mod/{quote(str(project.get('slug') or ident), safe='')}", "have": ident in mine, "go": goes(ident), "spare": ident in unused, "friends": friends(project.get("client_side"), project.get("server_side")),
                         "clash": sorted(name(ours) for ours, theirs in clashes if theirs == ident)})
        elif not project and file.endswith(".jar"):  # from somewhere else than Modrinth
            named, at = from_file(file, pack["game"])
            mods.append({"name": named, "version": at, "game": made_for(None, file), "side": "both", "page": None, "have": False, "go": "", "spare": False, "friends": None, "clash": []})
        else:
            other += 1  # looks and shaders
    mods.sort(key=lambda mod: (not mod["clash"], mod["name"].lower()))
    return {**{k: pack[k] for k in ("id", "name", "page", "version", "type", "game", "loader", "fits", "newest")}, "mods": mods, "other": other,
            "files": [{**offer(files[ident], "mods"), "name": name(ident), "replaces": next((h for h in after if h in known and known[h]["project_id"] == ident), None)}
                      for ident in files if goes(ident) in ("add", "update") or pack["fits"] and ident in unused and ident not in mine],
            "spare": [offer(files[ident], "mods")["sha512"] for ident in unused], "here": [h for h in known if belongs(known[h]["project_id"]) and (h in after or known[h]["project_id"] not in unused)], "pack": {k: pack.get(k) for k in ("url", "size", "sha512")},
            "mine": {} if brief else {h: {"state": states[known[h]["project_id"]], "with": sorted(name(theirs) for ours, theirs in clashes if ours == known[h]["project_id"])} if h in known else
                     {"state": "unknown", "with": []} for h in hashes}}


def picture(project):
    """A project's picture, from Modrinth."""
    if not PROJECT.fullmatch(str(project)):
        raise Problem("bad request")
    if project not in pictures:
        remember(pictures, project, api(f"project/{project}").get("icon_url"))
    url = pictures[project]
    if not isinstance(url, str) or not url.startswith(CDN + "/"):
        return None
    try:
        with web.open(urllib.request.Request(quote(url, safe=":/%+~()[]!$&',;=@"), headers={"User-Agent": HEADERS["User-Agent"]}), timeout=20) as reply:
            data = reply.read(1_000_001)
    except (OSError, http.client.HTTPException):
        return None
    kind = next((name for start, name in PICTURES if data.startswith(start)), "image/webp" if data[:4] == b"RIFF" and data[8:12] == b"WEBP" else None)
    return {"kind": kind, "data": base64.b64encode(data).decode()} if kind and len(data) <= 1_000_000 else None


def runs_on(java):
    """The Java to get for one that needs at least this. 1.17 asks for 16, which nobody offers any more, and 17 runs it too."""
    return next((one for one in JAVAS if one >= java), java) if isinstance(java, int) and java > 0 else JAVAS[0]


def versions(game=None):
    """What's needed to run one Minecraft version, or the newest release."""
    if game is not None and not VERSION.fullmatch(str(game)):
        raise Problem("bad request")
    if game and re.fullmatch(r"1\.[0-6](\.\d+)*|1\.7", str(game)):
        raise Problem("the panel works with minecraft 1.7.2 and newer. servers from before that don't answer it.")
    listed = fetch(f"{MOJANG}/mc/game/version_manifest_v2.json", "mojang")
    game = game or listed["latest"]["release"]
    entry = next((v for v in listed["versions"] if v["id"] == game), None)
    if not entry or not entry["url"].startswith(MOJANG + "/"):
        raise Problem(f"mojang has no minecraft {game}")
    details = fetch(entry["url"], "mojang")
    server = details["downloads"]["server"]
    result = {"game": game, "java": runs_on((details.get("javaVersion") or {}).get("majorVersion")),
              "server": {"url": server["url"], "size": server["size"], "sha1": server["sha1"]}, "loader": None}
    try:
        loaders = fetch(f"{FABRIC}/v2/versions/loader/{quote(game)}", "fabric")
    except Problem as problem:
        if problem.code not in (400, 404):
            raise
        loaders = []  # Fabric doesn't know this version yet
    loader = next((v["loader"]["version"] for v in loaders if v["loader"].get("stable")), None)
    if loader:
        launcher = next(v["version"] for v in fetch(f"{FABRIC}/v2/versions/installer", "fabric") if v.get("stable"))
        result.update(loader=loader, launcher=launcher)
    return result


def releases():
    """Every Minecraft that the panel works with, the newest first."""
    listed = fetch(f"{MOJANG}/mc/game/version_manifest_v2.json", "mojang")["versions"]
    return {"releases": [v["id"] for v in listed if v.get("type") == "release" and not re.fullmatch(r"1\.[0-6](\.\d+)*|1\.7", v["id"])]}


def forge(file):
    """The fingerprint that Forge gives for one of its installers, to check the one that somebody got there. The installer itself is never
    downloaded from here: Forge asks programs not to, because the ads on its page pay for it."""
    if not starting.FORGE.fullmatch(str(file)):
        raise Problem("bad request")
    path = file.removeprefix("forge-").removesuffix("-installer.jar")
    try:
        with web.open(urllib.request.Request(f"{FORGE}/{path}/{file}.sha1", headers={"User-Agent": HEADERS["User-Agent"]}), timeout=30) as reply:
            said = reply.read(200).decode("ascii", "replace").strip()
    except urllib.error.HTTPError as error:
        if error.code == 404:
            raise Problem("forge doesn't know that version, so the panel can't check the file.", 404)
        raise Problem("can't reach forge right now, so the file couldn't be checked. try again in a moment.")
    except OSError:
        raise Problem("can't reach forge right now, so the file couldn't be checked. try again in a moment.")
    if not re.fullmatch(r"[0-9a-f]{40}", said):
        raise Problem("forge's answer doesn't look right")
    return {"sha1": said}


def neoforge(game=None):
    """NeoForge's newest version for one Minecraft version: a finished one, or else its newest beta. Without a version to look for,
    it's the newest Minecraft that has a finished one."""
    if game is not None and not VERSION.fullmatch(str(game)):
        raise Problem("bad request")
    try:
        with web.open(urllib.request.Request(f"{NEOFORGE}/maven-metadata.xml", headers={"User-Agent": HEADERS["User-Agent"]}), timeout=30) as reply:
            listed = re.findall(r"<version>(\d{1,3}(?:\.\d{1,5}){2,3}(?:-beta)?)</version>", reply.read(5_000_000).decode("utf-8", "replace"))
    except OSError:
        raise Problem("can't reach neoforge right now")
    order = lambda v: [int(n) for n in v.split("-")[0].split(".")]  # noqa: E731
    done = [v for v in listed if not v.endswith("-beta")]
    if game is None:
        if not done:
            raise Problem("neoforge's answer doesn't look right")
        # Before Minecraft 26, NeoForge left out the 1 in front, so these still sort by age.
        game = starting.neoforge_game(max(done, key=order))
    fitting = [v for v in done if starting.neoforge_game(v) == game] or [v for v in listed if starting.neoforge_game(v) == game]
    if not fitting:
        raise Problem(f"neoforge isn't out for minecraft {game} yet", 404)
    best = max(fitting, key=order)
    return {"game": game, "loader": best, "file": f"neoforge-{best}-installer.jar", "beta": best.endswith("-beta"), "java": versions(game)["java"]}


def installer(version, conn):
    """NeoForge's installer, checked against the fingerprint next to it. Its size isn't known beforehand, so it's read first."""
    if not starting.NEOFORGE.fullmatch(f"neoforge-{version}-installer.jar"):
        raise Problem("bad request")
    url = f"{NEOFORGE}/{version}/neoforge-{version}-installer.jar"
    try:
        with web.open(urllib.request.Request(url, headers={"User-Agent": HEADERS["User-Agent"]}), timeout=30) as reply:
            data = reply.read(50_000_000)
        with web.open(urllib.request.Request(url + ".sha256", headers={"User-Agent": HEADERS["User-Agent"]}), timeout=30) as reply:
            wanted = reply.read(200).decode("ascii", "replace").strip()
    except OSError:
        raise Problem("the download from neoforge didn't work")
    if hashlib.sha256(data).hexdigest() != wanted:
        raise Problem("the download from neoforge didn't match its fingerprint, so it was thrown away")
    conn.sendall(json.dumps({"size": len(data)}).encode() + b"\n" + data)


def paper(game=None):
    """Paper's newest stable build for one Minecraft version, or for the newest version that has one.
    Paper's own advice: only stable builds, and only the download address it gives."""
    if game is not None and not VERSION.fullmatch(str(game)):
        raise Problem("bad request")
    if game is None:
        listed = fetch(f"{PAPER}/v3/projects/paper", "paper").get("versions") or {}
        # Newest first. Test versions (26.5-rc-1, 1.21.11-pre5) have a dash.
        tries = [v for group in listed.values() for v in group if VERSION.fullmatch(str(v)) and "-" not in v][:5]
    else:
        tries = [game]
    for version in tries:
        try:
            builds = fetch(f"{PAPER}/v3/projects/paper/versions/{quote(version)}/builds", "paper")
        except Problem as problem:
            if problem.code == 404 and game is not None:
                raise Problem(f"paper doesn't have minecraft {game}", 404)
            raise
        stable = [b for b in builds if b.get("channel") == "STABLE" and isinstance(b.get("id"), int)]
        if not stable:
            continue
        best = max(stable, key=lambda b: b["id"])
        jar = (best.get("downloads") or {}).get("server:default") or {}
        name, url, size, sha256 = jar.get("name"), jar.get("url"), jar.get("size"), (jar.get("checksums") or {}).get("sha256")
        if not (isinstance(name, str) and (match := PAPER_JAR.fullmatch(name)) and match[1] == version and match[2] == str(best["id"])
                and isinstance(url, str) and url.startswith(PAPER_FILES + "/") and isinstance(size, int) and 0 < size <= MAX_SIZE
                and isinstance(sha256, str) and re.fullmatch(r"[0-9a-f]{64}", sha256)):
            raise Problem("paper's answer doesn't look right")
        details = fetch(f"{PAPER}/v3/projects/paper/versions/{quote(version)}", "paper")
        java = ((details.get("version") or {}).get("java") or {}).get("version", {}).get("minimum", 0)
        return {"game": version, "build": best["id"], "file": name, "url": url, "size": size, "sha256": sha256,
                "java": runs_on(java)}
    raise Problem(f"paper has no stable build for minecraft {game} yet" if game else "paper has no stable build yet")


def check(files, game, upgrade=False, loader="fabric"):
    """files: a list of {"hash", "kind"}. Returns what is known about each hash. With "upgrade", a file
    that isn't marked for this Minecraft version is replaced by one that is, even by an older one."""
    if not re.fullmatch(r"[0-9A-Za-z._-]{1,40}", str(game)) or len(files) > MOST_FILES:
        raise Problem("bad request")
    kinds = {f["hash"]: f["kind"] for f in files if re.fullmatch(r"[0-9a-f]{128}", f["hash"]) and f["kind"] in LOADERS}
    if not kinds:
        return {}
    known = api("version_files", {"hashes": list(kinds), "algorithm": "sha512"})
    have = {v["project_id"] for v in known.values()}
    last = {}  # the newest version of each for this Minecraft, of any kind. Nearly all are on that one already, and then there's nothing more to ask
    for kind in set(kinds.values()):
        if mine := [mark for mark in known if kinds.get(mark) == kind]:
            last.update(api("version_files/update", {"hashes": mine, "algorithm": "sha512", "loaders": loaders_for(kind, loader), "game_versions": [game]}) or {})

    def look(mark):
        if mark not in last:
            return []
        if last[mark].get("id") == known[mark]["id"]:
            return [known[mark]]
        query = urlencode({"loaders": json.dumps(loaders_for(kinds[mark], loader)), "game_versions": json.dumps([game])})
        return api(f"project/{quote(known[mark]['project_id'], safe='')}/version?{query}")
    with ThreadPoolExecutor(6) as pool:  # one question for each that's left, a few at a time
        here = [mark for mark in kinds if mark in known]
        listed = dict(zip(here, pool.map(look, here)))
    result, wanted = {}, set()
    for mark, kind in kinds.items():
        current = known.get(mark)
        if not current:
            result[mark] = {"state": "unknown"}
            continue
        best = newest(current, listed[mark])
        marked = game in current.get("game_versions", []) and (kind != "mods" or loader in current.get("loaders", [loader]))
        if not best:
            result[mark] = {"state": "current" if marked else "none"}
            continue
        if best["id"] == current["id"] or best["date_published"] <= current["date_published"] and (marked or not upgrade):
            result[mark] = {"state": "current"}
            continue
        links = [d for d in best.get("dependencies", []) if d.get("project_id")]
        needs = [d["project_id"] for d in links if d.get("dependency_type") == "required" and d["project_id"] not in have]
        clashes = [d["project_id"] for d in links if d.get("dependency_type") == "incompatible" and d["project_id"] in have]
        wanted.update(needs + clashes)
        result[mark] = {"state": "update", **offer(best, kind), "needs": needs, "needs_ids": needs, "clashes": clashes}
    if wanted:
        names = {p["id"]: p["title"] for p in api("projects?" + urlencode({"ids": json.dumps(sorted(wanted))}))}
        for item in result.values():
            for key in ("needs", "clashes"):
                if key in item:
                    item[key] = [str(names.get(i, i))[:80] for i in item[key]]
    return result


def skin(player):
    """A player's skin as a PNG, or None if they have none."""
    if not re.fullmatch(r"[0-9a-f]{32}", str(player)):
        raise Problem("bad request")
    try:
        profile = fetch(f"{PROFILES}/session/minecraft/profile/{player}", "mojang") or {}
    except Problem as problem:
        if problem.code != 404:
            raise
        profile = {}
    packed = next((p["value"] for p in profile.get("properties", []) if p.get("name") == "textures"), None)
    url = json.loads(base64.b64decode(packed)).get("textures", {}).get("SKIN", {}).get("url", "") if packed else ""
    match = re.fullmatch(r"https?://textures\.minecraft\.net/texture/([0-9a-f]{10,100})", url)
    if not match:
        return None
    try:
        with web.open(urllib.request.Request(f"{TEXTURES}/texture/{match[1]}", headers={"User-Agent": HEADERS["User-Agent"]}), timeout=20) as reply:
            data = reply.read(200_000)
    except OSError:
        raise Problem("can't reach mojang right now")
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise Problem("that skin isn't a picture")
    return base64.b64encode(data).decode()


def outside():
    """This home's address on the internet, the way others see it."""
    try:
        return str(ipaddress.IPv4Address((fetch(MY_ADDRESS + "/?format=json", "ipify") or {}).get("ip")))
    except (ValueError, AttributeError):
        raise Problem("ipify didn't give an address")


def knock(address, port):
    """Whether a Minecraft server answers at an address, tried from outside by mcstatus.io. It gives the same answer for a minute, so
    "again" says in how many seconds it really looks once more."""
    if not re.fullmatch(r"[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?", str(address)) or not 1024 <= int(port) <= 65535:
        raise Problem("bad request")
    said = fetch(f"{KNOCK}/status/java/{address}:{int(port)}", "mcstatus.io")
    until = said.get("expires_at") if isinstance(said, dict) else None
    return {"answers": isinstance(said, dict) and said.get("online") is True,
            "again": max(0, min(120, math.ceil(until / 1000 - time.time()))) if isinstance(until, int) else 0}


def send_push(request):
    """Pass a locked message on to the maker of a browser. Says what it answered."""
    wanted = {"Authorization", "TTL", "Urgency", "Topic", "Content-Encoding", "Content-Type"}
    if not push.SERVICES.fullmatch(str(request["endpoint"])) or set(request["headers"]) != wanted:
        raise Problem("bad request")
    ask = urllib.request.Request(request["endpoint"], data=base64.b64decode(request["body"]), method="POST",
                                 headers={**request["headers"], "User-Agent": "web-push/1.0"})
    try:
        with web.open(ask, timeout=20) as reply:
            return {"code": reply.status, "said": ""}
    except urllib.error.HTTPError as error:
        return {"code": error.code, "said": error.read(300).decode("utf-8", "replace")}
    except OSError:
        raise Problem("can't reach the notification service right now")


def launcher(game, loader, version, conn):
    """Fabric's small launcher. Its size isn't known beforehand, so it's read first."""
    if not all(VERSION.fullmatch(str(v)) for v in (game, loader, version)):
        raise Problem("bad request")
    url = f"{FABRIC}/v2/versions/loader/{quote(game)}/{quote(loader)}/{quote(version)}/server/jar"
    try:
        with web.open(urllib.request.Request(url, headers={"User-Agent": HEADERS["User-Agent"]}), timeout=30) as reply:
            data = reply.read(20_000_000)
    except OSError:
        raise Problem("the download from fabric didn't work")
    conn.sendall(json.dumps({"size": len(data)}).encode() + b"\n" + data)


def pack_hash(url):
    """The sha-1 of a resource pack, for a link that always gives the same file. Any other link gets none: the file behind it can
    change, and players whose game expects the old one don't get the new one. Without a sha-1 they download it at every visit."""
    named = re.fullmatch(r"https?://(?:www\.)?download\.mc-packs\.net/pack/([0-9a-f]{40})\.zip", url)
    if named:
        return named[1]
    found = re.fullmatch(re.escape(CDN) + r"/data/([A-Za-z0-9_-]{2,64})/versions/([A-Za-z0-9_][A-Za-z0-9_.+-]{1,63})/[^/?#]+", url)
    if not found:
        return ""
    said = api(f"project/{found[1]}/version/{quote(found[2])}")  # older links have the version's number instead of its id
    files = said.get("files") or []
    said = next((f["hashes"].get("sha1") for f in files if unquote(f["url"]) == unquote(url)), "")
    return said if re.fullmatch(r"[0-9a-f]{40}", str(said)) else ""


def download(url, size, conn):
    if not str(url).startswith((CDN + "/", MOJANG_FILES + "/", MOJANG_OLD + "/", PAPER_FILES + "/")) or not isinstance(size, int) or not 0 < size <= MAX_SIZE:
        raise Problem("that download isn't allowed")
    request = urllib.request.Request(quote(url, safe=":/%+~()[]!$&',;=@"), headers={"User-Agent": HEADERS["User-Agent"]})
    try:
        reply = web.open(request, timeout=30)
    except OSError:  # includes HTTP errors
        raise Problem("the download didn't work")
    with reply:
        conn.sendall(b'{"ok": true}\n')
        while size:
            chunk = reply.read(min(size, 262144))
            if not chunk:
                return  # too short: the panel notices
            conn.sendall(chunk)
            size -= len(chunk)


def serve_one(conn):
    with conn:
        conn.settimeout(60)
        try:
            request = json.loads(conn.makefile("rb").readline(1_000_000))
            if request["op"] == "download":
                return download(request["url"], request["size"], conn)
            if request["op"] == "installer":
                return installer(request["version"], conn)
            if request["op"] == "launcher":
                return launcher(request["game"], request["loader"], request["launcher"], conn)
            if request["op"] == "versions":
                reply = versions(request.get("game"))
            elif request["op"] == "releases":
                reply = releases()
            elif request["op"] == "forge":
                reply = forge(request["file"])
            elif request["op"] == "neoforge":
                reply = neoforge(request.get("game"))
            elif request["op"] == "paper":
                reply = paper(request.get("game"))
            elif request["op"] == "skin":
                reply = {"skin": skin(request["player"])}
            elif request["op"] == "push":
                reply = send_push(request)
            elif request["op"] == "release":  # a newer classypanel, signed with the release key
                try:
                    reply = release.check(str(request.get("current", "")))
                except release.Problem as problem:
                    raise Problem(str(problem))
            elif request["op"] == "pack":
                reply = {"sha1": pack_hash(str(request["url"])[:2000])}
            elif request["op"] == "outside":
                reply = {"address": outside()}
            elif request["op"] == "knock":
                reply = knock(request["address"], request["port"])
            elif request["op"] == "search":
                reply = search(request["kind"], request["game"], request.get("text") or "", request.get("from") or 0, bool(request.get("easy")), request.get("have") or [], request.get("loader") or "fabric")
            elif request["op"] == "pages":
                reply = {"pages": pages(request["files"])}
            elif request["op"] == "take":
                reply = take(request["kind"], request["project"], request["game"], request.get("have") or [], request.get("loader") or "fabric")
            elif request["op"] == "modpack":
                reply = modpack(request["project"], None, request.get("game"), request.get("loader"))
            elif request["op"] == "inside":
                reply = inside(request["project"], request.get("version"), request.get("have") or [], request.get("game"), request.get("loader"), request.get("after") or [], bool(request.get("brief")))
            elif request["op"] == "picture":
                reply = {"picture": picture(request["project"])}
            elif request["op"] == "find":
                reply = find(request["project"], request["game"], request.get("loader") or "fabric")
            else:
                reply = {"files": check(request["files"], request["game"], bool(request.get("upgrade")), request.get("loader") or "fabric")}
        except Problem as problem:
            reply = {"error": str(problem), "status": 502}
        except Exception as error:
            print(f"error: {error!r}", file=sys.stderr, flush=True)
            reply = {"error": "the update check went wrong. details are in: journalctl -u classypanel-updates", "status": 500}
        try:
            conn.sendall(json.dumps(reply).encode() + b"\n")
        except OSError:
            pass


def main():
    if os.environ.get("LISTEN_FDS"):
        listener = socket.socket(fileno=3)
    else:
        listener = socket.socket(socket.AF_UNIX)
        listener.bind(os.environ["UPDATES_SOCKET"])
        listener.listen()
    print("ready", flush=True)
    while True:
        conn, _ = listener.accept()
        threading.Thread(target=serve_one, args=(conn,), daemon=True).start()


if __name__ == "__main__":
    main()
