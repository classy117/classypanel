"""Draws a Zomboid player's face the way the game does: with the game's own models and pictures.

The models come with the server. The pictures only come with the full game, so none are in classypanel: the owner adds them from
their own copy, on the players page. zomboid.py uses this, and keeps what's drawn.

Python standard library only, like the panel.
"""
import math
import os
import re
import struct
import zlib

SIZE, FINE = 160, 2  # pixels across, and how many dots go into one of them each way
TURN = 3.45  # a little to the side
LIGHT = [part / math.hypot(-.35, .6, .75) for part in (-.35, .6, .75)]
HAIR = "F_Hair_White"
NEEDED = {f"{kind}Body0{n}" for kind in ("Male", "Female") for n in range(1, 6)} | {HAIR} \
    | {f"{kind}_ZedBody0{n}_level2" for kind in "MF" for n in range(1, 5)}
WANTED = NEEDED | {f"MaleBody0{n}a" for n in range(1, 6)} | {"F_Hair_Braids", "F_HairCurly_Long", "F_HairCurly_Short"}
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
        if depth != 8 or woven or not 0 < width <= 1024 or not 0 < height <= 1024:
            raise ValueError("another kind of png")
        line = width * step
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
        if color == 6:
            out += row
        else:
            for x in range(0, line, step):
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


def write_png(size, pixels):
    def part(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    rows = b"".join(b"\0" + pixels[y * size * 4:(y + 1) * size * 4] for y in range(size))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)) + part(b"IDAT", zlib.compress(rows, 9)) + part(b"IEND", b"")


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
        take = self.numbers(text, text.index("{", text.index("MeshNormals", mesh.end())))
        self.looks, self.look_of = self.triples(take), self.lists(take)
        take = self.numbers(text, text.index("{", text.index("MeshTextureCoords", mesh.end())))
        self.spots = [(take(), take()) for _ in range(int(take()))]
        self.bones = {}
        for name, inside in re.findall(r'SkinWeights\s*\{\s*"(\w+)";(.*?)\}', text, re.S):
            values = [float(n) for n in NUMBER.findall(inside)]
            count = int(values[0])
            self.bones.setdefault(name, set()).update(int(values[1 + i]) for i in range(count) if values[1 + count + i] > .3)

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


def styles(media, file, tag):
    """The hairstyles, or the beards, as {name: (model, picture)}. For hair, tag is male or female."""
    with open(os.path.join(media, "hairStyles", file), encoding="utf-8-sig") as f:
        text = f.read(2_000_000)
    found = {}
    for part in re.findall(rf"<{tag}>(.*?)</{tag}>", text, re.S):
        name, model, picture = ((re.search(rf"<{what}>\s*(.*?)\s*</{what}>", part, re.S) or ["", ""])[1] for what in ("name", "model", "texture"))
        found[name.lower()] = (re.split(r"[/\\]", model)[-1].lower(), picture)
    return found


def model_file(media, folder, name):
    """The file for a model's name. The game's oldest names start with m or f, and those files with Bob and Kate."""
    folder = os.path.join(media, "models_X", "Skinned", folder)
    have = {one.lower(): one for one in os.listdir(folder)}
    for name in (name, re.sub("^m_", "bob_", name), re.sub("^f_", "kate_", name)):
        if name + ".x" in have:
            return os.path.join(folder, have[name + ".x"])
    return None


# ---------- drawing ----------

def draw(parts, middle, across):
    """parts: [model, faces, color, picture]. What's nearest wins, and every dot gets its light."""
    wide, turn, side = SIZE * FINE, math.cos(TURN), math.sin(TURN)
    depth, dots = [-1e9] * (wide * wide), [None] * (wide * wide)
    zoom, half = wide / across, wide / 2
    lx, ly, lz = LIGHT
    for model, faces, (red, green, blue), picture in parts:
        points = [((x * turn + z * side) * zoom + half, half - (y - middle) * zoom, z * turn - x * side) for x, y, z in model.corners]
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
                left, right, top, low = max(0, math.ceil(min(ax, bx, cx))), min(wide - 1, math.floor(max(ax, bx, cx))), max(0, math.ceil(min(ay, by, cy))), min(wide - 1, math.floor(max(ay, by, cy)))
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
    for y in range(0, wide, FINE):
        for x in range(0, wide, FINE):
            inside = [dot for j in range(FINE) for dot in dots[(y + j) * wide + x:(y + j) * wide + x + FINE] if dot]
            count = len(inside) or 1
            out += bytes([min(255, int(sum(dot[i] for dot in inside) / count)) for i in range(3)] + [255 * len(inside) // all_of_it])
    return bytes(out)


def face(media, pictures, look, player, turned=False):
    """The face as a png, or what's left of it once they turned into a zombie. pictures is the folder with the game's pictures, look is from zomboid.py's look_of()."""
    kind = "Female" if look.get("woman") else "Male"

    def picture(*names):
        for name in names:
            path = os.path.join(pictures, name + ".png")
            if name in WANTED and os.path.exists(path):
                with open(path, "rb") as f:
                    return read_png(f.read(2_000_000))
        return None
    body = Model(os.path.join(media, "models_X", "Skinned", kind + "Body.x"))
    head = body.bones["Bip01_Head"]
    skin = head | body.bones.get("Bip01_Neck", set())
    tall = [body.corners[i][1] for i in head]
    bare = [n for n, face in enumerate(body.faces) if skin.issuperset(face)]
    rest = sorted(set(range(len(body.faces))) - set(bare))
    skin_picture = picture(f"{kind[0]}_ZedBody0{look.get('tone', 0) % 4 + 1}_level2") if turned else picture(look.get("skin", ""), f"{kind}Body0{look.get('tone', 0) % 5 + 1}", kind + "Body01")
    if not skin_picture:
        raise ValueError("no pictures yet")
    parts = [(body, bare, (255, 255, 255), skin_picture),
             (body, rest, SHIRTS[int(player[:4], 16) % len(SHIRTS)], None)]
    for what, file, tag, folder in (("hair", "hairStyles.xml", kind.lower(), "Hair"), ("beard", "beardStyles.xml", "style", "Beards")):
        name, texture = styles(media, file, tag).get(look.get(what, "").lower(), ("", ""))
        path = name and model_file(media, folder, name)
        if path:
            model = Model(path)
            parts.append((model, range(len(model.faces)), look.get(what + "_color") or look.get("hair_color") or (90, 66, 45), picture(texture, HAIR)))
    return write_png(SIZE, draw(parts, (min(tall) + max(tall)) / 2, (max(tall) - min(tall)) * 1.22))
