"""What is different about each game. A server's "players" in servers.json says which one it is.

The panel does the same things for every game: start, stop, console, backups. Where a game needs its own way, such as
asking who's online or telling players something, the panel asks the game here. A new game is a new class, added to
KINDS at the bottom, and its "players" in servers.json.

Python standard library only, like the panel.
"""
import hashlib
import json
import re
import socket
import struct


class Game:
    """What every game has. A game only says what it can do: the panel leaves out the rest, on the page too."""
    kind = ""
    # What it can do, besides start, stop, console and backups:
    #   chat        players' chat shows in the console, and the panel can talk to them
    #   tell        the panel can send everyone a message
    #   rules       game rules and server settings in the panel
    #   players     the players page: who has played, whitelist, operators, bans
    #   log         what Minecraft's log has to say: its warnings, and what happened before
    #   revive      start it again after a crash that looks like a normal stop
    #   notice      tell players why it's off, on its port, while it's off
    #   schedule    planned restarts, which wait until nobody is online
    #   pace        how hard it's working, from how busy its main thread is
    can = frozenset()
    stop_command = None  # a console command that would stop it without a warning, so the panel sends people to the button
    reload_command = None  # a console command that makes it read its settings again
    needs_restart = None  # which of those it only reads when it starts, all the same
    lag_line = None  # a log line that says it can't keep up
    thread = None  # the name of the thread that does the work, if it isn't the first one

    def players(self, server, console):
        """{"online", "max", "names", "ids"} or None. console(commands) asks over RCON."""
        return None

    def loggable(self, typed):
        """What the logs may say about a command somebody typed. Helpers read those too, so a password doesn't belong there."""
        return typed

    def tell_command(self, text, who=None):
        """The console command that shows text to everyone, or to who."""
        return None

    # What the players page can do, as console commands. The game does it, and its answer is shown.
    commands = {}
    name = re.compile(r"(?!)")  # what a player can be called
    name_rule = ""

    def arrived(self, reply):
        """Did everyone get that message? Its answer says so."""
        return not reply


def recv_exact(sock, count):
    data = b""
    while len(data) < count:
        chunk = sock.recv(count - len(data))
        if not chunk:
            raise ConnectionError("connection closed")
        data += chunk
    return data


def varint(number):
    out = b""
    while True:
        byte, number = number & 0x7F, number >> 7
        if not number:
            return out + bytes([byte])
        out += bytes([byte | 0x80])


def read_varint(sock):
    value = 0
    for shift in range(0, 35, 7):
        byte = recv_exact(sock, 1)[0]
        value |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return value
    raise ValueError("bad varint")


def minecraft_players(port):
    """The same status request the multiplayer menu makes. It isn't logged by the server."""
    host = b"127.0.0.1"
    hello = b"\x00" + varint(0) + varint(len(host)) + host + struct.pack(">H", port) + varint(1)
    with socket.create_connection(("127.0.0.1", port), timeout=2) as sock:
        sock.settimeout(2)
        sock.sendall(varint(len(hello)) + hello + b"\x01\x00")
        read_varint(sock)
        if read_varint(sock) != 0:
            raise ValueError("unexpected reply")
        size = read_varint(sock)
        if size > 1_000_000:
            raise ValueError("reply too large")
        said = json.loads(recv_exact(sock, size))
    players, version = said.get("players", {}), said.get("version")
    version = re.search(r"\d[\w.-]*", str(version.get("name", ""))[:80]) if isinstance(version, dict) else None  # Paper puts its own name in front
    sample = [p for p in players.get("sample", []) if isinstance(p, dict)][:20]
    return {"online": players.get("online", 0), "max": players.get("max", 0), "names": [p.get("name", "") for p in sample],
            "ids": {p.get("name", ""): str(p.get("id", "")).replace("-", "").lower() for p in sample}, **({"version": version[0]} if version else {})}


class Minecraft(Game):
    kind = "minecraft"
    can = frozenset({"chat", "tell", "rules", "players", "revive", "notice", "pace", "schedule", "log"})
    commands = {"kick": "kick {}", "ban": "ban {}", "unban": "pardon {}", "op": "op {}", "deop": "deop {}",
                "allow": "whitelist add {}", "disallow": "whitelist remove {}", "whitelist-on": "whitelist on", "whitelist-off": "whitelist off"}
    name = re.compile(r"[A-Za-z0-9_]{1,16}")
    name_rule = "they have up to 16 letters, numbers and underscores."
    stop_command = re.compile(r"\s*/?((minecraft:)?execute\b.*\brun\s+)?(minecraft:)?stop\s*", re.S)
    thread = "Server thread"
    lag_line = r"[/ ]WARN\](?: \[[^\]]*\])?: Can't keep up"  # Paper writes "[12:00:01 WARN]: ", and NeoForge "[Server thread/WARN] [minecraft/MinecraftServer]: "

    def players(self, server, console):
        return minecraft_players(server["game_port"])

    def tell_command(self, text, who=None):
        """A chat message from [Server], in classypanel orange."""
        return f"tellraw {who or '@a'} " + json.dumps([{"text": "[Server]", "color": "#FF8A2A"}, {"text": " " + text, "color": "white"}],
                                                     ensure_ascii=False)


class Zomboid(Game):
    """Project Zomboid's dedicated server. Its RCON is set in servertest.ini, and stays off until it has a password."""
    kind = "zomboid"
    can = frozenset({"chat", "tell", "schedule", "players", "pace"})
    # The whitelist itself is a setting, so the panel turns it on and off there. Without a password, a player picks one the first time.
    commands = {"kick": 'kickuser "{}"', "ban": 'banuser "{}"', "unban": 'unbanuser "{}"', "op": 'setaccesslevel "{}" admin', "deop": 'setaccesslevel "{}" user',
                "allow": 'adduser "{}"', "disallow": 'removeuserfromwhitelist "{}"'}
    name = re.compile(r"""(?! )[^;@$,/\\.'?"\x00-\x1f\x7f]{2,50}(?<! )""")  # as the game has it. no quotes, so it can't end the command early
    name_rule = "they have at least two letters, and no quotes, commas, dots or question marks."
    stop_command = re.compile(r"\s*/?quit\s*", re.I)
    reload_command = "reloadoptions"
    secret = re.compile(r"password|token|webhook", re.I)  # settings that must not end up in the logs
    needs_restart = re.compile(r"MaxPlayers|Public(Name|Description)?|Password|Voice\w+|Discord\w+|WebhookAddress|SteamVAC|DoLuaChecksum|LoginQueue\w+|"
                               r"SaveWorldEveryMinutes|AntiCheat\w+|Backups\w+|(Bad|Good)WordListFile|MultiplayerStatisticsPeriod|MaxPacketsPerSecond")

    def players(self, server, console):
        # It answers "Players connected (2): " and then a line "-name" for each.
        reply, = console(["players"])
        found = re.search(r"Players connected \((\d+)\)", reply)
        if not found:
            raise ValueError("unexpected reply")
        names = [line[1:].strip() for line in reply.splitlines() if line.startswith("-")][:20]
        return {"online": int(found[1]), "max": server.get("max_players", 0), "names": names, "ids": {name: self.ident(name) for name in names}}

    @staticmethod
    def ident(name):
        """The page knows a player by 32 letters, for every game. Zomboid only has names, so it's made of that."""
        return hashlib.sha256(name.lower().encode()).hexdigest()[:32]

    def loggable(self, typed):
        # An account's name is fine to log. Everything after it is a password, however it's quoted.
        account = re.match(r'\W*(adduser|setpassword)\b\s*("[^"]*"|\S+)?\s*(.*)', typed, re.I | re.S)
        if account:
            return " ".join(filter(None, (account[1], account[2], account[3] and "(password not shown)")))
        if re.match(r"\W*changepwd\b", typed, re.I):
            return "changepwd (passwords not shown)"
        option = re.match(r'\W*(changeoption)\W+(\w+)(.*)', typed, re.I | re.S)
        if option and option[3].strip() and self.secret.search(option[2]):
            return f"{option[1]} {option[2]} (not shown)"
        return typed

    def tell_command(self, text, who=None):
        """A message across the top of everyone's screen. It can't go to one player, so then it says nothing."""
        if who:
            return None
        return 'servermsg "' + text.replace('"', "'") + '"'

    def arrived(self, reply):
        return "sent" in reply.lower()


KINDS = {game.kind: game for game in (Minecraft(), Zomboid())}
NONE = Game()


def mark(server):
    """What a server's own files, sockets and names in the journal end with. The first server of a game has nothing there, and another
    one has its id: "-minecraft2". deploy/render.py makes them."""
    game, ident = str(server.get("players")), str(server.get("id"))
    return "-" + ident if game in KINDS and re.fullmatch(re.escape(game) + r"([2-9]|[1-9][0-9])", ident) else ""


def of(server):
    """The game a server in servers.json runs."""
    return KINDS.get(server.get("players"), NONE)
