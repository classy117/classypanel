"""Reads what Fabric and NeoForge mods say they need, and checks a whole set of mods together. Also reads the little a Paper plugin says.

It follows Fabric's own rules for version ranges. When it can't read something it says nothing,
because the test start has the last word.
"""
import contextlib
import io
import json
import re
import tomllib
import zipfile

MAX_JSON = 1_000_000
MAX_INNER = 60_000_000
UNREADABLE = (OSError, ValueError, KeyError, AttributeError, TypeError, zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError)
ADDS = (("blocks", re.compile(r"assets/(?!minecraft/)[^/]+/blockstates/.+\.json")),
        ("items", re.compile(r"assets/(?!minecraft/)[^/]+/items/.+\.json")),
        ("creatures", re.compile(r"data/(?!minecraft/)[^/]+/loot_table/entities/.+\.json")))
TERRAIN = re.compile(r"data/[^/]+/(worldgen|dimension|dimension_type)/.+\.json")


# Where a mod says what it is. NeoForge's had Forge's name before Minecraft 1.20.5.
DECLARES = {"fabric": ("fabric.mod.json",), "neoforge": ("META-INF/neoforge.mods.toml", "META-INF/mods.toml"), "forge": ("META-INF/mods.toml",)}
LOADERS = ("fabric", "neoforge", "forge")
OLD_MOD = re.compile(rb"L(?:net/minecraftforge|cpw/mods)/fml/common/Mod;")  # how a program file from before Minecraft 1.13 says that it's a mod for Forge


def maven_range(text):
    """NeoForge's way to write versions, "[1.2,2)", as Fabric's: [">=1.2 <2"]. A bare version means that one or newer."""
    found = []
    for opens, inside, closes in re.findall(r"([\[(])([^\[\]()]*)([\])])", str(text or "")):
        low, comma, high = (part.strip() for part in inside.partition(","))
        if not comma:
            found.append("=" + low if low else "*")
        else:
            found.append(" ".join(filter(None, ((">=" if opens == "[" else ">") + low if low else "", ("<=" if closes == "]" else "<") + high if high else ""))) or "*")
    return found or ([">=" + str(text).strip()] if str(text or "").strip() not in ("", "*") else ["*"])


def scan_toml(source, loader, depth=0):
    """The same as scan(), for a mod for NeoForge or Forge. One jar can declare more than one mod: the first is the one it's named after."""
    try:
        with zipfile.ZipFile(source) as z:
            names = z.namelist()
            inside = next(n for n in DECLARES[loader] if n in names)
            if z.getinfo(inside).file_size > MAX_JSON:
                return {}
            data = tomllib.loads(z.read(inside).decode("utf-8", "replace"))
            first, *others = data["mods"]

            def version(mod):
                said = str(mod.get("version") or "1")
                if "${" in said:  # it's in the jar's own description then
                    text = z.read("META-INF/MANIFEST.MF").decode("utf-8", "replace") if "META-INF/MANIFEST.MF" in names else ""
                    match = re.search(r"^Implementation-Version:\s*(\S+)", text, re.M)
                    said = match[1] if match else ""
                return said[:100]
            asks = {str(need.get("modId")) for listed in (data.get("dependencies") or {}).values() for need in listed}
            if inside == "META-INF/mods.toml" and {"forge", "neoforge"} & asks and loader not in asks:  # both used this name for a while
                return {}
            needs, clashes = {}, {}
            for mod in data["mods"]:
                for need in (data.get("dependencies") or {}).get(mod["modId"]) or []:
                    if str(need.get("side", "BOTH")).upper() == "CLIENT":
                        continue
                    kind = str(need.get("type") or ("required" if need.get("mandatory", True) else "optional")).lower()
                    if kind in ("required", "incompatible"):
                        (needs if kind == "required" else clashes)[str(need["modId"])] = maven_range(need.get("versionRange"))
            mod = {"id": str(first["modId"])[:100], "name": str(first.get("displayName") or first["modId"])[:100], "version": version(first), "client": False,
                   "provides": [str(m["modId"]) for m in others], "depends": needs, "breaks": clashes,
                   "java": java_of(z) if not depth else None,
                   "adds": [what for what, shape in ADDS if any(shape.fullmatch(n) for n in names)], "inside": []}
            packed = "META-INF/jarjar/metadata.json"
            for jar in json.loads(z.read(packed)).get("jars", []) if packed in names and depth < 5 else []:
                try:
                    if z.getinfo(jar["path"]).file_size <= MAX_INNER:
                        inner = scan_toml(io.BytesIO(z.read(jar["path"])), loader, depth + 1)
                        if inner:
                            mod["inside"].append(inner)
                            mod["adds"] += [a for a in inner["adds"] if a not in mod["adds"]]
                except UNREADABLE:
                    pass
            return mod
    except (*UNREADABLE, StopIteration):
        return {}


def scan_old(source):
    """A Forge mod from before Minecraft 1.13. Its mcmod.info only has a name to show: what it needs is in its program files, where only Forge
    reads it. So the panel goes by what Modrinth says, and by the test start."""
    try:
        with zipfile.ZipFile(source) as z:
            names, said = z.namelist(), {}
            if "mcmod.info" in names and z.getinfo("mcmod.info").file_size <= MAX_JSON:
                with contextlib.suppress(ValueError, TypeError, KeyError, IndexError, AttributeError):
                    listed = json.loads(z.read("mcmod.info").decode("utf-8", "replace"), strict=False)
                    said = (listed.get("modList") or listed.get("modlist") if isinstance(listed, dict) else listed)[0]
            if not isinstance(said, dict) or not said.get("modid"):
                programs = [n for n in names if n.endswith(".class") and "$" not in n and z.getinfo(n).file_size < 2_000_000]
                main = next((n for n in programs[:5000] if OLD_MOD.search(z.read(n))), None)
                if not main:
                    return {}
                said = {"modid": main.removesuffix(".class").replace("/", "."), "name": main.rpartition("/")[2].removesuffix(".class")}
            version = str(said.get("version") or "")
            return {"id": str(said["modid"])[:100], "name": str(said.get("name") or said["modid"])[:100], "version": "" if "$" in version or "@" in version else version[:100],
                    "client": False, "java": java_of(z), "provides": [], "depends": {}, "breaks": {},
                    "adds": [what for what, shape in ADDS if any(shape.fullmatch(n) for n in names)], "inside": []}
    except UNREADABLE:
        return {}


def scan(source, loader="fabric", depth=0):
    """What a mod jar declares, with the mods packed inside it. {} if it can't be read, or isn't for this loader."""
    if loader != "fabric":
        return scan_toml(source, loader, depth) or (scan_old(source) if loader == "forge" else {})
    try:
        with zipfile.ZipFile(source) as z:
            if z.getinfo("fabric.mod.json").file_size > MAX_JSON:
                return {}
            data = json.loads(z.read("fabric.mod.json").decode("utf-8", "replace"), strict=False)
            names = z.namelist()
            mod = {"id": str(data["id"])[:100], "name": str(data.get("name") or data["id"])[:100], "version": str(data.get("version", ""))[:100],
                   "client": data.get("environment") == "client", "java": java_of(z) if not depth else None,
                   "provides": [str(p) for p in data.get("provides", [])],
                   "depends": ranges(data.get("depends")), "breaks": ranges(data.get("breaks")),
                   "adds": [what for what, shape in ADDS if any(shape.fullmatch(n) for n in names)], "inside": []}
            for jar in data.get("jars", []) if depth < 5 else []:
                try:
                    if z.getinfo(jar["file"]).file_size <= MAX_INNER:
                        inner = scan(io.BytesIO(z.read(jar["file"])), "fabric", depth + 1)
                        if inner:
                            mod["inside"].append(inner)
                            mod["adds"] += [a for a in inner["adds"] if a not in mod["adds"]]
                except UNREADABLE:
                    pass
            return mod
    except UNREADABLE:
        return {}


def java_of(z):
    """The oldest Java that can read anything in this mod, from its program files. Many mods need a newer one than their Minecraft does, and don't say so."""
    found = []
    for name in [n for n in z.namelist() if n.endswith(".class") and not n.startswith("META-INF/")][:60]:
        with z.open(name) as f:
            start = f.read(8)
        if start[:4] == b"\xca\xfe\xba\xbe" and len(start) == 8:
            found.append(int.from_bytes(start[6:8], "big") - 44)
    return min(found, default=None)


PLUGIN_FILES = ("paper-plugin.yml", "plugin.yml")


def plugin(source):
    """What a Paper plugin says about itself: {"id", "name", "version", "api"}. {} if it isn't one.

    Only the few plain "key: value" lines at the top of its plugin.yml are read; there is no YAML reader here."""
    try:
        with zipfile.ZipFile(source) as z:
            inside = next((n for n in PLUGIN_FILES if n in z.namelist()), None)
            if not inside or z.getinfo(inside).file_size > MAX_JSON:
                return {}
            text = z.read(inside).decode("utf-8", "replace")
    except UNREADABLE:
        return {}
    said = {}
    for line in text.splitlines():
        match = re.fullmatch(r"([A-Za-z-]+)\s*:\s*(.*?)\s*", line.split(" #")[0])
        if match and match[1] not in said:
            said[match[1]] = match[2].strip("'\"")[:100]
    if not said.get("name") or not said.get("main"):
        return {}
    found = {"id": said["name"].lower(), "name": said["name"], "version": said.get("version", "")}
    if re.fullmatch(r"\d+(\.\d+){1,2}", said.get("api-version", "")):
        found["api"] = said["api-version"]
    return found


def ranges(value):
    return {str(k): [str(i) for i in (v if isinstance(v, list) else [v])] for k, v in value.items()} if isinstance(value, dict) else {}


def changes_terrain(path):
    try:
        with zipfile.ZipFile(path) as z:
            return any(TERRAIN.fullmatch(n) for n in z.namelist())
    except UNREADABLE:
        return False


# ---------- versions ----------

def parse(text):
    """"1.2.3-rc.1+build" as ([1, 2, 3], "rc.1"), or None if it isn't that kind of version."""
    core, dash, early = text.split("+")[0].partition("-")
    parts = core.split(".")
    return ([int(p) for p in parts], early if dash else None) if all(p.isascii() and p.isdigit() for p in parts) else None


def compare(a, b):
    size = max(len(a[0]), len(b[0]))
    x, y = (v[0] + [0] * (size - len(v[0])) for v in (a, b))
    if x != y:
        return -1 if x < y else 1
    if a[1] is None or b[1] is None:
        return (a[1] is None) - (b[1] is None)
    # Numbers sort before words, and a shorter one before a longer one.
    x, y = ([(0, int(p), "") if p.isascii() and p.isdigit() else (1, 0, p) for p in v[1].split(".") if p] for v in (a, b))
    return (x > y) - (x < y)


def newer(a, b):
    """Is version a newer than b? None if that can't be told."""
    x, y = parse(a), parse(b)
    return compare(x, y) > 0 if x and y else None


def fits_one(version, term):
    sign, wanted = re.fullmatch(r"(>=|<=|>|<|=|~|\^)?\s*(.*)", term).groups()
    if wanted in ("*", ""):
        return True
    have = parse(version)
    parts = re.split(r"[.]", wanted)
    if parts[-1] in ("x", "X", "*"):
        fixed = [p for p in parts if p not in ("x", "X", "*")]
        return have[0][:len(fixed)] == [int(p) for p in fixed] if have and all(p.isdigit() for p in fixed) else None
    want = parse(wanted)
    if not have or not want:
        return True if version == wanted else None
    order = compare(have, want)
    if sign in ("~", "^"):
        keep = 2 if sign == "~" else 1
        same = (have[0] + [0, 0])[:keep] == (want[0] + [0, 0])[:keep]
        return order >= 0 and same
    return {">=": order >= 0, "<=": order <= 0, ">": order > 0, "<": order < 0}.get(sign, order == 0)


def fits(version, wanted):
    """True, False, or None when it can't be told. A list means any of them; spaces mean all of them."""
    answers = []
    for choice in wanted:
        each = [fits_one(version, term) for term in re.sub(r"([<>=~^])\s+", r"\1", choice).split()] or [True]
        answers.append(False if False in each else None if None in each else True)
    return True if True in answers or not answers else None if None in answers else False



def made_for(mod, file):
    """The Minecraft version a mod is for, "any" if it doesn't ask for one, or None if it can't be told.

    Many mods name it in their version or file name, like 0.27.0+mc26.4. That only counts if it fits what the mod
    asks for. Otherwise it's the lowest version the mod asks for."""
    wanted = mod["depends"].get("minecraft")
    if not wanted or "*" in wanted:
        return "any"
    named = [v for v in re.findall(r"(?:\+|mc-?)(\d+(?:\.\d+){1,2})(?![\d.]*\d)", mod["version"] + " " + file, re.I) if fits(v, wanted)]
    asked = [v for choice in wanted for v in re.findall(r"(?<![<\d.])(?:>=|[~^=])?(?<![<\d.])(\d+(?:\.\d+)+)", re.sub(r"([<>=~^])\s+", r"\1", choice).replace("<=", "<"))]
    return max(named or asked, key=lambda v: [int(p) for p in v.split(".")], default=None)


# ---------- the whole set ----------

def problems(mods, game, loader, java, whose="fabric"):
    """mods: a list of (file, scan). Returns what would stop this set from starting."""
    present, chosen = {"minecraft": [game], "fabricloader" if whose == "fabric" else whose: [loader]}, {}
    asleep = set()
    if java:
        present["java"] = [str(java)]

    def fitting(inner):
        """Some mods bring a part for each of several Minecraft versions, and Fabric only takes the ones that fit."""
        return not any(fits(present[ident][0], inner["depends"][ident]) is False for ident in ("minecraft", "java") if ident in present and ident in inner["depends"])

    def add(mod, file, top):
        if not mod:
            return
        if mod["client"]:  # a server skips these, and doesn't mind when another mod asks for one
            return asleep.update([mod["id"], *mod["provides"]])
        for ident in [mod["id"], *mod["provides"]]:
            present.setdefault(ident, []).append(mod["version"])
        old = chosen.get(mod["id"])
        if not old or (newer(mod["version"], old[0]["version"]) and not old[2]):
            chosen[mod["id"]] = (mod, file, top)
        for inner in mod["inside"]:
            if fitting(inner):
                add(inner, file, False)
    names = {mod["id"]: mod["name"] for _, mod in mods if mod}
    parents = {file: mod["name"] for file, mod in mods if mod}
    for file, mod in mods:
        add(mod, file, True)
    # Fabric leaves out a part inside a mod that misses something, unless another mod asks for that part.
    while spare := next((ident for ident, (mod, _, top) in chosen.items() if not top and any(need not in present and need not in asleep and need not in ("mixinextras", "java") for need in mod["depends"]) and
                         not any(name in other["depends"] for name in [mod["id"], *mod["provides"]] for other, _, _ in chosen.values() if other is not mod)), None):
        mod = chosen.pop(spare)[0]
        for ident in [mod["id"], *mod["provides"]]:
            present.pop(ident, None)
    found = []
    for mod, file, _ in chosen.values():
        def note(kind, ident, text, **more):
            item = {"file": file, "kind": kind, "id": ident, "text": f"{parents[file]} {text}", **more}
            if item not in found:
                found.append(item)
        if java and (mod.get("java") or 0) > java:
            note("version", "java", f"needs java {mod['java']}, and this server runs on java {java}", java=mod["java"])
        for ident, wanted in mod["depends"].items():
            have = present.get(ident)
            if ident == "java" and java and (mod.get("java") or 0) > java:
                continue  # said already
            name, need = names.get(ident, ident), "" if wanted == ["*"] else " " + " or ".join(wanted)
            if ident == "mixinextras" or ident == "java" and not java:  # the first comes with Fabric and NeoForge themselves, often in a newer version than a mod packs
                continue
            if have is None and ident in asleep:
                continue
            if have is None:
                note("missing", ident, f"needs {name}{need}, which isn't here")
            elif all(fits(v, wanted) is False for v in have):
                note("version", ident, f"needs {name}{need}, but this would have {have[0]}")
        for ident, wanted in mod["breaks"].items():
            have = present.get(ident)
            if have and all(fits(v, wanted) for v in have):
                note("breaks", ident, f"doesn't work with {names.get(ident, ident)} {have[0]}")
    return found
