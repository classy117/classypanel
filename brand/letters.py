#!/usr/bin/env python3
"""Draws the letters of the name to go with the logo, and puts them in brand/name.html.

    python3 brand/letters.py

They share the ring, the thickness and the round ends of the logo's "c". Like in any good typeface, lying strokes are a bit thinner than
standing ones, because they look heavier, and inside corners are a bit round, so nothing sticks out where two strokes meet.
It needs one thing the panel doesn't: pip install shapely
"""
import json
import math
import os
import re

from shapely.geometry import LineString, Point, box
from shapely.ops import unary_union as join

R, THICK = 12.54, 9.98  # the ring and the line of the logo. 0, 0 is the middle of the ring
H = R + THICK / 2  # so this is the line the letters stand on, and their top is at -H
FAR = 60
PAGE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "name.html")


def pen(points, thick=lambda way: THICK):
    """What a round pen leaves behind. thick() says how thick it is, from 0 at the start to 1 at the end."""
    dots = [Point(p).buffer(thick(k / (len(points) - 1)) / 2, 32) for k, p in enumerate(points)]
    return join([a.union(b).convex_hull for a, b in zip(dots, dots[1:])])


def arc(wide, high, start, end, steps=120):
    return [(wide * math.cos(a), high * math.sin(a)) for a in (math.radians(start + (end - start) * k / steps) for k in range(steps + 1))]


def curve(start, *parts, steps=40):
    points = [start]
    for a, b, end in parts:
        p = points[-1]
        points += [tuple((1 - t) ** 3 * p[i] + 3 * t * (1 - t) ** 2 * a[i] + 3 * t * t * (1 - t) * b[i] + t ** 3 * end[i] for i in (0, 1))
                   for t in (k / steps for k in range(1, steps + 1))]
    return points


def inside(shape, by):
    """Rounds the inside corners."""
    return shape.buffer(by, 32).buffer(-by, 32)


def outside(shape, by):
    return shape.buffer(-by, 32).buffer(by, 32)


RING = Point(0, 0).buffer(H, 128).difference(Point(0, 0).buffer(R - THICK / 2, 128))


def letter_a():
    corner = THICK / 2
    foot = join([box(0, 0, H, H - corner), box(0, 0, H - corner, H), Point(H - corner, H - corner).buffer(corner, 64)])
    return join([RING, foot.difference(Point(0, 0).buffer(R, 128))])


def letter_e():
    """A perfect circle outside, with three lines and two gaps that are all even. It is cut off at the bottom with a round end, like the "c".
    Three lines as thick as the logo's would almost close the gaps, so they are thinner."""
    line, end = 8, 90
    middle = H - line / 2
    circle = Point(0, 0).buffer(H, 128)
    ring = pen(arc(middle, middle, 0, end - 360, 240), lambda way: line)
    bar = box(-middle, -line / 2, H, line / 2).intersection(circle)
    right = circle.difference(Point(0, 0).buffer(H - line, 128)).intersection(box(0, -line, H, line / 2))
    tip = Point(arc(middle, middle, end, end, 1)[0]).buffer(line / 2, 128)
    below = box(H - line - .5, line / 2, FAR, line / 2 + 3).difference(tip)  # the round end of the ring must not hang out under the bar
    return inside(outside(join([ring, bar, right]).difference(below), 2.4), 1)


def letter_s():
    """The upper half is smaller, or it would look like it falls over, and the middle is as thick as the "c". Its ends are round."""
    lying, small, big, waist = 8.4, 9, 9.9, -.7
    top, low = -H + lying / 2, H - lying / 2
    ends = 8.2, -9
    points = curve((ends[0], top), ((ends[0] - 3, top), (4.5, top), (.4, top)),
                   ((-5.4, top), (-small, top + 2.3), (-small, -7.5)), ((-small, -3.3), (-5, waist - 2), (0, waist)),
                   ((5.6, waist + 2.2), (big, 2.4), (big, 6.9)), ((big, low - 2.4), (6, low), (-.4, low)), ((-5, low), (ends[1] + 3, low), (ends[1], low)))
    shape = pen(points, lambda way: lying + (THICK - lying) * max(0, math.cos(min(1, abs(way - .5) / .22) * math.pi / 2)) ** 1.3)
    return inside(shape, 1.9)


LETTERS = {  # the shape, and if its left and right side are round, because round sides stand closer together
    "a": (letter_a(), 1, 0),
    "e": (letter_e(), 1, 1),
    "l": (pen([(0, -28), (0, R)]), 0, 0),
    "n": (pen([(-11.6, R), *arc(11.6, R, 180, 360), (11.6, R)]), 0, 0),
    "p": (inside(join([RING, pen([(-R, 0), (-R, 24.95)])]), 1.4), 0, 1),
    "s": (letter_s(), 1, 1),
    "y": (inside(join([pen([(-11.8, -R), (2.8, 8)]), pen([(11.8, -R), (-4.6, 24.95)])]), 1.6), 1, 1),
}


def path(shape):
    lines = [LineString(ring.coords).simplify(.01).coords[:-1] for ring in (shape.exterior, *shape.interiors)]
    return "".join("M" + "L".join(f"{x:.2f} {y:.2f}" for x, y in line) + "Z" for line in lines)


if __name__ == "__main__":
    rows = []
    for name, (shape, left, right) in LETTERS.items():
        assert shape.geom_type == "Polygon", name
        ends = [round(shape.bounds[k], 2) for k in (0, 2)]
        rows.append(f"  {name}: {{ ends: {ends}, round: [{left}, {right}], shape: {json.dumps(path(shape))} }},\n")
    with open(PAGE) as f:
        page = f.read()
    page, found = re.subn(r"(const LETTERS = \{\n).*?(\};\n)", lambda m: m[1] + "".join(rows) + m[2], page, flags=re.S)
    assert found == 1
    with open(PAGE, "w") as f:
        f.write(page)
    print("drew", ", ".join(LETTERS))
