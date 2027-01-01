#!/usr/bin/env python3
"""classypanel: a small web panel for running your own game servers.

It is a thin layer: systemd runs the servers, journald keeps the logs, and fixed
scripts make and restore backups. If this program dies, the game servers don't notice.
Python standard library only.
"""
import base64
import contextlib
import functools
import getpass
import gzip
import hashlib
import hmac
import io
import html
import ipaddress
import json
import os
import re
import secrets
import shlex
import socket
import statistics
import struct
import subprocess
import sys
import threading
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlsplit

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crash  # noqa: E402
import games  # noqa: E402
from games import minecraft_players, read_varint, recv_exact, varint  # noqa: E402,F401  (the tests use these from here too)
import packs  # noqa: E402
import passkey  # noqa: E402
import push  # noqa: E402
import qr  # noqa: E402
import room  # noqa: E402
import start  # noqa: E402

CONFIG = os.environ.get("CLASSYPANEL_CONFIG", "/etc/classypanel/servers.json")
PASSWORD_FILE = os.environ.get("CLASSYPANEL_PASSWORD", "/etc/classypanel/password")
SESSION_FILE = os.path.join(os.environ.get("STATE_DIRECTORY", ""), "sessions.json")
# A password chosen on the first-run page. The one set in the terminal, PASSWORD_FILE, goes first if there is one.
OWNER_FILE = os.path.join(os.environ.get("STATE_DIRECTORY", ""), "owner-password")
# The one-time code install.sh prints, for claiming a new panel on its first-run page.
SETUP_FILE = os.environ.get("CLASSYPANEL_SETUP", "/etc/classypanel/setup-code")
# The games the first page can build: what the unit logs as, the file its answers go in, and what has to be agreed to.
BUILDS = {"minecraft": ("mc-build", "build.json", "https://aka.ms/MinecraftEULA"),
          "zomboid": ("pz-build", "build-zomboid.json", "https://store.steampowered.com/subscriber_agreement/")}
ANOTHER = re.compile(r"(minecraft|zomboid)([2-9]|[1-9][0-9])")  # the id of another server. deploy/render.py knows this shape too
TRASH_UNIT, TRASH_TAG = "classypanel-trash@{}.service", "classypanel-trash"  # deletes another server, puts it back, or empties the trash
TRASH_LIST = os.environ.get("CLASSYPANEL_TRASH", "/var/lib/classypanel/trash.json")  # what trash.py says is in there, and which numbers are used up
UNFINISHED = os.environ.get("CLASSYPANEL_UNFINISHED", "/var/lib/classypanel/unfinished-")  # with an id: its folder is there, and its download stopped halfway
SERVERS = os.environ.get("CLASSYPANEL_SERVERS", "/opt")  # where each has its folder, called after its id
# When backups run: a drop-in next to each backup timer, which classypanel-backup-times.service writes as root.
UNIT_DIR = os.environ.get("CLASSYPANEL_UNIT_DIR", "/etc/systemd/system")
TIMES_UNIT = "classypanel-backup-times.service"
JAVA_UNIT = "classypanel-java@{}.service"  # gets another Java, for a world or a mod that needs it
MEMORY_UNIT = "classypanel-memory.service"  # and how much memory a server may use
COPIES_UNIT = "classypanel-copies.service"
PAIR_SECONDS = 600  # how long a pairing code works
SELF_UPDATE_UNIT, SELF_UPDATE_TAG = "classypanel-self-update.service", "classypanel-update"  # updates of the panel itself, from GitHub
RELEASE_CHECK_HOURS = 6
COPY_KEYS = os.environ.get("CLASSYPANEL_COPY_KEYS", "/etc/ssh/classypanel-backup-key")  # one line per computer that keeps copies
CLIENTS = os.environ.get("CLASSYPANEL_CLIENTS", "/opt/classypanel/copies")  # the scripts those computers run
COPY_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,29}")
COPY_KEY = re.compile(r"ssh-ed25519 [A-Za-z0-9+/]{60,80}=*")
# What send-backup.sh logs for each computer. Before 1.29.0 it said "the other computer".
COPY_LINE = re.compile(r"(OK|ERROR): (.+?) (?:has a verified copy of (server-\S+) \((\d+) kept\)|could not)")
TIMES_FILE = "classypanel-times.conf"
NOTICE_FILE = os.path.join(os.environ.get("RUNTIME_DIRECTORY", ""), "notice")
BUSY_FILE = os.path.join(os.environ.get("RUNTIME_DIRECTORY", ""), "busy-")  # there while a job runs. install.sh waits for it
CREDENTIALS = os.environ.get("CREDENTIALS_DIRECTORY", "")
STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/commands.js": ("commands.js", "text/javascript; charset=utf-8"),
    "/minecraft.js": ("minecraft.js", "text/javascript; charset=utf-8"),
    "/zomboid.js": ("zomboid.js", "text/javascript; charset=utf-8"),
    "/settings.js": ("settings.js", "text/javascript; charset=utf-8"),
    "/logo.js": ("logo.js", "text/javascript; charset=utf-8"),
    "/names.js": ("names.js", "text/javascript; charset=utf-8"),
    "/suggest.js": ("suggest.js", "text/javascript; charset=utf-8"),
    "/pcs.js": ("pcs.js", "text/javascript; charset=utf-8"),
    "/here.html": ("here.html", "text/html; charset=utf-8"),
    "/here.js": ("here.js", "text/javascript; charset=utf-8"),
    "/sw.js": ("sw.js", "text/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/favicon.svg": ("favicon.svg", "image/svg+xml"),
    "/glow.png": ("glow.png", "image/png"),
    "/mark.svg": ("mark.svg", "image/svg+xml"),
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
    "/patch-notes.md": ("patch-notes.md", "text/plain; charset=utf-8"),
    "/icon-180.png": ("icon-180.png", "image/png"),
    "/icon-full-512.png": ("icon-full-512.png", "image/png"),
    **{f"/icon-app-{size}.png": (f"icon-app-{size}.png", "image/png") for size in (32, 48, 192, 256, 512)},
    **{f"/{name}.woff2": (name + ".woff2", "font/woff2") for name in ("inter", "inter-tight", "jetbrains-mono")},
    # What iPhones show while the app opens, one for each screen size.
    **{f"/icon-start-{size}.png": (f"icon-start-{size}.png", "image/png") for size in (
        "1320x2868", "1290x2796", "1284x2778", "1260x2736", "1242x2688", "828x1792",
        "1206x2622", "1179x2556", "1170x2532", "1125x2436", "750x1334")},
}
OPENS = {"down": "console", "backup": "backups", "copy": "backups", "test": "backups"}  # where the page goes when a notification is pressed
ASKED_LATELY = 600  # seconds after an app asked what's wrong that the panel keeps looking for it
API = 2  # goes up when something in API.md stops working the way it's written there
SESSION_SECONDS = 30 * 24 * 3600
# Helpers: people the owner lets in with a role. A moderator runs the game with players, a viewer only looks.
# Everything else, like files, backups, settings and helpers, stays the owner's.
SERVER_NAME = re.compile(r"\w[\w .&!()'-]{0,23}")  # what the owner may call a server. players read it too, in a countdown
HELPER_ACTIONS = {"moderator": {"command", "rules", "player", "cancel", "start", "restart", "stop", "whenempty"}, "viewer": set()}
INVITE_SECONDS = 7 * 24 * 3600
INVITE_SECONDS_MODERATOR = 24 * 3600  # they can do more, so their link has less time to go astray
MAX_HELPERS = 20
NO_NAMES = {"owner", "the owner", "you", "someone", "nobody", "server", "the server", "panel", "the panel"}  # the history would read as if it was somebody else
# The friends' door: an address on the internet, off until the owner turns it on, where only helpers can sign in. Its own
# small program (door.py) stands in front and talks to the panel through DOOR_SOCKET. door.sh, as root, opens and closes
# it, and leaves what's what in DOOR_FILE. What comes in that way can only ask for what's on these two lists.
DOOR_SOCKET = os.path.join(os.environ.get("RUNTIME_DIRECTORY", ""), "door.sock")
ROUTER_SOCKET = os.environ.get("CLASSYPANEL_ROUTER", "/run/classypanel-router.sock")
ROUTER_AGAIN = 1800  # seconds. a line in the router runs out after two hours, so nothing stays open if this computer is gone
ROOM_AGAIN = 1800  # seconds between two looks at how much of the disk the worlds take
PLACE = re.compile(r"(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?")
DOOR_FILE = os.environ.get("CLASSYPANEL_DOOR", "/var/lib/classypanel/door.json")
DOOR_UNIT, DOOR_TAG = "classypanel-door-switch.service", "classypanel-door-switch"
DOOR_GETS = re.compile(r"/api/(setup|about|state|alerts)|/api/[a-z0-9]+/(events|history|skin|search|person)")
DOOR_POSTS = re.compile(r"/api/(invite|join|login|logout|name|passkey|two-step)|/api/[a-z0-9]+/(files|command|rules|player|cancel|start|restart|stop|whenempty)")
DOOR_HOST = re.compile(r"[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net:(443|8443|10000)")
ALONE, WITH_CODE = 15, 8  # letters a password needs at the door: on its own, and with a code from an app after it
CONSOLE_PLAYERS = {"op", "deop", "forget"}  # what a moderator only gets along with the full console
WHO = threading.local()  # who sent the request being answered, so the logs can say who did what
COOKIE = "classypanel"
DEVICE_COOKIE = "classypanel-device"  # says which account signed in here before. It doesn't sign anyone in
DEVICE_SECONDS = 365 * 24 * 3600
# The phone app of one panel can show another panel inside it (pcs.js). A browser only sends the ordinary cookies to a page on its own, so
# such a page has separate ones, that work inside that one app and nowhere else. The page says which app it's in with each request.
APP = re.compile(r"https://(?=[^:]{1,253}(:|$))[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?")
APP_HEADER = "X-Classypanel-App"
FRAMED = {"/", "/here.html"}  # the only pages that may be shown inside another one
NO_HEADER = re.compile(r"/api/[a-z0-9]+/(skin|download|copies/(windows|mac-linux))")  # pictures and downloads: the browser asks for those itself
MAX_DEVICES = 20  # that each account's known devices are kept for, the latest used
FORGET_TRIES = 3600  # seconds without a wrong try, after which the old ones no longer count
# The game rules on the page. Minecraft keeps them in the world and changes them right away. Two numbers are the lowest and highest, the rest
# is on or off.
RULES = {**dict.fromkeys((
    "keep_inventory", "natural_health_regeneration", "pvp", "immediate_respawn", "locator_bar", "show_death_messages", "show_advancement_messages",
    "fall_damage", "fire_damage", "drowning_damage", "freeze_damage", "allow_entering_nether_using_portals", "ender_pearls_vanish_on_death",
    "limited_crafting", "reduced_debug_info", "spawn_monsters", "mob_griefing", "spawn_phantoms", "spawn_mobs", "spawn_patrols", "raids",
    "spawn_wardens", "spawn_wandering_traders", "spawner_blocks_work", "forgive_dead_players", "universal_anger", "advance_time", "advance_weather",
    "tnt_explodes", "spread_vines", "water_source_conversion", "lava_source_conversion", "projectiles_can_break_blocks",
    "spectators_generate_chunks", "global_sound_events", "block_drops", "mob_drops", "entity_drops", "tnt_explosion_drop_decay",
    "mob_explosion_drop_decay", "block_explosion_drop_decay", "send_command_feedback", "log_admin_commands", "command_blocks_work",
    "command_block_output", "player_movement_check", "elytra_movement_check")),
    "players_sleeping_percentage": (0, 1000), "respawn_radius": (0, 100000), "players_nether_portal_default_delay": (0, 1000000),
    "players_nether_portal_creative_delay": (0, 1000000), "max_entity_cramming": (0, 1000000), "random_tick_speed": (0, 10000),
    "fire_spread_radius_around_player": (-1, 1000000), "max_snow_accumulation_height": (0, 8), "max_minecart_speed": (1, 1000),
    "max_block_modifications": (1, 2147483647), "max_command_sequence_length": (0, 2147483647), "max_command_forks": (0, 2147483647)}
DAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
INTERNAL = ("set-pack", "join-pack", "pack", "own-mods", "java", "forge", "drop-forge", "set-fresh", "arm", "setup", "have", "progress", "person", "crash")  # only the panel itself asks files.py for these
MAX_FOUND = 200  # lines that a search in the console or the chat shows
MAX_VISITS = 100  # that are kept for each player
VISITS_SECONDS = 3600  # how often the panel writes down who came and went, before the journal forgets
ADDONS = ("mods", "datapacks", "plugins")  # what files.py keeps a list of: plugins only on a Paper server
JAVAS = (8, 11, 17, 21, 25)
SPARE = 512 * 2 ** 20  # memory that stays free next to the games
# The steps the page shows for a long job, and about how long each takes. Only the circle and the bars go by that, until this server has run one.
STEPS = {"other": ("turn off the other server", 45), "download": ("download what it needs", 20), "java": ("get the java it needs", 40), "backup": ("back up the world", 105), "copy": ("make a copy to test", 25),
         "boot": ("start the copy with the changes", 35), "warning": ("warn the players", 30), "stop": ("save and stop the server", 10), "restart": ("save and restart the server", 15),
         "swap": ("put the changes in", 10), "starting": ("wait until it's online", 20), "undo": ("put everything back how it was", 120), "restore": ("restore the backup", 60)}
BACKUP_ID = re.compile(r"\d{4}(?:-\d\d){4}")
BACKUP_FILE = re.compile(r"server-(\d{4}(?:-\d\d){4})\.tar\.gz")
CURSOR = re.compile(r"[A-Za-z0-9=;]{1,300}")
# "[12:00:01] [Server thread/INFO]: text", Paper's "[12:00:01 INFO]: text", or NeoForge's "[12:00:01] [Server thread/INFO] [minecraft/MinecraftServer]: text"
MC_LINE = re.compile(r"^\[\d\d:\d\d:\d\d(?:\] \[[^\]]*/| )([A-Z]+)\](?: \[[^\]]*\])?: (.*)$", re.S)
# What follows an error without a time of its own: where in the program it went wrong.
MORE = re.compile(r"\s+at |\s+\.\.\. \d+ more|\s*(Caused by|Suppressed): |[\w$]+(\.[\w$]+)+(Exception|Error)\b")
# How Minecraft logs chat: "<name> hello", "* name waves" for /me, and "[name] hello" for /say. It puts "[Not Secure]" before
# what wasn't signed, and everything from the console is like that. Mods log lines like "[Name] text" too, so /say needs it.
CHAT_LINE = re.compile(r"(?:\[Not Secure\] )?(?:<(?P<who>[^<>]{1,64})> |\* (?P<does>\w{1,16}) )(?P<text>.+)"
                       r"|\[Not Secure\] \[(?P<says>[^\[\]]{1,64})\] (?P<said>.+)", re.S)
CHAT_SEARCH = r"[/ ]INFO\](?: \[[^\]]*\])?: (System chat: [^\[]|(\[Not Secure\] )?(<[^<>]+> |\* \w+ )|\[Not Secure\] \[)"


NAME = "classypanel"  # the computer this runs on, as the page calls it. Panel() sets it from servers.json


# The console's suggestions: made on this computer from its own Minecraft by lists.py (classypanel-lists@.service),
# because nothing of Mojang's comes with classypanel. Until they're there, the console works without them.
LISTS = os.environ.get("CLASSYPANEL_LISTS", "/var/lib/classypanel-lists/now")
LIST_FILES = ("commands.js", "names.js")
NO_LIST = b"// The console's suggestions for this Minecraft aren't made yet. lists.py makes them on this computer.\n"
GAME_VERSION = re.compile(r"[0-9][0-9A-Za-z.-]{0,39}")
FIRST_LOOK = float(os.environ.get("CLASSYPANEL_FIRST_LOOK", 60))  # seconds after the panel starts, so it doesn't slow the start


def lists_version():
    """The Minecraft version the console's suggestions are for. lists.py writes it last, once the lists are done."""
    try:
        with open(os.path.join(LISTS, "version")) as f:
            return f.read().strip()
    except OSError:
        return None


_lists_seen = [None]


def check_lists():
    """New lists mean new versions of the files that name them, and of the page."""
    try:
        mark = os.stat(os.path.join(LISTS, "version")).st_mtime_ns
    except OSError:
        mark = 0
    if mark != _lists_seen[0]:
        _lists_seen[0] = mark
        static_file.cache_clear()
        small_file.cache_clear()


@functools.cache  # an update starts the panel again, so they stay the same while it runs. new lists clear it
def static_file(name):
    """A file for the browser and its version. The page and styles name the version of each file they use."""
    if name in LIST_FILES:
        try:
            with open(os.path.join(LISTS, name), "rb") as f:
                data = f.read() if lists_version() else NO_LIST
        except OSError:
            data = NO_LIST
        return data, hashlib.sha256(data).hexdigest()[:20]
    with open(os.path.join(STATIC, name), "rb") as f:
        data = f.read()
    if name in ("index.html", "here.html"):  # what the page calls this computer, before it has signed in
        data = data.replace(b"@NAME@", html.escape(NAME).encode())
    if name in ("index.html", "here.html", "style.css"):
        data = re.sub(rb'(?<=[("])/([\w-]+\.(?:js|css|svg|woff2)|glow\.png)(?=[)"])',
                      lambda m: m[0] + b"?v=" + static_file(m[1].decode())[1].encode(), data)
    tag = hashlib.sha256(data).hexdigest()[:20]
    if name == "index.html":  # so a page that was kept on a phone can tell that it's an old one
        data = data.replace(b'data-build=""', f'data-build="{tag}"'.encode(), 1)
    return data, tag


@functools.cache
def small_file(name):
    """The same file, packed. It's about a quarter of the size, and that has to go up the home connection."""
    return gzip.compress(static_file(name)[0], 9, mtime=0)


def version():
    """The newest one in the patch notes, so there's one place to write it."""
    return re.search(r"^## ([\d.]+): ", static_file("patch-notes.md")[0].decode(), re.M)[1]


class Problem(Exception):
    """An error with a message that is safe and useful to show in the page."""

    def __init__(self, text, status=409, **more):
        super().__init__(text)
        self.status = status
        self.more = more  # sent beside the error, for the page to act on


class NotNow(Problem):
    """Nothing is wrong, it only has to wait. The page says so, but it's not worth a notification."""


class CalledOff(Problem):
    """Someone pressed "cancel" during the countdown."""


# ---------- talking to systemd and journald ----------

def run(*args, timeout=15):
    return subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True,
                          text=True, errors="replace", timeout=timeout)


def units(*names):
    """What systemd knows about these units, all in one question. A name with a * gives the ones it has loaded."""
    out = run("systemctl", "show", *names, "-p",
              "Id,ActiveState,MainPID,ActiveEnterTimestampMonotonic,InactiveExitTimestampMonotonic,Result,NRestarts,InvocationID,MemoryMax").stdout
    found = [dict(line.split("=", 1) for line in block.splitlines() if "=" in line) for block in out.split("\n\n")]
    return {info["Id"]: info for info in found if "Id" in info}


def unit_info(unit):
    return units(unit).get(unit, {})


def notice_file(server, name="notice"):
    """What the panel leaves for this server's scripts. Another server than the first has a folder of its own, so its players never read why the first one stopped."""
    folder = os.path.dirname(NOTICE_FILE)
    if own := games.mark(server)[1:]:
        folder = os.path.join(folder, own)
        os.makedirs(folder, exist_ok=True)
    return os.path.join(folder, name)


def is_running(info):
    return info.get("ActiveState") in ("activating", "active", "deactivating")


def run_id(info):
    """Tells one run of a server from the next. None if it's off."""
    return f"{info.get('MainPID')}-{info.get('ActiveEnterTimestampMonotonic')}" if info.get("ActiveState") == "active" else None


def settings_in(text):
    """What server.properties says, without the whitelist switch, because that one works right away."""
    return {m[1]: m[2] for m in re.finditer(r"^[ \t]*([\w.-]+)[ \t]*[=:][ \t]*(.*?)\s*$", text, re.M) if m[1] != "white-list"}


def with_setting(text, key, value):
    """server.properties with one line changed. The last one of its kind is the one that counts."""
    found = list(re.finditer(rf"^[ \t]*{re.escape(key)}[ \t]*[=:].*$", text, re.M))
    if found:
        return text[:found[-1].start()] + f"{key}={value}" + text[found[-1].end():]
    return text + ("" if not text or text.endswith("\n") else "\n") + f"{key}={value}\n" if value else text


def unit_action(verb, unit):
    # polkit decides whether this is allowed: see deploy/50-classypanel.rules
    result = run("systemctl", "--no-ask-password", "--no-block", verb, unit)
    if result.returncode:
        print(f"systemctl {verb} {unit} failed: {result.stderr.strip()}", file=sys.stderr, flush=True)
        raise Problem(f"could not {verb} {unit}: {result.stderr.strip()[:200]}", 500)


def systemctl(verb, unit, timeout=300):
    """Do it and wait until it's finished. Returns True if it failed."""
    try:
        result = run("systemctl", "--no-ask-password", verb, unit, timeout=timeout)
    except subprocess.TimeoutExpired:
        print(f"systemctl {verb} {unit} took too long", file=sys.stderr, flush=True)
        return True
    if result.returncode:
        print(f"systemctl {verb} {unit} failed: {result.stderr.strip()}", file=sys.stderr, flush=True)
    return bool(result.returncode)


def memory_total():
    """All of this computer's memory, in whole GB, for the first page's suggestion."""
    with open("/proc/meminfo") as f:
        return round(int(re.search(r"MemTotal:\s+(\d+) kB", f.read())[1]) / 1024 ** 2)


def free_memory():
    """How much memory programs can still get, in bytes."""
    with open("/proc/meminfo") as f:
        return int(re.search(r"MemAvailable:\s+(\d+) kB", f.read())[1]) * 1024


def restore_running(server, found=None):
    """The name of the restore that's running, or nothing."""
    template = server.get("restore_unit")
    if not template:
        return ""
    if found is None:
        found = units(template.replace("@.", "@*."))
    return next((name for name, info in found.items() if name.startswith(template.partition("@")[0] + "@") and is_running(info)), "")


# The lines Minecraft writes when it crashes. Players can't fake them, because a name or a tag comes first in what they say.
CRASHED = r"^\[[^\]]+\](?: \[[^\]]+\])?: (This crash report has been saved to|We were unable to save this crash report|Failed to start the minecraft server$)"


def fell_over(unit, run_number):
    """Did this run of Minecraft end with a crash a moment ago, without anybody asking it to stop?"""
    def said(pattern, *where):
        return bool(run("journalctl", "-o", "cat", "--no-pager", "-q", "-n", "1", "--grep", pattern, *where).stdout)
    return said(CRASHED, "--since=-15min", f"_SYSTEMD_UNIT={unit}", f"_SYSTEMD_INVOCATION_ID={run_number}") and \
        not said("^Stopping ", "_PID=1", f"UNIT={unit}", f"INVOCATION_ID={run_number}")


CHANGED = {"backup", "copy", "boot", "swap", "download"}  # steps of a job that changes what the game runs with


def last_failure(unit):
    """The last run of this unit that systemd saw go wrong in the past hour: its number, and how, like "oom-kill"."""
    out = run("journalctl", "-o", "json", "--no-pager", "-q", "-n", "1", "--since=-1h", "--grep", ": Failed with result", "_PID=1", f"UNIT={unit}").stdout
    try:
        said = json.loads(out.splitlines()[-1])
        return said["INVOCATION_ID"], re.search(r"result '([a-z-]+)'", said["MESSAGE"])[1]
    except (IndexError, ValueError, KeyError, TypeError):
        return None, ""


# Minecraft doesn't log what the panel tells players, so the panel logs that itself, like "said minecraft: hello".
# mc-tell.sh does that too, under its own name.
PANEL_UNIT, TELL_TAG = "classypanel.service", "mc-tell"


def read_chat(text):
    """What a line from the game says in the chat, or None. Joins, deaths and advancements have nobody in "who"."""
    news = text.removeprefix("System chat: ")
    if news != text:
        return None if news.startswith("[") else {"who": "", "text": news[:1000]}  # [Rcon: Saved the game] is for operators
    match = CHAT_LINE.fullmatch(text)
    if not match:
        return None
    who = match["who"] or match["does"] or match["says"]
    return {"who": "" if match["says"] == "Rcon" else who, "text": (match["text"] or match["said"])[:1000],
            "kind": "does" if match["does"] else "server" if match["says"] == "Rcon" else "says"}


def chat_line(one):
    """What Zomboid's helper found in the chat, as a line of the console."""
    return {"time": one["time"], "level": "INFO", "text": f"{one['who']}: {one['text']}" if one["who"] else one["text"],
            "chat": {key: one[key] for key in ("who", "text", "kind", "about") if key in one}}


def older_chat(server):
    """The last of the chat, also from before the log that's shown, because the rest of the log can push it out."""
    out = run("journalctl", "-o", "json", "--no-pager", "-q", "--reverse", "-n", "100", "--since=-30d", "--grep", CHAT_SEARCH + rf"|^said {server['id']}: |^\[Server\] ",
              f"_SYSTEMD_UNIT={server['unit']}", "+", f"_SYSTEMD_UNIT={PANEL_UNIT}", "+", f"SYSLOG_IDENTIFIER={TELL_TAG}{games.mark(server)}").stdout
    return [line for line in (read_line(raw, server) for raw in reversed(out.splitlines())) if line and "chat" in line]


def older_problems(server, owner=True):
    """The last warnings and errors, also from before the log that's shown."""
    tags = [part for tag in tags_for(server, owner) for part in ("+", f"SYSLOG_IDENTIFIER={tag}")]
    out = run("journalctl", "-o", "json", "--no-pager", "-q", "--reverse", "-n", "100", "--since=-30d", "--grep", r"^\[[\d:]+(\] \[[^\]]+/| )(WARN|ERROR|FATAL)\](?: \[[^\]]*\])?: |^ERROR",
              f"_SYSTEMD_UNIT={server['unit']}", *tags).stdout
    return [line for line in (read_line(raw, server) for raw in reversed(out.splitlines())) if line and line["level"] in ("WARN", "ERROR", "FATAL")]


def read_line(raw, server):
    try:
        item = json.loads(raw)
    except ValueError:
        return None
    text = item.get("MESSAGE") or ""
    if isinstance(text, list):  # journald sends non-UTF-8 text as a list of bytes
        text = bytes(text).decode("utf-8", "replace")
    if "pzexe: arg:" in text:  # what Zomboid was started with. the first time, the password of its admin is in there
        return {"time": 0, "level": "INFO", "cursor": item.get("__CURSOR"), "text": None}
    line, match = {"time": int(item.get("__REALTIME_TIMESTAMP", 0)) // 1000, "level": "INFO", "cursor": item.get("__CURSOR")}, MC_LINE.match(text)
    if item.get("_SYSTEMD_UNIT") == PANEL_UNIT or item.get("SYSLOG_IDENTIFIER") == TELL_TAG + games.mark(server):
        said = text.removeprefix("[Server] " if item.get("SYSLOG_IDENTIFIER") == TELL_TAG + games.mark(server) else f"said {server['id']}: ")
        if said == text:
            return {**line, "text": None}  # the panel's own business
        by = BY.match(said) if item.get("_SYSTEMD_UNIT") == PANEL_UNIT else None
        said = said[by.end():] if by else said
        line["chat"], text = {"who": "", "text": said, "kind": "server", **({"by": name_of(by[1])} if by and by[1] != OWNER_KEY else {})}, "[Server] " + said
    elif match:
        line["level"], text = match.groups()
        chat = read_chat(text) if line["level"] == "INFO" else None
        if chat:
            line["chat"] = chat
        text = text.removeprefix("System chat: ")
    elif text.startswith("ERROR"):
        line["level"] = "ERROR"
    elif MORE.match(text):
        line["level"] = "MORE"
    return {**line, "text": text[:4000]}


# The scripts end with a line that starts with OK or ERROR. What each one means in the logs on the overview:
SCRIPTS = {"mc-backup": ("backup made", "the backup failed"), "mc-offsite": ("backup copied to {there}", "the copy to {there} failed"),
           "mc-restore": ("an earlier backup was put back", "putting a backup back failed"), "mc-delete": ("backup deleted", "a backup couldn't be deleted"),
           "mc-check": ("the backup test passed", "the backup test failed"), "mc-test": ("the test start worked", "the test start failed"),
           "pz-backup": ("backup made", "the backup failed"), "pz-restore": ("an earlier backup was put back", "putting a backup back failed"),
           "pz-delete": ("backup deleted", "a backup couldn't be deleted"), "pz-check": ("the backup test passed", "the backup test failed"),
           "pz-offsite": ("backup copied to {there}", "the copy to {there} failed")}


# Who did it, in front of a note or a message in the chat: the owner, or a helper as id/name. In a note about someone, it's <id/name>.
# The id is there because a name can change: what's shown is always the newest one. The name next to it is for when they're gone.
BY, PERSON = re.compile(r"by (owner|[0-9a-f]{12}/[^:/<>]{1,30}): "), re.compile(r"<([0-9a-f]{12}/[^:/<>]{1,30})>")
PEOPLE = {}  # the panel's helpers, by id


def doer():
    """Whose request this is, or None when the panel does something by itself."""
    me = getattr(WHO, "me", None)
    return None if not me else OWNER_KEY if me["role"] == "owner" else f"{me['id']}/{me['name']}"


def plain_name(name):
    """A name without what hardly shows, so "Al.ex" doesn't pass for "Alex"."""
    return re.sub(r"[ ._-]", "", name).lower()


def is_theirs(helper):
    """Whether someone's name is their own by now: they've joined with it, also if they've had a new link since."""
    return bool(helper.get("named") or helper.get("joined"))


def name_of(person):
    """What someone in the journal, as id/name, is called now."""
    ident, _, then = person.partition("/")
    return (PEOPLE.get(ident) or {}).get("name", then)


def note(server, text, bad=False, who=None):
    """Something for the history on the overview. Without a server it's about the panel itself. What someone did starts with what they did,
    like "restarted the server": the history puts their name in front. who is for when that isn't who asks; "" is nobody."""
    who = doer() if who is None and not bad else who
    if who:
        text = f"by {who}: {text}"
    print(f"{'failed' if bad else 'did'} {server['id'] if server else 'all'}: {' '.join(text.split())}", file=sys.stderr, flush=True)


def read_event(raw, server, owner=True):
    """One line of the journal in plain words, or None if it isn't worth showing. What's about the panel itself, like who has access, and about the
    owner's other computers is only for the owner."""
    try:
        item = json.loads(raw)
        text, when = str(item.get("MESSAGE")), int(item["__REALTIME_TIMESTAMP"]) // 1000
    except (ValueError, KeyError):
        return None
    bad, tag, who = False, str(item.get("SYSLOG_IDENTIFIER")), None
    what = tag.removesuffix(games.mark(server))
    if item.get("_SYSTEMD_UNIT") == PANEL_UNIT:
        match = re.fullmatch(rf"(did|failed) ({server['id']}{'|all' if owner else ''}): (.+)", text)
        if not match:
            return None
        bad, text = match[1] == "failed", match[3]
        by = BY.match(text)
        if by:
            who, text = by[1], text[by.end():]
        if match[2] == "all":  # only the panel's own notes are about people. the others can have what someone typed in them
            text = PERSON.sub(lambda one: name_of(one[1]), text)
    elif what in SCRIPTS:
        if not owner and tag == server.get("copy_tag"):
            return None
        bad = text.startswith("ERROR")
        if not bad and not text.startswith("OK"):
            return None
        name, size = re.search(r"server-(\d{4}-\d\d-\d\d)-(\d\d)-(\d\d)", text), re.search(r"\(([\d.]+)([MG]), \d+s\)", text)
        more = text[5:].lstrip(": ") if bad else f"{size[1]} {size[2].lower()}b" if size else f"from {name[1]}, {name[2]}:{name[3]}" if name else ""
        there = COPY_LINE.match(text)
        there = copy_name(there[2], server) if there else server.get("copy_to", "the other computer")
        if tag == server.get("copy_tag"):  # a copy is of the newest backup, and that's in the line before it
            more = "see log.txt there" if bad else ""
        text = SCRIPTS[what][bad].replace("{there}", there) + (f": {more}" if bad and more else f", {more}" if more else "")
    elif text.startswith("Started "):
        text = "the server started"
    elif text.startswith("Stopped "):
        text = "the server stopped"
    elif ": Failed with result" in text:
        bad, text = True, "the server crashed"
    else:
        return None
    return {"time": when, "text": text[:500], "bad": bad, "who": who}


def read_events(server, me):
    """What happened lately, newest first. Each is a whole sentence for who asks: "you restarted the server", or "Alex restarted the server"."""
    owner = me["role"] == "owner"
    mine = OWNER_KEY if owner else me["id"]
    # With --grep and -n, journalctl gives the newest first anyway. --reverse says so.
    args = ["journalctl", "-o", "json", "--no-pager", "-q", "--reverse", "-n", "1000", "--since=-90d",
            "--grep", r"^(OK|ERROR|Started |Stopped |(did|failed) \w+: )|: Failed with result", "_PID=1", f"UNIT={server['unit']}", "+", f"_SYSTEMD_UNIT={PANEL_UNIT}"]
    for what in SCRIPTS:
        tag = what + games.mark(server)
        if tag in server.get("log_tags", SCRIPTS):  # each server's own, so Zomboid's backups don't show up under Minecraft
            args += ["+", f"SYSLOG_IDENTIFIER={tag}"]
    found = [event for event in (read_event(raw, server, owner) for raw in run(*args).stdout.splitlines()) if event]
    for event in found:
        who = event.pop("who")
        if who:
            event["text"] = f"{'you' if who.partition('/')[0] == mine else 'the owner' if who == OWNER_KEY else name_of(who)} {event['text']}"
    return found


def tags_for(server, owner):
    """Which scripts' lines go in the console. The ones about copies name the owner's other computers, so helpers don't get those."""
    return [tag for tag in server.get("log_tags", []) if owner or tag != server.get("copy_tag")]


def read_log(server, cursor=None, lines=200, owner=True):
    unit = server["unit"]
    args = ["journalctl", "-o", "json", "--no-pager", "-q"]
    args += [f"--after-cursor={cursor}"] if cursor else ["-n", str(lines)]
    args += [f"_SYSTEMD_UNIT={unit}", "+", f"UNIT={unit}"]
    if "chat" in games.of(server).can:
        args += ["+", f"_SYSTEMD_UNIT={PANEL_UNIT}", "+", f"SYSLOG_IDENTIFIER={TELL_TAG}{games.mark(server)}"]
    for tag in tags_for(server, owner):
        args += ["+", f"SYSLOG_IDENTIFIER={tag}"]
    hide = re.compile(server["hide_lines"]) if server.get("hide_lines") else None
    result = run(*args)
    if result.returncode and cursor:  # the cursor is gone, for example after a log cleanup
        return read_log(server, None, lines, owner)
    entries, last, level = [], cursor, "ERROR"
    for raw in result.stdout.splitlines():
        line = read_line(raw, server)
        if line:
            last = line.pop("cursor") or last
            level = line["level"] = level if line["level"] == "MORE" else line["level"]
            if line["text"] is not None and not (hide and hide.search(line["text"])):
                entries.append(line)
    # After a long gap, send only the end of it.
    return {"cursor": last, "lines": entries[-1000:], "reset": cursor is None}


def search_log(server, wanted, seen=lambda text: text, chat=False, owner=True):
    """The lines of the console that have these words in them, from the last 90 days, newest first. "seen" is how a line looks to who asks:
    only what they can see counts, so nobody can find out what's hidden by trying. chat only looks through what's in the chat."""
    args = ["journalctl", "-o", "json", "--no-pager", "-q", "--reverse", "-n", "20000" if chat else "2000", "--since=-90d", "--case-sensitive=false", "--grep", re.escape(wanted),
            f"_SYSTEMD_UNIT={server['unit']}", "+", f"UNIT={server['unit']}"]
    if "chat" in games.of(server).can:
        args += ["+", f"_SYSTEMD_UNIT={PANEL_UNIT}", "+", f"SYSLOG_IDENTIFIER={TELL_TAG}{games.mark(server)}"]
    for tag in tags_for(server, owner):
        args += ["+", f"SYSLOG_IDENTIFIER={tag}"]
    hide = re.compile(server["hide_lines"]) if server.get("hide_lines") else None
    found = []
    for raw in run(*args, timeout=25).stdout.splitlines():
        line = read_line(raw, server)
        if not line or line["text"] is None or hide and hide.search(line["text"]):
            continue
        if chat:
            if "chat" in line and has_words(line, wanted, seen):
                found.append({key: line[key] for key in ("time", "level", "text", "chat")})
                if len(found) > MAX_FOUND:
                    break
            continue
        text = seen(line["text"])
        if wanted.lower() in text.lower():
            found.append({"time": line["time"], "level": "ERROR" if line["level"] == "MORE" else line["level"], "text": text})
            if len(found) > MAX_FOUND:
                break
    return {"lines": found[:MAX_FOUND], "more": len(found) > MAX_FOUND}


def has_words(line, wanted, seen):
    """Whether these words are in a line of the chat. It's made the way it looks to who asks first."""
    line["text"], line["chat"]["text"] = seen(line["text"]), seen(line["chat"]["text"])
    return wanted.lower() in f"{line['chat']['who']}: {line['chat']['text']}".lower()


# Who came and went. The journal only goes back so far, so the panel keeps this itself, in visits.json.
CAME = re.compile(r"(\w{1,16})(?: \(formerly known as \w{1,16}\))? (joined|left) the game")


def came_and_went(server, since):
    """[when, who, "joined" or "left"] after that moment, oldest first. Who is None when the server itself started or stopped."""
    unit = server["unit"]
    out = run("journalctl", "-o", "json", "--no-pager", "-q", f"--since=@{since // 1000}", "--grep", r" (joined|left) the game$|^(Started|Stopped) |: Failed with result",
              f"_SYSTEMD_UNIT={unit}", "+", "_PID=1", f"UNIT={unit}", timeout=60).stdout
    found = []
    for raw in out.splitlines():
        try:
            item = json.loads(raw)
            text, when = str(item.get("MESSAGE")), int(item["__REALTIME_TIMESTAMP"]) // 1000
        except (ValueError, KeyError, TypeError):
            continue
        if when <= since:
            continue
        line = MC_LINE.match(text)
        match = CAME.fullmatch(line[2].removeprefix("System chat: ")) if line else None  # not someone who only says it in chat
        if match:
            found.append([when, match[1], match[2]])
        elif item.get("_PID") == "1" and not line:
            found.append([when, None, "left"])
    return sorted(found, key=lambda e: e[0])


def add_visits(people, events):
    """Puts those into {name: [[from, to], ...]}. "to" is None for as long as someone is on."""
    for when, who, what in events:
        for name in [who] if who else list(people):
            visits = people.setdefault(name, [])
            still = bool(visits) and visits[-1][1] is None
            if still:  # also when they came in again without a word about leaving, after a crash
                visits[-1][1] = when
            if what == "joined":
                visits.append([when, None])
                del visits[:-MAX_VISITS]
            if not visits:
                del people[name]


def game_process(pid):
    """The game itself. Zomboid's own start script stays around and runs the game under it, so that's the biggest of them."""
    def size(one):
        try:
            with open(f"/proc/{one}/statm") as f:
                return int(f.read().split()[1])
        except (OSError, ValueError, IndexError):
            return 0
    family = [pid]
    for one in family:  # it grows on the way
        with contextlib.suppress(OSError):
            with open(f"/proc/{one}/task/{one}/children") as f:
                family += f.read().split()
    return max(family, key=size)


def process_memory(pid):
    """Memory the process really uses, and its Java limit, both in bytes."""
    used = limit = None
    if pid in ("", "0"):
        return used, limit
    pid = game_process(pid)
    try:
        with open(f"/proc/{pid}/status") as f:
            match = re.search(r"VmRSS:\s+(\d+) kB", f.read())
            used = int(match[1]) * 1024 if match else None
        with open(f"/proc/{pid}/cmdline") as f:
            match = re.search(r"-Xmx(\d+)([GgMm])", f.read())
            if match:
                limit = int(match[1]) * (1024 ** 3 if match[2] in "Gg" else 1024 ** 2)
    except OSError:
        pass
    return used, limit


class Shortage:
    """Whether a game has enough memory. Java only cleans up when it has to, so a game that's nearly at its limit for a moment is fine. It's
    short when that much is still in use after every time, for ten minutes."""
    LONG = 600

    def __init__(self):
        self.pid, self.seen = None, []

    def add(self, pid, own, now):
        if pid != self.pid or not own:
            self.pid, self.seen = pid, []
        if own:
            old = [one for one in self.seen if one[0] <= now - self.LONG][-1:]  # the last one from before then, to know that it's been that long
            self.seen = old + [one for one in self.seen if one[0] > now - self.LONG] + [(now, own["used"] / own["most"])]

    def word(self):
        if not self.seen or self.seen[-1][0] - self.seen[0][0] < self.LONG:
            return None
        least = min(part for _, part in self.seen)
        return "full" if least >= 0.95 else "close" if least >= 0.85 else None


class Pace:
    """How busy the game is, from 0 to 1. Minecraft does nearly everything in one thread, 20 times a second, so when that thread is
    working all the time, the game can't keep up. Asking the game itself would leave lines in its log every time. Zomboid is the same,
    10 times a second, in the first thread of its process, so that one has no name here."""

    def __init__(self, name="Server thread"):
        self.name = name
        self.pid = self.thread = self.before = None

    def measure(self, pid):
        """The average since the last time. None if there's nothing to compare with."""
        try:
            there = pid not in (None, "", "0")
            if there and not self.name:
                pid = game_process(pid)
            if pid != self.pid or not self.thread:
                self.pid, self.thread, self.before = pid, None if self.name or not there else pid, None
                for ident in os.listdir(f"/proc/{pid}/task") if there and self.name else []:
                    with open(f"/proc/{pid}/task/{ident}/comm") as f:
                        if f.read().strip() == self.name:
                            self.thread = ident
            if not self.thread:
                return None
            with open(f"/proc/{pid}/task/{self.thread}/stat") as f:
                parts = f.read().rpartition(")")[2].split()
            before, now = self.before, (time.monotonic(), (int(parts[11]) + int(parts[12])) / os.sysconf("SC_CLK_TCK"))
            self.before = now
            return min(1.0, (now[1] - before[1]) / (now[0] - before[0])) if before and now[0] > before[0] else None
        except OSError:
            self.thread = None
            return None


def pace_word(load, behind):
    """"behind" is when Minecraft itself said that it can't keep up."""
    return "slow" if behind or load is not None and load >= 0.95 else None if load is None else "busy" if load >= 0.7 else "smooth"


# ---------- talking to the game server ----------

def abilities(server):
    """What a server can do here, so an app or a page only shows what works. It all follows from servers.json."""
    can = games.of(server).can
    have = {"power": server.get("unit"), "count": server.get("players") in games.KINDS, "console": server.get("rcon_port"), "chat": "log" in can or "chat" in can and server.get("options_socket"),
            "rules": "rules" in can and server.get("rcon_port"), "players": "players" in can and (server.get("files_socket") or server.get("options_socket")), "files": server.get("files_socket"), "updates": server.get("updates_socket"),
            "backups": server.get("backup_unit"), "restore": server.get("restore_unit"), "times": backup_timer(server), "memory": chosen_memory(server), "copies": server.get("copy_tag"),
            "download": server.get("download_socket") and os.path.exists(server["download_socket"]), "schedule": "schedule" in can,
            "options": server.get("options_socket"), "workshop": server.get("options_socket") and server.get("workshop_socket")}
    return [name for name, there in have.items() if there] if server.get("unit") else []


def backup_timer(server):
    """The timer that starts this server's backups, if it's the one that does. Backups that cron makes can't be moved from here."""
    timer = server.get("backup_timer") or (server.get("backup_unit") or "").replace(".service", ".timer")
    return timer if timer.endswith(".timer") and os.path.exists(os.path.join(UNIT_DIR, "timers.target.wants", timer)) else None


def chosen_memory(server):
    """How much memory the game gets the next time it starts, in GB, or None if that can't be told. memory.sh writes it."""
    unit, zomboid = server.get("unit") or "", server.get("players") == "zomboid"
    found = None
    for path in (os.path.join(UNIT_DIR, unit), os.path.join(UNIT_DIR, unit + ".d", "classypanel-memory.conf")) if unit else ():
        with contextlib.suppress(OSError), open(path) as f:
            shape = r"^MemoryMax=(\d+)([GgMm])$" if zomboid else r"^ExecStart=.*\s-Xmx(\d+)([GgMm])\s"
            found = (re.findall(shape, f.read(), re.M) or [found])[-1]
    if not found:
        return None
    gb = int(found[0]) / (1 if found[1] in "Gg" else 1024) - (2 if zomboid else 0)  # Zomboid's limit has 2 GB on top of what the game gets
    return round(gb, 1) if gb > 0 else None


def memory_limit(info, limit, chosen):
    """The most memory the game may use, in bytes, also while it's off: what a running Java says ("limit"), or else what was chosen. Running
    the game takes some more on top, and that isn't in here."""
    whole = int(info["MemoryMax"]) if info.get("MemoryMax", "").isdigit() else None
    return limit or (int(chosen * 1024 ** 3) if chosen else None) or whole


def backup_hours(server):
    """The hours of the day backups run at: what was chosen on the page, or else what servers.json says the timer does."""
    timer = backup_timer(server)
    try:
        with open(os.path.join(UNIT_DIR, timer + ".d", TIMES_FILE)) as f:
            found = re.findall(r"^OnCalendar=\*-\*-\* ([0-9,]+):00:00$", f.read(), re.M)
        return sorted({int(h) for h in found[-1].split(",")})
    except (TypeError, OSError, IndexError, ValueError):
        return list(server.get("backup_hours", []))


def good_hours(hours):
    return isinstance(hours, list) and 1 <= len(hours) <= 24 and len(set(hours)) == len(hours) and \
        all(isinstance(h, int) and not isinstance(h, bool) and 0 <= h <= 23 for h in hours)


def ask_updates(path, request):
    """Ask updates.py something. Returns its answer, and the connection for what follows it."""
    sock = socket.socket(socket.AF_UNIX)
    try:
        sock.settimeout(90)
        sock.connect(path)
        sock.sendall(json.dumps(request).encode() + b"\n")
        stream = sock.makefile("rb")
        reply = json.loads(stream.readline(5_000_000))
    except (OSError, ValueError) as error:
        sock.close()
        print(f"updates: {error!r}", file=sys.stderr, flush=True)
        raise Problem("the update checker isn't answering", 502)
    if "error" in reply:
        sock.close()
        raise Problem(reply["error"], reply.get("status", 500))
    return reply, sock, stream


def ask_steam(path, request, row=None):
    """Ask workshop.py something. A download can take a while, and says how far it is on the way."""
    with contextlib.closing(socket.socket(socket.AF_UNIX)) as sock:
        try:
            sock.settimeout(900)
            sock.connect(path)
            sock.sendall(json.dumps(request).encode() + b"\n")
            with sock.makefile("rb") as stream:
                while "percent" in (reply := json.loads(stream.readline(5_000_000))):
                    if row is not None:
                        row.update(percent=reply["percent"], detail=reply["about"])
        except (OSError, ValueError) as error:
            print(f"steam: {error!r}", file=sys.stderr, flush=True)
            raise Problem("the helper for steam isn't answering", 502)
    if "error" in reply:
        raise Problem(reply["error"], reply.get("status", 500))
    return reply


def home_address():
    """This computer's address on the network at home. Nothing is sent: it only asks which way it would go."""
    with contextlib.suppress(OSError), contextlib.closing(socket.socket(socket.AF_INET, socket.SOCK_DGRAM)) as way:
        way.connect(("192.0.2.1", 9))
        return way.getsockname()[0]
    return None


def ask_helper(path, request, body=None, size=0, patience=60):
    """Send one request to files.py, with an optional upload, and return its answer."""
    try:
        with socket.socket(socket.AF_UNIX) as sock:
            sock.settimeout(patience)
            sock.connect(path)
            sock.sendall(json.dumps(request).encode() + b"\n")
            refused = False
            while size:
                chunk = body.read(min(size, 262144))
                if not chunk:
                    raise Problem("the upload was cut off", 400)
                size -= len(chunk)
                if not refused:
                    try:
                        sock.sendall(chunk)
                    except (BrokenPipeError, ConnectionResetError):
                        refused = True  # read the rest anyway, so the browser gets to see why
            with sock.makefile("rb") as stream:
                reply = json.loads(stream.read())
    except (OSError, ValueError) as error:
        print(f"files: {error!r}", file=sys.stderr, flush=True)
        raise Problem("the file helper isn't answering", 502)
    if "error" in reply:
        raise Problem(reply["error"], reply.get("status", 500))
    return reply


def rcon(port, password, commands):
    """Source RCON, which both Minecraft and Project Zomboid speak. Gives the answer to each command."""
    def send(sock, ident, kind, text):
        body = struct.pack("<ii", ident, kind) + text.encode() + b"\0\0"
        sock.sendall(struct.pack("<i", len(body)) + body)

    def receive(sock):
        size, = struct.unpack("<i", recv_exact(sock, 4))
        if not 10 <= size <= 1_000_000:
            raise ValueError("bad reply size")
        body = recv_exact(sock, size)
        ident, kind = struct.unpack("<ii", body[:8])
        return ident, kind, body[8:-2]

    with socket.create_connection(("127.0.0.1", port), timeout=5) as sock:
        sock.settimeout(10)
        send(sock, 1, 3, password)
        ident, kind, _ = receive(sock)
        if kind == 0 and ident == 1:  # some servers send an empty packet first
            ident, _, _ = receive(sock)
        if ident == -1:
            raise Problem("the server refused the console password", 502)
        replies = []
        for command in commands:
            sock.settimeout(10)
            send(sock, 2, 2, command)
            _, _, reply = receive(sock)
            part = reply
            sock.settimeout(0.5)
            while len(part) >= 4000:  # long replies arrive in pieces
                try:
                    _, _, part = receive(sock)
                except (TimeoutError, ConnectionError):
                    break
                reply += part
            replies.append(re.sub("\u00a7.", "", reply.decode("utf-8", "replace")).strip())
    return replies


# ---------- the panel ----------

class Panel:
    def __init__(self, config):
        self.config = config
        self.port = config.get("port", 8090)
        global NAME
        # the computer this runs on, as the page calls it: its own name, unless servers.json gives another
        self.name = NAME = str(config.get("name") or socket.gethostname().split(".")[0] or "classypanel")[:40]
        self.public_hosts = set(config.get("hosts", []))
        # The names Tailscale gives this computer, which only your own devices can reach. tailscale.sh adds them.
        self.tailnet_hosts = {h for h in config.get("tailnet_hosts", []) if isinstance(h, str)} - self.public_hosts
        self.hosts = {f"127.0.0.1:{self.port}", f"localhost:{self.port}"} | self.public_hosts | self.tailnet_hosts
        self.pairing = None  # the one code that signs in a new device, and until when
        self.servers = {s["id"]: s for s in config["servers"]}
        # The computers that keep copies are the same for every game: they sign in as one user, and the first one's name is written once.
        self.copies_user = next((s["user"] for s in self.servers.values() if s.get("copy_tag") and s.get("user")), "minecraft")
        first = next((s["copy_to"] for s in self.servers.values() if s.get("copy_to")), None)
        for one in self.servers.values():
            if first and one.get("copy_tag"):
                one.setdefault("copy_to", first)
        self.sessions = load_sessions()
        self.helpers = {i: h for i, h in load_state("helpers.json").items()
                        if isinstance(h, dict) and isinstance(h.get("name"), str) and h.get("role") in HELPER_ACTIONS}
        global PEOPLE
        PEOPLE = self.helpers
        self.lock = threading.Lock()
        self.login_lock = threading.Lock()
        self.action_lock = threading.Lock()
        self.jobs = {}  # the latest "back up and restart" for each server
        self.again = {}  # each server's last job that stopped because Forge's installer wasn't here
        self.renamed = {}  # when helpers gave themselves another name lately, by id
        self.countdowns = {}  # for each server that's counting down, what stops it
        self.skins, self.skin_lock, self.skins_rest = load_state("skins.json"), threading.Lock(), 0
        self.logged = {}  # what the backup and copy logs said last time
        for ident in self.servers:
            if os.path.exists(BUSY_FILE + ident):
                now = int(time.time() * 1000)
                self.jobs[ident] = {"step": "failed", "time": now, "ended": now, "steps": [], "backed_up": 0, "backup_began": 0, "error":
                                    "the panel itself was restarted halfway, so it didn't finish. check that the server is online, and "
                                    "which changes are still waiting."}
                os.remove(BUSY_FILE + ident)
        self.version = version()
        self.lists_asked = {}  # when each version's lists were last asked for
        self.updates = load_state("updates.json")
        self.limits = {}  # how many players fit, for each run of a server that says so in its settings
        self.unapplied = load_state("unapplied.json")  # the settings that were changed while the server was running
        self.wishes = load_state("when-empty.json")  # who should restart once nobody is online
        self.empty_since = {}
        self.planned = load_state("restarts.json")  # for each server, when it restarts by itself: {"day", "hour", "asked"}
        self.visits, self.visits_lock, self.visits_read = load_state("visits.json"), threading.Lock(), {}  # who came and went, see came_and_went()
        self.searching = threading.Lock()
        self.devices = load_state("devices.json")  # who gets notifications
        self.alerts = load_state("alerts.json")  # what they've been told about
        self.push_key = load_state("push-key.json").get("key")
        self.down_since, self.crashes, self.memory_since = {}, {}, None
        self.versions = {}  # what each game said it is
        self.meters, self.paces, self.peaks, self.tops, self.loads = {}, {}, {}, {}, {}  # how busy each game is, and the most players, memory and load since the last point in its history
        self.own, self.owns, self.recent, self.shortages = {}, {}, {}, {}  # the game's own part of the memory: now and the most of it. the last loads, and who has too little memory
        self.rooms_for = {}  # and the same for room_for
        self.most_known = {}  # by server, when it was worked out and the answer: see most_memory
        self.history = load_state("history.json")  # for each server, a [time, memory, players, load] for every five minutes of the last day. the load is new in 2.4.1
        self.forgotten = load_state("forgotten.json")  # for each server, the players taken off the players list, and when
        self.fell = load_state("fell.json")  # the run of each server that ended with a crash
        self.looked = {}  # how often each server had crashed when that was last looked into
        self.silent = {}  # the servers that are on without answering: which run, and since when
        self.falls, self.settled = {}, {}  # when that happened lately, and the runs whose end needs no more looking at
        self.why = load_state("why.json")  # for each server, why it last crashed: see look_into()
        self.timings = load_state("timings.json")  # for each server and step, how long its last runs took
        self.watched = {}  # for each server, the start, stop or restart that learn_power() is timing
        for server in self.servers.values():
            if not server.get("unit"):  # not built yet. install.sh restarts the panel once it is
                continue
            if server.get("updates_socket") or "workshop" in abilities(server):
                threading.Thread(target=self.check_daily, args=(server,), daemon=True).start()
            if "schedule" in games.of(server).can:
                threading.Thread(target=self.watch_empty, args=(server,), daemon=True).start()
        self.tries = {}  # wrong tries: [how many, blocked until, when the last one was], see not_too_fast()
        self.wrong_now, self.asked_alerts = {}, -ASKED_LATELY  # what's wrong, for apps that ask, and when one last did
        self.murmured, self.joining, self.door_seen = {}, {}, (None, {})  # the last is what DOOR_FILE said
        for helper in self.helpers.values():  # before 1.34.0 every moderator had the full console, so those keep it
            helper.setdefault("console", helper["role"] == "moderator")
        # Which servers the panel shows, in what order and by what name, once the owner chose: {"hidden", "removed", "order", "names", "adding"}.
        # "adding" is another server that the owner is adding: its page is there, and it isn't built yet. Once it is, servers.json has it.
        self.row = load_state("row.json")
        if (adding := self.row.pop("adding", None)) and ANOTHER.fullmatch(str(adding)) and adding not in self.servers:
            self.servers[adding] = draft(adding)
        # What was said about a server that's gone doesn't go to the next one with its number.
        # One in the trash keeps its name, for when it's put back.
        kept = {*self.servers, *(one["id"] for one in in_trash()[0])}
        self.timings = {ident: steps for ident, steps in self.timings.items() if ident in kept and isinstance(steps, dict)}  # before 2.18.0 all servers shared one time for each step
        self.row = {key: [i for i in value if i in self.servers] if isinstance(value, list) else {i: name for i, name in value.items() if i in kept} if isinstance(value, dict) else value
                    for key, value in self.row.items()}
        if adding in self.servers and not self.servers[adding].get("draft"):
            self.save_row()  # it's built, so it isn't being added any more. Otherwise it would come back as a page once it's taken out
        self.given = {i: (s["tab"], s["name"]) for i, s in self.servers.items()}  # what servers.json calls them
        self.name_servers()
        self.far = load_state("far.json")  # for each server, how friends outside this home get in, see from_anywhere()
        self.far_lock, self.far_renewed = threading.Lock(), {}
        self.rooms, self.wholes, self.measured = {}, {}, {}  # what the worlds take, and for another server its whole folder, without its backups
        self.forget_servers(in_trash()[1])
        self.known = load_state("known.json")  # devices someone signed in on before: [whose, last used], by fingerprint
        self.release = load_state("release.json")  # the newest signed classypanel on GitHub, when it was last asked
        threading.Thread(target=self.watch, daemon=True).start()
        if any(s.get("updates_socket") for s in self.servers.values()):
            threading.Thread(target=self.check_release_now_and_then, daemon=True).start()

    # sign-in

    def login(self, password, name="", code="", device="", door=False):
        """The owner signs in with the password alone, a helper with their name too. With two-step on, a code after it.
        At the friends' door only helpers can, and wrong tries there don't count against anyone at home."""
        if door and not name.strip():
            raise Problem("type your name too. the owner signs in at home.", 403)
        with self.login_lock:
            with self.lock:
                asked = self.who_is(name) if name.strip() else ""
            tries = self.device_key(device, asked) or ("door passwords" if door else "passwords")
            self.not_too_fast(tries)
            if not password_file():
                raise Problem("this panel has no owner yet. set it up first.", 409)
            who = ""
            if name.strip():
                with self.lock:
                    who = self.who_is(name) or ""
                    who = who if who and self.helpers[who].get("hash") else ""
                good = check_hash(password, self.helpers[who]["hash"] if who else None)
            else:
                good = check_password(password)
            if not good:
                self.wrong(tries)
                if door:  # not the name: what strangers type isn't for the logs
                    self.murmur("someone typed a wrong password at the friends' door")
                else:
                    with self.lock:  # only the name of someone who's here. anything else could be a password in the wrong box
                        whose = (self.helpers.get(asked) or {}).get("name") if asked else None
                    note(None, "someone typed a wrong password" + (f" for {whose}" if whose else " with a name that isn't here" if name.strip() else ""), True)
                raise Problem("wrong name or password" if name.strip() else "wrong password", 403)
            self.second_step(who, code, tries)
            self.right(tries)
            if door and not self.fit_for_door(who):
                raise Problem("your sign-in isn't strong enough for this address. ask the owner for a new invite link.", 403)
        return self.new_session(who)

    def fit_for_door(self, who):
        """Is this helper's way of signing in good enough for the internet? A passkey, two steps, or for a viewer a long password."""
        helper = self.helpers.get(who) or {}
        return bool(helper.get("passkeys") or helper.get("strong") and helper["role"] == "viewer" or
                    (load_state(TWO_STEP_FILE).get(who) or {}).get("secret"))

    def second_step(self, who, code, tries):
        """The code from an authenticator app, for an account that has two-step sign-in on. Call it holding login_lock."""
        steps = load_state(TWO_STEP_FILE)  # read each time, so the terminal can switch it off: see two_step_off()
        mine = steps.get(who or OWNER_KEY) or {}
        if not mine.get("secret"):
            return
        if not code.strip():
            raise Problem("type the 6-digit code from your authenticator app", 401, code_needed=True)
        step = code_step(mine["secret"], code, mine.get("last", 0))
        if step is None:
            self.wrong(tries)
            note(None, "someone typed a wrong two-step code", True)
            raise Problem("that code isn't right. it changes every 30 seconds, so type the one showing now.", 403, code_needed=True)
        mine["last"] = step  # each code works once
        steps[who or OWNER_KEY] = mine
        save_state(TWO_STEP_FILE, steps)

    def two_step(self, me, body, door=False):
        """Turning two-step sign-in on or off, for the account that's signed in."""
        what, key = body.get("do"), me["id"] or OWNER_KEY
        if what not in ("status", "start", "confirm", "off"):
            raise Problem("bad request", 400)
        with self.login_lock:
            steps = load_state(TWO_STEP_FILE)
            mine = steps.get(key) or {}
            if what == "status":
                return {"on": bool(mine.get("secret"))}
            if what == "start":
                if mine.get("secret"):
                    raise Problem("two-step sign-in is already on", 409)
                secret = base64.b32encode(secrets.token_bytes(20)).decode()
                steps[key] = {"pending": secret}
                save_state(TWO_STEP_FILE, steps)
                return {"on": False, **self.two_step_card(me["name"], secret)}
            helper = self.helpers.get(me["id"]) or {}
            if what == "off" and door and not helper.get("passkeys") and not (helper.get("strong") and me["role"] == "viewer"):
                raise Problem("you need it to sign in at this address, so it stays on.", 409)
            tries = "account " + key  # they're signed in, so only their own tries count
            self.not_too_fast(tries)
            secret = mine.get("pending" if what == "confirm" else "secret")
            if not secret:
                raise Problem("start again: there's nothing to confirm" if what == "confirm" else "two-step sign-in is already off", 409)
            step = code_step(secret, str(body.get("code", "")), mine.get("last", 0))
            if step is None:
                self.wrong(tries)
                raise Problem("that code isn't right. it changes every 30 seconds, so type the one showing now.", 403)
            self.right(tries)
            if what == "confirm":
                steps[key] = {"secret": secret, "last": step}
            else:
                steps.pop(key)
            save_state(TWO_STEP_FILE, steps)
        note(None, "turned two-step sign-in " + ("on" if what == "confirm" else "off"))
        return {"on": what == "confirm"}

    def two_step_card(self, name, secret):
        """What an authenticator app needs to know, as text, as a link and as a code to scan."""
        uri = f"otpauth://totp/{quote(f'classypanel ({self.name}): {name}')}?secret={secret}&issuer=classypanel&digits=6&period=30"
        return {"secret": " ".join(secret[i:i + 4] for i in range(0, len(secret), 4)), "uri": uri, "qr": qr.rows(uri)}

    # Wrong tries are counted apart: for each device someone signed in on before, for each account that's signed in, and
    # together for everyone else, with passwords and codes apart too. So a stranger can't block the people who belong here.
    # What everyone else got wrong isn't forgotten when one of them signs in, only after an hour without a wrong try.

    def not_too_fast(self, tries):
        count, until, last = self.tries.get(tries, (0, 0, 0))
        now = time.monotonic()
        if until > now:
            raise Problem(f"too many tries. wait {int(until - now) + 1} seconds.", 429)
        if count and now - last > FORGET_TRIES:
            del self.tries[tries]

    def wrong(self, tries):
        count, now = self.tries.get(tries, (0,))[0] + 1, time.monotonic()
        self.tries[tries] = (count, now + min(30 * 2 ** min(count - 5, 10), 900) if count >= 5 else 0, now)

    def right(self, tries):
        if tries not in ("passwords", "codes", "door passwords"):
            self.tries.pop(tries, None)

    def device_key(self, device, who):
        """What this device's own wrong tries are counted under, if that account signed in on it before."""
        key = session_key(device) if device and password_file() else ""
        with self.lock:
            return "device " + key if key in self.known and self.known[key][0] == who else ""

    def remember(self, token, device):
        """After a sign-in: a new device cookie, or nothing if this device has the right one already."""
        with self.lock:
            session, now = self.sessions.get(session_key(token)), int(time.time())
            if not session:  # signed out meanwhile
                return ""
            who = session[1]
            key = session_key(device) if device else ""
            fresh = "" if key in self.known and self.known[key][0] == who else secrets.token_urlsafe(32)
            self.known[session_key(fresh) if fresh else key] = [who, now]
            mine = sorted((k for k, v in self.known.items() if v[0] == who), key=lambda k: self.known[k][1], reverse=True)
            for old in mine[MAX_DEVICES:]:
                del self.known[old]
            save_state("known.json", self.known)
        return fresh

    def invited(self, code):
        """Whose invite code this is, if it still works. Call it holding self.lock."""
        digest, now = invite_digest(code), time.time()
        return next((i for i, h in self.helpers.items() if h.get("invite") and hmac.compare_digest(h["invite"], digest)
                     and h.get("invite_until", 0) > now), "")

    # Through the door, wrong invite codes aren't counted: there are 787,662,783,788,549,761 codes, so nobody guesses one,
    # and a limit for everyone together would only let a stranger keep the real ones out.

    def invite(self, code):
        """What a link's page says before someone joins: who it's for. Looking doesn't use it up."""
        with self.lock:
            helper = dict(self.helpers.get(self.invited(code)) or {})
        if not helper:
            self.murmur("someone tried an invite link that doesn't work")
            raise Problem("this link doesn't work any more. joined with it before? then sign in here. if not, ask for a new one.", 403)
        return {"name": helper["name"], "role": helper["role"], "host": self.name, "letters": WITH_CODE if helper["role"] == "moderator" else ALONE, "named": is_theirs(helper)}

    def join(self, code, password, app_code="", door=False, name=""):
        """A helper's first visit: the invite code the owner gave them, the password they choose, and their name if they want another one.
        At the friends' door it has to be a better one, and a moderator adds an authenticator app too."""
        with self.login_lock:
            if not door:
                self.not_too_fast("codes")
            with self.lock:
                who = self.invited(code)
                helper = dict(self.helpers.get(who) or {})
            if not who:
                if door:
                    self.murmur("someone tried an invite link that doesn't work")
                    raise Problem("this link doesn't work any more. joined with it before? then sign in here. if not, ask for a new one.", 403)
                self.wrong("codes")
                note(None, "someone typed a wrong invite code", True)
                raise Problem("that invite code isn't right, or it's too old. ask the owner for a new one.", 403)
            with self.lock:
                name = self.fit_name(name or helper["name"], who)
            two_steps, step = door and helper["role"] == "moderator", None
            least = (WITH_CODE if two_steps else ALONE) if door else 10
            if not least <= len(password) <= 200:
                raise Problem(f"the password needs at least {least} letters", 400)
            if door and (too_common(password, helper["name"], self.name) or too_common(password, name, self.name)):
                raise Problem("that password is too easy to guess. a few random words work well.", 400)
            if two_steps:
                digest = invite_digest(code)
                self.joining = {i: v for i, v in self.joining.items() if v[0] == (self.helpers.get(i) or {}).get("invite")}
                _, secret = self.joining.setdefault(who, (digest, base64.b32encode(secrets.token_bytes(20)).decode()))
                if not app_code.strip():
                    raise Problem("add this to an authenticator app, then type the code it shows", 409, two_step=self.two_step_card(name, secret))
                step = code_step(secret, app_code, 0)
                if step is None:
                    raise Problem("that code isn't right. it changes every 30 seconds, so type the one showing now.", 403)
            salt = secrets.token_bytes(16)
            more = {"hash": f"{salt.hex()} {hash_password(password, salt).hex()}", "strong": len(password) >= ALONE}
            if step is not None:  # first, so there's never a moment without it
                steps = load_state(TWO_STEP_FILE)
                steps[who] = {"secret": secret, "last": step}
                save_state(TWO_STEP_FILE, steps)
            self.let_in(who, code, more, "a password and a code" if two_steps else "a password", name)
        return self.new_session(who)

    def let_in(self, who, code, more, how, name=""):
        """The invite is used up, and they're a helper now. Call it holding login_lock."""
        with self.lock:
            helper = self.helpers.get(who)
            if not helper or self.invited(code) != who:  # removed, or a new code, meanwhile
                raise Problem("that invite code isn't right any more. ask the owner for a new one.", 403)
            name, before = self.fit_name(name or helper["name"], who), helper["name"]
            self.sign_out(who)  # whoever had this account before the invite
            self.call(who, name)
            helper.update(more, joined=int(time.time() * 1000), how=how)
            helper.pop("invite", None)
            helper.pop("invite_until", None)
            self.joining.pop(who, None)
            save_state("helpers.json", self.helpers)
            role = helper["role"]
        if name != before:
            note(None, f"changed their name from {before} to {name}", who=f"{who}/{name}")
        note(None, f"joined as a {role}, with {how}", who=f"{who}/{name}")
        # Someone else may have opened the link first, so the owner should hear about it. It asks the internet, so nobody waits for it.
        threading.Thread(target=self.push, args=("joined", f"{name} joined", f"{name} can use the panel now, as a {role}. Wasn't it them? Remove them in settings."), daemon=True).start()

    def passkey(self, body, host, app=""):
        """Joining or signing in at the friends' door with a passkey. Each takes two questions: "join" then "joined",
        or "start" then "finish". Gives an answer for the page, or the new session's token."""
        what, address, origin = body.get("do"), host.rpartition(":")[0], "https://" + host.removesuffix(":443")
        code = str(body.get("code", ""))[:100]
        if what == "start":
            return {"challenge": passkey.challenge("sign in"), "host": address}, None
        if what == "join":
            self.invite(code)
            with self.lock:
                who = self.invited(code)
                name = self.fit_name(body.get("name") or (self.helpers.get(who) or {}).get("name", ""), who)
            return {"challenge": passkey.challenge("join " + invite_digest(code)), "host": address, "panel": self.name, "name": name,
                    "id": passkey.text(who.encode()), "kinds": passkey.KINDS}, None
        with self.login_lock:
            try:
                if what == "joined":
                    self.invite(code)
                    with self.lock:
                        who = self.invited(code)
                    kept = passkey.new(body, "join " + invite_digest(code), address, origin, app)
                    if self.passkey_owner(kept["id"])[0]:
                        raise passkey.Refused("that passkey is in use already")
                    self.let_in(who, code, {"passkeys": [{**kept, "added": int(time.time() * 1000)}]}, "a passkey", body.get("name") or "")
                elif what == "finish":
                    who, kept = self.passkey_owner(str(body.get("id", "")))
                    if not who:
                        raise passkey.Refused("this panel doesn't know that passkey any more. ask the owner for a new link.")
                    count = passkey.check(body, kept, "sign in", address, origin, app)
                    with self.lock:
                        if kept not in (self.helpers.get(who) or {}).get("passkeys", []):  # removed meanwhile
                            raise passkey.Refused("this panel doesn't know that passkey any more. ask the owner for a new link.")
                        if kept["count"] != count:
                            kept["count"] = count
                            save_state("helpers.json", self.helpers)
                else:
                    raise Problem("bad request", 400)
            except passkey.Refused as no:
                raise Problem(str(no) + (" ask the owner for a new link." if isinstance(no, passkey.Copied) else ""), 403)
        return {"ok": True}, self.new_session(who)

    def passkey_owner(self, ident):
        with self.lock:
            return next(((i, k) for i, h in self.helpers.items() for k in h.get("passkeys", []) if k["id"] == ident), ("", None))

    # The owner's own passkeys, for everywhere but the friends' door. A passkey belongs to the name in the address it was made at: that's
    # what keeps a fake copy of the page from using it. So each address has its own, and at the others the password works as ever.

    def passkey_place(self, host):
        """The name a passkey made at this address belongs to, and what the browser calls the page. An address that's a number can't have any."""
        name = host.partition(":")[0]
        if host in self.tailnet_hosts | self.public_hosts:
            return name, "https://" + host.removesuffix(":443")
        return (name, "http://" + host) if name == "localhost" else ("", "")

    def owner_passkeys(self, place=None):
        """All of them, or the ones for one place. Read each time, so the terminal can remove them: see passkeys_off()."""
        kept = load_state(PASSKEY_FILE).get(OWNER_KEY)
        return [k for k in kept if place is None or k["host"] == place] if isinstance(kept, list) else []

    def owner_passkey(self, body, host, app=""):
        """Signing in with one: "start", then "finish". Gives an answer for the page, or the new session's token."""
        what, (place, origin) = body.get("do"), self.passkey_place(host)
        if what not in ("start", "finish"):
            raise Problem("sign in first", 401)
        gone = "this panel doesn't know that passkey any more. sign in with your password."
        with self.login_lock:
            kept = self.owner_passkeys()
            here = [k for k in kept if place and k["host"] == place]
            if not here or not password_file():
                raise Problem("there's no passkey for this address yet. sign in with your password.", 409)
            if what == "start":
                return {"challenge": passkey.challenge("owner"), "host": place, "ids": [k["id"] for k in here]}, None
            one = next((k for k in here if k["id"] == body.get("id")), None)
            if not one:
                raise Problem(gone, 403)
            try:
                count = passkey.check(body, one, "owner", place, origin, app)
            except passkey.Refused as no:
                note(None, "someone tried a passkey that didn't work", True)
                raise Problem(str(no) + (" sign in with your password, remove it in settings and add a new one." if isinstance(no, passkey.Copied) else ""), 403)
            one["count"], one["used"] = count, int(time.time() * 1000)
            save_state(PASSKEY_FILE, {OWNER_KEY: kept})
            return {"ok": True}, self.new_session()

    def own_passkeys(self, body, host, app=""):
        """The owner's list of them: "status", "new" (with the password) then "add", or "remove"."""
        what, (place, origin) = body.get("do"), self.passkey_place(host)
        if what not in ("status", "new", "add", "remove"):
            raise Problem("bad request", 400)
        with self.login_lock:
            kept = self.owner_passkeys()
            if what in ("new", "add"):
                if not place:
                    raise Problem("this address can't have a passkey. open the panel at its https address.", 409)
                if len(kept) >= MAX_PASSKEYS:
                    raise Problem("that's as many passkeys as fit. remove one first.", 409)
            if what == "new":
                try:
                    passkey.ready()
                except passkey.Refused as no:
                    raise Problem(str(no), 409)
                # Being signed in isn't enough: someone with your unlocked phone would have a way in that stays.
                tries = "account " + OWNER_KEY
                self.not_too_fast(tries)
                if not check_password(str(body.get("password", ""))[:1000]):
                    self.wrong(tries)
                    note(None, "someone typed a wrong password, to add a passkey", True)
                    raise Problem("that isn't your password", 403)
                self.right(tries)
                return {"challenge": passkey.challenge("new for the owner"), "host": place, "panel": self.name, "name": "owner", "id": passkey.text(OWNER_KEY.encode()),
                        "kinds": passkey.KINDS, "ids": [k["id"] for k in kept if k["host"] == place]}
            if what == "add":
                try:
                    made = passkey.new(body, "new for the owner", place, origin, app)
                except passkey.Refused as no:
                    raise Problem(str(no), 403)
                if any(k["id"] == made["id"] for k in kept):
                    raise Problem("that passkey is here already", 409)
                name = re.sub(r"[^a-z ]", "", str(body.get("name")))[:30] or "device"
                kept.append({**made, "host": place, "name": name, "added": int(time.time() * 1000)})
                save_state(PASSKEY_FILE, {OWNER_KEY: kept})
                note(None, f"added a passkey ({name})")
            if what == "remove":
                left = [k for k in kept if k["id"] != body.get("id")]
                if len(left) == len(kept):
                    raise Problem("that passkey is gone already", 409)
                kept = left
                save_state(PASSKEY_FILE, {OWNER_KEY: kept})
                note(None, "removed a passkey")
        return {"here": place, "others": sorted({h.partition(":")[0] for h in self.tailnet_hosts | self.public_hosts} - {place}),
                "passkeys": [{**{k: one[k] for k in ("id", "host", "name", "added")}, "used": one.get("used")} for one in kept]}

    def setup_open(self):
        """A new panel waits for its owner: nobody has chosen a password, and install.sh left a code."""
        return not password_file() and os.path.exists(SETUP_FILE)

    def claim(self, code, password):
        """The first-run page: the code from install.sh, and the owner's password. Then they're signed in."""
        with self.login_lock:
            self.not_too_fast("codes")
            if not self.setup_open():
                raise Problem("this panel already has an owner. sign in instead.", 409)
            try:
                with open(SETUP_FILE) as f:
                    wanted = f.read()
            except OSError:
                raise Problem("the setup code can't be read. run install.sh again.", 500)
            plain = lambda text: re.sub(r"[^A-Z0-9]", "", text.upper())
            if not plain(wanted) or not hmac.compare_digest(plain(code), plain(wanted)):
                self.wrong("codes")
                note(None, "someone typed a wrong setup code", True)
                raise Problem("that isn't the code the installer showed. lost it? type this on the server: sudo cat /etc/classypanel/setup-code", 403)
            if not 10 <= len(password) <= 200:
                raise Problem("the password needs at least 10 letters", 400)
            salt = secrets.token_bytes(16)
            try:  # only one can win, even if two pages try at once
                with open(os.open(OWNER_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
                    f.write(f"{salt.hex()} {hash_password(password, salt).hex()}\n")
            except FileExistsError:
                raise Problem("this panel already has an owner. sign in instead.", 409)
            if self.owner_passkeys():  # of an owner from before
                save_state(PASSKEY_FILE, {})
        note(None, "set up the panel", who=OWNER_KEY)
        return self.new_session()

    def change_password(self, old, new):
        """The owner picks another password. Like the one from the terminal it signs everyone out, and this device in again."""
        with self.login_lock:
            tries = "account " + OWNER_KEY
            self.not_too_fast(tries)
            if not check_password(old):
                self.wrong(tries)
                note(None, "someone typed a wrong password, to change it", True)
                raise Problem("that isn't your password now", 403)
            self.right(tries)
            if not 10 <= len(new) <= 200:
                raise Problem("the password needs at least 10 letters", 400)
            salt = secrets.token_bytes(16)
            # The panel can't write over the one from the terminal. So this says which one it takes the place of.
            line = f"{salt.hex()} {hash_password(new, salt).hex()}" + (f" {file_digest(PASSWORD_FILE)}" if os.path.exists(PASSWORD_FILE) else "")
            temp = OWNER_FILE + ".new"
            with open(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
                f.write(line + "\n")
                f.flush()
                os.fsync(f.fileno())
            os.replace(temp, OWNER_FILE)
        note(None, "changed the password")
        return self.new_session()

    def new_session(self, who=""):
        """Signs in the owner, or with who, one of the helpers."""
        token = secrets.token_urlsafe(32) + app_mark(getattr(WHO, "app", ""))
        now = time.time()
        with self.lock:
            self.sessions = {t: e for t, e in self.sessions.items() if e[0] > now}
            self.sessions[session_key(token)] = [now + SESSION_SECONDS, who]
            save_state("sessions.json", self.sessions)
            name = self.helpers[who]["name"] if who else ""
        note(None, "signed in", who=f"{who}/{name}" if who else OWNER_KEY)
        return token

    def me(self, token, door=False):
        """Who this is: the owner, a helper with their role, or None if they aren't signed in. At the friends' door it's never the owner."""
        if not token or not password_file():
            return None
        with self.lock:
            until, who = self.sessions.get(session_key(token), (0, ""))
            if until <= time.time():
                return None
            if not who:
                return None if door else {"id": "", "name": "owner", "role": "owner"}
            helper = self.helpers.get(who)
            if not helper or not (helper.get("hash") or helper.get("passkeys")) or door and not self.fit_for_door(who):
                return None
            return {"id": who, "name": helper["name"], "role": helper["role"], "console": helper["role"] == "moderator" and helper.get("console") is True}

    def allowed(self, me, ident, action, body):
        """A moderator without the full console can still talk to players and look after them. The console could make anyone an operator,
        and an operator can stop the server from inside the game, so the stop button comes along with it."""
        if me["role"] != "moderator" or me["console"]:
            return
        typed = str(body.get("command")).strip().removeprefix("/")
        talk = typed == "list" or re.fullmatch(r"say\s+.+", typed) and "chat" in games.of(self.server(ident)).can
        if action == "command" and not talk:
            raise Problem("the owner hasn't given you the full console. you can still use the chat.", 403)
        if action == "player" and str(body.get("do")) in CONSOLE_PLAYERS:
            raise Problem("the owner hasn't given you the full console, and this is part of it.", 403)
        if action == "stop":
            raise Problem("the owner hasn't given you the full console, and stopping the server is part of it. you can restart it.", 403)
        if action == "start" and body.get("instead"):
            raise Problem("the owner hasn't given you the full console, and turning a server off is part of it.", 403)

    def renew(self, token):
        """Using the panel keeps you signed in. True if the browser has to hear about it, which is once a day at most."""
        key, until = session_key(token), time.time() + SESSION_SECONDS
        with self.lock:
            then, who = self.sessions.get(key, (until, ""))
            if until - then < 86400:
                return False
            self.sessions[key] = [until, who]
            save_state("sessions.json", self.sessions)
        return True

    # helpers

    def fit_name(self, name, ident=""):
        """A name for someone who gets access. They can sign in with it, and the history uses it, so it's nobody else's. Call it holding self.lock."""
        name = " ".join(str(name).split())
        if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_ .-]{0,29}", name):
            raise Problem("a name needs up to 30 letters, numbers, spaces, dots, dashes or underscores", 400)
        if ident and self.helpers[ident]["name"] == name:
            return name
        others = [h for i, h in self.helpers.items() if i != ident]
        taken = NO_NAMES | {h["name"] for h in others}
        if doer() != OWNER_KEY:  # an earlier name still signs its person in, so only the owner can give it to someone else
            taken |= {old for h in others for old in h.get("before", [])}
        if plain_name(name) in map(plain_name, taken):
            raise Problem("that name is taken. pick another one.", 409)
        return name

    def who_is(self, name):
        """Whose name this is, or None. Someone's earlier names work too, until somebody else takes them: whoever's name was changed
        can still sign in with the one they know. Call it holding self.lock."""
        name = name.strip().lower()
        return next((i for i, h in self.helpers.items() if h["name"].lower() == name), None) or \
            next((i for i, h in self.helpers.items() if name in h.get("before", [])), None)

    def call(self, ident, name):
        """Gives someone another name. Call it holding self.lock, and save it after."""
        for one in self.helpers.values():
            one["before"] = [old for old in one.get("before", []) if old != name.lower()]
        helper = self.helpers[ident]
        if helper["name"].lower() != name.lower():
            helper["before"] = [*helper.get("before", []), helper["name"].lower()][-5:]
        helper["name"] = name

    def rename(self, ident, name):
        """Someone who helps gives themselves another name. Until they've joined, the owner can still fix the one on the invite."""
        with self.lock:
            helper = self.helpers.get(ident)
            if not helper:
                raise Problem("that person isn't there any more", 404)
            if doer() == OWNER_KEY and is_theirs(helper):
                raise Problem("they've joined, so only they can change their name", 403)
            name, before = self.fit_name(name, ident), helper["name"]
            if name == before:
                return name
            if doer() != OWNER_KEY:  # each one is in the history, and nobody needs this often
                lately = [when for when in self.renamed.get(ident, []) if when > time.time() - 3600]
                if len(lately) >= 5:
                    raise Problem("that's a lot of names in an hour. try again later.", 429)
                self.renamed[ident] = [*lately, time.time()]
            self.call(ident, name)
            save_state("helpers.json", self.helpers)
        if (doer() or "").startswith(ident):
            note(None, f"changed their name from {before} to {name}")
        else:
            note(None, f"changed the name of {before} to {name}")
        return name

    def choices(self):
        """The servers someone can be invited for: what's built and on the owner's list."""
        return [s for s in self.in_order() if s.get("unit") and s["id"] not in self.row.get("removed", [])]

    def helpers_now(self):
        """What the owner's page shows. "all" is empty as long as there's nothing to choose."""
        with self.lock:
            here, people = self.choices(), list(self.helpers.values())
        choose = len(here) > 1 or any(not self.sees(h, s) for h in people for s in here)
        return {"helpers": self.helper_list(), "all": [{"id": s["id"], "tab": s["tab"]} for s in here] if choose else []}

    def chosen_servers(self, wanted, helper):
        """What the owner picked for someone, checked. One that's off the list or in the trash right now isn't on the page, so it stays the way it was."""
        here = [s["id"] for s in self.choices()]
        if not isinstance(wanted, list) or not wanted or any(not isinstance(one, str) or one not in here for one in wanted):
            raise Problem("bad request", 400)
        before = helper.get("servers")
        before = before if isinstance(before, list) else [s["id"] for s in self.servers.values() if self.sees(helper, s)] if helper else []
        return [one for one in here if one in wanted] + [one for one in before if one not in here]

    def helper_list(self):
        now, here = time.time(), self.choices()
        return sorted(({"id": i, "name": h["name"], "role": h["role"], "servers": [s["id"] for s in here if self.sees(h, s)], "added": h.get("added"), "joined": h.get("joined"), "named": is_theirs(h), "how": h.get("how"),
                        "console": h["role"] == "moderator" and h.get("console") is True,
                        "invited": bool(h.get("invite")) and h.get("invite_until", 0) > now, "expired": bool(h.get("invite")) and h.get("invite_until", 0) <= now,
                        "invite_until": int(h.get("invite_until", 0) * 1000) or None}
                       for i, h in self.helpers.items()), key=lambda h: h["name"].lower())

    def manage_helpers(self, body):
        """The owner's list of helpers: add one (with an invite code), give one a new code, change a role, or remove one."""
        what, ident, role = body.get("do"), str(body.get("id", "")), body.get("role")
        if what == "list":
            return {**self.helpers_now(), "roles": sorted(HELPER_ACTIONS), "door": self.door_host()}
        if what == "add":
            if role not in HELPER_ACTIONS:
                raise Problem("bad request", 400)
            with self.lock:
                name = self.fit_name(body.get("name", ""))
                if len(self.helpers) >= MAX_HELPERS:
                    raise Problem(f"that's {MAX_HELPERS} people already. remove one first.", 409)
                servers = {"servers": self.chosen_servers(body["servers"], {})} if "servers" in body else {}
                here = self.choices()
                if not servers and here and not any(self.sees({}, s) for s in here):  # only another one is left, so that's what they're invited for
                    servers = {"servers": [s["id"] for s in here]}
                ident, code = secrets.token_hex(6), invite_code()
                for one in self.helpers.values():  # someone had this name before
                    one["before"] = [old for old in one.get("before", []) if old != name.lower()]
                self.helpers[ident] = {**servers, "name": name, "role": role, "added": int(time.time() * 1000), "console": False,
                                       "invite": invite_digest(code), "invite_until": time.time() + invite_seconds(role)}
                save_state("helpers.json", self.helpers)
            note(None, f"invited <{ident}/{name}> as a {role}")
            return {"code": code, "link": self.invite_link(code), "id": ident, **self.helpers_now()}
        with self.lock:
            helper = self.helpers.get(ident)
        if not helper:
            raise Problem("that person isn't there any more", 404)
        person = f"<{ident}/{helper['name']}>"
        if what == "name":
            self.rename(ident, body.get("name", ""))
            return self.helpers_now()
        if what == "invite":  # a lost password, or a code that ran out: the old password and passkey stop working
            code = invite_code()
            with self.lock:
                helper["named"] = is_theirs(helper)
                for old in ("hash", "strong", "passkeys", "joined", "how"):
                    helper.pop(old, None)
                helper.update(invite=invite_digest(code), invite_until=time.time() + invite_seconds(helper["role"]))
                self.sign_out(ident)
                self.forget_two_step(ident)
                save_state("helpers.json", self.helpers)
            note(None, f"made a new invite for {person}")
            return {"code": code, "link": self.invite_link(code), "id": ident, **self.helpers_now()}
        if what == "console":
            on = body.get("on")
            if not isinstance(on, bool) or helper["role"] != "moderator":
                raise Problem("bad request", 400)
            with self.lock:
                helper["console"] = on
                save_state("helpers.json", self.helpers)
            note(None, f"gave {person} the console" if on else f"took the console from {person}")
            return self.helpers_now()
        if what == "servers":
            with self.lock:
                helper["servers"] = self.chosen_servers(body.get("servers"), helper)
                save_state("helpers.json", self.helpers)
                names = [s["tab"] for s in self.choices() if self.sees(helper, s)]
            note(None, f"let {person} see {' and '.join(names)}")
            return self.helpers_now()
        if what == "role":
            if role not in HELPER_ACTIONS:
                raise Problem("bad request", 400)
            with self.lock:
                if helper["role"] != role:
                    helper.update(role=role, console=False)
                    if helper.get("invite"):  # a link that's out gets the new role's time, if that's shorter
                        helper["invite_until"] = min(helper.get("invite_until", 0), time.time() + invite_seconds(role))
                save_state("helpers.json", self.helpers)
            note(None, f"made {person} a {role}")
            return self.helpers_now()
        if what == "remove":
            with self.lock:
                self.helpers.pop(ident, None)
                self.sign_out(ident)
                self.forget_two_step(ident)
                save_state("helpers.json", self.helpers)
            note(None, f"took away the access of {person}")
            self.shut_if_empty()
            return self.helpers_now()
        raise Problem("bad request", 400)

    def invite_link(self, code):
        """The link that lets someone in, when the friends' door is open. What's after the # stays in their browser."""
        host = None if self.door_busy() else self.door_host()  # it may be closing right now
        return f"https://{host.removesuffix(':443')}/#join={code}" if host else None

    def forget_two_step(self, who):
        steps = load_state(TWO_STEP_FILE)
        if steps.pop(who, None) is not None:
            save_state(TWO_STEP_FILE, steps)

    def sign_out(self, who):
        """Every device of that helper. Call it holding self.lock."""
        self.sessions = {t: e for t, e in self.sessions.items() if e[1] != who}
        self.known = {k: v for k, v in self.known.items() if v[0] != who}
        save_state("sessions.json", self.sessions)
        save_state("known.json", self.known)

    # pairing: a phone or computer scans a code on a page that's already signed in, and it's signed in too

    def pair_address(self):
        """Where a new device opens the panel: Tailscale's name for this computer first, then the Cloudflare one."""
        for kind, hosts in (("tailscale", self.tailnet_hosts), ("cloudflare", self.public_hosts)):
            if hosts:
                return kind, sorted(hosts)[0]
        return None, None

    def pairing_code(self, body):
        """The owner's: status, new (a code that works once, for ten minutes) or cancel."""
        what = body.get("do")
        if what not in ("status", "new", "cancel"):
            raise Problem("bad request", 400)
        kind, host = self.pair_address()
        answer = {"kind": kind, "host": host, "setup": tailscale_command()}
        with self.lock:
            if what == "cancel" and self.pairing:
                self.pairing = None
                note(None, "cancelled a pairing code")
            if what == "new":
                if not host:
                    raise Problem("nothing reaches this panel from outside yet. set up tailscale first.", 409)
                code = secrets.token_urlsafe(18)
                self.pairing = [hashlib.sha256(code.encode()).hexdigest(), time.time() + PAIR_SECONDS]
                url = f"https://{host}/#pair={code}"
                answer.update(url=url, qr=qr.rows(url))
            if self.pairing and self.pairing[1] <= time.time():
                self.pairing = None
            answer["until"] = int(self.pairing[1] * 1000) if self.pairing else None
        if what == "new":
            note(None, "made a pairing code")
        return answer

    def pair(self, code):
        """A new device, with the code from the owner's screen: it's signed in as the owner. The code works once."""
        with self.login_lock:
            self.not_too_fast("codes")
            digest = hashlib.sha256(code.encode()).hexdigest()
            with self.lock:
                wanted, until = self.pairing or ("", 0)
                good = wanted and until > time.time() and hmac.compare_digest(digest, wanted)
                if good:
                    self.pairing = None
            if not good:
                self.wrong("codes")
                note(None, "someone tried a pairing code that wasn't right", True)
                raise Problem("that code has been used, or it's more than ten minutes old. make a new one in settings.", 403)
        note(None, "a new device was paired", who="")
        return self.new_session()

    def logout(self, token):
        with self.lock:
            if self.sessions.pop(session_key(token), None):
                save_state("sessions.json", self.sessions)

    # reading

    def server(self, ident):
        server = self.servers.get(ident)
        if not server or not self.shown_now(server):
            raise Problem("no such server", 404)
        return server

    def sees(self, helper, server):
        """Is this server for this helper? The owner chooses that. Until then it's the first one of each game, and never another one that was added."""
        chosen = helper.get("servers")
        return server["id"] in chosen if isinstance(chosen, list) else not games.mark(server)

    def may_see(self, me, server):
        return (me or {}).get("role") == "owner" or self.sees(self.helpers.get((me or {}).get("id")) or {}, server)

    def shown_now(self, server):
        """Whether the one who's asking may know about this server. The panel's own work may."""
        me = getattr(WHO, "me", None)
        return not me or self.may_see(me, server)

    def called(self, server):
        """Its name, in what everyone reads who can see some other server."""
        return server["name"] if all(self.sees(helper, server) for helper in list(self.helpers.values())) else "another server"

    def about(self, me=None):
        """What this panel is and what its servers can do. API.md says what an app can count on."""
        return {"api": API, "version": self.version, "name": self.name, "me": me, "servers": [
            {"id": s["id"], "tab": s["tab"], "name": s["name"], "game": s.get("players") or s["id"], "installed": bool(s.get("unit")), "hidden": self.is_hidden(s), "can": abilities(s)} for s in self.in_order() if self.may_see(me, s)]}

    def is_hidden(self, server):
        return any(server["id"] in self.row.get(why, []) for why in ("hidden", "removed"))

    def in_order(self):
        """The servers the way the row at the top has them: how the owner put them, or else by name."""
        order = self.row.get("order") or []
        return sorted(self.servers.values(), key=lambda s: (order.index(s["id"]) if s["id"] in order else len(order), s["tab"].lower()))

    def name_servers(self):
        """The owner's own names go over the ones in servers.json, everywhere a server is called something."""
        for ident, server in self.servers.items():
            mine = self.row.get("names", {}).get(ident)
            server.update(zip(("tab", "name"), (mine, mine) if mine else self.given[ident]))

    def arrange(self, body):
        """The owner's: look, or change which servers the panel shows, their order and their names. Hiding one only takes it out of view.
        "add" makes a page for another server of a game that's here already, and removing that one before it's built throws the page away.
        Removing one takes it off the owner's list too, and it has to be off for that. Nothing is deleted: its files, its timers and
        its warnings go on, so the answer says which are on."""
        for do in ("delete", "restore", "empty"):
            if do in body:
                return self.use_trash(do, body)
        added = self.add_another(body["add"]) if "add" in body else None
        hidden, removed, order, names = *(body.get(key, self.row.get(key, [])) for key in ("hidden", "removed")), body.get("order", self.row.get("order")), dict(self.row.get("names", {}))
        for listed in (hidden, removed, order or []):
            if not isinstance(listed, list) or any(not isinstance(one, str) or one not in self.servers for one in listed) or len(set(listed)) != len(listed):
                raise Problem("bad request", 400)
        here = [s for s in self.servers.values() if s.get("unit")]
        if "name" in body:
            ident, name = body.get("id"), body["name"]
            if not isinstance(ident, str) or ident not in self.servers or not isinstance(name, str):
                raise Problem("bad request", 400)
            names = self.new_name(ident, name)
        info = units(*(s["unit"] for s in here)) if here else {}
        on = {s["id"] for s in here if is_running(info.get(s["unit"], {}))}
        if body:
            if not any(s["id"] not in hidden + removed for s in here or self.servers.values()):
                raise Problem("one server has to stay, or there's nothing left to look at.", 409)
            running = next((s for s in here if s["id"] in on and s["id"] in removed and s["id"] not in self.row.get("removed", [])), None)
            if running:
                raise Problem(f"{running['tab']} is on. stop it first, then remove it.", 409)
            if any(s["id"] in removed and s.get("build_unit") and not s.get("unit") and self.building(s)["running"] for s in self.servers.values()):
                raise Problem("it's being set up right now. wait until that's done.", 409)
            dropped = {ident for ident in removed if self.servers[ident].get("draft")}
            with self.lock:
                before, gone, called = set(self.row.get("hidden", [])), set(self.row.get("removed", [])), {i: s["tab"] for i, s in self.servers.items()}
                hidden, removed, order = ([ident for ident in listed or [] if ident not in dropped] for listed in (hidden, removed, order))
                self.servers = {ident: s for ident, s in self.servers.items() if ident not in dropped}  # a new one, because others are reading the old one
                if dropped and order == [s["id"] for s in sorted(self.servers.values(), key=lambda s: s["tab"].lower())]:
                    order = None  # by name again, which it was before that one came
                self.row = {"hidden": hidden, "removed": removed, "order": order or None, "names": {ident: name for ident, name in names.items() if ident not in dropped}}
                self.save_row()
                self.name_servers()
            for ident, server in self.servers.items():
                if (ident in removed) != (ident in gone):
                    note(server, "took this server off the panel's list" if ident in removed else "put this server back on the panel's list")
                elif (ident in hidden) != (ident in before):
                    note(server, "hid this server from the panel" if ident in hidden else "showed this server in the panel again")
                if server["tab"] != called[ident]:
                    note(server, f"renamed {called[ident]} to {server['tab']}")
        trash, gone = in_trash()
        self.forget_servers(gone)
        found = units(*filter(None, (unit for s in here for unit in (s["unit"], s.get("restore_unit", "").replace("@.", "@*."))))) if here else {}
        said = {s["id"]: self.status(s, found.get(s["unit"], {}), found)["status"] for s in here}  # for the light of each in the menu
        for server in here:
            if games.mark(server):  # so its size is known by the time someone wants to delete it
                self.measure(server)
        return {"sorted": not self.row.get("order"), "added": added, **self.trash_now(trash), "another": [] if any(s.get("draft") for s in self.servers.values()) else [game for game in BUILDS if self.servers.get(game, {}).get("unit")],
                "servers": [{**self.in_row(s), "name": s["name"], "given": self.given[s["id"]][0], "installed": bool(s.get("unit")),
                "draft": bool(s.get("draft")), "hidden": s["id"] in hidden, "removed": s["id"] in removed, "on": s["id"] in on, "status": said.get(s["id"]), "deletes": bool(s.get("unit") and games.mark(s)), "size": self.whole_size(s)} for s in self.in_order()]}

    def whole_size(self, server):
        """What another server takes on the disk, once that's counted: its folder and its backups."""
        size = self.wholes.get(server["id"])
        return size and size + sum(b["size"] for b in self.backups(server)["items"])

    def trash_now(self, trash):
        """What's in the trash, what's being done with it right now, and why the last try didn't work, if it didn't."""
        ids = [ident for ident in {*self.servers, *(one["id"] for one in trash)} if ANOTHER.fullmatch(ident) and not self.servers.get(ident, {}).get("draft")]
        names = {TRASH_UNIT.format(f"{do}-{ident}"): (do, ident) for ident in ids for do in ("delete", "restore")} | {TRASH_UNIT.format("empty"): ("empty", None)}
        known, busy, trouble = units(*names) if ids else {}, None, {}
        for unit, (do, ident) in names.items():
            info = known.get(unit, {})
            if info.get("ActiveState") in ("activating", "active"):
                busy = {"do": do, "id": ident}
            elif info.get("Result") not in (None, "", "success") and info.get("InvocationID"):
                said = run("journalctl", "-t", TRASH_TAG, "-n", "20", "-o", "cat", "--no-pager", "-q", f"_SYSTEMD_INVOCATION_ID={info['InvocationID']}").stdout
                trouble[do + (f"-{ident}" if ident else "")] = next((line[7:300] for line in reversed(said.splitlines()) if line.startswith("ERROR: ")), "it stopped halfway. try again.")
        return {"trash": [{"id": one["id"], "name": self.trashed_name(one), "game": ANOTHER.fullmatch(one["id"])[1], "size": one.get("size"), "deleted": one.get("deleted")}
                          for one in trash if one["id"] not in self.servers], "busy": busy, "trouble": trouble}

    def trashed_name(self, one):
        return self.row.get("names", {}).get(one["id"]) or one.get("tab") or one["id"]

    def use_trash(self, do, body):
        """Delete another server, put it back, or empty the trash. trash.py does it as root, and checks all of it again. The panel restarts on the way,
        so this only starts it: "busy" in the answers says when it's done."""
        trash, ident = {one["id"]: one for one in in_trash()[0] if one["id"] not in self.servers}, body.get("restore" if do == "restore" else "delete")
        server = self.servers.get(ident) if isinstance(ident, str) else None
        if do == "delete":
            if not server or not server.get("unit") or not ANOTHER.fullmatch(ident):
                raise Problem("bad request", 400)
            if not isinstance(body.get("name"), str) or " ".join(body["name"].split()).casefold() != " ".join(server["tab"].split()).casefold():
                raise Problem("that isn't its name", 400)
            if is_running(unit_info(server["unit"])):
                raise Problem(f"{server['tab']} is on. stop it first, then delete it.", 409)
            if not any(not self.is_hidden(s) for s in self.servers.values() if s is not server and s.get("unit")):
                raise Problem("one server has to stay, or there's nothing left to look at.", 409)
        elif do == "restore":
            if not isinstance(ident, str) or ident not in trash:
                raise Problem("bad request", 400)
            called = self.trashed_name(trash[ident])
            if any(called.lower() == s["tab"].lower() for s in self.servers.values()):
                raise Problem(f"another server is called {called} now. rename that one first.", 409)
        elif body["empty"] is not True or not trash:
            raise Problem("bad request", 400)
        # It changes the panel's own files, so nothing else may be doing that, or be in the middle of something.
        now = self.trash_now(list(trash.values()))
        if now["busy"] or any(s.get("build_unit") and not s.get("unit") and self.building(s)["running"] for s in self.servers.values()) or unit_info(SELF_UPDATE_UNIT).get("ActiveState") == "activating" or \
                any(self.busy(s) for s in self.servers.values()) or server and (self.backing_up(server) or restore_running(server)):
            raise Problem("the panel is in the middle of something else. try again when that's done.", 409)
        unit_action("start", TRASH_UNIT.format(do if do == "empty" else f"{do}-{ident}"))
        if do == "delete":
            note(server, "deleted this server. it's in the trash until that's emptied")
            far = self.far.get(ident, {})
            if far.get("on") and far.get("ports"):  # the way in from outside too. it opens again if this one is put back
                def close():
                    with contextlib.suppress(Problem):
                        ask_helper(ROUTER_SOCKET, {"op": "close", "ports": far["ports"]}, patience=45)
                threading.Thread(target=close, daemon=True).start()
        elif do == "restore":
            note({"id": ident}, "put this server back from the trash")
        else:
            note(None, "emptied the trash")
        time.sleep(0.3)
        return self.arrange({})

    def forget_servers(self, idents):
        """What was kept about servers that are deleted for good."""
        for name, kept in (("updates.json", self.updates), ("unapplied.json", self.unapplied), ("when-empty.json", self.wishes), ("restarts.json", self.planned), ("visits.json", self.visits),
                           ("history.json", self.history), ("forgotten.json", self.forgotten), ("fell.json", self.fell), ("why.json", self.why), ("far.json", self.far)):
            gone = [ident for ident in idents if ident in kept]
            for ident in gone:
                del kept[ident]
            if gone:
                save_state(name, kept)
        with self.lock:
            theirs = [h for h in self.helpers.values() if isinstance(h.get("servers"), list) and set(h["servers"]) & set(idents)]
            for helper in theirs:
                helper["servers"] = [ident for ident in helper["servers"] if ident not in idents]
            if theirs:
                save_state("helpers.json", self.helpers)

    def save_row(self):
        save_state("row.json", {**self.row, "adding": next((s["id"] for s in self.servers.values() if s.get("draft")), None)})

    def add_another(self, game):
        """A page for another server of a game, where the owner says how it should be. Nothing is made yet. One at a time. A number that was used never comes
        back: other computers may still have copies of that server's backups, in a folder that's called after it."""
        if game not in list(BUILDS) or not self.servers.get(game, {}).get("unit"):
            raise Problem("bad request", 400)
        with self.lock:
            ident = next((s["id"] for s in self.servers.values() if s.get("draft")), None)
            if not ident:
                trash, gone = in_trash()
                ident = next((one for one in (f"{game}{n}" for n in range(2, 100)) if one not in self.servers and one not in gone and not any(one == other["id"] for other in trash) and (not os.path.exists(os.path.join(SERVERS, one)) or os.path.exists(UNFINISHED + one))
                              and not os.path.exists(os.path.join(UNIT_DIR, one + ".service"))), None)
                if not ident:
                    raise Problem("there's no room for another one", 409)
                server = draft(ident)
                self.given = {**self.given, ident: (server["tab"], server["name"])}
                self.servers = {**self.servers, ident: server}
                self.row["order"] = [*(s["id"] for s in self.in_order() if s["id"] != ident), ident]  # at the end, whatever it's going to be called
                self.save_row()
        return ident

    def new_name(self, ident, name):
        """Everyone's names, with this one for that server. An empty one is its first name again."""
        names, name = dict(self.row.get("names", {})), " ".join(name.split())
        names.pop(ident, None)
        if name and name not in self.given[ident]:
            if not SERVER_NAME.fullmatch(name):
                raise Problem("use letters, numbers and spaces, at most 24.", 400)
            names[ident] = name
        called = name or self.given[ident][0]
        if any(called.lower() == s["tab"].lower() for s in self.servers.values() if s["id"] != ident):
            raise Problem("another server is called that already.", 409)
        return names

    def in_row(self, server):
        return {"id": server["id"], "tab": server["tab"], "game": server.get("players") or server["id"]}

    def state(self, ident, cursor, me=None):
        seen = [s for s in self.in_order() if not self.is_hidden(s) and self.may_see(me, s)]
        tabs = [self.in_row(s) for s in seen]
        if not tabs:
            raise Problem("there's no server here for you right now. ask the owner of the panel.", 404)
        server = self.server(ident or tabs[0]["id"])
        result = {"servers": tabs, "id": server["id"], "name": server["name"], "me": me,
                  "installed": bool(server.get("unit")), "now": int(time.time() * 1000), "build": self.build(), "version": self.version, "host": self.name, "can": abilities(server)}
        if me and me["role"] == "owner":
            result["newer"] = self.newer_release()  # only the owner can install it
        # One question for everything. The page asks every two seconds, so this has to stay cheap.
        found = units(*filter(None, (server.get("unit"), server.get("backup_unit"), server.get("restore_unit", "").replace("@.", "@*."), *(s.get("unit") for s in seen))))
        for tab, s in zip(tabs, seen):
            tab["on"] = is_running(found.get(s.get("unit"), {}))
            if me and me["role"] == "owner" and s.get("unit"):  # only the owner has the menu this is for
                tab["trouble"] = self.trouble(s, found.get(s["unit"], {}), found)
        if not result["installed"]:
            if server.get("build_unit"):
                result["building"] = self.building(server)
            if (me or {}).get("role") == "owner" and len(self.servers) > 1 and not any(s.get("unit") for s in self.servers.values()):
                result["choose"] = "again" if self.row else "first"  # nothing here yet, so the page asks which game it should be
            return result
        info = found.get(server["unit"], {})
        result.update(self.status(server, info, found))
        if version := (result["players"] or {}).pop("version", None):
            self.versions[server["id"]] = version
        result["game_version"] = self.versions.get(server["id"])
        result["restarts"] = int(info.get("NRestarts") or 0)  # after crashes, since someone last started it
        whole, limit = process_memory(info.get("MainPID", "0"))
        chosen, own = chosen_memory(server), self.own_memory(server, info.get("MainPID", "0")) if whole else {}
        result["memory"] = {"used": own.get("used", whole), "limit": memory_limit(info, own.get("most") or limit, chosen), "own": bool(own), "whole": whole,
                            "short": self.shortages[server["id"]].word() if own and server["id"] in self.shortages else None}
        if chosen:
            result["memory"].update(chosen=chosen, least=2 if server.get("players") == "zomboid" else 1, most=self.most_memory(server), total=memory_total())
        result["disk"] = self.disk(server)
        mine = (me or {}).get("role") == "owner"
        minecraft, talks = "log" in games.of(server).can, "chat" in abilities(server)
        # The first time, the page also wants what's older. Those are three searches, so they run at the same time.
        with ThreadPoolExecutor(2) as pool:
            older = [pool.submit(older_chat, server), pool.submit(older_problems, server, mine)] if minecraft and not cursor else []
            log = result["log"] = self.read_talk(server, cursor, mine) if talks and not minecraft else read_log(server, cursor, owner=mine)
            if minecraft and log["reset"] and not older:  # the page's place in the log is gone
                older = [pool.submit(older_chat, server), pool.submit(older_problems, server, mine)]
        if minecraft:
            # Only what the log doesn't have. The page picks the chat out of the log itself.
            first = log["lines"][0]["time"] if log["lines"] else float("inf")
            result["chat"], result["problems"] = ([line for line in found.result() if line["time"] < first] for found in older) if older else ([], [])
        elif talks:
            result["chat"], result["problems"] = log.pop("older", []), []
        if "pace" in games.of(server).can:
            result["pace"] = self.paces.get(server["id"]) if result["status"] == "online" else None
        result["files"] = bool(server.get("files_socket"))
        now, held, wish = run_id(info), self.unapplied.get(server["id"]), self.wishes.get(server["id"])
        result["unapplied"] = held["changed"] if held and now and held["run"] == now else []  # when it's off, they go in at the next start
        wait = result["empty_wait"] = server.get("empty_seconds", 180)
        result["when_empty"] = {"since": self.empty_since.get(server["id"]), "wait": wait} if wish and wish["run"] == now else None
        why = self.why.get(server["id"]) or {}
        result["why"] = {key: why[key] for key in ("time", "kind", "title", "text", *(("mod", "details", "changed") if mine else ())) if key in why} if why.get("kind") else None
        plan = self.planned.get(server["id"])
        result["restarts_at"] = {"day": plan["day"], "hour": plan["hour"]} if plan else None
        if mine and "players" in games.of(server).can:
            far = self.far.get(server["id"], {})
            result["friends"] = "yes" if self.far_address(server) else {True: "home", False: "no"}.get(far.get("home"), "ask")
        result["job"] = self.shown_job(server, found)
        result["usual"] = {"starting": self.times(server, "starting")["expect"], "stopping": self.times(server, "stop")["expect"]}
        result["console"] = bool(server.get("rcon_port"))
        if server.get("backup_unit"):
            result["backups"] = self.backups(server)
            result["backups"].update(self.backup_news(server, found.get(server["backup_unit"], {})))
            if not mine:  # which other computers the owner has
                result["backups"].update(copies=[], copy=None, copy_to=None)
        return result

    def status(self, server, info, found=None):
        active = info.get("ActiveState", "")
        out = {"players": None, "uptime": None}
        if active == "active":
            started = int(info.get("ActiveEnterTimestampMonotonic") or 0) / 1e6
            out["uptime"] = max(0, int(time.clock_gettime(time.CLOCK_MONOTONIC) - started))
            out["status"] = "online"
            if server.get("players") in games.KINDS:
                try:
                    out["players"] = games.of(server).players(server, lambda commands: self.ask_console(server, commands))
                    if server.get("options_socket"):
                        out["players"]["max"] = self.most_players(server, info) or out["players"]["max"]
                    self.silent.pop(server["id"], None)
                except (OSError, ValueError, Problem):
                    out["status"] = "starting" if out["uptime"] < 300 else "not answering"
                    if self.silent.get(server["id"], ("",))[0] != info.get("InvocationID"):
                        self.silent[server["id"]] = info.get("InvocationID"), time.monotonic()
        else:
            out["status"] = {"activating": "starting", "deactivating": "stopping",
                             "failed": "crashed"}.get(active, "offline")
            if active == "inactive" and info.get("InvocationID") and self.fell.get(server["id"]) == info["InvocationID"]:
                out["status"] = "crashed"
        if restore_running(server, found):
            out["status"] = "restoring"
        return out

    def trouble(self, server, info, found=None):
        """Whether a server needs someone, for the light next to the menu of servers: "crashed", "not answering", "starting" when that's
        by itself after a crash, or None. What someone did or planned is none. This asks the game nothing: status() does that, for every
        server twice a minute. "crash" is when the crash message on its page is from, because closing that puts the light out."""
        active, ident, (run, since) = info.get("ActiveState", ""), server["id"], self.silent.get(server["id"], ("", 0))
        if self.busy(server) or restore_running(server, found):
            return None
        silent, crashed = active == "active" and bool(run) and run == info.get("InvocationID"), {"crash": (self.why.get(ident) or {}).get("time")}
        if active == "failed" or active == "inactive" and info.get("InvocationID") and self.fell.get(ident) == info["InvocationID"]:
            return {"status": "crashed", **crashed}
        if active == "active" and silent and time.clock_gettime(time.CLOCK_MONOTONIC) - int(info.get("ActiveEnterTimestampMonotonic") or 0) / 1e6 >= 300:
            return {"status": "not answering"} if time.monotonic() - since >= 20 else None  # one missed answer is a hiccup
        again = int(info.get("NRestarts") or 0) > 0 or any(time.monotonic() - at < 900 for at in self.falls.get(ident, []))
        return {"status": "starting", **crashed} if again and (active == "activating" or silent) else None

    def backups(self, server):
        items = []
        try:
            with open(server["backup_list"]) as f:
                for line in f:
                    name, _, size = line.strip().rpartition(" ")
                    match = BACKUP_FILE.fullmatch(name.removeprefix("kept/"))
                    if match and size.isdigit():
                        kept = name.startswith("kept/")
                        same = next((b for b in items if b["id"] == match[1]), None)
                        if same:  # the same backup in both folders
                            same["kept"] = same["kept"] or kept
                            continue
                        when = time.mktime(time.strptime(match[1], "%Y-%m-%d-%H-%M"))
                        items.append({"id": match[1], "time": int(when * 1000), "size": int(size), "kept": kept})
        except (OSError, ValueError):
            pass
        items.sort(key=lambda b: b["id"], reverse=True)
        hours = backup_hours(server)
        return {"items": items, "next": next_backup(hours), "hours": hours, "keep": server.get("backup_keep", 12)}

    def backup_news(self, server, info):
        """Whether a backup is running, and what the logs say. Those are only read again after a backup, or now and then."""
        key = info.get("ActiveState"), info.get("InactiveExitTimestampMonotonic")
        old = self.logged.get(server["id"])
        if not old or old[0] != key or time.monotonic() - old[1] >= server.get("log_seconds", 30):
            copies = self.copies(server)
            # "copy" and "copy_to": the one that's furthest behind, for apps from before there could be more than one.
            worst = min([c for c in copies if not c["again"] and not c["soon"]], key=lambda c: (not c["failed"], c["time"] or 0), default=None)
            old = key, time.monotonic(), {"problem": last_problem(server.get("backup_tag")), "copies": copies,
                                          "copy": worst and {"time": worst["time"], "failed": worst["failed"]}, "copy_to": worst["name"] if worst else
                                          server.get("copy_to", "the other computer"), "untested": failed_test(server.get("check_tag"))}
            self.logged[server["id"]] = old
        return {"running": key[0] == "activating", **old[2]}

    # doing

    def building(self, server):
        """A server being built from the first page: whether it's going, and what the installer said last."""
        info, (tag, _, terms) = unit_info(server["build_unit"]), BUILDS[server.get("players") or server["id"]]
        lines = run("journalctl", "-t", tag, "-n", "12", "-o", "cat", "--no-pager", "-q", f"_SYSTEMD_INVOCATION_ID={info.get('InvocationID', '')}").stdout \
            if info.get("InvocationID") else ""
        lines = [line[:300] for line in lines.splitlines() if line.strip() and not line.startswith("{")]  # not the installer's own notes for itself
        return {"running": info.get("ActiveState") in ("activating", "active"), "failed": info.get("Result") not in (None, "", "success"),
                "lines": lines, "game": server.get("players") or server["id"], "memory": memory_total(), "eula": terms, "adopt": adopt_command(server) if tag == "mc-build" else None,
                **({"draft": True, "helpers": bool(self.helpers), "room": self.room_for(server)} if server.get("draft") else {})}

    def room_for(self, server):
        """How much memory another server can get, in whole GB: at most, and so that it can be on together with every server that's here."""
        at, known = self.rooms_for.get(server["id"], (0, None))
        if not known or time.monotonic() - at >= 30:
            others = [one for one in self.servers.values() if one.get("unit") and one["id"] not in self.row.get("removed", [])]
            left = room.beside([one["unit"] for one in others], SPARE) / 2 ** 30
            zomboid = server.get("players") == "zomboid"  # it takes 2 GB on top of what the game gets
            known = {"most": (most := self.most_memory(server)), "fits": max(0, min(most, int(left - 2 if zomboid else (left - 300 / 1024) / 1.1))), "others": [one["name"] for one in others]}
            self.rooms_for[server["id"]] = time.monotonic(), known
        return known

    def build_server(self, server, body):
        """The first page's "build it": the answers go to a file that classypanel-build.service, or Zomboid's, reads as root, and checks again."""
        if not server.get("build_unit") or server.get("unit"):
            raise Problem("this server is already there", 409)
        version, mode, memory = str(body.get("version") or "latest").strip(), body.get("mode"), body.get("memory")
        hours = body.get("hours", list(server.get("backup_hours") or [0, 12]))
        zomboid = server.get("players") == "zomboid"
        if zomboid:
            if body.get("eula") is not True:
                raise Problem("steam only gives the server to people who agree to its terms", 400)
            version, mode = "latest", "modded"  # there's one version, and mods are always possible
        if body.get("eula") is not True:
            raise Problem("minecraft only runs once you agree to mojang's eula", 400)
        if version != "latest" and not re.fullmatch(r"[0-9][0-9A-Za-z.-]{0,39}", version) or mode not in ("modded", "neoforge", "datapacks", "paper") or \
                not isinstance(memory, int) or isinstance(memory, bool) or not (2 if zomboid else 1) <= memory <= 64 or not good_hours(hours):
            raise Problem("bad request", 400)
        another = server.get("draft")
        if another and memory > (most := self.most_memory(server, 0)):
            raise Problem(f"that's more than this pc has. it can give this server up to {most} gb.", 400)
        if self.building(server)["running"]:
            raise Problem("it's already being built", 409)
        if self.trash_now(in_trash()[0])["busy"]:
            raise Problem("a server is being deleted or put back right now. wait until that's done.", 409)
        if any(self.building(one)["running"] for one in self.servers.values() if one is not server and one.get("build_unit") and not one.get("unit")):
            raise Problem("another server is being built right now. wait until that's done.", 409)
        if another:
            name = body.get("name", server["tab"])
            if not isinstance(name, str):
                raise Problem("bad request", 400)
            names = self.new_name(server["id"], name)
            with self.lock:
                self.row["names"] = names
                self.save_row()
                self.name_servers()
        path = os.path.join(os.path.dirname(SESSION_FILE), BUILDS[server.get("players") or server["id"]][1])
        every = ",".join(map(str, sorted(hours)))
        with open(os.open(path + ".new", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
            json.dump({**({"memory": str(memory), "terms": True, "hours": every} if zomboid else
                          {"version": version, "mode": mode, "memory": f"{memory}G", "eula": True, "hours": every}),
                       **({"id": server["id"], "name": server["tab"]} if another else {})}, f)
        os.replace(path + ".new", path)
        unit_action("start", server["build_unit"])
        if another:
            note(server, f"started building another {'project zomboid' if zomboid else 'minecraft'} server, {memory} gb")
            return {"ok": True}
        if zomboid:
            note(server, f"started building the project zomboid server, {memory} gb")
            return {"ok": True}
        kind = {"modded": "with mods", "neoforge": "neoforge, with mods", "paper": "paper, with plugins"}.get(mode, "plain")
        note(server, f"started building the minecraft server, {'(newest)' if version == 'latest' else version}, {kind}, {memory} gb")
        return {"ok": True}

    def copies(self, server):
        """The computers that keep copies of this server's backups. "again" is one that only has another server's: its script is from before this one's went along.
        "soon" is one that had no chance yet, because it copied nothing since this server's first backup."""
        others, result = {}, []
        for one in self.servers.values():
            for c in last_copies(one) if one is not server and one.get("copy_tag") else []:
                others[c["name"]] = max(others.get(c["name"], 0), c["time"] or 0)
        for c in last_copies(server):
            never, other = not c["time"] and not c["failed"], others.get(c["name"], 0)
            made = [item["time"] for item in self.backups(server)["items"]] if never and other else []
            soon = bool(never and other and games.mark(server) and (not made or other < min(made)))
            result.append({**c, "again": bool(never and other) and not soon, "soon": soon})
        return result

    def manage_copies(self, server, body):
        """The computers that keep backup copies. Adding or removing one goes to classypanel-copies.service, which checks it again as root."""
        if not server.get("copy_tag"):
            raise Problem("this server's backups can't be copied to another computer yet", 409)
        do, name = body.get("do"), str(body.get("name") or "").strip()
        if do in ("add", "remove"):
            key = " ".join(str(body.get("key") or "").split()[:2])  # the line may end with its own name
            if not COPY_NAME.fullmatch(name) or do == "add" and not COPY_KEY.fullmatch(key):
                raise Problem("a name has up to 30 letters, numbers, dots, dashes or underscores, with no spaces" if not COPY_NAME.fullmatch(name) else
                              "that isn't the key line from the copy script. it starts with ssh-ed25519.", 400)
            listed = [c["name"] for c in last_copies(server)]
            if do == "remove" and name not in listed:
                raise Problem(f"there's no computer called {name}", 404)
            path = os.path.join(os.path.dirname(SESSION_FILE), "copies.json")
            with open(os.open(path + ".new", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
                json.dump({"do": do, "name": name, "key": key if do == "add" else ""}, f)
            os.replace(path + ".new", path)
            if systemctl("start", COPIES_UNIT, 60):
                said = (last_problem("backup-copies") or "").removeprefix("ERROR").strip(": .")
                raise Problem((said[:1].lower() + said[1:] + "." if said else "that didn't work. try again in a moment."), 422 if said else 500)
            self.logged.clear()  # so the lists are read again
            note(server, f"let {name} keep backup copies" if do == "add" else f"stopped {name} from keeping backup copies")
        elif do != "list":
            raise Problem("unknown action", 404)
        return {"copies": self.copies(server), "address": own_address(), "user": self.copies_user}

    def copy_script(self, ident, kind):
        """The script another computer runs to keep copies, with this computer's address filled in."""
        server = self.server(ident)
        if not server.get("copy_tag"):
            raise Problem("not found", 404)
        fill = {"@SERVER@": own_address() or "", "@USER@": self.copies_user}

        def read(name):
            with open(os.path.join(CLIENTS, name), encoding="utf-8") as f:
                text = f.read()
            for key, value in fill.items():
                text = text.replace(key, value)
            return text.encode()
        if kind == "mac-linux":
            return read("classypanel-copies.sh"), "application/x-sh", "classypanel-copies.sh"
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            # one file, so it also works for someone who opens it without unpacking the zip first
            script = read("set-up-copies.cmd").replace(b"@COPIER@", read("copy-backups.ps1").strip())
            z.writestr("set-up-copies.cmd", script.replace(b"\n", b"\r\n"))
        return out.getvalue(), "application/zip", "classypanel-copies.zip"

    def set_times(self, server, body):
        """When backups run. The answer goes to a file that classypanel-backup-times.service reads as root, and checks again."""
        timer, hours = backup_timer(server), body.get("hours")
        if not timer:
            raise Problem("this server's backups aren't started by the panel's timer, so their times can't be changed here.", 409)
        if not good_hours(hours):
            raise Problem("bad request", 400)
        hours = sorted(hours)
        path = os.path.join(os.path.dirname(SESSION_FILE), "backup-times.json")
        with open(os.open(path + ".new", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
            json.dump({"timer": timer, "hours": ",".join(map(str, hours))}, f)
        os.replace(path + ".new", path)
        if systemctl("start", TIMES_UNIT, 60):  # quick, so the page shows the new times right away
            raise Problem("the backup times didn't change. " + (last_problem("backup-times") or "try again in a moment."), 500)
        note(server, "set the backups to " + ", ".join(f"{h:02}:00" for h in hours))
        return {"ok": True, "hours": hours}

    def most_memory(self, server, wait=30):
        """The most a server can get here, in whole GB: what's left while no other game is on, with what running it takes on top. Two that only
        fit one at a time are fine, because they can take turns."""
        at, most = self.most_known.get(server["id"], (0, 0))
        if not most or time.monotonic() - at >= wait:
            now, zomboid = room.look([one["unit"] for one in self.servers.values() if one.get("unit")], SPARE), server.get("players") == "zomboid"
            left = (now["total"] - now["system"]) / 2 ** 30
            most = max(2 if zomboid else 1, min(memory_total() - 1, int(left - 2 if zomboid else (left - 300 / 1024) / 1.1)))
            self.most_known[server["id"]] = time.monotonic(), most
        return most

    def memory_room(self):
        """What the page needs to draw this computer's memory: with the servers in the order of the tabs. "set" is what was chosen for one, in GB."""
        here = [one for one in self.servers.values() if one.get("unit")]
        now = room.look([one["unit"] for one in here], SPARE)
        servers = [{"id": one["id"] if self.shown_now(one) else "", "name": one["name"] if self.shown_now(one) else "another server", "set": chosen_memory(one), **now["each"][one["unit"]]} for one in here
                   if now["each"][one["unit"]]["on"] or one["id"] not in self.row.get("removed", [])]  # one that was taken off the list can't be started here
        return {"total": now["total"], "free": now["free"], "system": now["system"], "servers": servers}

    def set_memory(self, server, body):
        """How much memory the game may use from its next start on. classypanel-memory.service reads the answer as root, and checks it again."""
        if body.get("op") == "look":
            return self.memory_room()
        gb = body.get("gb")
        if not chosen_memory(server):
            raise Problem("this server's memory isn't set in a way the panel knows, so it can't be changed here.", 409)
        if type(gb) is not int or gb < (2 if server.get("players") == "zomboid" else 1):
            raise Problem("bad request", 400)
        if gb > (most := self.most_memory(server, 0)):
            raise Problem(f"that's more than this pc has. it can give this server up to {most} gb.", 400)
        path = os.path.join(os.path.dirname(SESSION_FILE), "memory.json")
        with open(os.open(path + ".new", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
            json.dump({"unit": server["unit"], "gb": gb}, f)
        os.replace(path + ".new", path)
        if systemctl("start", MEMORY_UNIT, 60):
            raise Problem("the memory didn't change. " + (last_problem("classypanel-memory") or "try again in a moment."), 500)
        note(server, f"set the memory to {gb} gb")
        return {"ok": True, "gb": gb, "room": self.memory_room()}

    def act(self, ident, action, body):
        server = self.server(ident)
        if action == "build":
            with self.action_lock:
                return self.build_server(server, body)
        if not server.get("unit"):
            raise Problem("this server isn't installed yet")
        if action == "times":
            with self.action_lock:
                return self.set_times(server, body)
        if action == "memory":
            with self.action_lock:
                return self.set_memory(server, body)
        if action == "schedule":
            return self.plan_restarts(server, body)
        if action == "options":
            if body.get("op") != "save":
                return self.options(server, body)
            with self.action_lock:
                return self.options(server, body)
        if action == "copies":
            with self.action_lock:
                return self.manage_copies(server, body)
        if action == "command":
            said = re.fullmatch(r"\s*/?say\s+(.+)", str(body.get("command")))
            if said and "chat" in games.of(server).can:  # Minecraft would say it's from [Rcon]
                if server.get("options_socket") and self.online_players(server) == 0 or not games.of(server).arrived(self.tell(server, said[1].strip(), by=doer())):
                    raise Problem("nobody is online to read that.")
                return {"reply": ""}
            stop = games.of(server).stop_command
            if stop and stop.fullmatch(str(body.get("command"))):
                raise Problem("use the stop button instead. it warns players before the server goes down.")
            reply = self.command(server, body.get("command"))
            typed = body["command"].strip().removeprefix("/")
            if typed != "list":
                note(server, f"typed in the console: {games.of(server).loggable(typed)}")
            return {"reply": reply}
        if action == "rules":
            replies = self.ask_console(server, [f"gamerule {rule}" for rule in RULES])
            found = {rule: re.search(r"set to:? (true|false|-?\d+)\b", reply) for rule, reply in zip(RULES, replies)}
            return {"rules": {rule: json.loads(match[1]) for rule, match in found.items() if match}}  # another version may not have them all
        if action == "rule":
            rule, value = body.get("rule"), body.get("value", body.get("on"))
            if not isinstance(rule, str) or rule not in RULES:
                raise Problem("bad request", 400)
            limits = RULES[rule]
            if not (type(value) is int and limits[0] <= value <= limits[1] if limits else isinstance(value, bool)):
                raise Problem("bad request", 400)
            reply = self.command(server, f"gamerule {rule} {json.dumps(value)}")
            if not re.search(rf"set to:? {json.dumps(value)}\b", reply):
                raise Problem(f"minecraft said: {reply[:200]}")
            note(server, f"set the game rule {rule.replace('_', ' ')} to {value}" if limits else f"turned the game rule {rule.replace('_', ' ')} {'on' if value else 'off'}")
            return {"ok": True}
        if action == "whenempty":
            on = body.get("on") is True
            if self.wish(server, on) is None and not on:
                raise Problem("there's nothing to cancel any more.")
            note(server, "asked for a restart when nobody is online" if on else "called off the restart when nobody is online")
            return {"ok": True}
        if action == "player":
            return {"reply": self.player(server, body)}
        if action == "cancel":
            with self.action_lock:
                if ident not in self.countdowns:
                    raise Problem("it's too late to cancel. it's already going ahead.")
                self.countdowns[ident].set()
            note(server, "cancelled the countdown")
            return {"ok": True}
        why = re.sub(r"\s*\.{3}\s*$", "…", str(body.get("why") or "")).strip(" .")
        if len(why) > 100 or not why.isprintable():
            raise Problem("that reason doesn't fit in a chat message. keep it under 100 letters.", 400)
        # One action at a time, so two clicks can't race each other.
        with self.action_lock:
            self.need_quiet(server)
            if action in ("stop", "restart") and self.backing_up(server):
                # Minecraft writes the world when it stops, so the backup would be half old and half new.
                raise Problem("a backup is running, and stopping now could spoil it. try again when it's done, in about two minutes.")
            if action == "apply" and server.get("files_socket") and server.get("backup_unit"):
                self.begin_apply(server, body)
            elif action == "apply" and "workshop" in abilities(server) and server.get("backup_unit"):
                self.begin_mods(server, body)
            elif action in ("stop", "restart") and self.online_players(server, 3):
                self.begin(server, "warning", self.run_power, action, why)
            elif action in ("start", "stop", "restart"):
                if action == "start" and body.get("instead"):
                    self.start_instead(server, body["instead"])
                    note(server, "started the server, and turned off " + " and ".join(self.called(self.servers[one]) for one in body["instead"]) + " for it")
                    return {"ok": True}
                if action == "start":
                    self.need_room(server)
                self.notice(server, action, why)
                self.learn_power(server, action)
                unit_action(action, server["unit"])
            elif action == "backup" and server.get("backup_unit"):
                unit_action("start", server["backup_unit"])
            elif action == "restore" and server.get("restore_unit"):
                wanted = str(body.get("backup", ""))
                if not BACKUP_ID.fullmatch(wanted) or \
                        wanted not in {b["id"] for b in self.backups(server)["items"]}:
                    raise Problem("that backup doesn't exist", 404)
                if unit_info(server["backup_unit"]).get("ActiveState") == "activating":
                    raise Problem("a backup is running. wait for it to finish.")
                self.announce(server, "The server is going back to an earlier backup soon, with a countdown first. Anything you do from now on won't be kept.")
                self.notice(server, "restore")
                self.settled[ident] = unit_info(server["unit"]).get("InvocationID")  # the restore decides when it starts
                unit_action("start", server["restore_unit"].replace("@.", f"@{wanted}."))
                threading.Thread(target=self.learn_restore, args=(server, server["restore_unit"].replace("@.", f"@{wanted}.")), daemon=True).start()
            elif action == "delete" and server.get("delete_unit"):
                wanted, have = str(body.get("backup", "")), {b["id"] for b in self.backups(server)["items"]}
                if not BACKUP_ID.fullmatch(wanted) or wanted not in have:
                    raise Problem("that backup doesn't exist", 404)
                if len(have) == 1:
                    raise Problem("that's the only backup left, so it stays.")
                if unit_info(server["backup_unit"]).get("ActiveState") == "activating":
                    raise Problem("a backup is running. wait for it to finish.")
                if systemctl("start", server["delete_unit"].replace("@.", f"@{wanted}."), 130):
                    raise Problem("the backup couldn't be deleted. the console says why.", 500)
            else:
                raise Problem("unknown action", 404)
        if action == "restore":
            note(server, "went back to the backup from {}-{}-{}, {}:{}".format(*wanted.split("-")))
        elif action != "delete":  # its script says so
            note(server, {"start": "started the server", "stop": "stopped the server", "restart": "restarted the server", "backup": "started a backup",
                          "apply": "started applying the waiting changes"}[action] + (f", reason: {why}" if why else ""))
        return {"ok": True}

    def files(self, ident, request, body=None, size=0):
        server = self.server(ident)
        if request.get("op") == "players" and "players" in abilities(server) and not server.get("files_socket"):
            return self.known_players(server)
        if "workshop" in abilities(server) and request.get("op") in ("extras", "change", "undo", "clear", "restore", "empty", "mode", "cancel"):
            if request["op"] == "extras":
                return self.mods(server)
            self.need_quiet(server)
            do = request.get("do") if request["op"] == "change" else request["op"]
            if do == "add":  # that goes through update(), which downloads it first
                raise Problem("unknown action", 404)
            found = self.mods(server, {**request, "op": "change", "do": do})
            if do == "empty":
                note(server, "emptied the trash")
            return found
        if not server.get("files_socket"):
            raise Problem("this server has no files page", 404)
        if request.get("op") not in ("read", "extras", "players"):
            if request.get("op") in INTERNAL or request.get("kind") == "server":
                raise Problem("unknown action", 404)
            self.need_quiet(server)
        before = self.saved_settings(server) if request.get("op") == "write" and request.get("path") == "server.properties" else None
        if before is not None and isinstance(request.get("text"), str):
            request = {**request, "text": self.fit_pack(server, before, request["text"])}
        reply = self.helper(server, request, body, size)
        if request.get("op") == "players":  # who was removed from the list stays off it, until they play again or get a role
            gone = self.forgotten.get(server["id"], {})
            reply["players"] = [p for p in reply["players"] if not (p["id"] in gone and not (p["op"] or p["listed"] or p["banned"]) and (p["seen"] or 0) <= gone[p["id"]])]
            reply["join"] = {"address": home_address(), "port": server.get("game_port") or 25565, **self.far_address(server)}
        if before is not None:
            self.hold_change(server, before, reply["text"])
        if request.get("op") == "write":
            note(server, f"edited {request.get('path')}")
        elif request.get("op") == "empty":
            note(server, "emptied the trash")
        if "mods" in reply:
            reply["updates"] = self.updates.get(server["id"])
            latest, setup = (reply["updates"] or {}).get("latest"), reply["setup"]
            after = reply["next"] or setup
            reply["upgrade"] = latest if latest and setup and not after.get("pack") and newer(latest, after["version"]) else None
            # A newer build of Paper for the same Minecraft: its fixes, nothing else changes.
            build, built = (reply["updates"] or {}).get("build"), paper_build(after)
            reply["build"] = build["build"] if build and built and not reply["upgrade"] and build["game"] == after["version"] and \
                build["build"] > built else None
            # Datapacks that were made for an older Minecraft than the one that's coming, or than this one.
            game = reply["upgrade"] or (after or {}).get("version")
            gone = {c["file"] for c in reply["pending"] if c["kind"] == "datapacks" and c["do"] in ("remove", "off", "add")}
            coming = [c["file"] for c in reply["pending"] if c["kind"] == "datapacks" and c["do"] in ("add", "on")]
            on = [i["file"] for i in reply["datapacks"] if i["on"] and i["file"] not in gone] + coming
            reply["behind"] = {"game": game, "files": sorted(f for f in on if packs.behind(f, game))} if game and after["mode"] != "plain" else None
        return reply

    def fit_pack(self, server, before, text):
        """Another resource pack has another sha-1. If the link changed and the sha-1 didn't, the old one goes, and the new one
        comes in where it can be known: see pack_hash() in updates.py."""
        old, new = settings_in(before), settings_in(text)
        if new.get("resource-pack", "") == old.get("resource-pack", "") or new.get("resource-pack-sha1", "") != old.get("resource-pack-sha1", ""):
            return text
        link, sha1 = re.sub(r"\\(.)", r"\1", new.get("resource-pack", "")), ""
        if link and server.get("updates_socket"):
            try:
                sha1 = self.online(server, {"op": "pack", "url": link})["sha1"]
            except Problem as problem:
                print(f"resource pack: {problem}", file=sys.stderr, flush=True)
        return with_setting(text, "resource-pack-sha1", sha1)

    def options(self, server, body):
        """Zomboid's settings, through zomboid.py. The server's own work right away, for as far as Zomboid can. The world's wait for a restart."""
        if not server.get("options_socket"):
            raise Problem("this server has no settings page", 404)
        op, ident, game = body.get("op"), server["id"], games.of(server)
        if op == "preset":
            return ask_helper(server["options_socket"], {"op": "preset", "name": body.get("name")})
        if op == "text":
            return ask_helper(server["options_socket"], {"op": "text", "which": body.get("which")})
        if op == "things":
            return ask_helper(server["options_socket"], {"op": "things"})
        if op in ("wanted", "pictures"):
            return ask_helper(server["options_socket"], {"op": op, "pictures": body.get("pictures"), "last": body.get("last")})
        if op == "save":
            self.need_quiet(server)
            which, changes = body.get("which"), body.get("set")
            before = ask_helper(server["options_socket"], {"op": "save", "which": which, "set": changes})["before"]
            info = unit_info(server["unit"])
            live = False
            if before and which == "game" and info.get("ActiveState") == "active":
                try:
                    self.ask_console(server, [game.reload_command])
                    live = True
                except Problem:
                    pass  # it's still starting, or stuck. then all of them wait for the next start
            if before:
                self.hold_options(ident, run_id(info), {
                    f"{which}:{key}": (old, changes[key]) for key, old in before.items() if not live or game.needs_restart.fullmatch(key)})
                names = sorted(before)
                note(server, f"changed {len(names)} {'server' if which == 'game' else 'world'} setting{'s'[:len(names) > 1]}: "
                     + ", ".join(names[:6]) + (" and more" if len(names) > 6 else ""))
        elif op != "read":
            raise Problem("unknown action", 404)
        found = ask_helper(server["options_socket"], {"op": "read"})
        for item in found["game"]:
            item["later"] = bool(game.needs_restart.fullmatch(item["key"]))
        return found

    def hold_options(self, ident, now, changes):
        """Remember what the game started with, for what it only reads at the next start. What's back to that isn't waiting any more."""
        with self.lock:
            held = self.unapplied.get(ident)
            if not held or held["run"] != now:
                held = {"run": now, "before": {}}
            for key, (old, new) in changes.items():
                if held["before"].setdefault(key, old) == new:  # None is a secret, so that one keeps waiting
                    del held["before"][key]
            held["changed"] = sorted(held["before"])
            self.unapplied[ident] = held
            save_state("unapplied.json", self.unapplied)

    def most_players(self, server, info):
        """The player limit in Zomboid's settings, as it was when it started. Asked once for each start."""
        ident, now = server["id"], run_id(info)
        known = self.limits.get(ident)
        if not known or known[0] != now or known[1] is None and time.monotonic() - known[2] > 60:
            try:
                items = ask_helper(server["options_socket"], {"op": "read"})["game"]
                most = next((int(item["value"]) for item in items if item["key"] == "MaxPlayers"), None)
            except (Problem, ValueError):
                most = None
            known = self.limits[ident] = (now, most, time.monotonic())
        held = self.unapplied.get(ident)
        before = held["before"].get("game:MaxPlayers") if held and held["run"] == now else None
        return int(before) if before else known[1]

    def hold_change(self, server, before, after):
        """Minecraft only reads its settings when it starts. Remember what it started with, so the page can say what's waiting."""
        ident, now = server["id"], run_id(unit_info(server["unit"]))
        with self.lock:
            held = self.unapplied.get(ident)
            if not held or held["run"] != now:
                held = {"run": now, "before": settings_in(before)}
            old, new = held["before"], settings_in(after)
            held["changed"] = sorted(key for key in {**old, **new} if old.get(key) != new.get(key))
            self.unapplied[ident] = held
            save_state("unapplied.json", self.unapplied)

    # notifications, only for what needs someone to look

    def watch(self):
        while True:
            time.sleep(self.config.get("watch_seconds", 30))
            for server in self.servers.values():
                if not server.get("unit"):
                    continue
                can = games.of(server).can
                if "players" in can and time.monotonic() - self.visits_read.get(server["id"], -VISITS_SECONDS) >= VISITS_SECONDS:
                    try:
                        self.read_visits(server)
                    except Exception as error:
                        print(f"visits: {error!r}", file=sys.stderr, flush=True)
                for work in [w for w, need in ((self.keep_far, None), (self.measure, None), (self.revive, "revive"), (self.look_into, None), (self.sample, "pace")) if need in can or not need]:
                    try:
                        work(server)
                    except Exception as error:
                        print(f"{work.__name__}: {error!r}", file=sys.stderr, flush=True)
            try:
                self.shut_if_empty()
            except Exception as error:
                print(f"friends' door: {error!r}", file=sys.stderr, flush=True)
            try:
                listening = time.monotonic() - self.asked_alerts < ASKED_LATELY  # an app asks for them itself
                if self.devices or listening:
                    found = self.troubles()
                    self.keep_wrong(found, time.time())
                    if self.devices:
                        self.raise_alerts(found, time.time())
                else:
                    self.wrong_now = {}  # nobody looks, so it would only get old
            except Exception as error:
                print(f"notifications: {error!r}", file=sys.stderr, flush=True)

    def own_memory(self, server, pid):
        """How much of its memory the game itself uses, and the most it can get: {"used", "most"} in bytes, or {} if its Java doesn't say. Only
        the game's own user can see that, so its helper looks. The page asks every two seconds, and this changes slower."""
        path, now = server.get("files_socket") or server.get("options_socket"), time.monotonic()
        if not path or pid in (None, "", "0"):
            return {}
        until, whose, own = self.own.get(server["id"], (0, None, {}))
        if whose != pid or now >= until:
            try:
                own, until = ask_helper(path, {"op": "memory", "pid": int(game_process(pid))}, patience=5), now + 8
            except Problem:
                own, until = {}, now + 60
            self.own[server["id"]] = until, pid, own
        return own

    def sample(self, server):
        """How busy the game is, for the overview, and once in a while a point for the graphs."""
        ident, info = server["id"], unit_info(server["unit"])
        pid, status = info.get("MainPID", "0"), self.status(server, info)
        load = self.meters.setdefault(ident, Pace(games.of(server).thread)).measure(pid)
        # Right after a start it's always busy.
        lag = games.of(server).lag_line
        behind = bool(lag) and (status["uptime"] or 0) > 300 and bool(run("journalctl", "-o", "cat", "--no-pager", "-q", "-n", "1", "--since=-2min", "--grep", lag,
                                                                          f"_SYSTEMD_UNIT={server['unit']}").stdout)
        word = pace_word(load, behind)
        recent = self.recent[ident] = [*self.recent.get(ident, []), load][-4:] if load is not None else []
        close = word == "slow" or len(recent) == 4 and sum(recent) / 4 >= 0.85  # for two minutes, so one busy moment doesn't count
        self.paces[ident] = {"word": word, "load": load, "close": close} if word and (status["uptime"] or 0) > 60 else None
        if status["players"]:
            self.peaks[ident] = max(self.peaks.get(ident) or 0, status["players"]["online"])
        if self.paces[ident] and load is not None:
            self.loads[ident] = max(self.loads.get(ident) or 0, round(load, 3))
        used = process_memory(pid)[0]
        if used:
            self.tops[ident] = max(self.tops.get(ident) or 0, used)
        own = self.own_memory(server, pid) if used else {}
        self.shortages.setdefault(ident, Shortage()).add(pid, own, time.monotonic())
        if own:
            self.owns[ident] = max(self.owns.get(ident) or 0, own["used"])
        now, points = time.time(), self.history.get(ident, [])
        if not points or now - points[-1][0] >= self.config.get("history_seconds", 300) or now < points[-1][0]:
            points = [p for p in points if now - 86400 < p[0] < now] + [[round(now, 1), self.tops.pop(ident, None), self.peaks.pop(ident, None), self.loads.pop(ident, None), self.owns.pop(ident, None)]]
            self.history[ident] = points
            save_state("history.json", self.history)

    def revive(self, server):
        """After most crashes Minecraft closes the normal way, so to systemd it looks like someone stopped it, and it stays off.
        Start it again, unless it keeps happening."""
        ident, info = server["id"], unit_info(server["unit"])
        ended = info.get("InvocationID")
        if info.get("ActiveState") != "inactive" or not ended or self.settled.get(ident) == ended or self.fell.get(ident) == ended:
            return
        with self.action_lock:
            if self.busy(server) or restore_running(server) or run_id(unit_info(server["unit"])):
                return
            job = self.jobs.get(ident) or {}
            # After a change that went wrong, the panel has already decided what's best for the world.
            if job.get("step") == "failed" and time.time() * 1000 - job["ended"] < 900_000 or not fell_over(server["unit"], ended):
                self.settled[ident] = ended
                return
            now = time.monotonic()
            falls = self.falls[ident] = [t for t in self.falls.get(ident, []) if now - t < 900] + [now]
            self.fell[ident] = ended
            save_state("fell.json", self.fell)
            if len(falls) < 3:
                unit_action("start", server["unit"])
        note(server, "the server crashed, so the panel started it again" if len(falls) < 3 else
             f"the server crashed {len(falls)} times in 15 minutes, so it stays off for now", True)

    def look_into(self, server):
        """After a crash, find out why, once. The page shows it until someone closes it, or does something about it."""
        ident, info = server["id"], unit_info(server["unit"])
        known, job, now = self.why.get(ident) or {}, self.jobs.get(ident) or {}, int(time.time() * 1000)
        still = info.get("ActiveState") == "failed" or info.get("ActiveState") == "inactive" and info.get("InvocationID") and self.fell.get(ident) == info["InvocationID"]
        done = job.get("step") == "done" and (job.get("ended") or 0) > known.get("time", 0) and CHANGED & {step["id"] for step in job.get("steps", [])}
        if known.get("kind") and (now - known["time"] > 3 * 86_400_000 and not still or done):
            known = self.why[ident] = {"run": known["run"], "time": known["time"]}  # only so that it isn't looked into again
            save_state("why.json", self.why)
        if self.busy(server) or restore_running(server):
            return
        ended, result = self.fell.get(ident), ""
        if not ended or ended in (known.get("run"), known.get("before")):
            # To systemd that wasn't a crash, so this is about the ones it did see.
            tries = int(info.get("NRestarts") or 0), info.get("ActiveState") == "failed"
            if not any(tries) or self.looked.get(ident) == tries:
                return
            self.looked[ident] = tries
            ended, result = last_failure(server["unit"])
            if not ended or ended == known.get("run"):
                return
        lines = [line[:2000] for line in run("journalctl", "-o", "cat", "--no-pager", "-q", "-n", "1500", "--since=-1h", f"_SYSTEMD_UNIT={server['unit']}",
                                             f"_SYSTEMD_INVOCATION_ID={ended}").stdout.splitlines()]
        found = {}  # nothing about it in the past hour, so it's old
        if lines or result:
            found = self.helper(server, {"op": "crash", "lines": lines, "result": result}) if server.get("files_socket") else crash.explain(lines, result=result)
        again = found.get("title") == known.get("title") and now - known.get("time", 0) < 3_600_000
        # "before" is the last one that looked like a normal stop, because fell keeps that until the next
        self.why[ident] = {**found, "run": ended, "before": self.fell.get(ident), "time": now}
        save_state("why.json", self.why)
        if found and found["kind"] != "unknown" and not again:
            note(server, f"why it crashed: {found['title']}", True)

    def raise_alerts(self, troubles, now):
        """Tell about each trouble once, and again every day while it lasts (copies every week). If nobody could be reached, try again in five minutes."""
        changed = False
        for kind, trouble in troubles.items():
            told = self.alerts.get(kind)
            if not trouble:  # False means it's over. None means it can't be told yet, so that changes nothing.
                changed |= trouble is False and self.alerts.pop(kind, None) is not None
            elif not told or now - told["time"] >= (300 if not told["sent"] else 7 * 86400 if kind.startswith("copy") else 86400):
                self.alerts[kind] = {"time": now, "sent": self.push(kind, *trouble)}
                changed = True
        if changed:
            save_state("alerts.json", self.alerts)

    def keep_wrong(self, troubles, now):
        """For apps that ask what's wrong (API.md): what it is, and since when. None means wait and see, so then the last answer stays."""
        before, kept = self.wrong_now, {}
        for kind, trouble in troubles.items():
            old = before.get(kind)
            if trouble:
                kept[kind] = {"id": kind, "title": trouble[0], "text": trouble[1], "open": OPENS.get(kind.partition("-")[0], ""), "server": self.whose(kind),
                              "since": old["since"] if old else int(now * 1000)}
            elif trouble is None and old:
                kept[kind] = old
        self.wrong_now = kept

    def whose(self, kind):
        """The server that a kind of trouble like "down-zomboid" is about, or nothing if it's about the computer."""
        ident = kind.partition("-")[2]
        return ident if ident in self.servers else ""

    def wrong_for(self, me):
        """Everything that's wrong for the owner. A helper only hears about a server that's down. Asking tells no other device."""
        self.asked_alerts = time.monotonic()
        return {"alerts": [a for a in self.wrong_now.values() if me["role"] == "owner" or a["id"].startswith("down-") and self.may_see(me, self.servers.get(a["server"], {}))]}

    def troubles(self):
        """What's wrong right now: a title and a text for each kind, False if it's fine, or None to wait and see."""
        found = {}
        for server in self.servers.values():
            if server.get("unit"):
                found.update({f"{kind}-{server['id']}": trouble for kind, trouble in self.server_troubles(server).items()})
        disk = os.statvfs("/")
        used = 1 - disk.f_bavail / disk.f_blocks
        found["disk"] = ("The disk is almost full", f"{used:.0%} is used, and {disk.f_bavail * disk.f_frsize / 2 ** 30:.0f} GB is left. Backups and the world need room to be saved.") \
            if used >= self.config.get("disk_full", 0.9) else False if used < 0.87 else None
        left, limit = free_memory() / 2 ** 20, self.config.get("memory_low", 400)
        self.memory_since = (self.memory_since or time.monotonic()) if left < limit else None
        low = self.memory_since and time.monotonic() - self.memory_since >= self.config.get("patience", 300)
        found["memory"] = ("Memory is running low", f"The computer has had less than {limit} MB left for a few minutes. Your game may get slow or stop. A restart frees memory.") \
            if low else False if left > limit * 1.5 else None
        return found

    def server_troubles(self, server):
        ident, name, now, patience = server["id"], server["name"], time.monotonic(), self.config.get("patience", 300)
        units_now = units(*filter(None, (server["unit"], server.get("backup_unit"), server.get("restore_unit", "").replace("@.", "@*."))))
        info = units_now.get(server["unit"], {})
        status = self.status(server, info, units_now)
        count, (before, times) = int(info.get("NRestarts") or 0), self.crashes.get(ident, (None, []))
        falls = [t for t in self.falls.get(ident, []) if now - t < 900]  # the ones systemd doesn't count
        times = [t for t in times if now - t < 900] + ([now] * (count - before) if before is not None and count > before else [])
        if self.busy(server) or status["status"] in ("offline", "restoring"):  # someone did that
            down, times = False, []
        elif len(times) + len(falls) >= 3:
            down = f"{name} keeps crashing", f"It crashed {len(times) + len(falls)} times in the last 15 minutes. {self.why_line(ident)}"
        elif status["status"] == "online":
            down = False if status["uptime"] >= min(patience, 600) else None
        else:
            down = None
        if status["status"] == "online" or down is False:
            self.down_since.pop(ident, None)
        elif now - self.down_since.setdefault(ident, now) >= patience and not down:
            down = (f"{name} isn't answering", "It's running, but it hasn't answered for a few minutes. A restart may help.") if status["status"] == "not answering" else \
                (f"{name} is down", "It hasn't come back by itself. " + self.why_line(ident))
        self.crashes[ident] = count, times
        found = {"down": down}
        if server.get("backup_unit"):
            news, items = self.backup_news(server, units_now.get(server["backup_unit"], {})), self.backups(server)["items"]
            age = time.time() - items[0]["time"] / 1000 if items else 0
            missing = age > 26 * 3600 and status["status"] == "online" and status["uptime"] > 26 * 3600
            found["backup"] = None if news["running"] else ("A backup failed", f"{name}: " + (news["problem"].removeprefix("ERROR").strip(": .") or "the panel has the details") + ".") if news["problem"] else \
                ("Backups have stopped", f"There hasn't been a new backup of {name} for {age / 3600:.0f} hours.") if missing else False
            # A newer backup takes the place of one that didn't pass.
            bad = news["untested"] and not (items and items[0]["id"] > news["untested"])
            days = self.config.get("copy_days", 3)
            for copy in news["copies"]:
                ago, there = (time.time() - copy["time"] / 1000) / 86400 if copy["time"] else None, copy["name"]
                # One that never made a copy gets a few days from when it was let in.
                late = ago > days if ago is not None else not copy["again"] and not copy["soon"] and bool(copy["since"]) and time.time() - copy["since"] / 1000 > days * 86400
                found["copy" + ("" if copy["first"] else "-" + there)] = (f"{there} hasn't copied a backup", (f"The last copy is from {ago:.0f} days ago. " if ago else
                                                                           "None of its tries worked yet. ") + f"Is {there} off or asleep when it should copy?") if late else False
            found["test"] = ("A backup didn't pass its test", f"{name}: the newest backup may not be usable. Make a new one with \"back up now\".") if bad else False
        return found

    def why_line(self, ident):
        why = self.why.get(ident)
        return why["title"][0].upper() + why["title"][1:] + "." if why and why.get("kind", "unknown") != "unknown" and time.time() * 1000 - why["time"] < 3_600_000 else "The console in the panel may say why."

    def spot(self, kind):
        """Where a pressed notification goes, like "console-zomboid"."""
        return "-".join(filter(None, (OPENS.get(kind.partition("-")[0], ""), self.whose(kind))))

    def push(self, kind, title, text):
        """Send it to every device. True if at least one of them will get it."""
        return any([self.push_to(ident, kind, title, text)[0] for ident in list(self.devices)])

    def push_to(self, ident, kind, title, text):
        device = self.devices.get(ident)
        server = next((s for s in self.servers.values() if s.get("updates_socket")), None)
        if not device or not server:
            return False, "this device isn't on the list any more. switch its notifications off and on."
        try:
            reply = self.online(server, push.message(device, self.push_key, kind[:32], title, text[:500], self.spot(kind)))
        except Problem as problem:
            print(f"notifications: {problem}", file=sys.stderr, flush=True)
            return False, str(problem)
        if 200 <= reply["code"] < 300:
            return True, ""
        print(f"notifications: {urlsplit(device['endpoint']).netloc} said {reply['code']} {reply['said']!r}", file=sys.stderr, flush=True)
        if reply["code"] in (404, 410):  # it was switched off on the device, or the app was removed
            self.forget(ident)
            return False, "this device doesn't take notifications from the panel any more. switch them off and on."
        return False, f"the notification service refused it ({reply['code']}). details are in: journalctl -u classypanel"

    def forget(self, ident):
        with self.lock:
            if self.devices.pop(ident, None):
                save_state("devices.json", self.devices)

    def notifications(self, body):
        """The devices that get notifications, and switching them on and off."""
        what, ident = body.get("do"), str(body.get("id"))
        if what == "add":
            endpoint, p256dh, auth = (str(body.get(k)) for k in ("endpoint", "p256dh", "auth"))
            if not push.check(endpoint, p256dh, auth):
                raise Problem("this browser's notifications don't work with the panel.", 400)
            name = re.sub(r"[^a-z ]", "", str(body.get("name")))[:30] or "device"
            ident = hashlib.sha256(endpoint.encode()).hexdigest()[:16]
            with self.lock:
                if ident not in self.devices and len(self.devices) >= 10:
                    raise Problem("ten devices is the most. remove one first.")
                old = self.devices.get(ident)
                self.devices[ident] = {"endpoint": endpoint, "p256dh": p256dh, "auth": auth, "name": name, "time": old["time"] if old else int(time.time() * 1000)}
                save_state("devices.json", self.devices)
        elif what == "remove":
            self.forget(ident)
        elif what == "test":
            sent, problem = self.push_to(ident, "hello", "It works", "This is how the panel tells you when something needs your attention.")
            if not sent:
                raise Problem(problem, 502)
        elif what != "list":
            raise Problem("bad request", 400)
        with self.lock:
            if not self.push_key:
                self.push_key = push.new_key()
                save_state("push-key.json", {"key": self.push_key})
        return {"key": push.public(self.push_key), "you": ident, "devices": [{"id": i, "name": d["name"], "time": d["time"]} for i, d in self.devices.items()]}

    # restart when empty

    def wish(self, server, on):
        """Restart once, when nobody has been online for a while. A restart or stop before that ends the wish."""
        ident, now = server["id"], run_id(unit_info(server["unit"]))
        if on and not now:
            raise Problem("the server isn't running, so there's nothing to restart.")
        with self.lock:
            had = self.wishes.pop(ident, None)
            self.empty_since.pop(ident, None)
            if on:
                self.wishes[ident] = {"run": now}
            if on or had:
                save_state("when-empty.json", self.wishes)
        return had

    def watch_empty(self, server):
        while True:
            time.sleep(server.get("empty_poll", 10))
            try:
                self.check_planned(server)
                self.check_empty(server)
            except Problem:
                pass  # busy with something else, so it waits for that
            except Exception as error:
                print(f"restart when empty: {error!r}", file=sys.stderr, flush=True)

    def check_empty(self, server):
        ident = server["id"]
        wish = self.wishes.get(ident)
        if not wish:
            return
        if wish["run"] != run_id(unit_info(server["unit"])):
            self.wish(server, False)
            return
        if self.online_players(server) != 0:  # also when it can't tell
            self.empty_since.pop(ident, None)
            return
        since = self.empty_since.setdefault(ident, int(time.time() * 1000))
        if time.time() * 1000 - since < server.get("empty_seconds", 180) * 1000:
            return
        with self.action_lock:
            self.need_quiet(server)
            # Someone may have joined or cancelled it just now.
            if self.wishes.get(ident) is not wish or self.backing_up(server) or self.online_players(server) != 0:
                return
            self.wish(server, False)
            self.notice(server, "restart")
            self.learn_power(server, "restart")
            unit_action("restart", server["unit"])
        note(server, "restarted, because nobody was online")

    def plan_restarts(self, server, body):
        """Restart every day or week, at an hour when it matters least. "day" counts from monday, and None is every day."""
        ident, day, hour = server["id"], body.get("day"), body.get("hour")
        if "schedule" not in abilities(server):
            raise Problem("unknown action", 404)
        if body.get("on") is not True:
            with self.lock:
                had = self.planned.pop(ident, None)
                save_state("restarts.json", self.planned)
            if had:
                note(server, "turned the planned restarts off")
            return {"restarts_at": None}
        whole = lambda n, most: isinstance(n, int) and not isinstance(n, bool) and 0 <= n <= most  # noqa: E731
        if not whole(hour, 23) or not (day is None or whole(day, 6)):
            raise Problem("bad request", 400)
        now = time.localtime()
        with self.lock:  # if that hour has begun already, the first one is the next time
            self.planned[ident] = {"day": day, "hour": hour, "asked": time.strftime("%Y-%m-%d", now) if now.tm_hour == hour else ""}
            save_state("restarts.json", self.planned)
        note(server, f"planned a restart {'every day' if day is None else 'every ' + DAYS[day]} at {hour:02}:00")
        return {"restarts_at": {"day": day, "hour": hour}}

    def check_planned(self, server, now=None):
        """When it's time, it's the same as "restart when empty": it waits until nobody has been online for a few minutes."""
        plan, now = self.planned.get(server["id"]), now or time.localtime()
        today = time.strftime("%Y-%m-%d", now)
        if not plan or now.tm_hour != plan["hour"] or plan["day"] not in (None, now.tm_wday) or plan["asked"] == today:
            return
        with self.lock:
            plan["asked"] = today
            save_state("restarts.json", self.planned)
        info = unit_info(server["unit"])
        up = self.status(server, info)["uptime"]
        if server["id"] in self.wishes or info.get("ActiveState") != "active" or (up or 0) < server.get("fresh_seconds", 6 * 3600):
            return  # it's off, or it had its restart not long ago
        self.wish(server, True)
        note(server, "time for the planned restart. it waits until nobody is online")

    # who came and went

    def read_visits(self, server):
        ident = server["id"]
        with self.visits_lock:
            mine = self.visits.setdefault(ident, {"until": 0, "people": {}})
            events = came_and_went(server, mine["until"])
            if server.get("options_socket"):  # Zomboid writes that in a log of its own
                more = ask_helper(server["options_socket"], {"op": "happened", "since": mine["until"]})["events"]
                for _, who, what in more:
                    if what == "died":
                        mine.setdefault("deaths", {})[who] = mine.get("deaths", {}).get(who, 0) + 1
                events = sorted(events + more, key=lambda e: e[0])
            if events:
                add_visits(mine["people"], [event for event in events if event[2] != "died"])
                mine["until"] = events[-1][0]
                for name in sorted(mine["people"], key=lambda n: mine["people"][n][-1][0])[:-500]:
                    del mine["people"][name]
                save_state("visits.json", self.visits)
            self.visits_read[ident] = time.monotonic()
            return {name: [list(v) for v in visits] for name, visits in mine["people"].items()}

    def person(self, ident, player, name, me):
        """One player's page. When exactly someone was on is for who looks after the players, so a viewer doesn't get that."""
        server = self.server(ident)
        if "players" not in abilities(server):
            raise Problem("this server has no players page", 404)
        if server.get("files_socket"):
            found = self.helper(server, {"op": "person", "id": player})
        else:
            found = {"first": None, **ask_helper(server["options_socket"], {"op": "person", "id": player})}
        visits = next((v for n, v in self.read_visits(server).items() if n.lower() == name.lower()), [])
        if not server.get("files_socket"):  # the game itself doesn't keep these
            now, deaths = time.time() * 1000, self.visits.get(server["id"], {}).get("deaths", {})
            found["played"] = round(sum((to or now) - since for since, to in visits) / 1000) if visits else None
            found["deaths"] = next((n for who, n in deaths.items() if who.lower() == name.lower()), None)
        if visits:
            found["first"] = min(found["first"] or visits[0][0], visits[0][0])
        if me["role"] != "viewer":
            found["visits"] = visits[::-1]
        return found

    def search(self, ident, wanted, me, chat=False):
        server = self.server(ident)
        wanted = " ".join(wanted.split())
        if not server.get("unit") or not 2 <= len(wanted) <= 100 or not wanted.isprintable():
            raise Problem("type at least two letters to search for", 400)
        if not self.searching.acquire(timeout=10):  # one at a time, because it reads a lot
            raise Problem("another search is still going. try again in a moment.", 503)
        try:
            seen = for_helpers if me["role"] != "owner" else str
            found = search_log(server, wanted, seen, chat, me["role"] == "owner")
            if chat and server.get("options_socket"):  # Zomboid writes its chat in files of its own
                said = [chat_line(one) for one in ask_helper(server["options_socket"], {"op": "talk", "since": int(time.time() - 90 * 86400) * 1000, "find": wanted})["lines"]]
                lines = sorted(found["lines"] + [line for line in said if has_words(line, wanted, seen)], key=lambda line: -line["time"])
                found = {"lines": lines[:MAX_FOUND], "more": found["more"] or len(lines) > MAX_FOUND}
            return found
        except subprocess.TimeoutExpired:
            raise Problem("that took too long. try a longer word.", 503)
        finally:
            self.searching.release()

    def open_backup(self, ident, wanted):
        """A backup to download: its size, and where to read it. A small program that can only read the backups sends it."""
        server = self.server(ident)
        if "download" not in abilities(server):
            raise Problem("backups can't be downloaded here", 404)
        if not BACKUP_ID.fullmatch(wanted) or wanted not in {b["id"] for b in self.backups(server)["items"]}:
            raise Problem("that backup doesn't exist", 404)
        sock = socket.socket(socket.AF_UNIX)
        try:
            sock.settimeout(60)
            sock.connect(server["download_socket"])
            sock.sendall(wanted.encode() + b"\n")
            stream = sock.makefile("rb")
            size = stream.readline(100).strip()
            if not size.isdigit():
                raise ValueError(size)
        except (OSError, ValueError) as error:
            sock.close()
            print(f"download: {error!r}", file=sys.stderr, flush=True)
            raise Problem("the backup can't be read right now. try again in a moment.", 502)
        note(server, "downloaded the backup from {}-{}-{}, {}:{}".format(*wanted.split("-")))
        return int(size), sock, stream

    # mod updates

    # the friends' door

    def door_file(self):
        """What door.sh wrote: {"state": "open", "host": ...}, {"state": "waiting", "link": ...}, {"state": "failed", "error": ...}, or nothing."""
        try:
            info = os.stat(DOOR_FILE)
            if self.door_seen[0] != (info.st_mtime_ns, info.st_ino):
                with open(DOOR_FILE) as f:
                    found = json.load(f)
                self.door_seen = (info.st_mtime_ns, info.st_ino), found if isinstance(found, dict) else {}
        except (OSError, ValueError):
            self.door_seen = None, {}
        return self.door_seen[1]

    def door_unsafe(self):
        """The version that fixes something urgent, if this one doesn't have it yet. The door stays shut until then."""
        fixed = self.release.get("security")
        return fixed if isinstance(fixed, str) and newer(fixed, version()) else None

    def door_host(self):
        """The door's address while it's open, or None."""
        found = self.door_file()
        host = str(found.get("host"))
        return host if found.get("state") == "open" and DOOR_HOST.fullmatch(host) and not self.door_unsafe() else None

    def door_busy(self):
        return unit_info(DOOR_UNIT).get("ActiveState") in ("activating", "active")

    def switch_door(self, on):
        path = os.path.join(os.path.dirname(SESSION_FILE), "door-answer.json")
        with open(os.open(path + ".new", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
            json.dump({"do": "on" if on else "off"}, f)
        os.replace(path + ".new", path)
        unit_action("start", DOOR_UNIT)

    def door(self, body):
        """The friends' door, for the owner: status, on (the page asks that with the first invite) or off."""
        what = body.get("do")
        if what not in ("status", "on", "off"):
            raise Problem("bad request", 400)
        if what != "status":
            if self.door_busy():
                raise Problem("it's still busy with the last change. try again in a moment.", 409)
            if what == "on":
                if not self.anyone_invited():
                    raise Problem("invite someone first. the address is only there for people you invited.", 409)
                if self.door_unsafe():
                    raise Problem(f"update classypanel to {self.door_unsafe()} first. it fixes something that matters for this.", 409)
                if not self.tailnet_hosts:
                    raise Problem("set up tailscale first. it's what carries the connection.", 409, setup=tailscale_command())
            self.switch_door(what == "on")
            note(None, "opened the friends' door" if what == "on" else "closed the friends' door")
            time.sleep(0.3)
        found, busy = self.door_file(), self.door_busy()
        state = found.get("state") if found.get("state") in ("open", "waiting", "failed") else "closed"
        if busy and state != "waiting":
            state = "busy"
        elif state == "waiting" and not busy:
            state = "closed"
        elif state == "open" and self.door_unsafe():
            state = "shut"
        link = str(found.get("link") or "")
        return {"state": state, "host": self.door_host(), "unsafe": self.door_unsafe(), "ready": bool(self.tailnet_hosts), "setup": tailscale_command(),
                "link": link if state == "waiting" and re.fullmatch(r"https://login\.tailscale\.com/[A-Za-z0-9/?=&._%-]{1,300}", link) else None,
                "error": str(found.get("error") or "it didn't open. try again in a moment.")[:300] if state == "failed" else None}

    def shut_if_unsafe(self):
        """A newer classypanel fixes something urgent, so the door closes by itself. The panel refuses everyone there meanwhile."""
        if self.door_unsafe() and self.door_file().get("state") == "open" and not self.door_busy():
            self.switch_door(False)
            note(None, f"closed the friends' door until classypanel is updated to {self.door_unsafe()}", True)
            self.push("door", "The friends' door closed itself", f"classypanel {self.door_unsafe()} fixes something urgent. Update the panel, then let friends in again.")

    def anyone_invited(self):
        """Does anyone but the owner have access, or an invite that still works?"""
        with self.lock:
            return any(h["joined"] or not h["expired"] for h in self.helper_list())

    def shut_if_empty(self):
        """Nobody has access any more, so nobody needs the friends' door. The next invite opens it again, after a yes."""
        if self.door_file().get("state") == "open" and not self.anyone_invited() and not self.door_busy():
            self.switch_door(False)
            note(None, "closed the friends' door, because nobody has access any more", True)

    def murmur(self, text, say=lambda text: note(None, text, True)):
        """Something strangers can cause as often as they like, so the logs only get it now and then."""
        now = time.monotonic()
        if now - self.murmured.get(text, -FORGET_TRIES) >= FORGET_TRIES:
            self.murmured[text] = now
            say(text)

    # friends outside this home, who have to get past the router

    def far_ports(self, server):
        if server.get("options_socket"):
            found = ask_helper(server["options_socket"], {"op": "players"})
            return [[int(found["port"]), "UDP"], [int(found["port2"]), "UDP"]]
        return [[server.get("game_port") or 25565, "TCP"]]

    def far_address(self, server):
        """What friends outside this home type, once it's known that it's the way in."""
        far = self.far.get(server["id"], {})
        address = far.get("address") or far.get("outside")
        return {"outside": address} if address and (far.get("on") or far.get("works") or far.get("given") or far.get("address")) else {}

    def far_change(self, server, **new):
        with self.far_lock:
            far = {**self.far.get(server["id"], {}), **new}
            self.far = {**self.far, server["id"]: {key: value for key, value in far.items() if value is not None}}
            save_state("far.json", self.far)
        return self.far[server["id"]]

    def ask_router(self, server, op, ports):
        said = ask_helper(ROUTER_SOCKET, {"op": op, "ports": ports}, patience=45)
        if said.get("outside"):
            self.far_change(server, outside=said["outside"])
        return said

    def measure(self, server):
        """How much of the disk a server's worlds take. Counting many files takes a while, so it's done now and then, in a thread."""
        ident, place = server["id"], server.get("files_socket") or server.get("options_socket")
        if not place or time.monotonic() - self.measured.get(ident, -ROOM_AGAIN) < self.config.get("room_seconds", ROOM_AGAIN):
            return
        self.measured[ident] = time.monotonic()

        def count():
            try:
                said = ask_helper(place, {"op": "room", **({"all": True} if games.mark(server) else {})})
                self.rooms[ident] = int(said["worlds"])
                if said.get("all"):
                    self.wholes[ident] = int(said["all"])
                if said.get("version"):
                    self.versions[ident] = str(said["version"])
            except (Problem, KeyError, TypeError, ValueError) as problem:
                print(f"room: {problem!r}", file=sys.stderr, flush=True)
        threading.Thread(target=count, daemon=True).start()

    def disk(self, server):
        """How full the disk is, and what the worlds and backups of every server on it take, once that's been counted."""
        place = server.get("disk", "/")
        said = os.statvfs(place)
        found = {"used": (said.f_blocks - said.f_bfree) * said.f_frsize, "total": said.f_blocks * said.f_frsize, "free": said.f_bavail * said.f_frsize}
        here = [s for s in self.servers.values() if s.get("unit") and s.get("disk", "/") == place]
        counted = [s for s in here if s.get("files_socket") or s.get("options_socket")]
        if counted and all(s["id"] in self.rooms for s in counted):
            worlds = sum(self.rooms[s["id"]] for s in counted)
            backups = sum(b["size"] for s in here if s.get("backup_list") for b in self.backups(s)["items"])
            if worlds + backups <= found["used"]:  # or the backups are on another disk
                found.update(worlds=worlds, backups=backups)
        return found

    def keep_far(self, server):
        """The line in the router runs out by itself, so ask for it again now and then. In a thread, because a router can be slow."""
        far, ident = self.far.get(server["id"], {}), server["id"]
        if not far.get("on") or time.monotonic() - self.far_renewed.get(ident, -ROUTER_AGAIN) < self.config.get("router_seconds", ROUTER_AGAIN):
            return
        self.far_renewed[ident] = time.monotonic()

        def renew():
            try:
                said = self.ask_router(server, "open", far["ports"])
                trouble = None if said.get("open") else "your router doesn't answer any more."
            except Problem as problem:
                trouble = str(problem)
            if self.far.get(ident, {}).get("on") and trouble != self.far[ident].get("trouble"):
                self.far_change(server, trouble=trouble)
        threading.Thread(target=renew, daemon=True).start()

    def from_anywhere(self, ident, body):
        """The owner's way to let friends outside this home in: look, on, off, check, or an address of their own."""
        server, what = self.server(ident), body.get("do")
        if what not in ("look", "on", "off", "check", "address", "outside", "home", "worked"):
            raise Problem("bad request", 400)
        if not server.get("unit") or "players" not in games.of(server).can:
            raise Problem("this server isn't installed yet")
        far, ports, reply = self.far.get(ident, {}), self.far_ports(server), {}
        if what == "address":
            typed = str(body.get("address") or "").strip().lower().removeprefix("http://").removeprefix("https://").rstrip("/.")
            typed = typed.removesuffix(f":{ports[0][0]}")
            if typed and not PLACE.fullmatch(typed):
                raise Problem("that doesn't look like an address. it's like play.example.net, or four numbers with dots.", 400)
            far = self.far_change(server, address=typed or None, works=None, failed=None, by=None)
            note(server, f"set the address for friends to {typed}" if typed else "took away the address for friends")
        elif what == "outside":  # what a web address of their own has to point to
            far = self.far_change(server, outside=self.far_online({"op": "outside"})["address"])
        elif what == "home":  # whether only people in this home play, as the owner answered on the overview
            far = self.far_change(server, home=body.get("on") is True)
        elif what == "worked":  # a friend got in, which is the only way to know for a game that can't be tried from outside
            if not (far.get("address") or far.get("outside")):
                raise Problem("there's no address for friends yet", 409)
            now, got_in = int(time.time() * 1000), body.get("on") is not False
            far = self.far_change(server, works=now if got_in else None, failed=None if got_in else now, by="friend")
        elif what == "check":
            if not far.get("address"):
                far = self.far_change(server, outside=self.far_online({"op": "outside"})["address"], given=True if server.get("options_socket") else None)
            if not server.get("options_socket"):  # only minecraft can be tried from outside
                if self.status(server, unit_info(server["unit"]))["status"] != "online":
                    raise Problem("start the server first. it can only be tried while it's on.", 409)
                answers = self.far_online({"op": "knock", "address": far.get("address") or far["outside"], "port": ports[0][0]})
                reply.update(answers=answers["answers"], again=answers["again"])
                now = int(time.time() * 1000)
                far = self.far_change(server, works=now if reply["answers"] else None, failed=None if reply["answers"] else now, by=None)
        else:
            if what == "off":
                far = self.far_change(server, on=None, trouble=None, works=None, failed=None, by=None, given=None)
            if what == "off" and far.get("ports") and far["ports"] != ports:  # the ones it opened, even if the game has others now
                self.ask_router(server, "close", far["ports"])
            said = self.ask_router(server, {"look": "look", "on": "open", "off": "close"}[what], ports)
            if what == "on":
                if not said.get("open"):
                    raise Problem("your router didn't let the panel do this, so you do it by hand.", 409)
                self.far_renewed[ident] = time.monotonic()
                self.far_change(server, on=True, ports=ports, trouble=None, failed=None, home=False)
            if what != "look":
                note(server, "let friends join from anywhere" if what == "on" else "closed the way in from outside")
            reply["router"] = {key: said.get(key) for key in ("router", "me", "can", "name", "shared", "open")}
            far = self.far.get(ident, {})
        return {**reply, "ports": ports, "on": bool(far.get("on")), "address": far.get("address"), "outside": far.get("outside"),
                "works": far.get("works"), "failed": far.get("failed"), "by": far.get("by"), "given": bool(far.get("given")), "home": far.get("home") is True, "trouble": far.get("trouble"), "tries": not server.get("options_socket")}

    def far_online(self, request):
        server = next((s for s in self.servers.values() if s.get("updates_socket")), None)
        if not server:
            raise Problem("this panel has nothing to go online with", 409)
        return self.online(server, request)

    # updates of classypanel itself

    def check_release_now_and_then(self):
        time.sleep(90)
        while True:
            if time.time() - self.release.get("time", 0) / 1000 > RELEASE_CHECK_HOURS * 3600:
                try:
                    self.check_release()
                except Exception as problem:  # it also closes the friends' door when that isn't safe, so it has to go on
                    print(f"release check: {problem}", file=sys.stderr, flush=True)
            time.sleep(1800)

    def check_release(self):
        server = next((s for s in self.servers.values() if s.get("updates_socket")), None)
        if not server:
            raise Problem("this panel has no update checker to go online with", 409)
        try:
            reply = self.online(server, {"op": "release", "current": version()})
        except Problem as problem:
            self.release = {**self.release, "time": int(time.time() * 1000), "error": str(problem)}
            save_state("release.json", self.release)
            raise
        self.release = {"time": int(time.time() * 1000), "newest": reply.get("newest"), "security": reply.get("security"), "why": reply.get("why"), "error": None}
        save_state("release.json", self.release)
        self.shut_if_unsafe()

    def newer_release(self):
        """The version of classypanel that's out and isn't installed yet, or None."""
        newest = self.release.get("newest")
        number = lambda v: tuple(int(p) for p in v.split("."))  # noqa: E731
        return newest if isinstance(newest, str) and re.fullmatch(r"\d{1,4}\.\d{1,4}\.\d{1,4}", newest) and number(newest) > number(version()) else None

    def release_info(self):
        """What the settings page shows under "updates"."""
        current, newest = version(), self.newer_release()
        info = unit_info(SELF_UPDATE_UNIT)
        lines = run("journalctl", "-t", SELF_UPDATE_TAG, "-n", "12", "-o", "cat", "--no-pager", "-q", f"_SYSTEMD_INVOCATION_ID={info.get('InvocationID', '')}").stdout \
            if info.get("InvocationID") else ""
        return {"current": current, "newest": newest, "checked": self.release.get("time"), "why": self.release.get("why"), "error": self.release.get("error"),
                "running": info.get("ActiveState") in ("activating", "active"), "failed": info.get("Result") not in (None, "", "success"),
                "lines": [line[:300] for line in lines.splitlines() if line.strip()]}

    def panel_update(self, body):
        """The settings page's "updates": check now, or install the newest signed release, as root, through its own service."""
        do = body.get("do")
        if do == "check":
            self.check_release()
        elif do == "install":
            info = self.release_info()
            if info["running"]:
                raise Problem("the update is already going", 409)
            if not info["newest"] or body.get("version") != info["newest"]:
                raise Problem("there's no newer classypanel to install. check again.", 409)
            if self.trash_now(in_trash()[0])["busy"]:
                raise Problem("a server is being deleted or put back right now. wait until that's done.", 409)
            path = os.path.join(os.path.dirname(SESSION_FILE), "self-update.json")
            with open(os.open(path + ".new", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
                json.dump({"version": info["newest"]}, f)
            os.replace(path + ".new", path)
            unit_action("start", SELF_UPDATE_UNIT)
            print(f"panel update to {info['newest']} started", file=sys.stderr, flush=True)
            time.sleep(0.3)
        elif do != "status":
            raise Problem("bad request", 400)
        return self.release_info()

    def check_daily(self, server):
        time.sleep(FIRST_LOOK)
        try:
            if server.get("files_socket"):
                self.helper(server, {"op": "extras"})  # says which Minecraft this is, so its lists are made without waiting for a visit
        except Exception as error:
            print(f"first look: {error}", file=sys.stderr, flush=True)
        while True:
            last = (self.updates.get(server["id"]) or {}).get("time", 0) / 1000
            if time.time() - last > 23 * 3600:
                try:
                    self.check_updates(server)
                except Exception as error:
                    print(f"update check: {error}", file=sys.stderr, flush=True)
            time.sleep(3600)

    def check_updates(self, server):
        if "workshop" in abilities(server):
            return self.check_mods(server)
        found = self.helper(server, {"op": "extras"})
        setup = known_setup(found)
        game, paper, whose = setup["version"], setup["mode"] == "paper", start.loader(setup)
        with ThreadPoolExecutor(2) as pool:
            # Meanwhile, because it asks someone else. A Paper server can only go as far as Paper has a stable build, and so for NeoForge.
            # Forge only comes from its own page, so a newer one is up to whoever runs this.
            latest = pool.submit(lambda: {"game": game}) if setup["mode"] == "forge" else \
                pool.submit(self.online, server, {"op": "paper" if paper else "neoforge" if setup["mode"] == "neoforge" else "versions"})
            build = pool.submit(self.online, server, {"op": "paper", "game": game}) if paper else None
            # A modpack's mods belong together, so they aren't updated one by one.
            updates = {"time": int(time.time() * 1000), "game": game, "files": {} if (setup.get("pack") or {}).get("name") else self.look_up(server, found, game, whose=whose)}
        updates["packs"] = self.newer_packs(server, found)
        try:
            updates["latest"] = latest.result()["game"]
            if build:
                updates["build"] = {"game": game, "build": build.result()["build"]}
        except Problem as problem:  # the mods still count
            print(f"update check: {problem}", file=sys.stderr, flush=True)
        with self.lock:
            self.updates[server["id"]] = updates
            save_state("updates.json", self.updates)

    def newer_packs(self, server, found):
        """Which of the modpacks in this world are out in a newer version for it."""
        world, newer_ones = self.takes_mods(found), {}
        for pack in (found.get("packs") or {}).get("here") or [] if world else []:
            try:
                new = self.online(server, {"op": "modpack", "project": pack["id"], "game": world["game"], "loader": world["loader"]})
                if new["fits"] and new["version"] != pack["version"]:
                    newer_ones[pack["id"]] = new["version"]
            except Problem as problem:  # it may be gone from Modrinth. the mods still count
                print(f"update check: {problem}", file=sys.stderr, flush=True)
        return newer_ones

    def build(self):
        """An open page loads itself again when this changes."""
        check_lists()
        return self.version + "-" + static_file("index.html")[1]

    def helper(self, server, request, body=None, size=0):
        reply = ask_helper(server["files_socket"], request, body, size)
        if isinstance(reply, dict) and isinstance(reply.get("setup"), dict):
            self.want_lists(str(reply["setup"].get("version") or ""))
        return reply

    def want_lists(self, version):
        """Asks for the console's suggestions for this version, if there are none yet. Not more than once a day."""
        if not GAME_VERSION.fullmatch(version) or version == lists_version() or time.time() - self.lists_asked.get(version, 0) < 86400:
            return
        self.lists_asked[version] = time.time()
        try:
            unit_action("start", f"classypanel-lists@{version}.service")
        except Problem as problem:
            print(f"console lists: {problem}", file=sys.stderr, flush=True)

    def online(self, server, request):
        reply, sock, _ = ask_updates(server["updates_socket"], request)
        sock.close()
        return reply

    def look_up(self, server, found, game, upgrade=False, whose="fabric"):
        files = [{"hash": i["info"]["sha512"], "kind": kind} for kind in ADDONS for i in found[kind] if i["on"]]
        return self.online(server, {"op": "check", "files": files, "game": game, "upgrade": upgrade, "loader": whose})["files"]

    def fetch(self, server, kind, name, request, job=None, **more):
        """Download one file and hand it to files.py, which checks its fingerprint."""
        reply, sock, stream = ask_updates(server["updates_socket"], request)
        with sock:
            size = reply.get("size") or request["size"]
            return self.helper(server, {"op": "upload", "kind": kind, "file": name, "size": size, **more},
                               Counted(stream, size, job["steps"][0], name) if job else stream, size)

    def fetch_mod(self, server, kind, new, replaces=None, job=None):
        return self.fetch(server, kind, new["file"], {"op": "download", "url": new["url"], "size": new["size"]}, job,
                          sha512=new["sha512"], replaces=replaces)

    def get_update(self, server, mark):
        """Download one update and queue it."""
        new = (self.updates.get(server["id"]) or {}).get("files", {}).get(mark) or {}
        if new.get("state") != "update":
            raise Problem("there's no update for that file. check for updates again.", 404)
        found = self.helper(server, {"op": "extras"})
        old = next(((kind, i["file"]) for kind in ADDONS for i in found[kind]
                    if i["on"] and i["info"]["sha512"] == mark), None)
        if not old:
            raise Problem("that file has changed since the last check. check for updates again.")
        self.fetch_mod(server, old[0], new, old[1])

    def add_missing(self, server, ident):
        """Find the mod that another one needs, and queue it. Returns its file."""
        found = self.helper(server, {"op": "extras"})
        problem = next((p for p in found["problems"] if p["id"] == ident and p["kind"] == "missing"), None)
        if not problem:
            raise Problem("that isn't missing any more", 404)
        game = (found["next"] or known_setup(found))["version"]
        # Modrinth's own list of what the new versions need, in case the mod goes by another name there.
        listed = [n for f in (self.updates.get(server["id"]) or {}).get("files", {}).values() for n in f.get("needs_ids", [])]
        tries, last = list(dict.fromkeys([ident, ident.replace("_", "-"), *listed]))[:8], None
        for project in tries:
            try:
                new = self.online(server, {"op": "find", "project": project, "game": game, "loader": start.loader(found["next"] or known_setup(found))})
            except Problem as error:
                last = last or error
                continue
            if any(c["kind"] == "mods" and c["file"] == new["file"] for c in found["pending"]):
                continue
            after = self.fetch_mod(server, "mods", new)
            if not any(p["id"] == ident and p["kind"] == "missing" for p in after["problems"]):
                return new["file"]
            self.helper(server, {"op": "cancel", "kind": "mods", "file": new["file"]})  # a different mod with that name
        raise last or Problem(f"i couldn't find {ident} on modrinth. add it by hand, or disable the mod that needs it.")

    def game_after(self, found):
        """The Minecraft version once the waiting changes are in."""
        return (found["next"] or known_setup(found))["version"]

    def here(self, found, after=False):
        """The fingerprints of the mods, plugins and datapacks that are here or waiting. With "after", only what's on after the restart."""
        gone = {(c["kind"], c["file"]) for c in found["pending"] if c["do"] in ("remove", "off")} if after else set()
        back = {(c["kind"], c["file"]) for c in found["pending"] if c["do"] == "on"}
        items = [i["info"] for kind in ADDONS for i in found[kind] if not after or (kind, i["file"]) not in gone and (i["on"] or (kind, i["file"]) in back)]
        return [info["sha512"] for info in items + [c.get("info") or {} for c in found["pending"] if c["do"] == "add"] if info.get("sha512")]

    def can_have(self, server, found, kind):
        """Before 1.14 there's no Fabric, and before 1.13 there are no datapacks. Say so, instead of offering what can never run."""
        game = self.game_after(found)
        if kind == "mods" and not (found["next"] or known_setup(found)).get("loader") and not self.online(server, {"op": "versions", "game": game})["loader"]:
            raise Problem(f"there's no fabric for minecraft {game}. mods from before 1.14 are made for forge: pick that under \"change mode\"." if newer("1.14", game) else
                          f"mods need fabric, and there's no fabric for minecraft {game}.")
        if kind == "datapacks" and newer("1.13", game):
            raise Problem("datapacks came with minecraft 1.13, so this version doesn't have them.")

    def find(self, server, body):
        """Look on Modrinth for something new. Nothing changes."""
        found = self.helper(server, {"op": "extras"})
        self.can_have(server, found, body.get("kind"))
        reply = self.online(server, {"op": "search", "kind": body.get("kind"), "game": self.game_after(found), "text": body.get("text"), "from": body.get("from"),
                                     "easy": body.get("easy"), "have": self.here(found), "loader": start.loader(found["next"] or known_setup(found))})
        return {**reply, "game": self.game_after(found)}

    def take(self, server, body):
        """Get something from Modrinth, with what it needs, and queue it. If one of them doesn't come, none of them stay."""
        kind = body.get("kind")
        found = self.helper(server, {"op": "extras"})
        self.can_have(server, found, kind)
        files = self.online(server, {"op": "take", "kind": kind, "project": body.get("id"), "game": self.game_after(found), "have": self.here(found, True),
                                     "loader": start.loader(found["next"] or known_setup(found))})["files"]
        added = []
        try:
            for new in files:
                self.fetch_mod(server, kind, new)
                added.append(new)
        except Problem:
            for new in added:
                self.helper(server, {"op": "cancel", "kind": kind, "file": new["file"]})
            raise
        return [new["name"] for new in reversed(files)] + (self.unsaid(server, {new["file"] for new in added}) if kind == "mods" else [])

    def unsaid(self, server, mine):
        """What the new mods need without saying so on Modrinth, which is mostly Fabric API. The mods themselves do say it."""
        tried, came = set(), []
        for _ in range(8):
            found = self.helper(server, {"op": "extras"})
            missing = next((p["id"] for p in found["problems"] if p["kind"] == "missing" and p["file"] in mine and p["id"] not in tried), None)
            if not missing:
                break
            tried.add(missing)
            try:
                new = self.add_missing(server, missing)
            except Problem:
                continue  # it's in the list of problems, with what can be done about it
            mine.add(new)
            came.append(next((c["info"].get("name") for c in self.helper(server, {"op": "extras"})["pending"] if c["kind"] == "mods" and c["file"] == new and c.get("info")), None) or new)
        return came

    def project_picture(self, server, project):
        return self.online(server, {"op": "picture", "project": project})["picture"]

    # Zomboid's mods come from the Steam Workshop. workshop.py asks Steam and downloads, zomboid.py knows what the server uses.

    def mods(self, server, request=None):
        """What the game page shows, after a change if there is one."""
        found = ask_helper(server["options_socket"], request or {"op": "mods"})
        known = self.updates.get(server["id"]) or {}
        for item in found["items"]:
            new = (known.get("items") or {}).get(item["id"]) or {}
            item["update"] = bool(item["on"] and item["made"] and new.get("updated", 0) > item["made"] and item["wait"] != "update")
            item["gone"] = bool(known) and item["id"] in (known.get("asked") or []) and (not new or new["banned"])
        newest = known.get("game") or {}
        here = found["game"]["build"]
        found["upgrade"] = newest if here and newest and not found["next"] and int(newest["build"]) > int(here) else None
        found["updates"] = {"time": known["time"]} if known else None
        return found

    def check_mods(self, server):
        found = ask_helper(server["options_socket"], {"op": "mods"})
        ids, updates = [item["id"] for item in found["items"]], {"time": int(time.time() * 1000)}
        if ids:
            updates.update(asked=ids, items=ask_steam(server["workshop_socket"], {"op": "details", "have": ids})["items"])
        try:
            updates["game"] = ask_steam(server["workshop_socket"], {"op": "newest"})
        except Problem as problem:  # the mods still count
            updates["game"] = (self.updates.get(server["id"]) or {}).get("game")
            print(f"update check: {problem}", file=sys.stderr, flush=True)
        with self.lock:
            self.updates[server["id"]] = updates
            save_state("updates.json", self.updates)

    def change_mods(self, server, body):
        op = body.get("op")
        if op == "check":
            self.check_mods(server)
        elif op == "look":
            have = [item["id"] for item in ask_helper(server["options_socket"], {"op": "mods"})["items"]]
            return {**ask_steam(server["workshop_socket"], {"op": "look", "text": str(body.get("text") or ""), "have": have}), "have": have}
        elif op == "add":
            ids = [i for i in body.get("ids") or [] if isinstance(i, str) and re.fullmatch(r"\d{6,20}", i)]
            if not ids:
                raise Problem("bad request", 400)
            with self.action_lock:
                self.need_quiet(server)
                self.begin(server, "download", self.run_add, ids)
        elif op == "get":
            newer = {item["id"] for item in self.mods(server)["items"] if item["update"]}
            ids = [i for i in body.get("ids") or [] if i in newer]
            if not ids:
                raise Problem("there's no update for that mod. check for updates again.", 404)
            with self.action_lock:
                self.need_quiet(server)
                self.begin(server, "download", self.run_get, ids)
        elif op == "prepare":
            with self.action_lock:
                self.need_quiet(server)
                self.begin(server, "download", self.run_new_game)
        else:
            raise Problem("unknown action", 404)
        return self.mods(server)

    def run_add(self, server, job, ids):
        """Download mods, and put them with the waiting changes. The server isn't touched."""
        self.plan(server, job, "download")
        self.go(job, "download")
        game = self.mods(server)["game"]["version"]
        got = ask_steam(server["workshop_socket"], {"op": "fetch", "ids": ids, "game": game}, job["steps"][0])["items"]
        empty = [item["name"] for item in got if not any(not mod["old"] for mod in item["mods"])]
        good = [item["id"] for item in got if item["name"] not in empty]
        if good:
            self.mods(server, {"op": "change", "do": "add", "ids": good})
            note(server, "downloaded " + ", ".join(item["name"] for item in got if item["id"] in good)[:300])
        if empty:
            self.mods(server, {"op": "change", "do": "drop", "ids": [item["id"] for item in got if item["id"] not in good]})
            raise Problem(" and ".join(empty) + (" was" if len(empty) == 1 else " were") + " made for build 41, an older version of the game, so "
                          + ("it wasn't" if len(empty) == 1 else "they weren't") + " added." + (" the rest waits for a restart." if good else ""))
        self.close(job, "done")
        job["step"] = "ready"

    def run_get(self, server, job, ids):
        """Download the new versions of mods. They wait next to the ones in use until the restart."""
        self.plan(server, job, "download")
        self.go(job, "download")
        ask_steam(server["workshop_socket"], {"op": "fetch", "ids": ids, "game": self.mods(server)["game"]["version"]}, job["steps"][0])
        self.close(job, "done")
        job["step"] = "ready"

    def run_new_game(self, server, job):
        self.plan(server, job, "download")
        self.go(job, "download")
        ask_steam(server["workshop_socket"], {"op": "game"}, job["steps"][0])
        self.close(job, "done")
        job["step"] = "ready"

    def begin_mods(self, server, body):
        found = self.mods(server)
        if not found["pending"] and not found["next"]:
            raise Problem("there are no changes waiting")
        if found["problems"]:
            raise Problem("not yet: " + ". ".join(p["text"] for p in found["problems"][:5]) + ".", 422)
        if self.backing_up(server):
            raise Problem("a backup is running. wait for it to finish.")
        self.need_room(server)
        self.sure_players(server)
        agreed = body.get("players")
        self.begin(server, "backup", self.run_mods, found, agreed if isinstance(agreed, int) else 0)

    def run_mods(self, server, job, found, agreed):
        self.announce(server, "An update is being prepared. You can keep playing, and there's a countdown before any restart.")
        try:
            self.run_mod_changes(server, job, found, agreed)
        except Problem:
            if agreed:
                self.announce(server, "The update is on hold for now.")
            raise

    def run_mod_changes(self, server, job, found, agreed):
        """Back up, stop, put the changes in, and start. zomboid.py sets the world and the old mods aside while it's off, so if the
        server doesn't come up with the changes, everything goes back to that moment."""
        backed_up = time.time() - job["backed_up"] <= 600
        # The game gets the newest version of its mods whenever it starts, so updates that aren't downloaded yet come along too.
        fetch = [item["id"] for item in found["items"] if item["on"] and (item["update"] or item["unread"])]
        newer = [item["id"] for item in found["items"] if item["update"] or item["wait"] == "update"]
        self.plan(server, job, *["download"] if fetch else [], *[] if backed_up else ["backup"], *["warning"] if agreed else [], "stop", "swap", "starting")
        if fetch:
            self.go(job, "download")
            ask_steam(server["workshop_socket"], {"op": "fetch", "ids": fetch, "game": found["game"]["version"]}, job["steps"][0])
            now = self.mods(server)["problems"]  # a newer version can need something the old one didn't
            if now:
                raise Problem("nothing was restarted. " + ". ".join(p["text"] for p in now[:5]) + ".")
        if not backed_up:
            self.back_up(server, job)
        online = self.need_players(server, agreed)
        if online:
            self.go(job, "warning")
            self.count_down(server, "restarts for an update", "The world is saved first, and it's back in a minute or two.")
        if restore_running(server) or self.backing_up(server):
            raise NotNow("a backup or a restore is running, so nothing was restarted. try again when it's done.")
        self.need_players(server, max(agreed, online))
        was_on = unit_info(server["unit"]).get("ActiveState") in ("active", "activating")
        self.go(job, "stop")
        if was_on and systemctl("stop", server["unit"], 400):
            raise Problem("the server didn't stop, so nothing was changed. look at the console.")
        self.go(job, "swap")
        try:
            ask_helper(server["options_socket"], {"op": "arm"}, patience=1800)
        except Problem as problem:
            with contextlib.suppress(Problem):
                ask_helper(server["options_socket"], {"op": "back"}, patience=1800)
            if was_on:
                systemctl("start", server["unit"], 300)
            raise problem
        job["backed_up"] = 0
        self.go(job, "starting")
        began = time.time()
        if not systemctl("start", server["unit"], 300) and self.wait_loaded(server, began):
            ask_helper(server["options_socket"], {"op": "settled"}, patience=600)
            self.close(job, "done")
            said = what_it_said(server, began)
            job.update(step="done", look=bool(said["lost"]), done="the changes are in and the server is back online." + (" but the game couldn't find " + ", ".join(said["lost"][:5]) + "." if said["lost"] else ""))
            words = {"add": "added", "remove": "removed", "on": "enabled", "off": "disabled", "change": "changed", "order": "changed", "update": "updated", "world": "went to the save"}
            parts = (["a new version of zomboid"] if found["next"] else []) + [f"{words[c['do']]} {c['name']}" for c in found["pending"]] + \
                [f"updated {item['name']}" for item in found["items"] if item["update"]]
            note(server, "the changes went in: " + ", ".join(parts[:8]) + (f", and {len(parts) - 8} more" if len(parts) > 8 else ""))
            return
        said = what_it_said(server, began)
        reason = " the game said: " + ". ".join(said["why"][:2]) + "." if said["why"] else " the console shows what went wrong."
        self.close(job, "failed")
        self.go(job, "undo")
        note(server, "the server didn't come back with the changes, so they're being undone", True)
        systemctl("stop", server["unit"], 400)
        ask_helper(server["options_socket"], {"op": "back"}, patience=1800)
        kept = "what you added is still in the list, disabled."
        if newer:  # Steam only gives the newest version of a mod, so the old ones can't come back
            for item in newer:
                self.mods(server, {"op": "change", "do": "off", "id": item})
            ask_helper(server["options_socket"], {"op": "arm"}, patience=1800)
            names = [item["name"] for item in found["items"] if item["id"] in newer]
            kept = " and ".join(names[:3] if len(names) < 4 else [*names[:2], f"{len(names) - 2} more"]) + (" is" if len(names) == 1 else " are") + " off now, because steam only gives the newest version."
        began = time.time()
        if not systemctl("start", server["unit"], 300) and self.wait_loaded(server, began):
            ask_helper(server["options_socket"], {"op": "settled"}, patience=600)
            self.close(job, "done")
            raise Problem("the server didn't come back with the changes, so i put everything back how it was. it's online again, and " + kept + reason)
        raise Problem("the server didn't come back with the changes. i put the old ones back, but it still isn't online. look at the console." + reason)

    def wait_loaded(self, server, began):
        """Zomboid stays running when it can't load its world, so its console says if that happened."""
        while time.time() - began < server.get("mods_seconds", 900):
            info = unit_info(server["unit"])
            if info.get("ActiveState") not in ("active", "activating", "reloading") or what_it_said(server, began)["over"]:
                return False
            if self.status(server, info)["status"] == "online":
                return True
            time.sleep(server.get("poll_seconds", 2))
        return False

    def update(self, ident, body):
        server = self.server(ident)
        if "workshop" in abilities(server):
            return self.change_mods(server, body)
        if not server.get("updates_socket"):
            raise Problem("this server has no update checker", 404)
        op = body.get("op")
        if op == "check":
            self.check_updates(server)
            return self.files(ident, {"op": "extras"})
        if op == "prepare":
            with self.action_lock:
                self.need_quiet(server)
                self.begin(server, "download", self.run_prepare, body.get("version"), body.get("mode"), bool(body.get("fabric")))
        elif op == "java":  # a mod that needs a newer one than its Minecraft does
            java = body.get("java")
            if java not in JAVAS:
                raise Problem("bad request", 400)
            with self.action_lock:
                self.need_quiet(server)
                self.begin(server, "download", self.run_prepare, None, None, False, java)
        elif op == "fresh":
            with self.action_lock:
                self.need_quiet(server)
                self.need_nothing(server)
                self.begin(server, "download", self.run_fresh, body)
        elif op == "again":  # what waited for Forge's installer
            with self.action_lock:
                self.need_quiet(server)
                if not self.again.get(ident):
                    raise Problem("forge is here now. start again with what you were doing.")
                work, args = self.again.pop(ident)
                self.begin(server, "download", work, *args)
        elif op == "releases":
            return self.online(server, {"op": "releases"})
        elif op == "find":
            return self.find(server, body)
        elif op == "pages":  # where the names of the mods, plugins and datapacks lead to
            found = self.helper(server, {"op": "extras"})
            items = [(kind, i["info"]) for kind in ADDONS for i in found[kind]] + [(c["kind"], c.get("info") or {}) for c in found["pending"] if c["do"] == "add"]
            return self.online(server, {"op": "pages", "files": [{"hash": info["sha512"], "kind": kind} for kind, info in items if info.get("sha512")]})
        elif op == "modpack":
            mods = self.helper(server, {"op": "own-mods"})["mods"]
            pack = self.online(server, {"op": "inside", "project": body.get("id"), "version": body.get("version"), "have": [mod["sha512"] for mod in mods],
                                        **({} if body.get("version") else self.takes_mods(self.helper(server, {"op": "extras"})) or {})})
            mine = pack.pop("mine")
            del pack["files"], pack["here"], pack["pack"], pack["spare"]
            return {**pack, "mine": [{"name": mod["name"], **mine[mod["sha512"]]} for mod in mods if mod["sha512"] in mine]}
        elif op == "play-modpack":
            with self.action_lock:
                self.need_quiet(server)
                self.begin(server, "download", self.run_modpack, body.get("id"))
        elif op == "modpack-here":
            with self.action_lock:
                self.need_quiet(server)
                self.begin(server, "download", self.run_pack_mods, body.get("id"))
        elif op == "take":
            self.need_quiet(server)
            took = self.take(server, body)
            return {**self.files(ident, {"op": "extras"}), "took": took}
        elif op in ("get", "add"):
            self.need_quiet(server)
            if op == "get":
                self.get_update(server, str(body.get("hash", "")))
            else:
                self.add_missing(server, str(body.get("id", "")))
        else:
            raise Problem("unknown action", 404)
        return self.files(ident, {"op": "extras"})

    # jobs that take a while. the page shows how far they are.

    def busy(self, server):
        return (self.jobs.get(server["id"]) or {}).get("step") not in (None, "ready", "done", "failed")

    def need_quiet(self, server):
        if restore_running(server):
            raise Problem("a restore is running. wait for it to finish.")
        if self.busy(server):
            steps = {row["id"] for row in self.jobs[server["id"]].get("steps", ())}
            power = steps and steps <= {"warning", "stop", "restart", "starting"}
            raise Problem(f"the server is already {'restarting' if 'restart' in steps else 'stopping'}. wait for that to finish." if power else
                          "the panel is busy with mods or an upgrade. wait for that to finish.")

    def need_room(self, server):
        """Any number of servers can be on, as long as the memory is there. One too many could take the others down with it."""
        names = {other["unit"]: other["name"] for other in self.servers.values() if other is not server and other.get("unit")}
        lack = room.short(server["unit"], list(names), SPARE)
        if lack:
            private = any(not self.shown_now(one) for one in self.servers.values() if one.get("unit") in lack[2])
            on = "another server" if private else " and ".join(names[unit] for unit in lack[2])
            raise Problem(f"there isn't enough memory for {server['name']} right now. it may use {lack[0] / 2 ** 30:.1f} gb, and {lack[1] / 2 ** 30:.1f} gb is left while {on} is on. "
                          "turn something off first, or give a game less memory.", **({} if private else {"room": self.memory_room(), "instead": self.in_the_way(server, lack)}))

    def in_the_way(self, server, lack):
        """Which servers have to be off for this one, as few as it takes, and who is playing on them."""
        now, off, left = room.look([one["unit"] for one in self.servers.values() if one.get("unit")], SPARE)["each"], [], lack[1]
        on = [one for one in self.servers.values() if one.get("unit") in lack[2]]
        for other in sorted(on, key=lambda one: (now[one["unit"]]["most"] < lack[0] - lack[1], now[one["unit"]]["most"])):
            if left >= lack[0]:
                break
            left += now[other["unit"]]["most"]
            players = self.status(other, unit_info(other["unit"]))["players"]
            off.append({"id": other["id"], "name": other["name"], "online": players and players["online"], "names": (players or {}).get("names", [])[:20]})
        return off

    def start_instead(self, server, others):
        """Turn the other servers off the way the stop button does, with its countdown if someone is on, and then start this one."""
        if not isinstance(others, list) or not others or len(others) > 20 or any(not isinstance(one, str) or one == server["id"] or not self.servers.get(one, {}).get("unit") for one in others):
            raise Problem("bad request", 400)
        others = [self.server(one) for one in others]
        for other in others:
            self.need_quiet(other)
            if self.backing_up(other):
                raise Problem(f"a backup of {other['name']} is running, and stopping it now could spoil that. try again when it's done, in about two minutes.")
        self.begin(server, "other", self.run_instead, others)

    def run_instead(self, server, job, others):
        self.plan(server, job, "other", "starting")
        job["steps"][0]["label"] = "turn off " + " and ".join(self.called(other) for other in others)
        self.go(job, "other")
        for other in others:
            with self.action_lock:
                self.need_quiet(other)
                if unit_info(other["unit"]).get("ActiveState") not in ("active", "activating", "reloading"):
                    continue
                if self.online_players(other, 3):
                    self.begin(other, "warning", self.run_power, "stop", "")
                else:
                    self.notice(other, "stop")
                    unit_action("stop", other["unit"])
            note(other, f"the server is stopped, to make room for {self.called(server)}", who="")
        end = time.time() + 300
        while waiting := [other for other in others if unit_info(other["unit"]).get("ActiveState") in ("active", "activating", "reloading", "deactivating")]:
            if stays := next((other for other in waiting if (self.jobs.get(other["id"]) or {}).get("cancelled") or (self.jobs.get(other["id"]) or {}).get("step") == "failed"), None):
                raise CalledOff(f"{self.called(stays)} stays on, so {server['name']} didn't start.")
            if time.time() > end:
                raise Problem(f"{self.called(waiting[0])} didn't turn off, so {server['name']} didn't start.")
            time.sleep(server.get("poll_seconds", 2))
        with self.action_lock:
            self.need_room(server)
            self.notice(server, "start")
            self.go(job, "starting")
            unit_action("start", server["unit"])
        if not self.wait_online(server, time.time(), server.get("start_seconds", 240)):
            raise Problem("the server hasn't come online. look at the console.")
        self.close(job, "done")
        job.update(step="done", done="the server is online.")

    def plan(self, server, job, *steps):
        """Set out the steps for the page. "seconds" is how long a finished one took, "expect" how long it usually takes, if that's known."""
        job["steps"] = [{"id": s, "label": STEPS[s][0], "state": "todo", **self.times(server, s)} for s in steps]

    def times(self, server, step):
        """How long a step usually takes on this server: "expect" is for the page to say, and None until it has run twice. "pace" is what the
        circle and the bar go by, and that's always there: the one run there was, or else a rough guess."""
        runs = self.timings.get(server["id"], {}).get(step, [])
        if step == "backup" and len(logged := backup_seconds(server.get("backup_tag"))) >= min(2, len(runs)):
            runs = logged
        return {"expect": usual(runs), "pace": usual(runs) or (runs[-1] if runs else STEPS[step][1])}

    def learn(self, ident, step, seconds):
        with self.lock:
            runs = self.timings.setdefault(ident, {}).setdefault(step, [])
            runs.append(seconds)
            del runs[:-RUNS]
            save_state("timings.json", self.timings)

    def learn_restore(self, server, unit):
        began = time.time()
        while time.time() - began < 3600:
            time.sleep(min(1, server.get("poll_seconds", 1)))
            if not restore_running(server):
                if time.time() - began > 1 and unit_info(unit).get("ActiveState") == "inactive":  # and not "failed"
                    self.learn(server["id"], "restore", round(time.time() - began))
                return

    def learn_power(self, server, action):
        """A plain start, stop or restart has no steps, so this watches how long it takes. Call it right before."""
        before = unit_info(server["unit"])
        mine = self.watched[server["id"]] = object()  # whatever someone presses next ends the watching of this, or its time would count too
        if (before.get("ActiveState") == "active") != (action != "start"):
            return  # it's halfway something else, or there's nothing to do

        def watch():
            began, pause = time.time(), min(1, server.get("poll_seconds", 1))
            while action != "start":
                time.sleep(pause)
                info = unit_info(server["unit"])
                if info.get("ActiveState") == "failed" or time.time() - began > 300 or self.watched.get(server["id"]) is not mine:
                    return
                if info.get("ActiveState") == "inactive" or action == "restart" and info.get("InvocationID") != before.get("InvocationID"):
                    self.learn(server["id"], "stop", max(1, round(time.time() - began)))
                    break
            if action == "stop":
                return
            began = time.time()
            if self.wait_online(server, began, server.get("start_seconds", 240)) and not self.busy(server) and self.watched.get(server["id"]) is mine:
                self.learn(server["id"], "starting", max(1, round(time.time() - began)))
        threading.Thread(target=watch, daemon=True).start()

    def go(self, job, step, name=None):
        """Move on to a step. Several steps can share one name, which is what the rest of the code looks at."""
        self.close(job, "done")
        row = next((r for r in job["steps"] if r["id"] == step), None)
        ident = self.server_of(job)
        if not row:
            row = {"id": step, "label": STEPS[step][0], **(self.times(self.servers[ident], step) if ident in self.servers else {"expect": None, "pace": STEPS[step][1]})}
            job["steps"] = [r for r in job["steps"] if r["state"] != "todo"] + [row]
        row.update(state="now", began=int(time.time() * 1000), percent=None)
        job["step"] = name or step

    def server_of(self, job):
        return next((ident for ident, one in list(self.jobs.items()) if one is job), None)

    def close(self, job, state):
        """Finish the current step, and remember how long it took."""
        for row in job["steps"]:
            if row["state"] == "now":
                seconds = max(1, round(time.time() - row["began"] / 1000))
                row.update(state=state, seconds=seconds, percent=None)
                if state == "done" and row["id"] != "download" and (ident := self.server_of(job)):  # downloads differ too much to learn from
                    self.learn(ident, row["id"], seconds)

    def shown_job(self, server, found):
        """The job for the page. Backups and restores started on their own get a step too."""
        job = self.jobs.get(server["id"])
        if self.busy(server):
            return job
        for step, unit in (("restore", restore_running(server, found)), ("backup", server.get("backup_unit"))):
            info = found.get(unit, {})
            if is_running(info):
                ago = time.clock_gettime(time.CLOCK_MONOTONIC) - int(info.get("InactiveExitTimestampMonotonic") or 0) / 1e6
                began = int((time.time() - ago) * 1000)
                return {"step": step, "alone": True, "time": began, "error": None, "steps": [
                    {"id": step, "label": STEPS[step][0], "state": "now", "began": began, "percent": None, **self.times(server, step)}]}
        return job

    def begin(self, server, step, work, *args):
        previous = self.jobs.get(server["id"]) or {}
        job = {"step": step, "error": None, "time": int(time.time() * 1000), "backed_up": previous.get("backed_up", 0),
               "backup_began": previous.get("backup_began", 0), "steps": []}
        self.jobs[server["id"]] = job
        mark = BUSY_FILE + server["id"]
        with open(mark, "w"):
            pass

        def guarded():
            quiet = False
            try:
                work(server, job, *args)
            except CalledOff as problem:
                self.close(job, "failed")
                job.update(step="done", cancelled=True, done=str(problem))
            except Problem as problem:
                quiet = isinstance(problem, NotNow) or step == "download"  # getting something ready never touches the server
                self.close(job, "failed")
                job.update(step="failed", error=str(problem))
                if "forge" in problem.more:  # the page asks for the installer, and then this goes on by itself
                    job["forge"] = problem.more["forge"]
                    self.again[server["id"]] = (work, args)
                else:
                    note(server, str(problem), True)
            except Exception as error:
                print(f"job: {error!r}", file=sys.stderr, flush=True)
                self.close(job, "failed")
                job.update(step="failed", error="something went wrong. details are in: journalctl -u classypanel")
            finally:
                job["ended"] = int(time.time() * 1000)
                if os.path.exists(mark):
                    os.remove(mark)
                if job["step"] == "failed" and not quiet:
                    self.push("job", f"Something went wrong with {server['name']}", job["error"])
        threading.Thread(target=guarded, daemon=True).start()

    # getting another Minecraft version or mode ready. nothing here touches the running server.

    def need_java(self, server, job, java, exact=False):
        """Minecraft's versions want different Javas, and they can be here next to each other. This gets the one that's missing."""
        if not java or self.helper(server, {"op": "java", "java": java, "exact": exact})["have"]:
            return
        self.go(job, "java", "download")
        if systemctl("start", JAVA_UNIT.format(int(java)), 900) or not self.helper(server, {"op": "java", "java": java, "exact": exact})["have"]:
            raise Problem(f"java {java} didn't install, and that's needed for this. details are in: journalctl -t classypanel-java")

    def need_nothing(self, server):
        found = self.helper(server, {"op": "extras"})
        if found["pending"] or found["next"]:
            raise Problem("other changes are waiting. restart first, or cancel those.")

    def forge_file(self, server, version, loader=None):
        """Forge's installer that someone gave to the panel, checked again. Without one, the page asks for it."""
        found = self.helper(server, {"op": "forge", "game": version, "loader": loader})["files"]
        if not found:
            raise Problem(f"this needs forge{' ' + loader if loader else ''} for minecraft {version}. get its installer on forge's page first.", 409, forge={"game": version, "loader": loader})
        self.check_forge(server, found[0]["file"])
        return found[0]

    def check_forge(self, server, file):
        """What was uploaded runs as the server's own user, so it has to be exactly what Forge made."""
        if not self.helper(server, {"op": "have", "file": file, "sha1": self.online(server, {"op": "forge", "file": file})["sha1"]})["have"]:
            self.helper(server, {"op": "drop-forge", "file": file})
            raise Problem("that file isn't the one forge made, so it was thrown away. download it again from forge's own page.", 422)

    def get_version(self, server, job, version, mode, now, newest_fabric=False):
        """Downloads what one Minecraft version needs to run in one mode. Returns its loader, the file that starts it, and its Java."""
        if mode == "paper":
            info = self.online(server, {"op": "paper", "game": version})  # always its newest stable build
            if not self.helper(server, {"op": "have", "file": info["file"]})["have"]:
                self.fetch(server, "server", info["file"], {"op": "download", "url": info["url"], "size": info["size"]}, job, sha256=info["sha256"])
            return None, info["file"], info["java"]
        if mode == "neoforge":
            info = self.online(server, {"op": "neoforge", "game": version})
            if not self.helper(server, {"op": "have", "file": info["file"]})["have"]:
                self.fetch(server, "server", info["file"], {"op": "installer", "version": info["loader"]}, job)
            return info["loader"], info["file"], info["java"]
        info = self.online(server, {"op": "versions", "game": version})
        if mode == "forge":
            file = self.forge_file(server, version)
            return file["loader"], file["file"], info["java"]
        loader, launcher = now["loader"], now["launcher"]
        fabric = None
        if mode == "modded" and (newest_fabric or not (launcher or "").startswith(f"fabric-server-mc.{version}-") or
                                 not self.helper(server, {"op": "have", "file": launcher})["have"]):
            if not info["loader"]:
                raise Problem(f"there's no fabric for minecraft {version}. mods from before 1.14 are made for forge." if newer("1.14", version) else
                              f"fabric doesn't support minecraft {version} yet, so mods can't run on it. wait a few days, or upgrade "
                              "with datapacks only and turn the mods back on later.")
            loader, fabric = info["loader"], info["launcher"]
            launcher = f"fabric-server-mc.{version}-loader.{loader}-launcher.{fabric}.jar"
        # Mojang's own file. Fabric's launcher uses it too.
        jar = f"{version}-server.jar"
        if not self.helper(server, {"op": "have", "file": jar, "sha1": info["server"]["sha1"]})["have"]:
            self.fetch(server, "server", jar, {"op": "download", "url": info["server"]["url"], "size": info["server"]["size"]}, job,
                       sha1=info["server"]["sha1"])
        if fabric and not self.helper(server, {"op": "have", "file": launcher})["have"]:
            self.fetch(server, "server", launcher, {"op": "launcher", "game": version, "loader": loader, "launcher": fabric}, job)
        return loader, launcher, info["java"]

    def run_prepare(self, server, job, version, mode, newest_fabric, java=None):
        self.plan(server, job, "download")
        self.go(job, "download")
        found = self.helper(server, {"op": "extras"})
        now = known_setup(found)
        chosen = found["next"] or now
        version, mode = version or chosen["version"], mode or chosen["mode"]
        if (mode == "paper") != (now["mode"] == "paper"):
            raise Problem("a paper server stays a paper server, and another one can't become one: "
                          "paper keeps the nether and the end in folders of their own.", 422)
        loader, launcher, needs = self.get_version(server, job, version, mode, now, newest_fabric)
        needs = max(needs or 0, java or 0)
        self.need_java(server, job, needs, bool(now.get("pack")))
        self.finish_prepare(server, job, found, now, version, mode, loader, launcher, needs)

    def run_fresh(self, server, job, body):
        """A new world on another Minecraft version, with mods of its own. What's played now waits, and nothing of it changes."""
        self.plan(server, job, "download")
        self.go(job, "download")
        now = known_setup(self.helper(server, {"op": "extras"}))
        version, mode = str(body.get("version")), body.get("mode")
        try:
            loader, launcher, java = self.get_version(server, job, version, mode, now)
            java = java or 8
            self.need_java(server, job, java, True)
            self.helper(server, {**{k: body[k] for k in ("type", "hardcore", "structures") if k in body}, "op": "set-fresh", "name": body.get("name"), "seed": body.get("seed"), "version": version, "mode": mode, "loader": loader, "launcher": launcher, "java": java})
        except Exception:
            self.helper(server, {"op": "clear"})
            raise
        self.close(job, "done")
        job["step"] = "ready"

    def run_modpack(self, server, job, project):
        """Everything a modpack needs, and then it waits for the restart. If a part doesn't come, none of it stays."""
        self.plan(server, job, "download")
        self.go(job, "download")
        found = self.helper(server, {"op": "extras"})
        if found["pending"] or found["next"]:
            raise Problem("other changes are waiting. restart first, or cancel those.")
        if known_setup(found)["mode"] == "paper":
            raise Problem("this server runs paper, and modpacks don't run on that.")
        try:
            offer = self.online(server, {"op": "modpack", "project": project})
            job["steps"][0].update(detail="the pack itself")
            self.fetch(server, "pack", "pack.mrpack", {"op": "download", "url": offer["url"], "size": offer["size"]}, sha512=offer["sha512"])
            pack = self.helper(server, {"op": "pack"})
            info = self.online(server, {"op": "versions", "game": pack["game"]})
            if pack["mode"] == "forge":
                launcher = self.forge_file(server, pack["game"], pack["loader"])["file"]
            elif pack["mode"] == "neoforge":
                launcher, request = f"neoforge-{pack['loader']}-installer.jar", {"op": "installer", "version": pack["loader"]}
            else:
                if not info["loader"]:
                    raise Problem(f"fabric doesn't support minecraft {pack['game']}")
                launcher = f"fabric-server-mc.{pack['game']}-loader.{pack['loader']}-launcher.{info['launcher']}.jar"
                request = {"op": "launcher", "game": pack["game"], "loader": pack["loader"], "launcher": info["launcher"]}
            row, whole, got = job["steps"][0], sum(f["size"] for f in pack["files"]) or 1, 0
            for file in pack["files"]:
                row.update(percent=got * 100 // whole, detail=file["path"].rpartition("/")[2])
                self.fetch(server, "pack", file["path"], {"op": "download", "url": file["url"], "size": file["size"]}, sha512=file["sha512"])
                got += file["size"]
            if not self.helper(server, {"op": "have", "file": launcher})["have"]:
                self.fetch(server, "server", launcher, request)
            java = info["java"] or 8
            self.need_java(server, job, java, True)
            try:
                unused = self.online(server, {"op": "inside", "project": project, "version": offer["version"], "brief": True})["spare"]
            except Problem as problem:  # then they all go in
                print(f"modpack: {problem}", file=sys.stderr, flush=True)
                unused = []
            self.helper(server, {"op": "set-pack", "name": offer["name"], "page": offer["page"], "launcher": launcher, "java": java, "spare": unused})
        except Exception:
            self.helper(server, {"op": "clear"})
            raise
        self.close(job, "done")
        job["step"] = "ready"

    def takes_mods(self, found):
        """What a modpack has to be made for, before its mods can go in the world that's here. None if they can't: this world is a modpack's already,
        another one is waiting, or the server doesn't run mods."""
        after = found["next"] or known_setup(found)
        if after["mode"] not in ("modded", "neoforge", "forge") or after.get("swap") or (after.get("pack") or known_setup(found).get("pack") or {}).get("name"):
            return None
        return {"game": after["version"], "loader": start.loader(after), "after": self.here(found, True)}

    def run_pack_mods(self, server, job, project):
        """The mods of a modpack for the world that's here: the ones it doesn't have, newer versions of the ones it has, and the pack's own settings.
        If one doesn't come, none of them stay."""
        self.plan(server, job, "download")
        self.go(job, "download")
        found = self.helper(server, {"op": "extras"})
        world = self.takes_mods(found)
        if not world:
            raise Problem("the mods of a modpack can only go in a world of your own, on a server that runs mods.")
        row, added = job["steps"][0], []
        pack = self.online(server, {"op": "inside", "project": project, "have": [i["info"]["sha512"] for i in found["mods"]], "brief": True, **world})
        if not pack["fits"]:
            raise Problem(f"{pack['name']} isn't out for {world['loader']} on minecraft {world['game']}, so its mods can't go in this world.")
        if not pack["files"] and not pack["here"]:
            raise Problem(f"there's nothing in {pack['name']} that a server can use.")
        names, whole, got = {i["info"]["sha512"]: i["file"] for i in found["mods"]}, sum(new["size"] for new in pack["files"]) or 1, 0
        try:
            for new in pack["files"]:
                row.update(percent=got * 100 // whole, detail=new["name"])
                self.fetch_mod(server, "mods", new, names.get(new["replaces"]))
                added.append(new["file"])
                got += new["size"]
            came = set(added)
            self.unsaid(server, came)
            added = sorted(came)
            row.update(percent=99, detail="its settings")
            self.fetch(server, "pack", "pack.mrpack", {"op": "download", "url": pack["pack"]["url"], "size": pack["pack"]["size"]}, sha512=pack["pack"]["sha512"])
            self.helper(server, {"op": "join-pack", **{k: pack[k] for k in ("id", "name", "version", "page", "game", "loader")}, "files": added, "here": pack["here"], "spare": pack["spare"]})
        except Exception:
            for file in added:
                self.helper(server, {"op": "cancel", "kind": "mods", "file": file})
            raise
        note(server, f"got the mods of {pack['name']} ready")
        self.close(job, "done")
        job["step"] = "ready"

    def finish_prepare(self, server, job, found, now, version, mode, loader, launcher, java):
        """Queue the version, and the newest mods, plugins and datapacks for it."""
        wanted = {"op": "setup", "version": version, "mode": mode, "loader": loader, "launcher": launcher, "java": java}
        missed = []
        self.helper(server, wanted)
        whose, other = start.loader(wanted), start.loader(wanted) != start.loader(now)
        if version != now["version"] or (mode in start.MODDED and now["mode"] != mode):
            files = self.look_up(server, found, version, upgrade=True, whose=whose)
            unlisted = []
            for kind in ADDONS:
                for item in found[kind]:
                    new = files.get(item["info"]["sha512"], {})
                    if not item["on"] or any(c["kind"] == kind and c["file"] == new.get("file") for c in found["pending"]):
                        continue
                    if new.get("state") == "update":
                        try:
                            self.fetch_mod(server, kind, new, item["file"], job)
                        except Problem as problem:
                            missed.append(f"{item['file']}: {problem}")
                    elif new.get("state") in ("none", "unknown") and kind == "mods" and other:
                        # Fabric's mods don't run on NeoForge, and the other way around. It stays installed, just off.
                        self.helper(server, {"op": "off", "kind": kind, "file": item["file"]})
                    elif new.get("state") in ("none", "unknown") and kind != "datapacks":
                        unlisted.append(item["info"].get("name") or item["file"])
            self.helper(server, {**wanted, "unlisted": unlisted})
        if missed:
            raise Problem(("an update" if len(missed) == 1 else "some updates") + " didn't download, so press the button again. " + " ".join(missed))
        self.close(job, "done")
        job["step"] = "ready"

    # back up, test, then restart with the waiting changes

    def begin_apply(self, server, body):
        found = self.helper(server, {"op": "extras"})
        if not found["pending"] and not found["next"]:
            raise Problem("there are no changes waiting")
        if found["problems"]:
            raise Problem("not yet: " + ". ".join(p["text"] for p in found["problems"][:5]) + ".", 422)
        if unit_info(server["backup_unit"]).get("ActiveState") == "activating":
            raise Problem("a backup is running. wait for it to finish.")
        self.need_room(server)
        tested = passed(found) or not server.get("test_unit")
        online = self.sure_players(server)
        if online and found["next"]:
            raise Problem("someone is online. switching versions or modes has to wait until nobody is.")
        if online and not tested:
            raise Problem("someone is online. the test start needs the server's spare memory, so it has to wait until nobody is.")
        agreed = body.get("players")
        self.begin(server, "backup", self.run_apply, found, tested, agreed if isinstance(agreed, int) else 0)

    # telling players what's going on

    def tell(self, server, text, who="@a", by=None):
        """A message to players, the way their game shows one (games.py). Minecraft only answers when it didn't arrive.
        by is who typed it: players only see [Server], and the chat in the panel says who it was."""
        if not text.isprintable():
            raise Problem("that isn't a message i can send", 400)
        line = games.of(server).tell_command(text, None if who == "@a" else who)
        if not line:
            raise Problem("this server can't show that to players", 400)
        reply = self.command(server, line)
        if games.of(server).arrived(reply) and who == "@a":
            print(f"said {server['id']}: {f'by {by}: ' if by else ''}{text}", file=sys.stderr, flush=True)
        return reply

    def announce(self, server, text, who="@a"):
        """Tells players what's going on. If it doesn't arrive, the work goes on."""
        if "tell" not in games.of(server).can or self.online_players(server) == 0:  # None: it lags, but may still pass it on
            return False
        try:
            self.tell(server, text, who)
        except Problem as problem:
            print(f"telling players: {problem}", file=sys.stderr, flush=True)
        return True

    def notice(self, server, why, reason=""):
        """What players see when they're disconnected, or try to join while the server is off.
        mc-save.sh and doorman.py read it."""
        text = {"stop": "{} is off for now. See you later!", "restart": "{} is restarting. Try again in a minute.",
                "update": "{} is restarting for an update. Try again in a minute.",
                "test": "{} is getting an update. Try again in a few minutes.",
                "restore": "{} is going back to an earlier backup. Try again in a few minutes."}.get(why)
        if text and reason:
            first, rest = text.split(". ", 1)
            text = f"{first}. {because(reason)} {rest}"
        if "notice" not in games.of(server).can or not text:
            return
        try:
            path = notice_file(server)
            with open(path + ".new", "w") as f:
                f.write(text.replace("{}", server["name"], 1) + "\n")
            os.replace(path + ".new", path)
        except OSError as error:
            print(f"notice: {error}", file=sys.stderr, flush=True)

    def count_down(self, server, what, more, why=""):
        """Tell players when and why, and give them the time to get safe. "why" and "more" go with the first message."""
        steps = server.get("countdown", [30, 10, 5])
        called_off = self.countdowns[server["id"]] = threading.Event()
        try:
            for now, after in zip(steps, steps[1:] + [0]):
                self.announce(server, f"{why} {server['name']} {what} in {now} seconds. {more}".strip() if now == steps[0] else
                              f"{server['name']} {what} in {now} seconds.")
                if called_off.wait(now - after):
                    break
        finally:
            with self.action_lock:  # from here on, "cancel" says it's too late
                del self.countdowns[server["id"]]
        if not called_off.is_set() and self.backing_up(server):  # a scheduled one, that began during the countdown
            self.announce(server, f"Never mind, {server['name']} stays online.")
            raise NotNow("a backup just started, so nothing was stopped. try again when it's done, in about two minutes.")
        if called_off.is_set():
            self.announce(server, f"Never mind, {server['name']} stays online.")
            raise CalledOff("the server stayed online, and players were told.")
        try:
            with open(notice_file(server, "warned"), "w"):  # so mc-save.sh doesn't count down again
                pass
        except OSError as error:
            print(f"warned: {error}", file=sys.stderr, flush=True)

    def backing_up(self, server):
        return bool(server.get("backup_unit")) and unit_info(server["backup_unit"]).get("ActiveState") == "activating"

    def greet_joiners(self, server, over, told):
        """While a job runs, tell whoever joins that something is coming."""
        known = None
        while not over.wait(server.get("greet_seconds", 5)):
            try:
                names = set(minecraft_players(server["game_port"])["names"])
            except (OSError, ValueError):
                continue  # off, for example during the test
            for name in names - (names if known is None else known):
                if re.fullmatch(r"[A-Za-z0-9_]{1,16}", name):
                    time.sleep(server.get("greet_pause", 2))  # let them load in first
                    self.announce(server, "An update is being prepared. You can keep playing.", name)
                    told.append(name)
            known = names

    def run_power(self, server, job, action, why):
        """Stop or restart with people on: they get a countdown first."""
        self.plan(server, job, "warning", *["restart", "starting"] if action == "restart" else ["stop"])
        self.go(job, "warning")
        self.count_down(server, "restarts" if action == "restart" else "closes", "The world is saved first" +
                        (", and it's back in about a minute." if action == "restart" else "."),
                        because(why or ("Restarting server…" if action == "restart" else "Stopping server…")))
        self.notice(server, action, why)
        self.go(job, action)
        if systemctl(action, server["unit"]):
            raise Problem(f"the server didn't {action}. look at the console.")
        if action == "restart":
            job["done"] = "the server is back online."
            self.go(job, "starting")
            if not self.wait_online(server, time.time(), server.get("start_seconds", 240)):
                raise Problem("the server hasn't come back online. look at the console.")
        self.close(job, "done")
        job.update(step="done", done=job.get("done") or "the server is off. the world was saved.")

    def online_players(self, server, tries=1):
        """How many are on. None if the server is running but doesn't say, for example when it's lagging."""
        for left in reversed(range(tries)):
            info = unit_info(server["unit"])
            players = self.status(server, info)["players"]
            if players:
                return players["online"]
            if info.get("ActiveState") != "active" or server.get("players") not in games.KINDS:
                return 0
            if left:
                time.sleep(server.get("poll_seconds", 2))
        return None

    def sure_players(self, server):
        online = self.online_players(server, 3)
        if online is None:
            raise Problem("the server isn't answering, so i can't tell if anyone is online, and nothing was restarted. try again in a "
                          "minute, or stop the server first.")
        return online

    def wait_online(self, server, began, seconds):
        restarts = unit_info(server["unit"]).get("NRestarts", "0")
        while time.time() - began < seconds:
            info = unit_info(server["unit"])
            if info.get("ActiveState") == "failed" or info.get("NRestarts", "0") != restarts:
                return False  # it crashed, and systemd is trying again
            if self.status(server, info)["status"] == "online":
                return True
            time.sleep(server.get("poll_seconds", 2))
        return False

    def run_apply(self, server, job, found, tested, agreed):
        over, told = threading.Event(), []
        self.announce(server, "An update is being prepared. You can keep playing, and there's a countdown before any restart.")
        if "log" in games.of(server).can:
            threading.Thread(target=self.greet_joiners, args=(server, over, told), daemon=True).start()
        try:
            self.run_changes(server, job, found, tested, agreed)
        except Problem:
            if told or agreed:
                self.announce(server, "The update is on hold for now.")
            raise
        finally:
            over.set()

    def run_changes(self, server, job, found, tested, agreed):
        upgrade = bool(found["next"])
        stopped = False
        # A backup from the last 10 minutes still counts, if someone joining stopped the last try.
        backed_up = time.time() - job["backed_up"] <= 600
        self.plan(server, job, *[] if backed_up else ["backup"], *[] if tested else ["copy", "boot"], *["warning"] if agreed else [],
                  "restart", "starting")
        try:
            if not backed_up:
                self.back_up(server, job)
            if not tested:
                self.need_players(server, 0)
                self.go(job, "copy", "test")
                room = server.get("test_memory", 3_300_000_000)
                if (found["next"] or found["setup"] or {}).get("pack"):  # its test start gets as much as the server, see trial.py
                    room = max(room, (min(6, chosen_memory(server) or 2) + 1.4) * 1e9)
                if free_memory() < room and \
                        unit_info(server["unit"]).get("ActiveState") == "active":
                    job["paused"] = stopped = True  # not enough memory for both, and nobody is playing
                    self.notice(server, "test")
                    if systemctl("stop", server["unit"]):
                        raise Problem("the server didn't stop for the test start, so nothing was changed.")
                self.follow_test(server, job)
                test = self.helper(server, {"op": "extras"})
                if not passed(test):
                    result = test["test"] or {}
                    details = result.get("details") or []
                    raise Problem("the test start failed, so nothing was changed. " + (result.get("reason") or "it didn't finish") + "." +
                                  (" " + " ".join(details[:4]) if details else ""))
            online = self.need_players(server, 0 if upgrade else agreed)
            if online:
                self.go(job, "warning")
                self.count_down(server, "restarts for an update", "The world is saved first, and it's back in a minute or two.")
            if restore_running(server):
                raise NotNow("a restore is running, so nothing was restarted.")
            if self.backing_up(server):
                raise NotNow("a backup is running, so nothing was restarted. try again when it's done, in about two minutes.")
            # Going back after an upgrade means restoring this backup, so it has to include everyone's latest play.
            for _ in range(3):
                if not upgrade or not joined_since(server, job["backup_began"]):
                    break
                self.back_up(server, job)
                self.need_players(server, 0)
            else:
                if joined_since(server, job["backup_began"]):
                    raise NotNow("people keep joining, so nothing was restarted. try again when it's quiet.")
            backup = self.fresh_backup(server, job["backup_began"]) if upgrade else None
            self.need_players(server, 0 if upgrade else max(agreed, online))
            self.go(job, "restart")
            self.notice(server, "update")
            self.helper(server, {"op": "arm"})
        except Exception:
            if stopped:
                systemctl("start", server["unit"])
            raise
        job["backed_up"] = 0
        began = time.time()
        if not systemctl("restart", server["unit"], 300):
            self.go(job, "starting")
            if self.wait_online(server, began, server.get("start_seconds", 240) * (3 if upgrade else 1)):
                after = self.helper(server, {"op": "extras"})
                if after["next"] or after["pending"]:
                    raise Problem("the server is back, but the changes didn't go in. they're still waiting. the console says why.")
                self.close(job, "done")
                job["step"] = "done"
                note(server, "the changes went in: " + changed(found))
                return
        self.roll_back(server, job, upgrade, backup)

    def follow_test(self, server, job):
        """Run the test start, and pass on how far it is."""
        test = threading.Thread(target=systemctl, args=("start", server["test_unit"], 3600), daemon=True)
        test.start()
        began = time.time()
        while test.is_alive():
            test.join(server.get("poll_seconds", 1))
            try:
                far = self.helper(server, {"op": "progress"})
            except Problem:
                continue  # only the display misses out
            if far.get("time", 0) < began:
                continue  # still about the last test
            row = next(r for r in job["steps"] if r["id"] == "copy")
            if far.get("stage") == "copy" and row["state"] == "now":
                row["percent"] = far.get("percent")
            elif far.get("stage") == "boot" and row["state"] == "now":
                self.go(job, "boot", "test")

    def need_players(self, server, allowed):
        online = self.sure_players(server)
        if online > allowed:
            raise NotNow("someone joined meanwhile, so nothing was restarted. the backup is done. "
                          "press the button again when you're ready.")
        return online

    def back_up(self, server, job):
        self.go(job, "backup")
        job["backup_began"] = time.time()
        if systemctl("start", server["backup_unit"], 3600):
            raise Problem("the backup failed, so nothing was restarted. your changes are still waiting.")
        job["backed_up"] = time.time()

    def fresh_backup(self, server, began):
        """The backup that was just made. Rolling back to an older one would lose what was played since."""
        for _ in range(30):
            items = self.backups(server)["items"]
            if items and items[0]["time"] / 1000 >= began - 60:
                return items[0]["id"]
            time.sleep(server.get("poll_seconds", 2))
        raise Problem("the new backup isn't in the list yet, so nothing was restarted. try again in a minute.")

    def roll_back(self, server, job, upgrade, backup):
        """The server didn't come back. Put the old mods back, or after an upgrade the old server and world."""
        self.close(job, "failed")
        self.go(job, "undo")
        self.notice(server, "test")
        note(server, "the server didn't come back with the changes, so they're being undone", True)
        if upgrade:
            # The new version may have changed the world already, so only the backup is sure to fit the old one.
            systemctl("stop", server["unit"])
            if systemctl("start", server["restore_unit"].replace("@.", f"@{backup}."), 3600):
                raise Problem("the server didn't come back, and putting the backup back failed too. the server is off so nothing gets "
                              "worse. the console says why.")
            systemctl("start", server["unit"])
        else:
            try:
                self.helper(server, {"op": "undo"})
                self.helper(server, {"op": "arm"})
            except Problem as problem:  # nothing to put back, so the mods aren't the cause
                print(f"roll back: {problem}", file=sys.stderr, flush=True)
            systemctl("restart", server["unit"])
        if self.wait_online(server, time.time(), server.get("start_seconds", 240)):
            self.close(job, "done")
            raise Problem("the server didn't come back with the changes, so i put everything back how it was. it's online again. "
                          "the console shows what went wrong.")
        raise Problem("the server didn't come back with the changes. i put the old ones back, but it still isn't online. look at the console.")

    def command(self, server, command):
        if not server.get("rcon_port"):
            raise Problem("this server has no console")
        command = command.strip().removeprefix("/") if isinstance(command, str) else ""
        if not command or len(command.encode()) > 1400 or not command.isprintable():
            raise Problem("that isn't a command i can send", 400)
        before = self.saved_settings(server) if re.fullmatch(r"(minecraft:)?whitelist +(on|off)", command) else None
        reply, = self.ask_console(server, [command])
        if before:
            self.keep_settings(server, before)
        return reply

    def ask_console(self, server, commands):
        if not server.get("rcon_port"):
            raise Problem("this server has no console")
        try:
            with open(os.path.join(CREDENTIALS, server["rcon_credential"])) as f:
                password = f.read().strip()
            return rcon(server["rcon_port"], password, commands)
        except (OSError, ValueError) as error:
            print(f"console: {error!r}", file=sys.stderr, flush=True)
            raise Problem("the server's console isn't answering", 502)

    # players

    def player(self, server, body):
        if "players" not in abilities(server):
            raise Problem("this server has no players page", 404)
        if body.get("do") == "forget":
            return self.unlist(server, body)
        game = games.of(server)
        shape, name = game.commands.get(str(body.get("do"))), body.get("name")
        if body.get("do") in ("whitelist-on", "whitelist-off"):
            on = body["do"] == "whitelist-on"
            if server.get("options_socket"):
                return self.whitelist(server, on)
            if server.get("files_socket") and unit_info(server["unit"]).get("ActiveState") in ("inactive", "failed"):  # it's off, so its console can't
                with self.action_lock:
                    self.need_quiet(server)
                    now = self.helper(server, {"op": "read", "path": "server.properties"})
                    self.helper(server, {"op": "write", "path": "server.properties", "text": with_setting(now["text"], "white-list", json.dumps(on)), "mark": now["mark"]})
                note(server, f"turned the whitelist {'on' if on else 'off'}")
                return f"whitelist is now turned {'on' if on else 'off'}"
        if not shape:
            raise Problem("unknown action", 404)
        # Only a plain name. Something like @a would mean everyone.
        if "{}" in shape and not (isinstance(name, str) and game.name.fullmatch(name)):
            raise Problem("that isn't a player name. " + game.name_rule, 400)
        command = shape.format(name)
        reply = self.command(server, command)
        if "can't be banned" in reply:  # Zomboid's admins
            raise Problem(f"{name} is an admin, and the game doesn't ban those. make them a normal player first.", 409)
        if not re.search(r"\bnot\b|already|nothing changed|no player|n't\b|^invalid", reply.replace(name or "", ""), re.I):  # the page looks for the same words
            note(server, {"kick": "kicked {}", "ban": "banned {}", "unban": "unbanned {}", "op": "opped {}" if server.get("files_socket") else "made {} an admin", "deop": "deopped {}" if server.get("files_socket") else "made {} a normal player",
                          "allow": "added {} to the whitelist", "disallow": "removed {} from the whitelist", "whitelist-on": "turned the whitelist on",
                          "whitelist-off": "turned the whitelist off"}[body["do"]].format(name))
            if body["do"] == "disallow":
                self.show_out(server, name)
        return reply

    def show_out(self, server, name):
        """Someone was taken off the whitelist. If it's on, they leave right away instead of when they feel like it. Whoever runs
        the server can always join, so they stay."""
        try:
            found = self.files(server["id"], {"op": "players"})
            person = next((p for p in found["players"] if p["name"].lower() == name.lower()), {})
            if found["whitelist"] and not person.get("op"):  # who isn't on can't be kicked, and that's fine
                self.command(server, games.of(server).commands["kick"].format(name))
        except Problem as error:  # they're off the list all the same
            print(f"kick after the whitelist: {error!r}", file=sys.stderr, flush=True)

    def whitelist(self, server, on):
        """Zomboid's whitelist is a setting: "let anyone join"."""
        with self.action_lock:
            self.options(server, {"op": "save", "which": "game", "set": {"Open": "false" if on else "true"}})
        return f"whitelist is now turned {'on' if on else 'off'}"

    def known_players(self, server):
        """Zomboid's players. It doesn't say when someone was last seen, so that's from the visits the panel wrote down."""
        found = ask_helper(server["options_socket"], {"op": "players"})
        visits, gone, people = self.read_visits(server), self.forgotten.get(server["id"], {}), []
        seen = {name.lower(): (name, (times[-1][1] or int(time.time() * 1000)) if times else None) for name, times in visits.items()}
        for one in found["players"]:
            last = seen.pop(one["name"].lower(), (None, None))[1]
            if one.pop("own", False) and not last:
                continue
            one["seen"] = last
            if one["id"] in gone and not (one["op"] or one["listed"] or one["banned"]) and (last or 0) <= gone[one["id"]]:
                continue
            people.append(one)
        return {"players": people, "whitelist": found["whitelist"], "pictures": found["pictures"], "colors": {},
                "join": {"address": home_address(), "port": found["port"], "password": found["password"], **self.far_address(server)}}

    def read_talk(self, server, cursor, owner=True):
        """The console, with Zomboid's chat in it, which it writes in a file of its own. How far that was read goes along in the cursor."""
        place, _, since = (cursor or "").partition(";z=")
        log = read_log(server, place or None, owner=owner)
        since = int(since) if since.isdigit() and not log["reset"] else 0
        try:
            said = ask_helper(server["options_socket"], {"op": "talk", "since": since})["lines"] if server.get("options_socket") else []
        except Problem:
            said = []  # its settings page says what's wrong
        lines = [chat_line(one) for one in said]
        since = max([since] + [line["time"] for line in lines])
        if log["reset"]:  # what's from before the console's lines only goes in the chat
            first = log["lines"][0]["time"] if log["lines"] else float("inf")
            log["older"], lines = [line for line in lines if line["time"] < first], [line for line in lines if line["time"] >= first]
        log["lines"] = sorted(log["lines"] + lines, key=lambda line: line["time"])
        log["cursor"] = f"{log['cursor'] or ''};z={since}"
        return log

    def unlist(self, server, body):
        """Take a player off the players list: no operator, not on the whitelist. Their things in the world are kept, and once they play again they're back."""
        name, ident = body.get("name"), body.get("id")
        game = games.of(server)
        if not (isinstance(name, str) and game.name.fullmatch(name) and isinstance(ident, str) and re.fullmatch(r"[0-9a-f]{32}", ident)):
            raise Problem("that isn't a player name. " + game.name_rule, 400)
        self.ask_console(server, [game.commands[do].format(name) for do in ("deop", "disallow")])
        with self.lock:
            self.forgotten.setdefault(server["id"], {})[ident] = int(time.time() * 1000)
            save_state("forgotten.json", self.forgotten)
        with self.visits_lock:
            people = self.visits.get(server["id"], {}).get("people", {})
            for one in [n for n in people if n.lower() == name.lower()]:
                del people[one]
            save_state("visits.json", self.visits)
        note(server, f"removed {name} from the players list")
        return f"removed {name} from the list"

    def saved_settings(self, server):
        if not server.get("files_socket"):
            return None
        try:
            return self.helper(server, {"op": "read", "path": "server.properties"})["text"]
        except Problem:
            return None

    def keep_settings(self, server, before):
        """Minecraft writes all the settings it started with back to the file when the whitelist is switched. That undoes what was
        saved since and waits for a restart, so put that back."""
        now = self.helper(server, {"op": "read", "path": "server.properties"})
        line = re.compile(r"^[ \t]*([\w.-]+)[ \t]*[=:].*$", re.M)
        wanted = {m[1]: m[0] for m in line.finditer(before) if m[1] != "white-list"}
        text = line.sub(lambda m: wanted.pop(m[1], m[0]), now["text"])
        if text != now["text"]:
            self.helper(server, {"op": "write", "path": "server.properties", "text": text, "mark": now["mark"]})

    def skin(self, ident, player, turned=False, whole=False):
        """A player's skin. Mojang is asked once a day, and the last one is kept in case it doesn't answer."""
        server = self.server(ident)
        if server.get("options_socket") and "players" in abilities(server):  # Zomboid's are drawn on this computer
            return base64.b64decode(ask_helper(server["options_socket"], {"op": "face", "id": player, "turned": turned, "whole": whole})["png"])
        if not server.get("updates_socket"):
            raise Problem("not found", 404)

        def stale(known):
            return not known or time.time() - known["time"] > 86400
        known = self.skins.get(player)
        with self.skin_lock if stale(known) else contextlib.nullcontext():  # one question to Mojang at a time, but nobody waits for a skin that's here
            known, now = self.skins.get(player), time.time()
            if stale(known) and now >= self.skins_rest:
                try:
                    known = self.skins[player] = {"time": now, "png": self.online(server, {"op": "skin", "player": player})["skin"]}
                    for old in sorted(self.skins, key=lambda p: self.skins[p]["time"])[:-300]:
                        del self.skins[old]
                    save_state("skins.json", self.skins)
                except Problem:
                    self.skins_rest = now + 60
        if not known or not known["png"]:
            raise Problem("no skin", 404)
        return base64.b64decode(known["png"])


def because(why):
    """The reason as its own sentence. "Updating server…" already is one."""
    return why if why.endswith("…") else f"Reason: {why}."


def changed(found):
    """The waiting changes in a few words."""
    words = {"add": "added", "remove": "removed", "on": "enabled", "off": "disabled", "change": "changed", "new": "started the new world", "use": "went to the world"}
    parts = [f"{words[c['do']]} {c['file']}" for c in found["pending"] if not c.get("replaced")]
    if found["next"]:
        parts.insert(0, (found["next"].get("pack") or {}).get("name", "") or f"minecraft {found['next']['version']}, {found['next']['mode']}")
    return ", ".join(parts[:8]) + (f", and {len(parts) - 8} more" if len(parts) > 8 else "")


def what_it_said(server, began):
    """What Zomboid's log says about a start: if it gave up, why, and which mods it couldn't find."""
    out = run("journalctl", f"_SYSTEMD_UNIT={server['unit']}", f"--since=@{int(began)}", "-o", "cat", "--no-pager", "-q").stdout
    why = re.findall(r"^\s*(?:java|zombie)[\w.$]*(?:Exception|Error): (.+?)(?: at [\w$.]+\(.*)?$", out, re.M)
    dull = re.compile(r"/|World loading could not proceed|Exception Thrown", re.I)  # it can't find some folder in almost every mod
    return {"over": "> Server Terminated." in out, "why": [w.strip(" .")[:200] for w in dict.fromkeys(why) if not dull.search(w)],
            "lost": list(dict.fromkeys(re.findall(r'required mod "([^"]{1,100})" not found', out)))}


def joined_since(server, began):
    """Has anyone joined since then, even if they've left again? Chat that says so only costs an extra backup."""
    out = run("journalctl", f"_SYSTEMD_UNIT={server['unit']}", f"--since=@{int(began)}", "-o", "cat", "--no-pager", "-q").stdout
    return " joined the game" in out


class Counted:
    """Counts a download as it's read, for the progress bar."""

    def __init__(self, stream, size, row, name):
        self.stream, self.size, self.row, self.seen = stream, size, row, 0
        row.update(percent=0, detail=name)

    def read(self, count):
        data = self.stream.read(count)
        self.seen += len(data)
        self.row["percent"] = self.seen * 100 // self.size
        return data


RUNS = 5  # how many runs of a step say how long it usually takes. Few, so a world that grows or a new modpack counts soon


def usual(seconds):
    """The middle one of the last runs, so a single odd one doesn't count. One run says too little."""
    return max(1, round(statistics.median(seconds[-RUNS:]))) if len(seconds) > 1 else None


def backup_seconds(tag):
    """How long the last backups took. The backup script logs lines like "OK: server-....tar.gz (3.2G, 104s)"."""
    if not tag:
        return []
    text = run("journalctl", "-t", tag, "-n", "100", "-o", "cat", "--no-pager", "-q").stdout
    times = re.findall(r"^OK: .*, (\d+)s\)", text, re.M)
    return [int(seconds) for seconds in times]


def paper_build(setup):
    """The build of Paper this setup runs, or None."""
    match = setup and setup["mode"] == "paper" and re.fullmatch(r"paper-.+-([0-9]{1,6})\.jar", setup.get("launcher") or "")
    return int(match[1]) if match else None


def known_setup(found):
    if not found["setup"]:
        raise Problem("i can't tell which minecraft version this is. details are in: journalctl -u classypanel-files", 500)
    return found["setup"]


def passed(found):
    """Did exactly this queue pass its test start?"""
    test = found["test"] or {}
    return bool(test.get("ok")) and test.get("mark") == found["mark"]


def newer(a, b):
    try:
        return [int(n) for n in a.split(".")] > [int(n) for n in b.split(".")]
    except ValueError:
        return False


def next_backup(hours):
    """The next scheduled time, in the server's own time zone."""
    now = time.time()
    day = time.localtime(now)
    times = [time.mktime((day.tm_year, day.tm_mon, day.tm_mday + d, h, 0, 0, 0, 0, -1))
             for d in (0, 1) for h in hours]
    return int(min((t for t in times if t > now), default=0) * 1000) or None


def last_problem(tag):
    if not tag:
        return None
    text = run("journalctl", "-t", tag, "-n", "1", "-o", "cat", "--no-pager", "-q").stdout.strip()
    return text[:300] if text.startswith("ERROR") else None


def failed_test(tag):
    """The backup that didn't pass the monthly test, until a later one passes."""
    problem = last_problem(tag)
    match = re.search(r"server-(\d{4}(?:-\d\d){4})", problem or "")
    return match[1] if match else "unknown" if problem else None


def copy_computers(server):
    """The computers that may download backups, by name, and since when that file says so."""
    try:
        with open(COPY_KEYS) as f:
            lines, since = f.read().splitlines(), int(os.fstat(f.fileno()).st_mtime * 1000)
    except OSError:
        return [], None
    names = []
    for line in lines:
        parts = line.split()
        if len(parts) >= 3 and parts[:2] == ["restrict", "ssh-ed25519"]:
            names.append(copy_name(parts[3] if len(parts) > 3 else "", server))
    return list(dict.fromkeys(names)), since


def copy_name(name, server):
    """The first computer that kept copies had no name of its own, or was COPY_TO-backup: servers.json's copy_to says it."""
    first = server.get("copy_to")
    legacy = ("", "classypanel-backup", "the other computer", "other-computer") + ((first + "-backup",) if first else ())
    return first or "the other computer" if name in legacy else name


def last_copies(server):
    """For each computer that keeps copies: when it last made a verified one, how many it keeps, and whether its latest try failed."""
    tag = server.get("copy_tag")
    names, since = copy_computers(server) if tag else ([], None)
    out = run("journalctl", "-t", tag, "-n", "300", "-o", "json", "--no-pager", "-q").stdout if tag and names else ""
    found = {name: {"name": name, "time": None, "failed": False, "kept": None, "file": None, "first": i == 0, "since": since} for i, name in enumerate(names)}
    for raw in out.splitlines():
        try:
            item = json.loads(raw)
            text, when = str(item.get("MESSAGE")), int(item["__REALTIME_TIMESTAMP"]) // 1000
        except (ValueError, KeyError):
            continue
        match = COPY_LINE.match(text)
        copy = match and found.get(copy_name(match[2], server))
        if not copy:
            continue
        copy["failed"] = match[1] == "ERROR"
        if match[1] == "OK":
            copy.update(time=when, kept=int(match[4]), file=match[3])
    return list(found.values())


def in_trash():
    """The servers in the trash, as trash.py left them there, and the ids of the ones that are gone for good."""
    try:
        with open(TRASH_LIST) as f:
            said = json.load(f)
        return [one for one in said["trash"] if ANOTHER.fullmatch(str(one["id"]))], [str(ident) for ident in said["gone"]]
    except (OSError, ValueError, KeyError, TypeError):
        return [], []


def draft(ident):
    """Another server that isn't built yet. classypanel-build@.service makes it, or Zomboid's, and puts it in servers.json."""
    game, number = ANOTHER.fullmatch(ident).groups()
    return {"id": ident, "tab": f"{game} {number}", "name": f"{game} {number}", "unit": None, "players": game, "draft": True,
            "build_unit": f"classypanel-build{'-zomboid' if game == 'zomboid' else ''}@{ident}.service"}


def adopt_command(server):
    """The line that brings in a server this computer already has. Only root can, so the page shows it to paste."""
    return f"sudo bash {shlex.quote(source_folder() + '/deploy/minecraft/new-minecraft.sh')}{' --id ' + server['id'] if server.get('draft') else ''} --adopt /path/to/your/server"


def source_folder():
    """Where install.sh was run from, which is where its scripts are."""
    try:
        with open(os.environ.get("CLASSYPANEL_SOURCE", "/opt/classypanel/source")) as f:
            source = f.read().strip()
    except OSError:
        source = ""
    return source if re.fullmatch(r"/[A-Za-z0-9/._ -]{1,200}", source) else "/path/to/classypanel"


def tailscale_command():
    """The line that sets up Tailscale for the panel. It needs root, so the page shows it to paste."""
    return f"sudo bash {shlex.quote(source_folder() + '/deploy/tailscale.sh')}"


def own_address():
    """This computer's address on the home network, for the copy scripts to reach it."""
    return next(iter(run("hostname", "-I").stdout.split()), None)


# ---------- sessions and passwords ----------

def password_file():
    """The password that counts: the one set in the terminal, or else the one from the page. One that was changed on the page
    counts for as long as the terminal's is still the one it took the place of."""
    if not os.path.exists(PASSWORD_FILE):
        return OWNER_FILE if os.path.exists(OWNER_FILE) else None
    try:
        with open(OWNER_FILE) as f:
            replaces = f.read().split()[2:]
    except (OSError, ValueError):
        replaces = []
    return OWNER_FILE if replaces == [file_digest(PASSWORD_FILE)] else PASSWORD_FILE


def file_digest(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def session_key(token):
    """Only this fingerprint is stored, so a copy of the file can't be used to sign in.
    The password is mixed in, so changing it signs every device out."""
    with open(password_file() or PASSWORD_FILE, "rb") as f:
        return hmac.new(f.read(), token.encode(), "sha256").hexdigest()


def app_mark(app):
    """The end of a session's token says which phone app it was made in, if any. It's part of what's looked up, so changing it breaks it."""
    return "-" + hashlib.sha256(app.encode()).hexdigest()[:20] if app else ""


def load_state(name):
    try:
        with open(os.path.join(os.path.dirname(SESSION_FILE), name)) as f:
            value = json.load(f)
            return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


saving = threading.Lock()  # one at a time, or two would write in the same new file


def save_state(name, value):
    """Keep something for after a restart. On a full disk that doesn't work, but everything else should: that's when you need the panel."""
    path = os.path.join(os.path.dirname(SESSION_FILE), name)
    with saving:
        text = json.dumps(value)  # all of it at once, because something else may add to it meanwhile
        try:
            with open(os.open(path + ".new", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
                f.write(text)
            os.replace(path + ".new", path)
        except OSError as error:
            print(f"couldn't save {name}: {error}", file=sys.stderr, flush=True)


def load_sessions():
    """Each signed-in device: until when, and who (empty for the owner). Before helpers, it was only until when."""
    try:
        with open(SESSION_FILE) as f:
            return {str(k): [float(v), ""] if isinstance(v, (int, float)) else [float(v[0]), str(v[1])] for k, v in json.load(f).items()}
    except (OSError, ValueError, AttributeError, TypeError, IndexError, KeyError):
        return {}


TWO_STEP_FILE = "two-step.json"  # for each account that has it on, the authenticator secret and the last code used
PASSKEY_FILE = "passkeys.json"  # the owner's passkeys. Those of helpers are in helpers.json
MAX_PASSKEYS = 20
OWNER_KEY = "owner"  # the owner's entry in both. Helpers' ids are hex, so they can't clash


def totp(secret, step):
    """The 6-digit code an authenticator app shows for this 30-second step (RFC 6238, the kind they all use)."""
    digest = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), "sha1").digest()
    start = digest[-1] & 15
    return f"{(struct.unpack('>I', digest[start:start + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def code_step(secret, code, last):
    """Which step the code is from, if it's right: this one, or one either side, for a phone's clock that's a little off.
    None if it's wrong, or was used already."""
    code, now = re.sub(r"\s", "", str(code)), int(time.time() // 30)
    if not re.fullmatch(r"[0-9]{6}", code):
        return None
    return next((step for step in (now - 1, now, now + 1) if step > last and hmac.compare_digest(totp(secret, step), code)), None)


def passkeys_off():
    """For a lost phone: sudo python3 /opt/classypanel/panel.py passkeys-off. Removes every passkey of the owner."""
    folder = os.environ.get("STATE_DIRECTORY") or "/var/lib/classypanel-sessions"
    try:
        with open(os.path.join(folder, PASSKEY_FILE), "r+") as f:  # the same file, so it keeps its owner
            f.truncate(0)
            f.write("{}")
    except FileNotFoundError:
        return print("The owner has no passkeys.")
    print("The owner's passkeys are removed. Sign in with the password, then add a new one in settings.")


def two_step_off():
    """For a lost phone: sudo python3 /opt/classypanel/panel.py two-step-off. Switches it off for the owner."""
    global SESSION_FILE
    SESSION_FILE = os.path.join(os.environ.get("STATE_DIRECTORY") or "/var/lib/classypanel-sessions", "sessions.json")
    steps = load_state(TWO_STEP_FILE)
    if steps.pop(OWNER_KEY, None) is None:
        return print("Two-step sign-in was already off for the owner.")
    with open(os.path.join(os.path.dirname(SESSION_FILE), TWO_STEP_FILE), "r+") as f:  # the same file, so it keeps its owner
        f.truncate(0)
        json.dump(steps, f)
    print("Two-step sign-in is off for the owner. Sign in with the password alone, then turn it on again in settings.")


INVITE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # none that look alike


def invite_code():
    code = "".join(secrets.choice(INVITE_LETTERS) for _ in range(12))
    return "-".join(code[i:i + 4] for i in (0, 4, 8))


def invite_seconds(role):
    return INVITE_SECONDS_MODERATOR if role == "moderator" else INVITE_SECONDS


COMMON = ("password", "passw0rd", "qwerty", "qwertz", "azerty", "asdf", "zxcvbn", "iloveyou", "letmein", "welcome", "minecraft", "creeper",
          "enderman", "herobrine", "dragon", "monkey", "sunshine", "princess", "football", "baseball", "superman", "batman", "pokemon",
          "trustno1", "admin", "login", "master", "shadow", "whatever", "starwars", "computer", "classypanel", "abc123", "moderator", "viewer")


def too_common(password, *names):
    """Is there little left of a password without the words everyone tries first, runs like 12345678, and the names that go with this panel?"""
    left = password.lower().translate(str.maketrans("@$!", "asi"))
    for word in sorted([w.lower() for name in names for w in (name, *re.findall(r"\w{3,}", name)) if len(w) > 2] + list(COMMON), key=len, reverse=True):
        left = left.replace(word, "")
    kept = [c for i, c in enumerate(left) if c.isalnum() and not (i and abs(ord(c) - ord(left[i - 1])) <= 1)]
    return len(kept) < 5 or len(set(kept)) < 4


def hide_addresses(text):
    """Without anybody's internet address: Minecraft logs where each player joins from, and helpers don't need to know where people live."""
    def swap(match):
        found = match[0].strip(".") if "." in match[0] else match[0]
        for part in (found, found.rpartition(":")[0]):  # older Javas put the port behind it with one more colon
            try:
                ip = ipaddress.ip_address(part)
            except ValueError:
                continue
            return match[0] if ip.is_loopback or ip.is_unspecified else match[0].replace(part, "(hidden)")
        return match[0]
    return re.sub(r"(?<![\w.:])(?:\d{1,3}(?:\.\d{1,3}){3}(?!\.?\w)|[0-9A-Fa-f]{0,4}:[0-9A-Fa-f:]*:[0-9A-Fa-f:.]*(?!\w))", swap, text)


# A password or key in a line of text: "Password=x", "token: x", "with password x", a Discord webhook, or what an old login mod was told.
SECRETS = re.compile(r"""(?im)(?:^\W{0,3}\w{0,40}(?:password|token|secret|webhook)\w{0,40}=(.+)$
    |(?:password|passwd|passphrase|token|secret|api[_-]?key|private[_-]?key|webhook)["']?\s{0,3}[=:]\s{0,3}("[^"\n]*"|[^\s,;]+)
    |\b(?:with|new)\ password\s("[^"\n]*"|\S+)|\bbearer\s([\w.~+/=-]{8,})|/api/webhooks/(\S+)
    |/(?:login|register|changepassword|changepwd|setpassword)\s(.+)$|\b(?:adduser|setpassword)\s(?:"[^"\n]*"|\S+)\s(.+)$|\bchangepwd\s(.+)$
    |\bchangeoption\W{1,3}\w{0,40}(?:password|token|secret|webhook)\w{0,40}\s(.+)$|(?:password|token|secret|webhook)\w{0,40}\ is\ now\s?:\s?(.+)$)""", re.X)


def hide_secrets(text):
    """Without the passwords and keys that a game, a mod or a console command wrote in it."""
    def swap(match):
        start, end = next(match.span(i) for i in range(1, match.re.groups + 1) if match[i] is not None)
        return match.string[match.start():start] + "(hidden)" + match.string[end:match.end()]
    return SECRETS.sub(swap, text)


def for_helpers(text):
    """Text from a game or a log, the way a helper gets to see it."""
    return hide_secrets(hide_addresses(text))


def invite_digest(code):
    """Only this is kept, so the helpers file can't be used to join."""
    plain = re.sub(r"[^A-Z0-9]", "", str(code).upper())
    return hashlib.sha256(plain.encode()).hexdigest() if plain else ""


def check_hash(password, stored):
    """A helper's password. With nothing stored it still takes as long, so a wrong name and a wrong password look alike."""
    try:
        salt, wanted = (bytes.fromhex(part) for part in stored.split())
    except (AttributeError, ValueError):
        salt, wanted = b"0" * 16, b""
    return hmac.compare_digest(hash_password(password, salt), wanted) and bool(wanted)


def hash_password(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2 ** 15, r=8, p=1, maxmem=64 * 1024 ** 2)


def check_password(password):
    with open(password_file()) as f:
        salt, wanted = (bytes.fromhex(part) for part in f.read().split()[:2])
    return hmac.compare_digest(hash_password(password, salt), wanted)


def set_password():
    first = getpass.getpass("New panel password (at least 10 characters): ")
    if len(first) < 10:
        sys.exit("Too short. Nothing was changed.")
    if getpass.getpass("Type it again: ") != first:
        sys.exit("Those didn't match. Nothing was changed.")
    salt = secrets.token_bytes(16)
    temp = PASSWORD_FILE + ".new"
    with open(temp, "w") as f:
        f.write(f"{salt.hex()} {hash_password(first, salt).hex()}\n")
    os.chmod(temp, 0o640)
    if os.geteuid() == 0:
        import grp
        os.chown(temp, 0, grp.getgrnam("classypanel").gr_gid)
    os.replace(temp, PASSWORD_FILE)
    print("Password saved.")


# ---------- web ----------

class Handler(BaseHTTPRequestHandler):
    server_version = "classypanel"
    sys_version = ""
    protocol_version = "HTTP/1.1"
    timeout = 30
    # The head and the body of an answer go out apart. Without this, the body first waits 40 ms for the other side to confirm the head.
    disable_nagle_algorithm = True
    unread = False  # is what the browser sent still waiting? Then nothing else can come over this connection
    panel = None
    door = False  # is this the friends' door? See DoorHandler
    COOKIES = COOKIE, DEVICE_COOKIE

    def log_message(self, *args):
        pass

    def reply(self, status, body, kind="application/json", extra=(), cache="no-store", packed=None):
        """"packed" makes a smaller version of the body, for a browser that can read that."""
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        if packed is None and len(data) > 4000 and kind == "application/json":
            def packed():
                return gzip.compress(data, 4)
        self.send_response(status)
        if packed and status == 200:
            self.send_header("Vary", "Accept-Encoding")
            if re.search(r"\bgzip\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))", self.headers.get("Accept-Encoding", "")):
                data = packed()
                self.send_header("Content-Encoding", "gzip")
        if self.close_connection:
            self.send_header("Connection", "close")
        self.send_header("Content-Type", kind)
        if status != 304:
            self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        url = urlsplit(self.path)
        named = parse_qs(url.query, keep_blank_values=True).get("app", []) if url.path in FRAMED else []
        # One app, named once in the address, or the page itself could read another one there. Any other page that tries to show it gets nothing.
        inside = named[0] if len(named) == 1 and APP.fullmatch(named[0]) else "'none'"
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; manifest-src 'self'; worker-src 'self'; frame-src https:; "
                         "style-src 'self' 'sha256-V8QQ0bM8vK+sYGxIPWsoI2Yh4qMjP/+s12MYfNsLYGE='; font-src 'self'; "
                         f"form-action 'self'; base-uri 'none'; frame-ancestors {inside}")
        for name, value in extra:
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def token(self, which=0):
        """What the browser has in that cookie. A sign-in from inside an app only counts in that app, and an ordinary one only outside."""
        app = getattr(WHO, "app", "")
        token = self.jar(self.COOKIES[which] + ("-app" if app else ""))
        if which:
            return token
        if not app and NO_HEADER.fullmatch(urlsplit(self.path).path) and self.command != "POST" and not self.panel.me(token, self.door):
            return self.jar(self.COOKIES[which] + "-app")
        return token if token[43:] == app_mark(app) else ""

    def jar(self, name):
        try:
            jar = cookies.SimpleCookie(self.headers.get("Cookie", ""))
            return jar[name].value if name in jar else ""
        except cookies.CookieError:
            return ""

    def cookies(self, token):
        """For someone who is signed in: the one that keeps them signed in, and the one that remembers this device."""
        fresh = self.panel.remember(token, self.token(1))
        return [self.cookie(token, SESSION_SECONDS)] + ([self.cookie(fresh, DEVICE_SECONDS, 1)] if fresh else [])

    def cookie(self, token, age, which=0):
        if getattr(WHO, "app", ""):  # "partitioned": the browser keeps it apart for that one app, and sends it nowhere else
            return ("Set-Cookie", f"{self.COOKIES[which]}-app={token}; Path=/; Max-Age={age}; HttpOnly; Secure; SameSite=None; Partitioned")
        https = self.door or self.headers.get("X-Forwarded-Proto") == "https" or self.headers.get("Host", "") in self.panel.tailnet_hosts
        secure = "; Secure" if https else ""
        return ("Set-Cookie", f"{self.COOKIES[which]}={token}; Path=/; Max-Age={age}; HttpOnly; SameSite=Strict{secure}")

    def guarded(self, work):
        WHO.me, WHO.app = None, ""  # each request starts as nobody
        try:
            app = self.headers.get(APP_HEADER)  # another website can't send this one: its browser asks first, and gets no yes
            if app is not None:
                if not APP.fullmatch(app):
                    raise Problem("bad request", 400)
                WHO.app = app
            host = self.headers.get("Host", "")
            self.check_host(host)
            # A safety net for setup mistakes: on the public name, refuse anything that didn't come
            # through the Cloudflare login. The tunnel's "Protect with Access" does the real check.
            # The icons are harmless, and iPhones may fetch them without signing in.
            if host in self.panel.public_hosts and not self.headers.get("Cf-Access-Jwt-Assertion") \
                    and not self.path.startswith("/icon-"):
                raise Problem("the cloudflare login isn't set up for this address", 403)
            work()
        except Problem as problem:
            self.sorry(problem.status, str(problem), problem.more)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception as error:
            def say(text):
                print(f"{text} {error!r}"[:500], file=sys.stderr, flush=True)
            if self.door:  # once in a while for each kind, so nobody out there can fill the logs
                self.panel.murmur(f"error at the friends' door: {type(error).__name__}", say)
            else:
                say("error:")
            self.sorry(500, "something went wrong. details are in: journalctl -u classypanel")

    def check_host(self, host):
        """Refuse other host names, so a hostile web page can't point its own name at this panel."""
        if host not in self.panel.hosts:
            raise Problem("unknown host", 421)

    def sorry(self, status, text, more=None):
        self.close_connection |= self.unread
        try:
            self.reply(status, {**(more or {}), "error": text})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):  # the browser has already gone
            self.close_connection = True

    def need_session(self, owner=False):
        """Who's asking. With owner, only the owner may."""
        me = self.panel.me(self.token(), self.door)
        if not me:
            raise Problem("sign in first", 401)
        WHO.me = me
        if owner and me["role"] != "owner":
            raise Problem(f"only the owner can do that. a {me['role']} can't.", 403)
        return me

    def do_GET(self):
        # Nothing belongs behind a GET. What's there anyway isn't read, so this connection ends with the answer: Tailscale and Cloudflare send
        # several people's requests over one, and the rest of this one would become the start of somebody else's, with their sign-in.
        if self.headers.get("Content-Length", "0") != "0" or "Transfer-Encoding" in self.headers:
            self.close_connection = True
        self.guarded(self.get)

    do_HEAD = do_GET

    def do_POST(self):
        self.unread = True
        self.guarded(self.post)

    def get(self):
        url = urlsplit(self.path)
        if url.path in FILES:
            check_lists()
            name, kind = FILES[url.path]
            data, tag = static_file(name)
            packed = functools.partial(small_file, name) if name.endswith((".html", ".js", ".css", ".svg", ".md", ".webmanifest")) else None
            # The page asks for its files by version, so the browser can keep those and open without asking again.
            if url.query == "v=" + tag:
                return self.reply(200, data, kind, cache="private, max-age=31536000, immutable", packed=packed)
            # Anything else it may keep, but has to ask if it's still the newest.
            same = tag in self.headers.get("If-None-Match", "")  # Cloudflare may put W/ in front
            return self.reply(304 if same else 200, b"" if same else data, kind, [("ETag", f'"{tag}"')], "private, no-cache", packed)
        if url.path == "/api/setup":  # before signing in, so the page knows which form to show
            return self.reply(200, {"open": False, "door": True} if self.door else
                              {"open": self.panel.setup_open(), "passkey": bool(self.panel.owner_passkeys(self.panel.passkey_place(self.headers["Host"])[0]))})
        if url.path == "/api/about":
            return self.reply(200, self.panel.about(self.need_session()))
        if url.path == "/api/alerts":
            return self.reply(200, self.panel.wrong_for(self.need_session()))
        if url.path == "/api/state":
            me = self.need_session()
            query = parse_qs(url.query)
            cursor = query.get("cursor", [""])[0]
            if cursor and not CURSOR.fullmatch(cursor):
                raise Problem("bad cursor", 400)
            state, token = self.panel.state(query.get("server", [""])[0], cursor or None, me), self.token()
            if me["role"] != "owner":
                state["door"] = self.door
                for line in state.get("log", {}).get("lines", []) + state.get("chat", []) + state.get("problems", []):
                    line["text"] = for_helpers(line["text"])
                    if "chat" in line:
                        line["chat"]["text"] = for_helpers(line["chat"]["text"])
                for part, words in (("why", ("title", "text")), ("job", ("error", "done"))):  # a mod's own words can be in these
                    if state.get(part):
                        state[part] = {**state[part], **{key: for_helpers(state[part][key]) for key in words if isinstance(state[part].get(key), str)}}
            return self.reply(200, state, extra=self.cookies(token) if self.panel.renew(token) else [])
        events = re.fullmatch(r"/api/([a-z0-9]+)/events", url.path)
        if events:
            me, server = self.need_session(), self.panel.server(events[1])
            found = read_events(server, me) if server.get("unit") else []
            if me["role"] != "owner":
                found = [{**event, "text": for_helpers(event["text"])} for event in found]
            return self.reply(200, {"events": found})
        script = re.fullmatch(r"/api/([a-z0-9]+)/copies/(windows|mac-linux)", url.path)
        if script:
            self.need_session(owner=True)
            data, kind, name = self.panel.copy_script(script[1], script[2])
            return self.reply(200, data, kind, [("Content-Disposition", f'attachment; filename="{name}"')])
        download = re.fullmatch(r"/api/([a-z0-9]+)/download", url.path)
        if download:
            self.need_session(owner=True)  # the whole world is in it
            return self.send_backup(download[1], parse_qs(url.query).get("backup", [""])[0])
        search = re.fullmatch(r"/api/([a-z0-9]+)/search", url.path)
        if search:
            query = parse_qs(url.query)
            return self.reply(200, self.panel.search(search[1], query.get("q", [""])[0], self.need_session(), query.get("in") == ["chat"]))
        person = re.fullmatch(r"/api/([a-z0-9]+)/person", url.path)
        if person:
            me, query = self.need_session(), {k: v[0] for k, v in parse_qs(url.query).items()}
            if not re.fullmatch(r"[0-9a-f]{32}", query.get("player", "")) or not games.of(self.panel.server(person[1])).name.fullmatch(query.get("name", "")):
                raise Problem("bad request", 400)
            return self.reply(200, self.panel.person(person[1], query["player"], query["name"], me))
        history = re.fullmatch(r"/api/([a-z0-9]+)/history", url.path)
        if history:
            self.need_session()
            return self.reply(200, {"points": self.panel.history.get(self.panel.server(history[1])["id"], []), "every": 300})
        skin = re.fullmatch(r"/api/([a-z0-9]+)/skin", url.path)
        player = re.fullmatch(r"player=([0-9a-f]{32})(&whole=1)?(&turned=1)?", url.query)
        if skin and player:
            self.need_session()
            return self.reply(200, self.panel.skin(skin[1], player[1], bool(player[3]), bool(player[2])), "image/png", cache="private, max-age=" + ("86400" if self.panel.server(skin[1]).get("updates_socket") else "120"))
        picture = re.fullmatch(r"/api/([a-z0-9]+)/picture", url.path)
        shown = re.fullmatch(r"id=([0-9]{6,20})", url.query)
        project = re.fullmatch(r"project=([A-Za-z0-9_-]{2,64})", url.query)
        if picture:
            self.need_session(owner=True)
            server = self.panel.server(picture[1])
            if project and server.get("updates_socket"):
                found = self.panel.project_picture(server, project[1])
                if not found or found["kind"] not in ("image/png", "image/jpeg", "image/gif", "image/webp"):
                    raise Problem("not found", 404)
                return self.reply(200, base64.b64decode(found["data"]), found["kind"], cache="private, max-age=86400")
            if not shown or "workshop" not in abilities(server):
                raise Problem("not found", 404)
            found = ask_steam(server["workshop_socket"], {"op": "picture", "id": shown[1]})
            if found["kind"] not in ("image/png", "image/jpeg", "image/gif"):
                raise Problem("not found", 404)
            return self.reply(200, base64.b64decode(found["data"]), found["kind"], cache="private, max-age=86400")
        raise Problem("not found", 404)

    def send_backup(self, ident, wanted):
        size, sock, stream = self.panel.open_backup(ident, wanted)
        with sock, stream:
            self.send_response(200)
            for name, value in (("Content-Type", "application/gzip"), ("Content-Length", str(size)), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"),
                                ("Content-Disposition", f'attachment; filename="{"" if ident == "minecraft" else ident + "-"}server-{wanted}.tar.gz"')):
                self.send_header(name, value)
            self.end_headers()
            if self.command == "HEAD":
                return
            self.close_connection = True  # if it stops halfway, the browser sees that it isn't all there
            self.connection.settimeout(300)  # a phone in a pocket can be slow
            while size and (data := stream.read(min(size, 262144))):
                self.wfile.write(data)
                size -= len(data)

    def post(self):
        size = self.headers.get("Content-Length", "")
        # Two ways to say where a request ends is how one hides inside another, so there's only one.
        size = -1 if "Transfer-Encoding" in self.headers or len(self.headers.get_all("Content-Length", [])) > 1 or not re.fullmatch(r"[0-9]{1,12}", size) else int(size)
        url = urlsplit(self.path)
        path = url.path
        files = re.fullmatch(r"/api/([a-z0-9]+)/(files|upload|options)", path)
        # Only someone who is signed in may send anything big.
        big = files and self.headers.get("X-Classypanel") == "1" and (self.panel.me(self.token(), self.door) or {}).get("role") == "owner"
        limit = {"upload": 100_000_000, "files": 4_000_000, "options": 3_000_000}[files[2]] if big else 8192
        if files and files[2] == "options":
            files = None  # an action like the others, only bigger
        if not 0 <= size <= limit:
            self.close_connection = True
            raise Problem("that's too big" if big else "bad request size", 413 if big else 400)
        if big and files and files[2] == "upload":
            self.need_session(owner=True)
            self.close_connection = True  # in case it's refused before the end
            query = {k: v[0] for k, v in parse_qs(url.query).items()}
            request = {"op": "upload", "kind": query.get("kind"), "file": query.get("file"), "size": size}
            answer = self.panel.files(files[1], request, self.rfile, size)
            if query.get("kind") == "forge":
                self.panel.check_forge(self.panel.server(files[1]), answer["file"])
            return self.reply(200, answer)
        raw = self.rfile.read(size)
        self.unread = False
        # Other sites can't send this header, so they can't press buttons here.
        if self.headers.get("X-Classypanel") != "1":
            raise Problem("bad request", 403)
        try:
            body = json.loads(raw or b"{}")
            json.dumps(body, ensure_ascii=False).encode()  # half a character can't be written anywhere, so it stops here
        except (ValueError, RecursionError):
            body = None
        if not isinstance(body, dict):
            raise Problem("bad request", 400)
        if path == "/api/login":
            token = self.panel.login(str(body.get("password", ""))[:1000], str(body.get("name") or "")[:100], str(body.get("code") or "")[:20],
                                     self.token(1), self.door)
            return self.reply(200, {"ok": True}, extra=self.cookies(token))
        if path == "/api/join":
            token = self.panel.join(str(body.get("code", ""))[:100], str(body.get("password", ""))[:1000], str(body.get("app_code") or "")[:20], self.door, str(body.get("name") or "")[:100])
            return self.reply(200, {"ok": True}, extra=self.cookies(token))
        if path == "/api/invite" and self.door:
            return self.reply(200, self.panel.invite(str(body.get("code", ""))[:100]))
        if path == "/api/passkey" and self.door:
            answer, token = self.panel.passkey(body, self.headers["Host"], WHO.app)
            return self.reply(200, answer, extra=self.cookies(token) if token else [])
        if path == "/api/passkey" and (body.get("do") in ("start", "finish") or not self.panel.me(self.token())):
            answer, token = self.panel.owner_passkey(body, self.headers["Host"], WHO.app)
            return self.reply(200, answer, extra=self.cookies(token) if token else [])
        if path == "/api/pair":
            token = self.panel.pair(str(body.get("code", ""))[:100])
            return self.reply(200, {"ok": True}, extra=self.cookies(token))
        if path == "/api/setup":
            token = self.panel.claim(str(body.get("code", ""))[:100], str(body.get("password", ""))[:1000])
            return self.reply(200, {"ok": True}, extra=self.cookies(token))
        me = self.need_session()
        if path == "/api/logout":
            self.panel.logout(self.token())
            return self.reply(200, {"ok": True}, extra=[self.cookie("", 0)])
        if path == "/api/two-step":  # each person's own account, helpers too
            return self.reply(200, self.panel.two_step(me, body, self.door))
        if path == "/api/name" and me["id"]:  # what a helper is called, by themselves
            return self.reply(200, {"name": self.panel.rename(me["id"], str(body.get("name") or "")[:100])})
        match = re.fullmatch(r"/api/([a-z0-9]+)/([a-z]+)", path)
        looks = files and files[2] == "files" and body.get("op") == "players"  # the players page, for anyone signed in
        if me["role"] != "owner" and not looks and not (match and not files and match[2] in HELPER_ACTIONS[me["role"]]):
            raise Problem(f"only the owner can do that. a {me['role']} can't.", 403)
        if path == "/api/password" and not self.door:
            token = self.panel.change_password(str(body.get("old", ""))[:1000], str(body.get("new", ""))[:1000])
            return self.reply(200, {"ok": True}, extra=self.cookies(token))
        if path == "/api/passkey":
            return self.reply(200, self.panel.own_passkeys(body, self.headers["Host"], WHO.app))
        if path == "/api/door":
            return self.reply(200, self.panel.door(body))
        if path == "/api/helpers":
            return self.reply(200, self.panel.manage_helpers(body))
        if path == "/api/notifications":
            return self.reply(200, self.panel.notifications(body))
        if path == "/api/panel-update":
            return self.reply(200, self.panel.panel_update(body))
        if path == "/api/servers":
            return self.reply(200, self.panel.arrange(body))
        if path == "/api/pairing":
            return self.reply(200, self.panel.pairing_code(body))
        if files:
            if files[2] == "upload" or body.get("op") == "upload" or body.get("op") in INTERNAL:
                raise Problem("bad request", 400)
            answer = self.panel.files(files[1], body)
            if me["role"] != "owner" and isinstance(answer.get("own"), dict):
                answer["own"].pop("ip", None)  # the banned addresses, for the owner's console to suggest
            return self.reply(200, answer)
        if match and match[2] == "far":
            return self.reply(200, self.panel.from_anywhere(match[1], body))
        updates = re.fullmatch(r"/api/([a-z0-9]+)/updates", path)
        if updates:
            return self.reply(200, self.panel.update(updates[1], body))
        if not match:
            raise Problem("not found", 404)
        self.panel.allowed(me, match[1], match[2], body)
        answer = self.panel.act(match[1], match[2], body)
        if me["role"] != "owner" and isinstance(answer.get("reply"), str):  # a console can list addresses, and Zomboid's the server's password
            answer = {**answer, "reply": for_helpers(answer["reply"])}
        self.reply(200, answer)


class DoorHandler(Handler):
    """The friends' door: what door.py passes on from the internet. Only helpers can sign in, and only what's on the two lists is
    here at all. That it's a stranger's request shows from the socket it came in on, never from anything it says about itself."""
    door = True
    disable_nagle_algorithm = False  # there's no such thing on this kind of socket
    COOKIES = "classypanel-friend", "classypanel-friend-device"  # the owner's own cookies belong to the same name, so not those

    def address_string(self):
        return "door"

    def check_host(self, host):
        if not self.panel.door_host():
            raise Problem("this address is closed right now. ask the owner of the panel.", 503)
        if host != self.panel.door_host():
            raise Problem("unknown host", 421)

    def get(self):
        path = urlsplit(self.path).path
        if path not in FILES and not DOOR_GETS.fullmatch(path):
            raise Problem("not found", 404)
        super().get()

    def post(self):
        if not DOOR_POSTS.fullmatch(urlsplit(self.path).path):
            raise Problem("not found", 404)
        super().post()

    def end_headers(self):
        self.send_header("X-Robots-Tag", "noindex")  # so searching the web doesn't bring people here
        super().end_headers()


class DoorServer(ThreadingHTTPServer):
    address_family = socket.AF_UNIX
    daemon_threads = True

    def server_bind(self):
        with contextlib.suppress(FileNotFoundError):
            os.remove(self.server_address)  # from before a restart
        self.socket.bind(self.server_address)
        # Any program on this computer may knock, as they can on the panel's own port. This way they only get less.
        os.chmod(self.server_address, 0o666)
        self.server_name, self.server_port = "door", 0

    def handle_error(self, request, address):
        pass  # someone hung up halfway. what matters is in guarded()

    def get_request(self):
        conn, _ = self.socket.accept()
        return conn, ("door", 0)


def main():
    if sys.argv[1:] == ["set-password"]:
        return set_password()
    if sys.argv[1:] == ["two-step-off"]:
        return two_step_off()
    if sys.argv[1:] == ["passkeys-off"]:
        return passkeys_off()
    with open(CONFIG) as f:
        Handler.panel = Panel(json.load(f))
    if not password_file() and not os.path.exists(SETUP_FILE):
        sys.exit("No password set yet. Run: sudo python3 /opt/classypanel/panel.py set-password")
    ThreadingHTTPServer.request_queue_size = 64  # a page that opens asks for everything at once
    server = ThreadingHTTPServer(("127.0.0.1", Handler.panel.port), Handler)
    server.daemon_threads = True
    if os.environ.get("RUNTIME_DIRECTORY"):
        try:
            threading.Thread(target=DoorServer(DOOR_SOCKET, DoorHandler).serve_forever, daemon=True).start()
        except OSError as error:  # the panel itself goes on
            print(f"the friends' door can't open: {error}", file=sys.stderr, flush=True)
    print(f"classypanel is on http://127.0.0.1:{Handler.panel.port}", file=sys.stderr, flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
