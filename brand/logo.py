#!/usr/bin/env python3
"""Makes the logo animation as files for videos and websites, from the same steps the panel uses (logo-... in app/static/style.css).

    python3 brand/logo.py

logo-animation.svg   plays in any browser, at any size, again and again with a pause. Most video programs need it recorded or converted.
logo-storyboard.png  eight moments of it, starting and ending with the logo at rest, from left to right and top to bottom.
"""
import math
import os
import re
import struct
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
WHITE, ORANGE = (239, 238, 234), (255, 138, 42)
X, Y, R, HALF = 28.3, 32, 12.54, 4.99  # the middle of the "c", which is also what it turns around, how big it is, and half its thickness
EDGE, SIZE = -4, 72  # the picture goes from -4 to 68, so the stem of the "p" has room around it
SECONDS, PAUSE = 3, 1
SHOWN = 3, .05, .2, .5, .7, 1.1, 2.45, 3  # it ends the way it starts

with open(os.path.join(HERE, "../app/static/style.css")) as f:
    STYLES = f.read()
with open(os.path.join(HERE, "../app/static/index.html")) as f:
    ARC, STEM = re.search(r'(<path class="arc".*?/>).*?<svg class="stem"[^>]*>(<path.*?/>)', f.read()).groups()


def steps(name):
    """One of the @keyframes: a list of (moment, its styles)."""
    body = re.search(r"@keyframes " + name + r"\{((?:[^{}]+\{[^{}]*\})+)\}", STYLES)[1]
    return sorted((float(at) / 100, dict(part.split(":", 1) for part in inside.split(";")))
                  for all_at, inside in re.findall(r"([^{}]+)\{([^{}]*)\}", body) for at in re.findall(r"([\d.]+)%", all_at))


def ease(curve, x):
    """What a browser's cubic-bezier() gives."""
    a, b, c, d = map(float, re.findall(r"[\d.]+", curve.partition("(")[2]))

    def at(p, q, t):
        return 3 * p * t * (1 - t) ** 2 + 3 * q * t * t * (1 - t) + t ** 3
    low, high = 0.0, 1.0
    for _ in range(40):
        middle = (low + high) / 2
        low, high = (middle, high) if at(a, c, middle) < x else (low, middle)
    return at(b, d, low)


def value(name, what, moment, jumps=False):
    found = steps(name)
    for (a, one), (b, two) in zip(found, found[1:]):
        if a <= moment <= b and (b > a) and not (moment == b and b < 1):
            start, end = (float(re.match(r"-?[\d.]+", s[what])[0]) for s in (one, two))
            if jumps or start == end:
                return end if jumps and moment == 1 else start
            return start + (end - start) * ease(one["animation-timing-function"], (moment - a) / (b - a))
    raise ValueError(name)


def picture(seconds, size):
    """One moment of it, as rows of colors. The distance to each shape makes the edges smooth."""
    moment = seconds / SECONDS
    turn, length = math.radians(value("logo-spin", "rotate", moment)), value("logo-close", "stroke-dasharray", moment)
    stem, long = (value(*which, moment, True) for which in (("logo-blink", "opacity"), ("logo-stem", "stroke-dasharray")))
    unit, rows = SIZE / size, []
    ends = [(X + R * math.cos(math.radians(a)), Y + R * math.sin(math.radians(a))) for a in (90, 90 + length)]
    for j in range(size):
        row = []
        for i in range(size):
            a, b = (i + .5) * unit + EDGE - X, (j + .5) * unit + EDGE - Y
            x, y = X + a * math.cos(turn) + b * math.sin(turn), Y - a * math.sin(turn) + b * math.cos(turn)
            on = (math.degrees(math.atan2(y - Y, x - X)) - 90) % 360 <= length
            white = (abs(math.hypot(x - X, y - Y) - R) if on else min(math.hypot(x - p, y - q) for p, q in ends)) - HALF
            p, q = abs(x - 41.78 - long / 2) - long / 2, abs(y - 44.54)
            orange = math.hypot(max(p, 0), q) - HALF
            w, o = (max(0, min(1, .5 - far / unit)) for far in (white, orange))
            row.append(tuple(round(c * w * (1 - o * stem) + d * o * stem) for c, d in zip(WHITE, ORANGE)))
        rows.append(row)
    return rows


def storyboard(size=240, across=4):
    frames = [picture(s, size) for s in SHOWN]
    rows = [b"\0" + b"".join(bytes(pixel) for frame in frames[k:k + across] for pixel in frame[j]) for k in range(0, len(frames), across) for j in range(size)]

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size * across, len(rows), 8, 2, 0, 0, 0)) + \
        chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b"")


def animation():
    """The same steps, with a pause at the end of each round."""
    part, frames = SECONDS / (SECONDS + PAUSE), []
    for name in ("logo-spin", "logo-close", "logo-blink", "logo-stem"):
        rounds = [(at * part, inside) for at, inside in steps(name)]
        rounds.append((1, {k: v for k, v in rounds[-1][1].items() if k != "animation-timing-function"}))
        frames.append(f"@keyframes {name}{{" + "".join(f"{at * 100:.4g}%{{" + ";".join(f"{k}:{v}" for k, v in inside.items()) + "}" for at, inside in rounds) + "}")
    long = SECONDS + PAUSE
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="{EDGE} {EDGE} {SIZE} {SIZE}" width="1080" height="1080">
<!-- made by brand/logo.py. for a see-through background, take out the line with id="back" -->
<style>
.arc{{fill:none;stroke:#efeeea;stroke-width:9.98;stroke-linecap:round;stroke-dasharray:218 266;animation:logo-close {long}s infinite}}
.stem{{fill:none;stroke:#ff8a2a;stroke-width:9.98;stroke-linecap:round;animation:logo-blink {long}s step-end infinite,logo-stem {long}s step-end infinite}}
#logo{{transform-origin:{X}px {Y}px;animation:logo-spin {long}s infinite}}
{chr(10).join(frames)}
</style>
<rect id="back" x="{EDGE}" y="{EDGE}" width="{SIZE}" height="{SIZE}"/>
<g id="logo">{ARC}<g class="stem">{STEM}</g></g>
</svg>
"""


if __name__ == "__main__":
    with open(os.path.join(HERE, "logo-animation.svg"), "w") as f:
        f.write(animation())
    with open(os.path.join(HERE, "logo-storyboard.png"), "wb") as f:
        f.write(storyboard())
    print("made logo-animation.svg and logo-storyboard.png")
