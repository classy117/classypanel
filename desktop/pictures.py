"""Draws the two pictures in the installer, from the panel's own icon. Run by .github/workflows/windows-app.yml.

    python3 desktop/pictures.py      (needs Pillow, and writes to desktop/icons)

NSIS wants old BMP files at exactly these sizes, and stretches them on sharper screens.
"""
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(HERE, "../app/static")
icon = Image.open(os.path.join(STATIC, "icon-app-512.png")).convert("RGBA")
glow = Image.open(os.path.join(STATIC, "glow.png")).convert("RGBA")


def picture(name, size, icon_size, at, light):
    page = Image.new("RGBA", size, (0, 0, 0, 255))
    big = glow.resize((light, light))
    page.alpha_composite(big.crop(((light - size[0]) // 2, (light - size[1]) // 2, (light + size[0]) // 2, (light + size[1]) // 2)).resize(size))
    page.alpha_composite(icon.resize((icon_size, icon_size), Image.LANCZOS), at)
    page.convert("RGB").save(os.path.join(HERE, "icons", name), "BMP")


os.makedirs(os.path.join(HERE, "icons"), exist_ok=True)
picture("side.bmp", (164, 314), 84, (40, 115), 420)
picture("header.bmp", (150, 57), 41, (101, 8), 200)
