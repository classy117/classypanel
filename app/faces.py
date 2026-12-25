"""Draws a Zomboid player the way the game does: with the game's own models and pictures, in what they're wearing.

The models come with the server. The pictures only come with the full game, so none are in classypanel: the owner adds them from
their own copy, on the players page. zomboid.py uses this, and keeps what's drawn.

Python standard library only, like the panel.
"""
import math
import os
import re
import struct
import zlib

FINE = 2  # how many dots go into one pixel each way
FACE, WHOLE = (160, 160), (280, 520)
TURN = 3.45  # a little to the side
LIGHT = [part / math.hypot(-.35, .6, .75) for part in (-.35, .6, .75)]
HAIR = "F_Hair_White"
NEEDED = {f"{kind}Body0{n}" for kind in ("Male", "Female") for n in range(1, 6)} | {HAIR} \
    | {f"{kind}_ZedBody0{n}_level2" for kind in "MF" for n in range(1, 5)}
WANTED = NEEDED | {f"MaleBody0{n}a" for n in range(1, 6)} | {"F_Hair_Braids", "F_HairCurly_Long", "F_HairCurly_Short"}
PARTS = {2: "Pelvis", 3: "LeftArm", 4: "LeftHand", 5: "RightArm", 6: "RightHand", 7: "LeftLeg", 8: "LeftFoot", 9: "RightLeg", 10: "RightFoot", 11: "Dress",
         12: "Chest", 13: "Waist", 14: "Belt", 15: "Crotch", 0: "Head"}  # of the body, as the game numbers them, for what clothes cover
PLAIN = (("Foot", (48, 44, 42)), ("Pelvis Thigh Calf Foot", (58, 64, 78)))  # shoes and trousers for when what they wear isn't known, by bone
SHIRTS = ((64, 84, 102), (112, 58, 48), (76, 90, 56), (128, 107, 51), (92, 74, 104), (56, 96, 92), (120, 116, 106))


# ---------- pictures ----------

def read_png(data):
    """(width, height, rows of [r, g, b, a] bytes). ValueError if it isn't a picture like the game's."""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a png")
    at, parts, palette, clear, head = 8, [], b"", b"", None
    try:
        while at + 8 <= len(data):
            size, kind = struct.unpack_from(">I4s", data, at)
            part = data[at + 8:at + 8 + size]
            if kind == b"IHDR":
                head = struct.unpack(">IIBBBBB", part)
            elif kind == b"PLTE":
                palette = part
            elif kind == b"tRNS":
                clear = part
            elif kind == b"IDAT":
                parts.append(part)
            at += 12 + size
        width, height, depth, color, _, _, woven = head
        step = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[color]
        if (depth != 8 and not (color in (0, 3) and depth in (1, 2, 4))) or woven or not 0 < width <= 1024 or not 0 < height <= 1024:
            raise ValueError("another kind of png")
        line = (width * step * depth + 7) // 8
        raw = zlib.decompressobj().decompress(b"".join(parts), (line + 1) * height)
        if len(raw) != (line + 1) * height:
            raise ValueError("cut off")
    except (KeyError, TypeError, struct.error, zlib.error) as error:
        raise ValueError("a broken png") from error
    out, above = bytearray(), bytearray(line)
    for y in range(height):
        way, row = raw[y * (line + 1)], bytearray(raw[y * (line + 1) + 1:(y + 1) * (line + 1)])
        for x in range(line) if way else ():
            left, up, corner = row[x - step] if x >= step else 0, above[x], above[x - step] if x >= step else 0
            if way == 1:
                guess = left
            elif way == 2:
                guess = up
            elif way == 3:
                guess = (left + up) >> 1
            else:
                a, b, c = abs(up - corner), abs(left - corner), abs(left + up - 2 * corner)
                guess = left if a <= b and a <= c else up if b <= c else corner
            row[x] = (row[x] + guess) & 255
        above = row
        if depth < 8:  # several pixels in a byte
            row = [row[x * depth // 8] >> 8 - depth - x * depth % 8 & (1 << depth) - 1 for x in range(width)]
            if color == 0:
                row = [n * 255 // ((1 << depth) - 1) for n in row]
        if color == 6:
            out += row
        else:
            for x in range(0, width * step, step):
                if color == 3:
                    n = row[x]
                    if n * 3 + 3 > len(palette):
                        raise ValueError("a broken png")
                    out += palette[n * 3:n * 3 + 3] + bytes([clear[n] if n < len(clear) else 255])
                elif color == 2:
                    out += row[x:x + 3] + b"\xff"
                else:
                    out += bytes([row[x]] * 3 + [row[x + 1] if color == 4 else 255])
    return width, height, bytes(out)


def looks_right(data):
    """Whether it could be one of the game's pictures, without reading all of it."""
    return data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR" and b"IEND" in data[-1000:] and all(0 < side <= 1024 for side in struct.unpack_from(">II", data, 16))


def write_png(wide, high, pixels):
    def part(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    rows = b"".join(b"\0" + pixels[y * wide * 4:(y + 1) * wide * 4] for y in range(high))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 6, 0, 0, 0)) + part(b"IDAT", zlib.compress(rows, 9)) + part(b"IEND", b"")


# ---------- models ----------

NUMBER = re.compile(r"-?\d+(?:\.\d+)?(?:e-?\d+)?")


class Model:
    """One of the game's .x files: corners, faces, which way they look, their place on the picture, and which corners follow which bone."""

    def __init__(self, path):
        with open(path, encoding="latin-1") as f:
            text = f.read(5_000_000)
        mesh = re.search(r"^\s*Mesh\b[^{;]*\{", text, re.M)
        if not mesh:
            raise ValueError("no model in it")
        take = self.numbers(text, mesh.end())
        self.corners, self.faces = self.triples(take), self.lists(take)
        packed = re.search(r"DeclData\s*\{\s*3;\s*2;0;3;0;,\s*2;0;6;0;,\s*1;0;5;0;;\s*\d+;([^;]*);", text)
        if packed:  # a few have which way each corner looks, 3 numbers for its light, and its place on the picture, all in one list
            numbers = [struct.unpack("f", struct.pack("I", int(n)))[0] for n in packed[1].split(",")]
            rows = [numbers[at:at + 8] for at in range(0, len(numbers), 8)]
            self.looks, self.look_of, self.spots = [tuple(row[:3]) for row in rows], self.faces, [tuple(row[6:]) for row in rows]
        else:
            take = self.numbers(text, text.index("{", text.index("MeshNormals", mesh.end())))
            self.looks, self.look_of = self.triples(take), self.lists(take)
            take = self.numbers(text, text.index("{", text.index("MeshTextureCoords", mesh.end())))
            self.spots = [(take(), take()) for _ in range(int(take()))]
        self.bones, self.rest = {}, {}  # which corners follow a bone and how much, and where that bone was when the model was made
        for name, inside in re.findall(r'SkinWeights\s*\{\s*"(\w+)";(.*?)\}', text, re.S):
            values = [float(n) for n in NUMBER.findall(inside)]
            count = int(values[0])
            self.rest[name] = values[-16:]
            for corner, much in zip(values[1:1 + count], values[1 + count:]):
                self.bones.setdefault(int(corner), []).append((name, much))

    def follows(self, names):
        """The corners that mostly go with one of these bones."""
        return {corner for corner, pulls in self.bones.items() if sum(much for name, much in pulls if name in names) > .3}

    def pose(self, bones, bone=None):
        """Put every corner where its bones are. What isn't bendable, like a hat, sits on one bone."""
        ways = {name: times(rest, bones[name]) for name, rest in self.rest.items() if name in bones}
        used = {}
        for face, shine in zip(self.faces, self.look_of):
            for corner, look in zip(face, shine):
                used.setdefault(look, corner)

        def moved(spot, corner, shift):
            pulls = [(ways[name], much) for name, much in self.bones.get(corner, ()) if name in ways] or ([(bones[bone], 1)] if bone else [])
            whole = sum(much for _, much in pulls)
            if not whole:
                return spot
            x, y, z = spot
            return tuple(sum((x * way[k] + y * way[4 + k] + z * way[8 + k] + shift * way[12 + k]) * much for way, much in pulls) / whole for k in range(3))
        self.corners = [moved(spot, corner, 1) for corner, spot in enumerate(self.corners)]
        self.looks = [moved(look, used.get(number), 0) for number, look in enumerate(self.looks)]
        return self

    @staticmethod
    def numbers(text, at):
        found = NUMBER.finditer(text, at)
        return lambda: float(next(found)[0])

    @staticmethod
    def triples(take):
        return [(take(), take(), take()) for _ in range(int(take()))]

    @staticmethod
    def lists(take):
        return [[int(take()) for _ in range(int(take()))] for _ in range(int(take()))]


def times(a, b):
    return [sum(a[row * 4 + k] * b[k * 4 + column] for k in range(4)) for row in range(4) for column in range(4)]


def standing(body, animation):
    """Where every bone is, at the start of one of the game's animations."""
    with open(animation, encoding="latin-1") as f:
        text = f.read(20_000_000)
    turned = {}
    for name, inside in re.findall(r"Animation\s*\{\s*\{\s*(\w+)\s*\}(.*?)\n \}", text, re.S):
        first = {int(kind): [float(n) for n in values.split(",")] for kind, values in re.findall(r"AnimationKey\s*\w*\s*\{\s*(\d);\s*\d+;\s*\d+;\d;([^;]*);", inside)}
        if len(first.get(0, ())) == 4 and len(first.get(2, ())) == 3:
            w, x, y, z = first[0]
            turned[name] = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 0, 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 0,
                            2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y), 0, *first[2], 1]
    with open(body, encoding="latin-1") as f:
        text = f.read(5_000_000)
    start = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    bones, inside = {}, []
    for match in re.finditer(r"Frame\s+(\w+)\s*\{|FrameTransformMatrix\s*\{([^}]*)\}|\{|\}", text[text.rfind("template "):]):
        if match[1] or match[0] == "{":
            inside.append([match[1], inside[-1][1] if inside else start])
        elif match[2] is not None and inside:
            name, before = inside[-1]
            inside[-1][1] = bones[name] = times(turned.get(name) or [float(n) for n in NUMBER.findall(match[2])], before)
        elif inside:
            inside.pop()
    return bones


def styles(media, file, tag):
    """The hairstyles, or the beards, as {name: (model, picture, {kind of hat: the style under it})}. For hair, tag is male or female."""
    with open(os.path.join(media, "hairStyles", file), encoding="utf-8-sig") as f:
        text = f.read(2_000_000)
    found = {}
    for part in re.findall(rf"<{tag}>(.*?)</{tag}>", text, re.S):
        name, model, picture = ((re.search(rf"<{what}>\s*(.*?)\s*</{what}>", part, re.S) or ["", ""])[1] for what in ("name", "model", "texture"))
        found[name.lower()] = (re.split(r"[/\\]", model)[-1].lower(), picture, {kind.lower(): style.lower() for kind, style in re.findall(r'<alternate\s+category="(\w+)"\s+style="(\w+)"', part)})
    return found


def model_file(media, folder, name):
    """The file for a model's name. The game's oldest names start with m or f, and those files with Bob and Kate."""
    folder = os.path.join(media, "models_X", "Skinned", folder)
    have = {one.lower(): one for one in os.listdir(folder)}
    for name in (name, re.sub("^m_", "bob_", name), re.sub("^f_", "kate_", name)):
        if name + ".x" in have:
            return os.path.join(folder, have[name + ".x"])
    return None


# ---------- clothes ----------

def plain(path):
    """A picture's name in the game's lists: small letters, and one kind of slash."""
    path = path.strip().replace("\\", "/").lower()
    return path.removeprefix("media/").removeprefix("textures/").removesuffix(".png")


def clothing(media, name):
    """What one of the game's clothes looks like, from its own file. None if there's no such thing."""
    folder = os.path.join(media, "clothing", "clothingItems")
    file = next((one for one in os.listdir(folder) if one.lower() == name.lower() + ".xml"), None)
    if not file:
        return None
    with open(os.path.join(folder, file), encoding="utf-8-sig", errors="replace") as f:
        text = f.read(200_000)

    def every(what):
        return [re.sub("^x:", "", one.strip(), flags=re.I) for one in re.findall(rf"<{what}>(.*?)</{what}>", text, re.S) if one.strip().lower() not in ("", "null", "none")]
    return {"Male": every("m_MaleModel"), "Female": every("m_FemaleModel"), "bone": every("m_AttachBone"), "hat": [one.lower() for one in every("m_HatCategory")],
            "covers": [int(n) for n in every("m_Masks") if n.isdigit()], "masks": plain((every("m_MasksFolder") or ["body/masks"])[0]),
            "pictures": [plain(one) for one in every("textureChoices")], "prints": [plain(one) for one in every("m_BaseTextures")]}


def wardrobe(media):
    """The names of all the pictures clothes can need. Wounds and other things that aren't worn stay out."""
    found, folder = set(), os.path.join(media, "clothing", "clothingItems")
    for file in os.listdir(folder):
        with open(os.path.join(folder, file), encoding="utf-8-sig", errors="replace") as f:
            text = f.read(200_000)
        found.update(plain(one) for one in re.findall(r"<(?:textureChoices|m_BaseTextures)>(.*?)<", text))
        found.update(f"{plain(one)}/{part.lower()}" for one in [*re.findall(r"<m_MasksFolder>(.*?)<", text), "body/masks"] if one.strip().lower() not in ("", "none", "null") for part in PARTS.values())
    return {name for name in found if re.fullmatch(r"[a-z0-9_ ./-]{1,120}", name) and ".." not in name and not name.startswith("/")
            and not re.match(r"bodydmg|bk/|body/.*zed", name)}


def model_path(media, name):
    """The file for a model that's named like static\\clothes\\m_beret, or with the whole path."""
    at = os.path.join(media, "models_X")
    for part in re.sub(r"^models_x/|\.x$", "", name.strip().replace("\\", "/").lower().removeprefix("media/")).split("/"):
        one = next((one for one in (os.listdir(at) if os.path.isdir(at) else ()) if one.lower() in (part, part + ".x")), None)
        if not one:
            return None
        at = os.path.join(at, one)
    return at if os.path.isfile(at) else None


def print_on(skin, over, tint):
    """Clothes without a model are printed on the body. Both pictures are laid out the same way."""
    wide, high, under = skin
    w, h, top = over
    for y in range(high):
        for x in range(wide):
            there = (y * h // high * w + x * w // wide) * 4
            solid = top[there + 3]
            if solid:
                here = (y * wide + x) * 4
                for i in range(3):
                    under[here + i] = (top[there + i] * tint[i] // 255 * solid + under[here + i] * (255 - solid)) // 255


def cover(skin, mask):
    """The body under a jacket isn't drawn, or it would show through it."""
    wide, high, under = skin
    w, h, top = mask
    for y in range(high):
        for x in range(wide):
            if top[(y * h // high * w + x * w // wide) * 4 + 3] > 127:
                under[(y * wide + x) * 4 + 3] = 0


# ---------- drawing ----------

def draw(parts, size, middle, tall):
    """parts: [model, faces, color, picture]. What's nearest wins, and every dot gets its light. middle is what's in the middle of the
    picture, and tall is how much of the world fits in it from top to bottom."""
    wide, high, turn, side = size[0] * FINE, size[1] * FINE, math.cos(TURN), math.sin(TURN)
    depth, dots = [-1e9] * (wide * high), [None] * (wide * high)
    zoom, half, low_half = high / tall, wide / 2, high / 2
    lx, ly, lz = LIGHT
    for model, faces, (red, green, blue), picture in parts:
        points = [((x * turn + z * side - middle[0]) * zoom + half, low_half - (y - middle[1]) * zoom, z * turn - x * side) for x, y, z in model.corners]
        light = []
        for x, y, z in model.looks:
            x, z = x * turn + z * side, z * turn - x * side
            light.append(.38 + .72 * max(0, (x * lx + y * ly + abs(z) * lz) / (math.sqrt(x * x + y * y + z * z) or 1)))
        if picture:
            pw, ph, pixels = picture
        for number in faces:
            face, shine = model.faces[number], model.look_of[number]
            for k in range(1, len(face) - 1):
                (ax, ay, az), (bx, by, bz), (cx, cy, cz) = points[face[0]], points[face[k]], points[face[k + 1]]
                area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
                left, right, top, low = max(0, math.ceil(min(ax, bx, cx))), min(wide - 1, math.floor(max(ax, bx, cx))), max(0, math.ceil(min(ay, by, cy))), min(high - 1, math.floor(max(ay, by, cy)))
                if not area or left > right or top > low:
                    continue
                la, lb, lc = light[shine[0]], light[shine[k]], light[shine[k + 1]]
                (sa, ta), (sb, tb), (sc, tc) = (model.spots[face[i]] for i in (0, k, k + 1))
                for y in range(top, low + 1):
                    for x in range(left, right + 1):
                        u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area
                        v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area
                        t = 1 - u - v
                        if u < 0 or v < 0 or t < 0:
                            continue
                        at, near = y * wide + x, u * az + v * bz + t * cz
                        if near <= depth[at]:
                            continue
                        g = u * la + v * lb + t * lc
                        if not picture:
                            depth[at], dots[at] = near, (red * g, green * g, blue * g)
                            continue
                        # Between four of the picture's pixels.
                        px, py = (u * sa + v * sb + t * sc) * pw - .5, (u * ta + v * tb + t * tc) * ph - .5
                        x0, y0 = math.floor(px), math.floor(py)
                        fx, fy, r, gr, b, solid = px - x0, py - y0, 0, 0, 0, 0
                        for i, j, much in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
                            spot = ((y0 + j) % ph * pw + (x0 + i) % pw) * 4
                            r += pixels[spot] * much
                            gr += pixels[spot + 1] * much
                            b += pixels[spot + 2] * much
                            solid += pixels[spot + 3] * much
                        if solid < 102:
                            continue
                        depth[at], dots[at] = near, (r * red * g / 255, gr * green * g / 255, b * blue * g / 255)
    out, all_of_it = bytearray(), FINE * FINE
    for y in range(0, high, FINE):
        for x in range(0, wide, FINE):
            inside = [dot for j in range(FINE) for dot in dots[(y + j) * wide + x:(y + j) * wide + x + FINE] if dot]
            count = len(inside) or 1
            out += bytes([min(255, int(sum(dot[i] for dot in inside) / count)) for i in range(3)] + [255 * len(inside) // all_of_it])
    return bytes(out)


def portrait(media, pictures, look, player, turned=False, whole=False):
    """The face as a png, or all of them from head to toe. pictures is the folder with the game's pictures, look is from zomboid.py's
    look_of(). turned is what's left of them as a zombie."""
    kind = "Female" if look.get("woman") else "Male"

    def picture(*names):
        for name in names:
            path = os.path.join(pictures, name + ".png")
            if name and ".." not in name and os.path.exists(path):
                with open(path, "rb") as f:
                    return read_png(f.read(4_000_000))
        return None
    shape = os.path.join(media, "models_X", "Skinned", kind + "Body.x")
    bones = standing(shape, os.path.join(media, "anims_X", "Bob", "Bob_Idle.x"))
    body = Model(shape).pose(bones)
    skin = picture(f"{kind[0]}_ZedBody0{look.get('tone', 0) % 4 + 1}_level2") if turned else picture(
        look.get("skin", "") if look.get("skin", "") in WANTED else "", f"{kind}Body0{look.get('tone', 0) % 5 + 1}", kind + "Body01")
    if not skin:
        raise ValueError("no pictures yet")
    skin = (skin[0], skin[1], bytearray(skin[2]))
    parts, covered, hats, dressed = [], [], set(), False
    for one in look.get("stubble") or ():
        what = clothing(media, one)
        printed = what and what["prints"] and picture(what["prints"][0])
        if printed and not turned:
            print_on(skin, printed, (255, 255, 255))
    for worn in look.get("worn") or ():
        what = clothing(media, worn["item"])
        if not what:
            continue
        tint, models = worn.get("tint") or (255, 255, 255), what[kind]
        if not models:
            printed = what["prints"] and picture(what["prints"][worn.get("base", 0) % len(what["prints"])])
            if printed:
                print_on(skin, printed, tint)
                dressed = True
            continue
        path, choices = model_path(media, models[0]), what["pictures"] or what["prints"]
        surface = choices and picture(choices[worn.get("choice", 0) % len(choices)])
        if not path or not surface:
            continue
        try:
            model = Model(path).pose(bones, (what["bone"] or [None])[0])
        except (ValueError, StopIteration, KeyError, IndexError):
            continue  # a model of another kind, for example from a mod
        parts.append((model, range(len(model.faces)), tint, surface))
        hats.update(what["hat"])
        dressed = True
        covered += [f"{what['masks']}/{PARTS[n].lower()}" for n in what["covers"] if n in PARTS]
    for name in covered:
        mask = picture(name, "body/masks/" + name.split("/")[-1])
        if mask:
            cover(skin, mask)
    head = body.follows({"Bip01_Head"})
    bare = range(len(body.faces))
    if not dressed and look.get("worn") != []:  # what they wear isn't known, so it's something plain. The body's picture says where there's a body at all
        cloth = (skin[0], skin[1], b"".join(b"\xff\xff\xff" + skin[2][at:at + 1] for at in range(3, len(skin[2]), 4)))
        naked, left = body.follows({name for name in body.rest if re.search("Head|Neck|Hand|Finger", name)}), set(bare)
        left -= {n for n in bare if naked.issuperset(body.faces[n])}
        bare = sorted(set(bare) - left)
        for bones_of, color in PLAIN:
            these = body.follows({name for name in body.rest if name.split("_")[-1] in bones_of.split()})
            these = sorted(n for n in left if these.issuperset(body.faces[n]))
            parts.append((body, these, color, cloth))
            left.difference_update(these)
        parts.append((body, sorted(left), SHIRTS[int(player[:4], 16) % len(SHIRTS)], cloth))
    parts.append((body, bare, (255, 255, 255), skin))
    for what, file, tag, folder in (("hair", "hairStyles.xml", kind.lower(), "Hair"), ("beard", "beardStyles.xml", "style", "Beards")):
        if any("no" + what in hat for hat in hats):
            continue
        every, style = styles(media, file, tag), look.get(what, "").lower()
        for hat in hats:  # hair goes flat under one
            style = every.get(style, ("", "", {}))[2].get(hat, style)
        name, texture, _ = every.get(style, ("", "", {}))
        path = name and model_file(media, folder, name)
        if path:
            model = Model(path).pose(bones, "Bip01_Head")
            parts.append((model, range(len(model.faces)), look.get(what + "_color") or look.get("hair_color") or (90, 66, 45), picture(texture, HAIR)))
    turn, side = math.cos(TURN), math.sin(TURN)
    spots = [body.corners[i] for i in head]
    across, tall = [x * turn + z * side for x, _, z in spots], [y for _, y, _ in spots]
    middle, room = [(min(across) + max(across)) / 2, (min(tall) + max(tall)) / 2], (max(tall) - min(tall)) * 1.22
    if not whole:
        top = max([max(tall)] + [y for model, *_ in parts for x, y, z in model.corners if y > max(tall)])
        more = max(0, min(top, max(tall) + room * .5) - middle[1] - room * .47)  # a tall hat has to fit too
        return write_png(*FACE, draw(parts, FACE, (middle[0], middle[1] + more / 2), room + more))
    everything = [y for model, *_ in parts for _, y, _ in model.corners]
    return write_png(*WHOLE, draw(parts, WHOLE, (0, (min(everything) + max(everything)) / 2), (max(everything) - min(everything)) * 1.04))
