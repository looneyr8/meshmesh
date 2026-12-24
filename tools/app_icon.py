#!/usr/bin/env python3
"""The icon of the Manymesh apps, nodes joined into an M: windows/build and ios/App/Assets.xcassets (needs Pillow).

    python3 tools/app_icon.py

Android draws the same shape itself (res/drawable/ic_launcher_foreground.xml), and so does the apps' start screen (host.js)."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BG, LINE, FAINT, MIDDLE = '#080C11', '#1FC2AE', '#114F4B', '#F2B84B'
CORNERS, CENTRE = [(128, 150), (384, 150), (128, 372), (384, 372)], (256, 278)


def draw(rounded):
    k = 4  # drawn four times larger, for smooth edges
    image = Image.new('RGBA', (512 * k, 512 * k), (0, 0, 0, 0) if rounded else BG)
    d = ImageDraw.Draw(image)
    if rounded:
        d.rounded_rectangle([18 * k, 18 * k, 494 * k, 494 * k], 108 * k, fill=BG)

    def dot(x, y, r, color):
        d.ellipse([(x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k], fill=color)

    def line(points, width, color):
        d.line([(x * k, y * k) for x, y in points], fill=color, width=width * k)
        for x, y in points:
            dot(x, y, width / 2, color)
    a, b, c, e = CORNERS
    for points in ([a, b], [c, e], [c, CENTRE], [e, CENTRE]):
        line(points, 10, FAINT)
    line([c, a, CENTRE, b, e], 30, LINE)
    for x, y in CORNERS:
        dot(x, y, 39, LINE)
        dot(x, y, 23, BG)
    dot(*CENTRE, 37, MIDDLE)
    return image


def main():
    icon, build = draw(True), ROOT / 'windows/build'

    def put(name, width, height, size):
        out = Image.new('RGBA', (width, height), (0, 0, 0, 0))
        small = icon.resize((size, size), Image.LANCZOS)
        out.paste(small, ((width - size) // 2, (height - size) // 2), small)
        out.save(build / name)
    put('icon.png', 512, 512, 512)
    for name, width, height, size in [('StoreLogo', 50, 50, 50), ('Square150x150Logo', 150, 150, 100), ('Square44x44Logo', 44, 44, 44),
                                      ('Wide310x150Logo', 310, 150, 100), ('Square44x44Logo.targetsize-48_altform-unplated', 48, 48, 48),
                                      ('Square44x44Logo.targetsize-256_altform-unplated', 256, 256, 256)]:
        put(f'appx/{name}.png', width, height, size)
    # iOS rounds the corners itself and refuses transparency.
    draw(False).resize((1024, 1024), Image.LANCZOS).convert('RGB').save(ROOT / 'ios/App/Assets.xcassets/AppIcon.appiconset/icon.png')


if __name__ == '__main__':
    main()
