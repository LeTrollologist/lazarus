"""Generates the web and documentation brand assets from the alliance art.

Source files (committed under assets/brand/):
  emblem-source.png  - the Cerberus Network mark
  flag-source.png    - the Cerberus Network flag

Outputs:
  public/brand/emblem-512.png, emblem-128.png, favicon.png
  public/brand/flag.jpg
  docs/banner.png

Run with:  python scripts/make_brand_assets.py
"""

from __future__ import annotations

import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets", "brand")
PUBLIC = os.path.join(ROOT, "public", "brand")
DOCS = os.path.join(ROOT, "docs")

BLACK = (5, 7, 10)
BLACK_2 = (11, 14, 19)
WHITE = (242, 244, 247)
ORANGE = (255, 107, 26)
GRAY = (130, 136, 145)
GUNMETAL = (42, 47, 54)

FONT_DISPLAY = r"C:\Windows\Fonts\bahnschrift.ttf"
FONT_SEMIBOLD = r"C:\Windows\Fonts\seguisb.ttf"


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", size)


def tracked(draw: ImageDraw.ImageDraw, xy, text, fnt, fill, tracking=0.0, anchor="ls"):
    """Draws text with extra letter spacing, returning the total width."""
    widths = [draw.textlength(char, font=fnt) for char in text]
    total = sum(widths) + tracking * max(0, len(text) - 1)
    x, y = xy
    if anchor == "ms":
        x -= total / 2
    elif anchor == "rs":
        x -= total
    for char, width in zip(text, widths):
        draw.text((x, y), char, font=fnt, fill=fill, anchor="ls")
        x += width + tracking
    return total


def grid(draw: ImageDraw.ImageDraw, size, step=40, color=(255, 255, 255, 6)):
    width, height = size
    for x in range(0, width, step):
        draw.line([(x, 0), (x, height)], fill=color, width=1)
    for y in range(0, height, step):
        draw.line([(0, y), (width, y)], fill=color, width=1)


def starfield(image: Image.Image, count=220, seed=7):
    rng = random.Random(seed)
    draw = ImageDraw.Draw(image)
    for _ in range(count):
        x = rng.randrange(image.width)
        y = rng.randrange(image.height)
        alpha = rng.randrange(10, 70)
        draw.point((x, y), fill=(242, 244, 247, alpha))


def radial_glow(size, center, radius, color, peak_alpha=60) -> Image.Image:
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    steps = 24
    for step in range(steps, 0, -1):
        t = step / steps
        r = radius * (0.35 + 0.65 * t)
        alpha = int(peak_alpha * (1 - t) ** 1.6)
        draw.ellipse(
            [center[0] - r, center[1] - r, center[0] + r, center[1] + r],
            fill=(*color, alpha),
        )
    return layer.filter(ImageFilter.GaussianBlur(radius * 0.08))


def save_web_assets():
    os.makedirs(PUBLIC, exist_ok=True)
    os.makedirs(DOCS, exist_ok=True)

    emblem = Image.open(os.path.join(ASSETS, "emblem-source.png")).convert("RGBA")
    for target in (512, 128, 64):
        resized = emblem.resize((target, target), Image.LANCZOS)
        name = "favicon.png" if target == 64 else f"emblem-{target}.png"
        resized.save(os.path.join(PUBLIC, name), optimize=True)

    flag = Image.open(os.path.join(ASSETS, "flag-source.png")).convert("RGB")
    flag.resize((1500, 900), Image.LANCZOS).save(
        os.path.join(PUBLIC, "flag.jpg"), quality=84, optimize=True, progressive=True
    )


def make_banner():
    width, height = 1600, 420
    banner = Image.new("RGBA", (width, height), (*BLACK, 255))

    # Vertical wash + faint orange glow behind the mark.
    wash = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    wash_draw = ImageDraw.Draw(wash)
    for y in range(height):
        t = y / height
        wash_draw.line(
            [(0, y), (width, y)],
            fill=(int(5 + 8 * t), int(7 + 8 * t), int(10 + 10 * t), 255),
        )
    banner = Image.alpha_composite(banner, wash)
    banner = Image.alpha_composite(
        banner, radial_glow((width, height), (270, 210), 340, ORANGE, peak_alpha=70)
    )

    grid_draw = ImageDraw.Draw(banner)
    grid(grid_draw, (width, height), step=40, color=(255, 255, 255, 5))
    starfield(banner)

    draw = ImageDraw.Draw(banner)

    # Corner brackets.
    bracket = 34
    for (x, y, dx, dy) in [(26, 26, 1, 1), (width - 26, 26, -1, 1),
                           (26, height - 26, 1, -1), (width - 26, height - 26, -1, -1)]:
        draw.line([(x, y), (x + dx * bracket, y)], fill=(*ORANGE, 200), width=2)
        draw.line([(x, y), (x, y + dy * bracket)], fill=(*ORANGE, 200), width=2)

    # Emblem plate.
    emblem = Image.open(os.path.join(PUBLIC, "emblem-512.png")).convert("RGBA")
    emblem = emblem.resize((230, 230), Image.LANCZOS)
    banner.alpha_composite(emblem, (150, 95))

    # Divider.
    draw = ImageDraw.Draw(banner)
    draw.line([(430, 96), (430, 324)], fill=(*GUNMETAL, 255), width=2)

    eyebrow = font(FONT_SEMIBOLD, 17)
    tracked(draw, (470, 140), "CERBERUS NETWORK", eyebrow, (*GRAY, 255), tracking=5.5)

    wordmark = font(FONT_DISPLAY, 92)
    tracked(draw, (466, 236), "LAZARUS", wordmark, (*WHITE, 255), tracking=10)

    draw.line([(470, 268), (604, 268)], fill=(*ORANGE, 255), width=3)

    subtitle = font(FONT_SEMIBOLD, 19)
    tracked(draw, (470, 310), "RECRUITMENT RELAY  //  POLITICS & WAR",
            subtitle, (*ORANGE, 255), tracking=3.2)

    meta = font(FONT_SEMIBOLD, 13)
    tracked(draw, (width - 60, 300), "THE MISSION FIRST", meta, (*WHITE, 210),
            tracking=4, anchor="rs")
    tracked(draw, (width - 60, 326), "SR-2 NORMANDY  //  OMEGA-4 RELAY", meta,
            (*GRAY, 220), tracking=3, anchor="rs")

    banner.convert("RGB").save(os.path.join(DOCS, "banner.png"), optimize=True)
    print("wrote docs/banner.png")


def main():
    save_web_assets()
    make_banner()
    for name in ("emblem-512.png", "emblem-128.png", "favicon.png", "flag.jpg"):
        path = os.path.join(PUBLIC, name)
        print(f"wrote public/brand/{name} ({os.path.getsize(path) // 1024} KiB)")


if __name__ == "__main__":
    main()
