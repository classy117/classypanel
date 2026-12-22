#!/usr/bin/env python3
"""Draws brand/banner.svg, the name as it looks at the end of the name animation, on the panel's black glass.
The README and other pages show it at the top.

    python3 brand/banner.py

It takes the letters and their spacing from brand/name.html (made by brand/letters.py), so the banner always
matches the animation. It needs nothing but Python.
"""
import json
import math
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
WHITE, ORANGE, DIM = "#efeeea", "#ff8a2a", "#9f9e98"
X, Y, R, THICK, LINE, WIDE = 28.3, 32, 12.54, 9.98, 49.53, 16.45  # the units of mark.svg, as in name.html
ARC = 218  # how far round the "c" goes, in degrees, when it rests

with open(os.path.join(HERE, "name.html")) as f:
    page = f.read()
LETTERS = {}
for name, ends, rounds, shape in re.findall(r"^  (\w): \{ ends: (\[.*?\]), round: (\[.*?\]), shape: (\".*?\") \},$", page, re.M):
    LETTERS[name] = {"ends": json.loads(ends), "round": json.loads(rounds.replace("True", "true").replace("False", "false")), "shape": json.loads(shape)}
assert LETTERS, "no letters found in name.html"


def layout(text):
    """The same sums as layout() in name.html, with the "c" in front."""
    end, before, places = 41.01, 1, []
    for name in text:
        letter = LETTERS[name]
        middle = end + 6.8 - 1.2 * (before + letter["round"][0]) - letter["ends"][0]
        end, before = middle + letter["ends"][1], letter["round"][1]
        places.append((name, middle))
    return places, end


def point(degrees):
    a = math.radians(degrees)
    return X + R * math.cos(a), Y + R * math.sin(a)


places, end = layout("lassypanel")
cursor = end + 4
left, right = X - R - THICK / 2, cursor + WIDE
(sx, sy), (ex, ey) = point(90), point(90 + ARC)
name = [f'<path d="M{sx:.2f} {sy:.2f}A{R} {R} 0 1 1 {ex:.2f} {ey:.2f}" fill="none" stroke="{WHITE}" stroke-width="{THICK}" stroke-linecap="round"/>']
name += [f'<path transform="translate({middle:.2f} {Y})" d="{LETTERS[n]["shape"]}" fill="{WHITE}" fill-rule="evenodd"/>' for n, middle in places]
name.append(f'<rect x="{cursor:.2f}" y="{LINE - THICK:.2f}" width="{WIDE}" height="{THICK}" rx="{THICK / 2}" fill="{ORANGE}"/>')

W, H = 1280, 360  # the card
scale = 640 / (right - left)
tx, ty = (W - (right - left) * scale) / 2 - left * scale, H / 2 - Y * scale
svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="classypanel">
<defs>
<radialGradient id="glow" cx=".78" cy=".08" r=".9"><stop offset="0" stop-color="{ORANGE}" stop-opacity=".22"/><stop offset=".55" stop-color="{ORANGE}" stop-opacity="0"/></radialGradient>
<linearGradient id="ground" x2="0" y2="1"><stop stop-color="#141414"/><stop offset="1" stop-color="#000"/></linearGradient>
<linearGradient id="edge" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".34"/><stop offset=".5" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#fff" stop-opacity=".18"/></linearGradient>
</defs>
<rect width="{W}" height="{H}" rx="36" fill="url(#ground)"/>
<rect width="{W}" height="{H}" rx="36" fill="url(#glow)"/>
<rect x="1" y="1" width="{W - 2}" height="{H - 2}" rx="35" fill="none" stroke="url(#edge)" stroke-width="2"/>
<g transform="translate({tx:.2f} {ty:.2f}) scale({scale:.4f})">
{chr(10).join(name)}
</g>
</svg>
"""
with open(os.path.join(HERE, "banner.svg"), "w") as f:
    f.write(svg)
print(f"drew banner.svg with {len(places) + 1} letters")
