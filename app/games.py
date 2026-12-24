"""What is different about each game. A server's "players" in servers.json says which one it is.

The panel does the same things for every game: start, stop, console, backups. Where a game needs its own way, such as
asking who's online or telling players something, the panel asks the game here. A new game is a new class, added to
KINDS at the bottom, and its "players" in servers.json.

Python standard library only, like the panel.
"""
import hashlib
import json
import random
import re
import socket
import struct
import time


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
    #   events      the owner can make something happen in the world, like rain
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
    # What the events window can do: the console command, what's in its answer if it worked, and how the logs say it. {who} is a player,
    # {amount} a number up to the last one here, and {what} something from the game's own lists.
    events = {}
    name = re.compile(r"(?!)")  # what a player can be called
    name_rule = ""

    alone = frozenset()  # the events that also work with nobody online
    thing = re.compile(r"(?!)")  # what {what} can look like

    def happen(self, ask, do, who, what, amount):
        """Do one of the events, and give what the game said. ask(commands) goes to its console."""
        return ask([self.events[do][0].format(who=who, what=what, amount=amount)])[0]

    def outside(self, ask, helper, memo, glance=False):
        """What it's like in the world now: "weather" (rain, storm, snow or clear), "hour" (0 to 24) and "month" (0 to 11), or None for what the game
        doesn't say. helper(request) asks the game's helper. "fresh" is if it's from after the owner's last change, which was at memo["changed"].
        "ago" is how many seconds old it is, "day" how many a whole day takes, and "moves" if time goes by (None: only while somebody plays).
        The rest of memo is for the game to remember things in, for each server."""
        return {"weather": None, "hour": None, "month": None, "fresh": True, "ago": 0, "day": None, "moves": None}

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
        players = json.loads(recv_exact(sock, size)).get("players", {})
    sample = [p for p in players.get("sample", []) if isinstance(p, dict)][:20]
    return {"online": players.get("online", 0), "max": players.get("max", 0), "names": [p.get("name", "") for p in sample],
            "ids": {p.get("name", ""): str(p.get("id", "")).replace("-", "").lower() for p in sample}}


class Minecraft(Game):
    kind = "minecraft"
    can = frozenset({"chat", "tell", "rules", "players", "revive", "notice", "pace", "schedule", "log", "events"})
    alone = frozenset({"rain", "storm", "clear", "sunrise", "sunset", "midnight"})
    # Most of these go through happen(), which looks if the player is there and finds places around them. A summon that ends in "if entity @s"
    # isn't told to every operator, so it stays a surprise.
    events = {"rain": ("weather rain", "set", "made it rain", 0), "storm": ("weather thunder", "set", "started a thunderstorm", 0), "clear": ("weather clear", "set", "cleared the sky", 0),
              "sunrise": ("time set 23500", "set", "made it morning", 0), "sunset": ("time set 12500", "set", "made it evening", 0), "midnight": ("time set 18000", "set", "made it midnight", 0),
              "lightning": ("execute at {who} positioned ~6 ~ ~4 summon minecraft:lightning_bolt if entity @s", "passed", "let lightning strike near {who}", 0),
              "hiss": ("execute as {who} at @s run playsound minecraft:entity.creeper.primed hostile @s ^ ^ ^-2", "played", "made {who} hear a creeper", 0),
              "dark": ("effect give {who} minecraft:darkness 15 0 true", "applied", "turned the lights out for {who}", 0),
              "monsters": ("execute at {who} positioned ~{x} ~{y} ~{z} if block ~ ~ ~ #minecraft:replaceable if block ~ ~1 ~ #minecraft:air summon minecraft:{what} if entity @s", "passed", "sent {amount} × {what} to {who}", 20),
              "item": ("give {who} minecraft:{what} {amount}", "gave", "gave {who} {amount} × {what}", 100),
              "fireworks": ("execute at {who} run summon minecraft:firework_rocket ~{x} ~1 ~{z} {rocket}", "summoned", "lit fireworks around {who}", 0)}
    thing = re.compile(r"[a-z0-9_]{1,80}")
    monsters = frozenset({"zombie", "skeleton", "spider", "creeper", "witch", "pillager", "slime"})
    commands = {"kick": "kick {}", "ban": "ban {}", "unban": "pardon {}", "op": "op {}", "deop": "deop {}",
                "allow": "whitelist add {}", "disallow": "whitelist remove {}", "whitelist-on": "whitelist on", "whitelist-off": "whitelist off"}
    name = re.compile(r"[A-Za-z0-9_]{1,16}")
    name_rule = "they have up to 16 letters, numbers and underscores."
    stop_command = re.compile(r"\s*/?((minecraft:)?execute\b.*\brun\s+)?(minecraft:)?stop\s*", re.S)
    thread = "Server thread"
    lag_line = r"[/ ]WARN\]: Can't keep up"  # Paper writes "[12:00:01 WARN]: "

    def players(self, server, console):
        return minecraft_players(server["game_port"])

    def happen(self, ask, do, who, what, amount):
        shape = self.events[do][0]
        if "{who}" not in shape:
            # With nobody on, the game pauses, and then new weather is only noted down: it would go on raining until somebody joins. A few seconds
            # of the world, as fast as it can, are enough for it to change. The time of day doesn't need that.
            empty = do in ("rain", "storm", "clear") and re.search(r"\b0 of a max\b", ask(["list"])[0])
            said = ask([shape])[0]
            if empty:
                ask(["tick sprint 120"])  # versions that don't know this one don't pause either
            return said
        if "passed" not in ask([f"execute if entity @a[name={who}]"])[0].lower():
            return "No player was found"
        if do == "monsters":
            if what not in self.monsters:
                return "No such monster"
            # Somewhere around them where there's room for one, also in a cave
            spots = [(x, y, z) for x in range(-8, 9) for z in range(-8, 9) for y in (0, 1, -1, 2, -2) if 16 <= x * x + z * z <= 64]
            random.shuffle(spots)
            spots.sort(key=lambda spot: abs(spot[1]))
            done = 0
            while done < amount and spots:
                now, spots = spots[:amount - done], spots[amount - done:]
                replies = ask([shape.format(who=who, what=what, x=x, y=y, z=z) for x, y, z in now])
                done += sum("passed" in reply.lower() for reply in replies)
                if done == 0 and len(spots) < 500:
                    break
            if done:
                return f"Passed: {done}"
            return "Peaceful" if "peaceful" in ask(["difficulty"])[0].lower() else "Invalid position"
        if do == "fireworks":
            def rocket():
                colors = ",".join(str(color) for color in random.sample([0xFF8A2A, 0xEFEEEA, 0x4AA8FF, 0xFF4D5E, 0x7EE787, 0xFFD84D], 2))
                kind = random.choice(["large_ball", "star", "burst"])
                return ('{LifeTime:%d,FireworksItem:{id:"minecraft:firework_rocket",count:1,components:{"minecraft:fireworks":{flight_duration:1,explosions:[{shape:"%s",colors:[I;%s],has_trail:true,has_twinkle:true}]}}}}'
                        % (random.randint(18, 40), kind, colors))
            return ask([shape.format(who=who, x=x, z=z, rocket=rocket()) for x, z in ((4, 0), (-4, 2), (0, 5), (2, -5), (-3, -4))])[-1]
        return ask([shape.format(who=who, what=what, amount=amount)])[0]

    def outside(self, ask, helper, memo, glance=False):
        def check():
            return [reply.lower() for reply in ask([f'execute if predicate {{{memo.setdefault("key", "type")}:"minecraft:weather_check",{what}:true}}' for what in ("raining", "thundering")] + ["time query day"])]
        rain, thunder, now = check()
        if "test " not in rain:
            memo["key"] = "condition" if memo["key"] == "type" else "type"  # older versions have the other one
            rain, thunder, now = check()
        if not re.search(r"\d+ tick|time is \d+", now):
            now = ask(["time query daytime"])[0].lower()
        ticks = re.search(r"(?:at|is) (\d+)", now)
        hour, moves, now = (int(ticks[1]) / 1000 + 6) % 24 if ticks else None, None, time.time()
        # Time stands still with nobody online, or when a game rule says so. It shows by looking at what it was the last time.
        if hour is not None:
            before, then = memo.get("was", (0, 0))
            if 4 < now - then < 600:
                moves = (hour - before) % 24 > (now - then) / 1200 * 24 * .3
            memo["was"] = (hour, now)
        return {"weather": None if "test " not in rain else "storm" if "passed" in thunder else "rain" if "passed" in rain else "clear",
                "hour": hour, "month": None, "fresh": now - memo.get("changed", 0) > 8, "ago": 0, "day": 1200, "moves": moves}  # rain takes a few seconds to begin

    def tell_command(self, text, who=None):
        """A chat message from [Server], in classypanel orange."""
        return f"tellraw {who or '@a'} " + json.dumps([{"text": "[Server]", "color": "#FF8A2A"}, {"text": " " + text, "color": "white"}],
                                                     ensure_ascii=False)


class Zomboid(Game):
    """Project Zomboid's dedicated server. Its RCON is set in servertest.ini, and stays off until it has a password."""
    kind = "zomboid"
    can = frozenset({"chat", "tell", "schedule", "players", "pace", "events"})
    # A helicopter and a gunshot pick someone themselves, so those need somebody online as well.
    alone = frozenset({"rain", "storm", "clear"})
    events = {"rain": ("startrain {amount}", "started", "made it rain", 100), "storm": ("startstorm", "started", "started a thunderstorm", 0),
              "clear": ("stopweather", "stopped", "cleared the sky", 0),
              "helicopter": ("chopper", "launched", "sent a helicopter", 0), "leave": ("chopper stop", "deactivated", "called the helicopter back", 0),
              "gunshot": ("gunshot", "fired", "fired a gunshot somewhere", 0), "lightning": ('lightning "{who}"', "triggered", "lit up the sky over {who}", 0),
              "horde": ('createhorde {amount} "{who}"', "spawned", "sent {amount} zombies to {who}", 500),
              "item": ('additem "{who}" "{what}" {amount}', "added", "gave {who} {amount} × {what}", 100),
              "vehicle": ('addvehicle "{what}" "{who}"', "spawned", "put a {what} next to {who}", 0)}
    thing = re.compile(r"[\w-]{1,60}\.[\w-]{1,100}")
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

    def outside(self, ask, helper, memo, glance=False):
        # Its console doesn't say. It writes the weather and the time in its save, every ten minutes. For someone who's in the actions that's too long
        # ago, so it's asked to save: once in two minutes, or right after a change. For a glance at the overview, only after a change.
        found = helper({"op": "outside"})
        now, saved, changed, asked = time.time(), found.pop("saved"), memo.get("changed", 0), memo.get("asked", 0)
        old = saved < (changed + 1 if glance else max(now - 120, changed + 1))
        if old and now > changed + 1 and now - asked > (120 if asked > changed + 1 else 5):
            memo["asked"] = now
            ask(["save"])
        return {**found, "fresh": not old, "ago": round(now - saved, 1) if now - saved < 720 else 0, "moves": None}  # longer ago means the game stood still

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


def of(server):
    """The game a server in servers.json runs."""
    return KINDS.get(server.get("players"), NONE)
