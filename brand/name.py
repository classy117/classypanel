#!/usr/bin/env python3
"""Saves the name animation (brand/name.html) as videos, 1920 x 1080 with 60 pictures a second.

    python3 brand/name.py <folder>

It makes classypanel-name.mp4, which ends on the whole name, and classypanel-name-loop.mp4, which can play again and again.
It needs two things the panel doesn't: pip install playwright imageio-ffmpeg, and then playwright install chromium.
"""
import base64
import os
import subprocess
import sys

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

PAGE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "name.html")
RATE = 60


def save(browser, endless, path):
    page = browser.new_page()
    page.add_init_script("window.saving = true")
    page.goto("file://" + PAGE)
    frames = round(page.evaluate("(endless) => (window.film = make(endless)).length", endless) * RATE)
    video = subprocess.Popen([
        imageio_ffmpeg.get_ffmpeg_exe(), "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", str(RATE), "-c:v", "png", "-i", "-",
        "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-crf", "12", "-preset", "slow",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart", path], stdin=subprocess.PIPE)
    for k in range(frames):
        picture = page.evaluate("(time) => { const c = document.getElementById('film').getContext('2d'); draw(c, film, time); return c.canvas.toDataURL(); }", k / RATE)
        video.stdin.write(base64.b64decode(picture.partition(",")[2]))
    video.stdin.close()
    if video.wait():
        sys.exit("the video could not be made")
    print(f"made {path}, {frames / RATE:.1f} seconds")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    with sync_playwright() as play:
        chrome = play.chromium.launch()
        for loops, name in ((False, "classypanel-name.mp4"), (True, "classypanel-name-loop.mp4")):
            save(chrome, loops, os.path.join(sys.argv[1], name))
