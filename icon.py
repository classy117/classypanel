#!/usr/bin/env python3
"""Makes the panel's icon files. To switch icons, run one of these, then install.sh:

    python3 icon.py capsule
    python3 icon.py round
    python3 icon.py last-stroke
    python3 icon.py in-between

Each icon is drawn on a 64 by 64 grid: the outline of the white c, then the cursor as x, y, width, height and how round its corners are.
In an outline, "to" is a straight line to a point, and "arc" follows a circle: centre, radius, start and end angle
(0 is right, 90 is up, and more goes on counter-clockwise). Everything stays within 25.6 of the middle, so phones that crop icons to a circle cut nothing.
"""
import math
import os
import struct
import sys
import zlib

INK, ORANGE = "#efeeea", "#ff8a2a"
ICONS = {
    # One line of 10 wide with round ends, and the cursor is a capsule of the same line, like the panel's toggles.
    "capsule": ([("arc", 28.3, 32, 17.53, 52, 270), ("arc", 28.3, 44.54, 4.99, 270, 450), ("arc", 28.3, 32, 7.55, 270, 52),
                 ("arc", 36.02, 22.12, 4.99, 232, 412)], (36.79, 39.55, 16.45, 9.98, 4.99)),
    "round": ([("arc", 27, 31, 17.5, 52, 270), ("to", 36, 48.5), ("to", 36, 39), ("arc", 27, 31, 8, 270, 52)],
              (38.6, 39, 13.5, 9.5, 1.4)),
    "last-stroke": ([("to", 42.5, 14.5), ("arc", 28, 31.5, 17, 90, 270), ("to", 32.5, 48.5), ("to", 32.5, 38.5),
                     ("arc", 28, 31.5, 7, 270, 90), ("to", 42.5, 24.5)], (35.3, 38.5, 16.2, 10, 1.4)),
    "in-between": ([("to", 41.5, 14.2), ("arc", 28.2, 31.4, 17.2, 90, 270), ("to", 32.6, 48.6), ("to", 32.6, 38.8),
                    ("arc", 28.2, 31.4, 7.4, 270, 90), ("to", 36, 24)], (35.3, 38.8, 15.8, 9.8, 1.4)),
}
# iPhone screens: width and height in points, and pixels per point.
PHONES = [(440, 956, 3), (430, 932, 3), (428, 926, 3), (420, 912, 3), (414, 896, 3), (414, 896, 2),
          (402, 874, 3), (393, 852, 3), (390, 844, 3), (375, 812, 3), (375, 667, 2)]
# The dark grey behind the logo where nothing else shapes the icon, from top to bottom, like dark icons on an iPhone. A thin
# bright edge, strongest at the top left, makes it look like glass. The numbers are how see-through the white is.
TOP, BOTTOM, ROUND = "#323231", "#121212", 14.5
EDGE, SHINE = .8, (.34, .07, .18)
HERE = os.path.dirname(os.path.abspath(__file__))


def on_circle(cx, cy, r, angle):
    return cx + r * math.cos(math.radians(angle)), cy - r * math.sin(math.radians(angle))


def svg(outline, cursor, tile=True):
    """The whole icon, or with no tile just the c and cursor, cropped close for the top of the page."""
    path = ""
    for kind, *n in outline:
        if kind == "to":
            path += f"{'L' if path else 'M'}{n[0]:g} {n[1]:g}"
        else:
            cx, cy, r, a, b = n
            (x, y), (u, v) = on_circle(cx, cy, r, a), on_circle(cx, cy, r, b)
            path += f"{'L' if path else 'M'}{x:.2f} {y:.2f}A{r:g} {r:g} 0 {int(abs(b - a) > 180)} {int(b < a)} {u:.2f} {v:.2f}"
    x, y, w, h, corner = cursor
    view, back = "0 0 64 64", (
        f'<linearGradient id="a" x2="0" y2="1"><stop stop-color="{TOP}"/><stop offset="1" stop-color="{BOTTOM}"/></linearGradient>'
        f'<linearGradient id="b" x2="1" y2="1">' + "".join(f'<stop offset="{i / 2:g}" stop-color="#fff" stop-opacity="{s:g}"/>' for i, s in enumerate(SHINE)) + "</linearGradient>"
        f'<rect width="64" height="64" rx="{ROUND}" fill="url(#a)"/>'
        f'<rect x="{EDGE / 2:g}" y="{EDGE / 2:g}" width="{64 - EDGE:g}" height="{64 - EDGE:g}" rx="{ROUND - EDGE / 2:g}" fill="none" stroke="url(#b)" stroke-width="{EDGE:g}"/>')
    if not tile:
        xs, ys = zip(*points(outline), (x, y), (x + w, y + h))
        view, back = f"{min(xs):g} {min(ys):g} {max(xs) - min(xs):g} {max(ys) - min(ys):g}", ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}">{back}'
            f'<path d="{path}Z" fill="{INK}"/><rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" rx="{corner:g}" fill="{ORANGE}"/></svg>\n')


def points(outline):
    found = []
    for kind, *n in outline:
        if kind == "to":
            found.append(tuple(n))
        else:
            cx, cy, r, a, b = n
            found += [on_circle(cx, cy, r, a + (b - a) * i / 90) for i in range(91)]
    return found


def from_outline(x, y, shape):
    """How far a point is from the edge of a shape. Less than 0 is inside."""
    near, inside = 1e9, False
    for (ax, ay), (bx, by) in zip(shape, shape[1:] + shape[:1]):
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / length)) if length else 0
        near = min(near, math.hypot(x - ax - t * dx, y - ay - t * dy))
        if (ay > y) != (by > y) and x < dx * (y - ay) / dy + ax:
            inside = not inside
    return -near if inside else near


def from_box(x, y, box):
    left, top, w, h, corner = box
    dx, dy = abs(x - left - w / 2) - w / 2 + corner, abs(y - top - h / 2) - h / 2 + corner
    return math.hypot(max(dx, 0), max(dy, 0)) + min(max(dx, dy), 0) - corner


def png(outline, cursor, size, width=0, height=0):
    """Square and black to the edges: phones round the corners themselves. Can sit in the middle of a bigger black picture."""
    width, height = width or size, height or size
    shape, pixel = points(outline), 64 / size
    colors = [tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in (INK, ORANGE)]

    def color(x, y):
        """The color at a point, and how far away the nearest edge is."""
        mixed, near = (0, 0, 0), 1e9
        for paint, distance in zip(colors, (from_outline(x, y, shape), from_box(x, y, cursor))):
            cover = max(0, min(1, .5 - distance / pixel))
            mixed = tuple(round(a + (b - a) * cover) for a, b in zip(mixed, paint))
            near = min(near, abs(distance))
        return bytes(mixed), near

    rows, tile = [[b""] * size for _ in range(size)], 12
    for top in range(0, size, tile):
        for left in range(0, size, tile):
            flat, near = color((left + tile / 2) * pixel, (top + tile / 2) * pixel)
            plain = near > tile * pixel  # no edge comes near this tile, so it's all one color
            for j in range(top, min(top + tile, size)):
                for i in range(left, min(left + tile, size)):
                    rows[j][i] = flat if plain else color((i + .5) * pixel, (j + .5) * pixel)[0]
    left, above = (width - size) // 2, (height - size) // 2
    blank, side, rest = b"\0" * (width * 3 + 1), b"\0" * (left * 3), b"\0" * ((width - size - left) * 3)
    rows = blank * above + b"".join(b"\0" + side + b"".join(row) + rest for row in rows) + blank * (height - size - above)
    return pack(rows, width, height, 2)


def glass(outline, cursor, size, rounded=True):
    """The logo on dark glass. Rounded with see-through corners for computers, which show an icon as it is. Not rounded, and without
    the bright edge, for Android, which cuts out its own shape."""
    shape, pixel, box = points(outline), 64 / size, (0, 0, 64, 64, ROUND)
    ink, orange, top, bottom = (tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in (INK, ORANGE, TOP, BOTTOM))
    edge, rows = max(EDGE, pixel), b""  # never thinner than a pixel

    def mix(a, b, part):
        return tuple(x + (y - x) * part for x, y in zip(a, b))
    for j in range(size):
        rows += b"\0"
        for i in range(size):
            x, y = (i + .5) * pixel, (j + .5) * pixel
            paint, cover = mix(top, bottom, y / 64), 1
            if rounded:
                inside = -from_box(x, y, box)
                cover = max(0, min(1, .5 + inside / pixel))
                at = (x + y) / 64
                shine = SHINE[0] + (SHINE[1] - SHINE[0]) * at if at < 1 else SHINE[1] + (SHINE[2] - SHINE[1]) * (at - 1)
                paint = mix(paint, (255, 255, 255), shine * max(0, min(1, .5 + (edge - inside) / pixel)))
            if math.hypot(x - 32, y - 32) < 26:  # the logo stays inside this circle
                for color, distance in (ink, from_outline(x, y, shape)), (orange, from_box(x, y, cursor)):
                    paint = mix(paint, color, max(0, min(1, .5 - distance / pixel)))
            rows += bytes(round(p) for p in paint) + bytes([round(cover * 255)])
    return pack(rows, size, size, 6)


def glow(outline, cursor, size=96, wide=72, soft=5.5):
    """The same c and cursor far out of focus, for behind the page. It's blurred here once, so no phone has to do it. It's small,
    because there's nothing sharp in it, and see-through, because the page is black already."""
    shape, pixel, first = points(outline), wide / size, 32 - wide / 2
    layers = []
    for distance in (lambda x, y: from_outline(x, y, shape), lambda x, y: from_box(x, y, cursor)):
        layers.append([[max(0, min(1, .5 - distance(first + (i + .5) * pixel, first + (j + .5) * pixel) / pixel)) for i in range(size)] for j in range(size)])
    reach = int(soft / pixel * 3)
    weights = [math.exp(-(k * pixel / soft) ** 2 / 2) for k in range(-reach, reach + 1)]
    weights = [w / sum(weights) for w in weights]
    for n, layer in enumerate(layers):
        for _ in range(2):  # across, then down
            layer = [[sum(w * row[i + k - reach] for k, w in enumerate(weights) if 0 <= i + k - reach < size) for i in range(size)] for row in layer]
            layer = [list(row) for row in zip(*layer)]
        layers[n] = layer
    colors, rows = [[int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in (INK, ORANGE)], b""
    for j in range(size):
        rows += b"\0"
        for i in range(size):
            parts = layers[0][j][i] * .19, layers[1][j][i] * .62
            cover = sum(parts)
            rows += bytes(round(sum(p * c[n] for p, c in zip(parts, colors)) / cover) if cover else 0 for n in range(3)) + bytes([round(min(1, cover) * 255)])
    return pack(rows, size, size, 6)


def pack(rows, width, height, kind):
    def chunk(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, kind, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ICONS:
        sys.exit("pick one: " + ", ".join(ICONS))
    outline, cursor = ICONS[sys.argv[1]]
    out = {"favicon.svg": svg(outline, cursor).encode(), "mark.svg": svg(outline, cursor, tile=False).encode(), "glow.png": glow(outline, cursor),
           "icon-180.png": png(outline, cursor, 180), "icon-full-512.png": glass(outline, cursor, 512, rounded=False)}
    for size in (32, 48, 192, 256, 512):
        out[f"icon-app-{size}.png"] = glass(outline, cursor, size)
    # The launch pictures have the c and cursor 96 points wide, in the exact middle, like the page that follows.
    xs, ys = zip(*points(outline), cursor[:2], (cursor[0] + cursor[2], cursor[1] + cursor[3]))
    dx, dy = 32 - (min(xs) + max(xs)) / 2, 32 - (min(ys) + max(ys)) / 2
    middle = [(kind, x + dx, y + dy, *rest) for kind, x, y, *rest in outline], (cursor[0] + dx, cursor[1] + dy, *cursor[2:])
    scale = {r: round(96 * r * 64 / (max(xs) - min(xs))) for r in (2, 3)}
    for w, h, r in PHONES:
        out[f"icon-start-{w * r}x{h * r}.png"] = png(*middle, scale[r], w * r, h * r)
    for name, data in out.items():
        with open(os.path.join(HERE, "app/static", name), "wb") as f:
            f.write(data)
    print("made the", sys.argv[1], "icon. run install.sh to use it.")


if __name__ == "__main__":
    main()
