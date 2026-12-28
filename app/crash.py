"""Says why a game stopped, in plain words, from what it wrote down: its last lines, and Minecraft's own crash report.

It only says what's really there. A mod is named when the error came out of that mod's own code, and that's still "probably": a mod can trip
over another one's mistake. Used by files.py, which can read the crash reports and the mods, and by the panel itself for the rest.
"""
import io
import os
import re
import zipfile

MAX_REPORT, MAX_INNER = 2_000_000, 60_000_000
STAMP = re.compile(r"^\[[^\]]+\] ?(?:\[[^\]]+\])?:? ?")
REPORT = re.compile(r"^\[[^\]]+\](?: \[[^\]]+\])?: (?:#@!@# Game crashed! )?.*?[Cc]rash report (?:has been )?saved to:? .*?(crash-[A-Za-z0-9_.-]+\.txt)")
FRAME = re.compile(r"^\s+at (?:[^\s(]*/)?([\w.$]+)[^\s(]*\.([^\s(.]+)\(([^)]*)\)(?: ~?\[([^\]:]+\.jar))?")
# The game itself, Java, and what every mod goes through. An error that comes out of these says nothing about whose fault it is.
NOBODY = re.compile(r"(java|javax|jdk|sun|com\.sun|net\.minecraft|com\.mojang|net\.fabricmc|net\.neoforged|net\.minecraftforge|cpw\.mods|org\.spongepowered|com\.llamalad7|io\.netty|it\.unimi|org\.slf4j|"
                    r"org\.apache|com\.google|org\.bukkit|org\.spigotmc|io\.papermc|com\.destroystokyo|co\.aikar|zombie)\.")
MIXED_IN = re.compile(r"\$[a-z0-9]{6}\$([a-z][a-z0-9_-]+)\$")  # a piece of a mod inside Minecraft's own code, like handler$zfa000$lithium$tick
CALM = re.compile(r"\[[^\]]*INFO\]|\[[^\]]*\] \[[^\]]*INFO\]|.*ChatMessage\{")
NEAR = 6  # how far below the error a mod can stand to be the one


def reason(kind, title, text="", **more):
    return {"kind": kind, "title": title, "text": text, **more}


def real(lines):
    """Without the everyday lines. What players say is in those, and that's no reason to believe the server is out of memory."""
    return [line for line in lines if not CALM.match(line)]


def frames(lines):
    """What was running, from the error itself down. With "Caused by", the last one is where it began."""
    groups = [[]]
    for line in lines:
        if re.match(r"\s*Caused by: ", line):
            groups.append([])
        elif found := FRAME.match(line):
            groups[-1].append(found.groups())
        elif groups[-1] and not re.match(r"\s+\.\.\. \d+ more|\s+Suppressed", line):
            break  # the stack is over
    return next((group for group in reversed(groups) if group), [])


def owner(name, jars):
    """The file of the mod or plugin that has this class, also when it's in a jar inside it."""
    path = name.split("$")[0].replace(".", "/") + ".class"

    def has(source, depth=0):
        with zipfile.ZipFile(source) as z:
            names = z.namelist()
            if path in names:
                return True
            return depth < 2 and any(has(io.BytesIO(z.read(n)), depth + 1) for n in names if n.startswith(("META-INF/jars/", "META-INF/jarjar/")) and n.endswith(".jar") and
                                     z.getinfo(n).file_size <= MAX_INNER)
    for jar in jars:
        try:
            if has(jar):
                return os.path.basename(jar)
        except (OSError, ValueError, zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError):
            continue
    return None


def blamed(stack, mods, jars):
    """The mod whose code the error came out of: {"file", "name"}, or None. Going through Minecraft or Java on the way is fine, but not far."""
    by_id = {m["id"]: m for m in mods if m.get("id")}
    for name, method, _, jar in stack[:NEAR]:
        inside = MIXED_IN.search(method)
        file = by_id.get(inside[1], {}).get("file") if inside else None
        if not file and not NOBODY.match(name):
            file = owner(name, jars) or (jar if any(m["file"] == jar for m in mods) else None)
        mod = next((m for m in mods if m["file"] == file), None)
        if mod:
            return {"file": mod["file"], "name": mod["name"], "kind": mod["kind"]}
    return None


def find(name, mods):
    """The mod with this id or name."""
    return next(({"file": m["file"], "name": m["name"], "kind": m["kind"]} for m in mods if name and name.lower() in (str(m.get("id")).lower(), m["name"].lower())), None)


def where(report):
    """What Minecraft was busy with, if it says so: "a zombie at 12, 64, -300"."""
    kind = re.search(r"^\s*(?:Entity Type|Name): (?:\w+:)?([a-z0-9_]+)\b", report, re.M)
    spot = re.search(r"(?:Entity's|Block) [Ll]ocation: (?:World: \()?(-?\d+)(?:\.\d+)?, ?(-?\d+)(?:\.\d+)?, ?(-?\d+)", report) or \
        re.search(r"Entity's Exact location: (-?\d+)\.\d+, (-?\d+)\.\d+, (-?\d+)", report)
    return (kind[1].replace("_", " ") if kind else "", ", ".join(spot.groups()) if spot else "")


def explain(lines, report="", mods=(), jars=(), result=""):
    """{"kind", "title", "text", "mod"?, "details"}. lines are the last ones of the log, report is Minecraft's crash report, and result is what
    systemd says about it, like "oom-kill"."""
    lines = real(lines)
    log = "\n".join(lines)
    everything = report + "\n" + log
    said = re.search(r"^Description: (.+)", report, re.M)
    error = next((line for line in report.splitlines() if re.match(r"[\w.$]+(?:Exception|Error|Throwable|Watchdog\S*)\b|java\.\S+", line)), "") if report else ""
    stack = frames(report[report.index(error):].splitlines()) if error else []
    details = [part for part in (said and said[1].strip(), error.strip()) if part]

    def done(kind, title, text="", mod=None):
        return reason(kind, title, text, details=[d[:300] for d in details[:6]], **({"mod": mod} if mod else {}))
    if result == "oom-kill":
        return done("pc-memory", "this pc ran out of memory", "linux stopped the game to save the rest. give the game less memory, or run fewer things at the same time.")
    if "java.lang.OutOfMemoryError" in everything:
        return done("memory", "it ran out of memory", "it needed more than you set. more memory helps, unless a mod keeps using more and more.")
    if "No space left on device" in everything:
        return done("disk", "the disk is full", "it couldn't save any more. make room first, for example by deleting old backups.")
    if re.search(r"A fatal error has been detected by the Java Runtime Environment", log):
        return done("java", "java itself broke down", "that's rarely the game's fault. if it happens again, this pc's memory may be bad: test it with memtest86+.")
    if re.search(r"FAILED TO BIND TO PORT|Address already in use", log):
        return done("port", "something else is using its port", "maybe a second copy of the game is still running. restarting this pc clears that.")
    for i, line in enumerate(lines):
        if "Incompatible mods found" in line or "Some of your mods are incompatible" in line:
            fix = any("potential solution" in l for l in lines[i + 1:i + 6])
            details[:] = [found for l in lines[i + 1:i + 60] if (found := STAMP.sub("", l).strip(" \t-")) and re.match(r"\s*-|\s+- ", STAMP.sub("", l))] or details
            return done("mods", "some mods don't fit together", f"minecraft suggests: {details[0][:200]}" if fix else "the error says which.")
    entry = re.search(r"Could not execute entrypoint stage '\w+' due to errors, provided by '([^']+)'", everything)
    if entry:
        mod = find(entry[1], mods)
        return done("mod", f"{mod['name'] if mod else entry[1]} couldn't start", "this mod stopped the game while it was starting.", mod)
    mixin = re.search(r"Mixin apply for mod ([\w-]+) failed", everything) or re.search(r"\bfrom mod ([\w-]+)\b[^\n]*(?:failed|FAILED|Critical)", everything)
    if mixin:
        mod = find(mixin[1], mods)
        return done("mod", f"{mod['name'] if mod else mixin[1]} doesn't work with this setup", "it changes a part of minecraft that's different here. it may need another version, or clash with another mod.", mod)
    mod = blamed(stack, mods, jars)
    stuck = re.search(r"A single server tick took|Watching Server", everything)
    if stuck:
        return done("stuck", "it got stuck", (f"it was waiting for {mod['name']}, and didn't go on." if mod else "one moment in the game took so long that it gave up.") , mod)
    what, spot = where(report) if said and re.search(r"[Tt]icking (block )?entity", said[1]) else ("", "")
    place = f"it happened with {'a ' + what if what else 'something in the world'}" + (f" at {spot}." if spot else ".") if what or spot else ""
    if mod:
        return done("mod", f"probably because of {mod['name']}", place or "the error came out of this mod.", mod)
    if place:
        return done("world", "something in the world made it crash", place)
    return done("unknown", "it doesn't say why in a way the panel knows" if details else "it didn't write down why")
