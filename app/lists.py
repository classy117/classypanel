#!/usr/bin/env python3
"""What the console suggests, made from this server's own Minecraft version, on this computer.

Mojang's server has a data generator that writes out every command and every name in the game. This downloads the
server file for one version from Mojang, checked against its fingerprint, runs that generator with the Java that
Minecraft uses, and turns what it wrote into commands.js and names.js for the page. Nothing of Mojang's comes with
classypanel itself. classypanel-lists@VERSION.service runs it when the panel sees a version it has no lists for, slowly
and in the background, so Minecraft doesn't notice. An old list does no harm: what it doesn't know isn't suggested,
but can still be typed. suggest.js reads both.

  lists.py make VERSION FOLDER       download, generate and write FOLDER/commands.js, names.js and version
  lists.py from GENERATED VERSION FOLDER   the same from a folder the generator already wrote (for working on this)
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import start  # noqa: E402
import updates  # noqa: E402

VERSION = re.compile(r"[0-9][0-9A-Za-z.-]{0,39}")

# The console refuses "stop", because the stop button warns players. "test" is for people who make Minecraft, and "publish" is for a
# world you play by yourself.
SKIP = {"stop", "test", "publish", "unpublish", "gamerule max_minecart_speed"}  # the last one is an experiment that's off
# What we can suggest something for, or need to find the end of. Anything else is one word, "x".
KINDS = {"game_profile": "player", "score_holder": "score", "message": "rest", "greedy_string": "rest", "vec3": "3", "block_pos": "3",
         "vec2": "2", "column_pos": "2", "rotation": "turn", "integer": "number", "float": "number", "double": "number", "int_range": "number",
         "item_stack": "item", "item_predicate": "item#", "block_state": "block", "block_predicate": "block#", "item_slot": "slot",
         "slot_source": "slots", "objective_criteria": "criteria",
         **{same: same for same in ("bool", "gamemode", "dimension", "time", "particle", "feature", "loot_table", "dialog", "objective", "team", "function",
                                    "entity_anchor", "swizzle", "heightmap", "template_rotation", "template_mirror", "operation", "scoreboard_slot",
                                    "team_color", "swing_animation")}}
# Arguments that are a name from one of Minecraft's lists. A "#" after it means that a tag, a group of them, fits too.
LISTS = {"entity_type": "mob", "mob_effect": "effect", "worldgen/biome": "biome", "worldgen/structure": "structure", "worldgen/template_pool": "pool",
         "point_of_interest_type": "poi", "world_clock": "clock",
         **{same: same for same in ("advancement", "attribute", "damage_type", "enchantment", "recipe", "timeline")}}
# Arguments that don't say what they're for.
PLACES = {"time set timemarker": "marker", "help command": "command", "pardon-ip target": "ip", "datapack enable name": "pack off", "datapack disable name": "pack on",
          "datapack enable name after existing": "pack on", "datapack enable name before existing": "pack on"}
# These need more than a name, like a color, so the name alone would only give an error.
MORE = {"block", "block_crumble", "block_marker", "current_down", "dust", "dust_color_transition", "dust_pillar", "entity_effect", "falling_dust",
        "flash", "geyser", "geyser_base", "geyser_plume", "geyser_poof", "item", "sculk_charge", "shriek", "tinted_leaves", "trail", "vibration"}


def kind(argument, path, asks):
    name = argument["type"].removeprefix("minecraft:")
    if " ".join(path) in PLACES:
        return PLACES[" ".join(path)]
    if name == "entity":
        return ("one" if argument.get("single_result") else "names") + (" player" if argument.get("players_only") else "")
    if name in ("resource", "resource_or_tag"):
        return LISTS.get(argument["registry"].removeprefix("minecraft:"), "x") + ("#" if name == "resource_or_tag" else "")
    if asks == "minecraft:available_sounds":
        return "sound"
    return KINDS.get(name, "x")


def pack(tree):
    """Every different piece once: [can be sent like this, {word: piece}, [[kind, piece]...]]. A piece can also be the name of a command."""
    pieces, seen = [], {}

    def add(node, path):
        if "redirect" in node:
            return node["redirect"][0]
        if path == ["execute", "run"]:
            return ""  # any command
        words, values = {}, []
        for name, child in node.get("children", {}).items():
            if " ".join(path + [name]) in SKIP or name.startswith("minecraft:") and name[10:] in node["children"]:  # the same thing twice
                continue
            piece = add(child, path + [name])
            if child["type"] == "literal":
                words[name] = piece
                continue
            value = [kind(child["argument"], path + [name], (child.get("custom_suggestion") or {}).get("type")), piece]
            if value not in values:
                values.append(value)
        key = json.dumps([int(bool(node.get("executable"))), words, values], separators=(",", ":"))
        if key not in seen:
            seen[key] = len(pieces)
            pieces.append(key)
        return seen[key]

    add(tree, [])
    return pieces  # the last one is where every command starts


def names(folder):
    """Every list the commands can ask for, by what it's called in suggest.js."""
    with open(os.path.join(folder, "reports/registries.json")) as f:
        registries = json.load(f)

    def known(registry):
        return [name.removeprefix("minecraft:") for name in registries["minecraft:" + registry]["entries"]]

    def files(where):
        top = os.path.join(folder, "data/minecraft", where)
        return [os.path.relpath(os.path.join(at, file), top).removesuffix(".json") for at, _, found in os.walk(top) for file in found if file.endswith(".json")]

    return {
        "item": [name for name in known("item") if name != "air"], "#item": files("tags/item"), "block": known("block"), "#block": files("tags/block"),
        "mob": known("entity_type"), "#mob": files("tags/entity_type"), "effect": known("mob_effect"), "attribute": known("attribute"), "sound": known("sound_event"),
        "particle": [name for name in known("particle_type") if name not in MORE], "poi": known("point_of_interest_type"), "potion": known("potion"),
        "component": known("data_component_type"), "stat": known("custom_stat"), "enchantment": files("enchantment"), "damage_type": files("damage_type"),
        "dialog": files("dialog"), "timeline": files("timeline"), "clock": files("world_clock"), "biome": files("worldgen/biome"),
        "#biome": [name for name in files("tags/worldgen/biome") if name.startswith("is_")], "structure": files("worldgen/structure"),
        "#structure": [name for name in files("tags/worldgen/structure") if not name.startswith(("on_", "cats_")) and not name.endswith("_located")],
        "feature": files("worldgen/feature"), "pool": files("worldgen/template_pool"), "loot_table": [name for name in files("loot_table") if not name.startswith("blocks/")], "recipe": files("recipe"),
        "advancement": [name for name in files("advancement") if not name.startswith("recipes/")]}


def states(folder):
    """What can be set on a block, like the way a door faces: [["facing=north,south;open=true,false", "names of blocks"]...]"""
    with open(os.path.join(folder, "reports/blocks.json")) as f:
        blocks = json.load(f)
    found = {}
    for name, block in blocks.items():
        if block.get("properties"):
            found.setdefault(";".join(f"{key}={','.join(values)}" for key, values in block["properties"].items()), []).append(name.removeprefix("minecraft:"))
    return [[what, " ".join(which)] for what, which in found.items()]


def levels(folder):
    top = os.path.join(folder, "data/minecraft/enchantment")
    found = {}
    for file in sorted(os.listdir(top)):
        with open(os.path.join(top, file)) as f:
            found[file.removesuffix(".json")] = json.load(f)["max_level"]
    return found


def write(folder, name, text):
    """Through a file beside it, so the panel never serves half of one."""
    with open(os.path.join(folder, name + ".part"), "w") as f:
        f.write(text)
    os.replace(os.path.join(folder, name + ".part"), os.path.join(folder, name))


def lists(generated, version, folder):
    """commands.js and names.js, from what the generator wrote. version goes last: it says the other two are done."""
    with open(os.path.join(generated, "reports/commands.json")) as f:
        found = pack(json.load(f))
    made = f"of Minecraft {version}. Made on this computer by lists.py from Mojang's own server.\n"
    os.makedirs(folder, exist_ok=True)
    write(folder, "commands.js", f"// The commands {made}globalThis.COMMANDS = [\n" + ",\n".join(found) + "];\n")
    listed = ",\n".join(f"{json.dumps(what)}: '{' '.join(sorted(words))}'" for what, words in names(generated).items())
    small = {"separators": (",", ":")}
    write(folder, "names.js", f"// The names {made}globalThis.GAME_NAMES = {{\n{listed}}};\nglobalThis.BLOCK_STATES = {json.dumps(states(generated), **small)};\n"
          f"globalThis.ENCHANTMENT_LEVELS = {json.dumps(levels(generated), **small)};\n")
    write(folder, "version", version + "\n")


def download(version, path):
    """Mojang's server file for this version, checked against the fingerprint Mojang lists for it."""
    listed = updates.fetch(f"{updates.MOJANG}/mc/game/version_manifest_v2.json", "mojang")
    entry = next((v for v in listed["versions"] if v["id"] == version), None)
    if not entry or not entry["url"].startswith(updates.MOJANG + "/"):
        raise SystemExit(f"ERROR: mojang has no minecraft {version}")
    server = updates.fetch(entry["url"], "mojang")["downloads"]["server"]
    if not server["url"].startswith(updates.MOJANG_FILES + "/") or not 0 < server["size"] < 500_000_000:
        raise SystemExit("ERROR: mojang's answer doesn't look right")
    digest, got = hashlib.sha1(), 0
    with updates.web.open(server["url"], timeout=60) as reply, open(path, "wb") as out:
        while chunk := reply.read(262144):
            got += len(chunk)
            if got > server["size"]:
                break
            digest.update(chunk)
            out.write(chunk)
    if got != server["size"] or digest.hexdigest() != server["sha1"]:
        raise SystemExit("ERROR: the server file from mojang didn't match its fingerprint. try again later.")


def java():
    """The Java that minecraft.service runs, which can run this version."""
    try:
        found = start.original()[0][0]
    except (OSError, ValueError, IndexError):
        found = ""
    return found if os.path.isabs(found) and os.access(found, os.X_OK) else shutil.which("java")


def make(version, folder):
    if not VERSION.fullmatch(version):
        raise SystemExit("ERROR: that isn't a version")
    runner = java()
    if not runner:
        raise SystemExit("ERROR: there's no java here yet")
    work = tempfile.mkdtemp(prefix=".work-", dir=os.path.dirname(os.path.abspath(folder)))
    try:
        jar = os.path.join(work, "server.jar")
        download(version, jar)
        # The generator unpacks the server next to itself, then writes everything it knows. Small memory is plenty.
        done = subprocess.run([runner, "-Xmx1G", "-DbundlerMainClass=net.minecraft.data.Main", "-jar", jar, "--all", "--output", "generated"],
                              cwd=work, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=1800)
        if done.returncode or not os.path.exists(os.path.join(work, "generated/reports/commands.json")):
            print(done.stdout[-2000:], done.stderr[-2000:], sep="\n", file=sys.stderr)
            raise SystemExit("ERROR: minecraft's data generator didn't finish")
        lists(os.path.join(work, "generated"), version, folder)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print(f"OK: the console's suggestions are made for minecraft {version}")


if __name__ == "__main__":
    args = sys.argv[1:]
    if args[:1] == ["make"] and len(args) == 3:
        make(*args[1:])
    elif args[:1] == ["from"] and len(args) == 4:
        lists(*args[1:])
    else:
        raise SystemExit(__doc__)
