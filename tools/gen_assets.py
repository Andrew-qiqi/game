# -*- coding: utf-8 -*-
"""Generate pixel-art sprite assets for the zombie game.

Pure Pillow implementation; every asset is drawn procedurally so frames,
transparency and palette stay fully consistent.
"""

import os
import math
import random

from PIL import Image, ImageDraw


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "sprites")

random.seed(20260811)


def new_img(w, h):
    return Image.new("RGBA", (w, h), (0, 0, 0, 0))


def shadow(draw, box, alpha=70):
    draw.ellipse(box, fill=(0, 0, 0, alpha))


def px(img, x, y, color):
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), color)


def wrapped_circle(img, x, y, r, color):
    """Draw a filled circle, wrapping pixel coordinates for seamless tiling."""
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy <= r * r:
                px(img, (x + dx) % img.width, (y + dy) % img.height, color)


def wrapped_disc(img, x, y, r, color):
    """Alias for wrapped_circle with random inner alpha variation support."""
    wrapped_circle(img, x, y, r, color)


def wrap_line(img, points, color, width=1):
    """Draw a polyline with per-pixel coordinate wrapping (for seamless tiles)."""
    for i in range(len(points) - 1):
        x0, y0 = points[i]
        x1, y1 = points[i + 1]
        steps = max(abs(x1 - x0), abs(y1 - y0), 1)
        for s in range(steps + 1):
            t = s / steps
            cx = int(x0 + (x1 - x0) * t)
            cy = int(y0 + (y1 - y0) * t)
            for dy in range(-(width // 2), width - width // 2):
                for dx in range(-(width // 2), width - width // 2):
                    px(img, (cx + dx) % img.width, (cy + dy) % img.height, color)


def draw_player_body_frame(frame):
    """Upright top-down survivor body without weapon. 48x48."""
    img = new_img(48, 48)
    d = ImageDraw.Draw(img)
    shadow(d, (14, 20, 34, 42), 80)

    # feet (alternate step)
    off = frame * 2
    d.rectangle((16, 38 - off, 20, 43 - off), fill=(48, 42, 52, 255))
    d.rectangle((28, 40 + off, 32, 45 + off), fill=(48, 42, 52, 255))

    # backpack
    d.rounded_rectangle((16, 17, 32, 28), radius=3, fill=(94, 74, 46, 255))
    d.rounded_rectangle((17, 18, 31, 27), radius=2, fill=(116, 92, 56, 255))
    d.rectangle((17, 21, 31, 23), fill=(94, 74, 46, 255))

    # torso / jacket
    d.rounded_rectangle((14, 13, 34, 32), radius=6, fill=(44, 72, 112, 255))
    d.rounded_rectangle((16, 15, 32, 30), radius=5, fill=(58, 94, 140, 255))
    d.rectangle((18, 20, 30, 24), fill=(44, 72, 112, 255))

    # upper arms at the sides (weapon is drawn by the engine)
    d.rectangle((13, 16, 17, 22), fill=(58, 94, 140, 255))
    d.rectangle((31, 16, 35, 22), fill=(58, 94, 140, 255))
    d.rectangle((12, 17, 15, 21), fill=(164, 120, 82, 255))
    d.rectangle((33, 17, 36, 21), fill=(164, 120, 82, 255))

    # head + hair
    d.ellipse((17, 3, 31, 17), fill=(224, 178, 138, 255))
    d.pieslice((17, 2, 31, 16), 180, 360, fill=(52, 42, 36, 255))
    d.rectangle((17, 7, 19, 12), fill=(52, 42, 36, 255))
    d.rectangle((29, 7, 31, 12), fill=(52, 42, 36, 255))
    d.rectangle((23, 13, 25, 15), fill=(52, 42, 36, 255))
    return img


def draw_player_frame(frame):
    """Top-down survivor holding a rifle pointing north. 48x48."""
    img = new_img(48, 48)
    d = ImageDraw.Draw(img)
    shadow(d, (14, 20, 34, 42), 80)

    # feet (alternate step)
    off = frame * 2
    d.rectangle((16, 38 - off, 20, 43 - off), fill=(48, 42, 52, 255))
    d.rectangle((28, 40 + off, 32, 45 + off), fill=(48, 42, 52, 255))

    # backpack
    d.rounded_rectangle((16, 17, 32, 28), radius=3, fill=(94, 74, 46, 255))
    d.rounded_rectangle((17, 18, 31, 27), radius=2, fill=(116, 92, 56, 255))
    d.rectangle((17, 21, 31, 23), fill=(94, 74, 46, 255))

    # torso / jacket
    d.rounded_rectangle((14, 13, 34, 32), radius=6, fill=(44, 72, 112, 255))
    d.rounded_rectangle((16, 15, 32, 30), radius=5, fill=(58, 94, 140, 255))
    d.rectangle((18, 20, 30, 24), fill=(44, 72, 112, 255))

    # rifle (vertical, pointing up)
    d.rectangle((22, 3, 26, 20), fill=(52, 54, 58, 255))
    d.rectangle((23, 0, 27, 4), fill=(24, 24, 27, 255))
    d.rectangle((21, 18, 27, 23), fill=(104, 78, 48, 255))

    # arms reaching forward
    d.line((17, 18, 20, 9), fill=(150, 108, 74, 255), width=3)
    d.line((31, 18, 28, 9), fill=(150, 108, 74, 255), width=3)
    d.line((17, 18, 20, 13), fill=(58, 94, 140, 255), width=3)
    d.line((31, 18, 28, 13), fill=(58, 94, 140, 255), width=3)
    d.rectangle((19, 8, 23, 12), fill=(164, 120, 82, 255))
    d.rectangle((25, 8, 29, 12), fill=(164, 120, 82, 255))

    # head + hair
    d.ellipse((17, 3, 31, 17), fill=(224, 178, 138, 255))
    d.pieslice((17, 2, 31, 16), 180, 360, fill=(52, 42, 36, 255))
    d.rectangle((17, 7, 19, 12), fill=(52, 42, 36, 255))
    d.rectangle((29, 7, 31, 12), fill=(52, 42, 36, 255))
    d.rectangle((23, 13, 25, 15), fill=(52, 42, 36, 255))
    return img


def draw_zombie_frame(palette, frame, bloated=False):
    """Top-down zombie reaching forward. 48x48."""
    img = new_img(48, 48)
    d = ImageDraw.Draw(img)
    shadow(d, (14, 20, 34, 42), 80)

    off = frame * 2
    d.rectangle((16, 38 - off, 20, 43 - off), fill=(58, 50, 44, 255))
    d.rectangle((28, 40 + off, 32, 45 + off), fill=(58, 50, 44, 255))

    # torso
    torso_box = (13, 15, 35, 33) if bloated else (15, 16, 33, 32)
    d.rounded_rectangle(torso_box, radius=5, fill=palette["shirt_dark"])
    d.rounded_rectangle(
        (torso_box[0] + 2, torso_box[1] + 2, torso_box[2] - 2, torso_box[3] - 2),
        radius=4,
        fill=palette["shirt"],
    )
    d.rectangle((torso_box[0] + 3, torso_box[1] + 8, torso_box[2] - 3, torso_box[1] + 11), fill=palette["shirt_dark"])
    # torn wound on the chest
    d.ellipse((24, 22, 29, 27), fill=palette["blood"])

    if bloated:
        d.ellipse((18, 19, 30, 31), fill=(palette["skin"][0] - 20, palette["skin"][1] - 14, palette["skin"][2] - 12, 255))
    if palette.get("glow"):
        d.ellipse((20, 21, 28, 29), fill=palette["glow"])

    # arms reaching forward (frame toggles reach / spread)
    if frame == 0:
        hand_y = 5
        spread = 4
    else:
        hand_y = 10
        spread = 7
    d.line((torso_box[0] - 1, torso_box[1] + 3, torso_box[0] - 3 - spread, hand_y + 3), fill=palette["skin"], width=3)
    d.line((torso_box[2] + 1, torso_box[1] + 3, torso_box[2] + 3 + spread, hand_y + 3), fill=palette["skin"], width=3)
    d.ellipse((torso_box[0] - 5 - spread, hand_y, torso_box[0] + 1 - spread, hand_y + 6), fill=palette["skin_dark"])
    d.ellipse((torso_box[2] - 1 + spread, hand_y, torso_box[2] + 5 + spread, hand_y + 6), fill=palette["skin_dark"])

    # head
    d.ellipse((17, 3, 31, 17), fill=palette["skin"])
    d.ellipse((19, 3, 29, 11), fill=palette["hair"])
    d.rectangle((17, 7, 19, 12), fill=palette["hair"])
    d.rectangle((29, 7, 31, 12), fill=palette["hair"])
    # sunken red eyes
    d.rectangle((20, 8, 23, 11), fill=(40, 30, 26, 255))
    d.rectangle((25, 8, 28, 11), fill=(40, 30, 26, 255))
    d.rectangle((21, 9, 22, 10), fill=palette["eye"])
    d.rectangle((26, 9, 27, 10), fill=palette["eye"])
    # mouth / blood
    d.rectangle((22, 13, 26, 15), fill=(46, 32, 30, 255))
    d.rectangle((23, 15, 25, 16), fill=palette["blood"])
    return img


def draw_ground_tile():
    """Seamless 128x128 asphalt / cracked-ground tile."""
    img = Image.new("RGBA", (128, 128), (46, 49, 55, 255))
    d = ImageDraw.Draw(img)

    # broad tonal blotches (wrap-around)
    for _ in range(26):
        x = random.randint(0, 127)
        y = random.randint(0, 127)
        r = random.randint(10, 34)
        tone = random.randint(38, 58)
        a = random.randint(10, 26)
        wrapped_disc(img, x, y, r, (tone, tone + 2, tone + 6, a))

    # speckle noise
    for _ in range(900):
        x = random.randint(0, 127)
        y = random.randint(0, 127)
        v = random.choice([38, 42, 46, 52, 58, 64])
        alpha = random.randint(40, 120)
        px(img, x, y, (v, v + 1, v + 3, alpha))

    # pebbles
    for _ in range(34):
        x = random.randint(0, 127)
        y = random.randint(0, 127)
        r = random.randint(1, 3)
        v = random.randint(58, 82)
        wrapped_disc(img, x, y, r, (v, v + 2, v + 5, 150))
        wrapped_disc(img, x + 1, y + 1, max(r - 1, 0), (v + 16, v + 18, v + 20, 110))

    # cracks
    crack_colors = [(22, 23, 27, 200), (30, 32, 36, 170), (18, 19, 22, 210)]
    for _ in range(7):
        pts = [(random.randint(0, 127), random.randint(0, 127))]
        for _ in range(random.randint(4, 9)):
            pts.append((pts[-1][0] + random.randint(-38, 38), pts[-1][1] + random.randint(-38, 38)))
        wrap_line(img, pts, random.choice(crack_colors), width=random.choice([1, 1, 2]))

    # occasional dark stain
    for _ in range(5):
        x = random.randint(0, 127)
        y = random.randint(0, 127)
        wrapped_disc(img, x, y, random.randint(5, 9), (20, 18, 20, random.randint(28, 60)))

    # faint grid of expansion joints
    d.line((0, 42, 128, 42), fill=(34, 36, 41, 60), width=1)
    d.line((0, 86, 128, 86), fill=(34, 36, 41, 60), width=1)
    d.line((42, 0, 42, 128), fill=(34, 36, 41, 60), width=1)
    d.line((86, 0, 86, 128), fill=(34, 36, 41, 60), width=1)
    return img


def draw_crate():
    img = new_img(48, 48)
    d = ImageDraw.Draw(img)
    shadow(d, (5, 6, 43, 46), 90)
    d.rounded_rectangle((4, 4, 44, 44), radius=2, fill=(116, 78, 42, 255))
    d.rounded_rectangle((6, 6, 42, 42), radius=2, fill=(152, 102, 56, 255))
    for y in (14, 24, 34):
        d.line((6, y, 42, y), fill=(116, 78, 42, 255), width=1)
    d.line((14, 6, 14, 42), fill=(166, 116, 66, 255), width=1)
    d.line((34, 6, 34, 42), fill=(128, 86, 48, 255), width=1)
    d.line((8, 8, 40, 40), fill=(126, 84, 46, 255), width=3)
    d.line((40, 8, 8, 40), fill=(126, 84, 46, 255), width=3)
    for (nx, ny) in ((14, 14), (34, 14), (14, 34), (34, 34), (24, 24), (10, 10), (38, 10), (10, 38), (38, 38)):
        d.rectangle((nx - 1, ny - 1, nx + 1, ny + 1), fill=(70, 46, 26, 255))
    d.rectangle((8, 8, 40, 10), fill=(176, 128, 74, 120))
    return img


def draw_barrel():
    img = new_img(44, 44)
    d = ImageDraw.Draw(img)
    shadow(d, (6, 7, 38, 41), 90)
    d.ellipse((7, 5, 37, 37), fill=(172, 54, 42, 255))
    d.ellipse((10, 8, 34, 34), fill=(142, 42, 34, 255))
    d.ellipse((12, 10, 32, 32), fill=(192, 70, 52, 255))
    d.ellipse((14, 12, 30, 30), fill=(164, 56, 44, 255))
    d.ellipse((19, 17, 25, 25), fill=(124, 34, 28, 255))
    d.rectangle((16, 16, 28, 28), fill=(176, 138, 46, 200))
    d.rectangle((19, 19, 25, 25), fill=(116, 96, 44, 255))
    # rust
    for _ in range(14):
        x = random.randint(9, 34)
        y = random.randint(8, 34)
        r = random.randint(1, 3)
        wrapped_disc(img, x, y, r, (118, 34, 26, random.randint(90, 170)))
    d.arc((9, 6, 35, 34), 200, 330, fill=(226, 110, 84, 170), width=2)
    return img


def draw_medkit():
    img = new_img(26, 26)
    d = ImageDraw.Draw(img)
    shadow(d, (3, 4, 23, 24), 90)
    d.rounded_rectangle((2, 3, 24, 25), radius=3, fill=(120, 124, 132, 255))
    d.rounded_rectangle((4, 5, 22, 23), radius=2, fill=(226, 230, 234, 255))
    d.rounded_rectangle((8, 6, 18, 9), radius=1, fill=(198, 40, 40, 255))
    d.rounded_rectangle((11, 6, 15, 22), radius=1, fill=(198, 40, 40, 255))
    d.rectangle((5, 6, 7, 8), fill=(255, 255, 255, 90))
    return img


def draw_weapon_crate():
    """Dark green weapon box with a yellow band and gun silhouette. 44x44."""
    img = new_img(44, 44)
    d = ImageDraw.Draw(img)
    shadow(d, (5, 6, 39, 42), 90)
    d.rounded_rectangle((4, 4, 40, 40), radius=2, fill=(66, 80, 58, 255))
    d.rounded_rectangle((6, 6, 38, 38), radius=2, fill=(96, 116, 80, 255))
    d.rectangle((6, 16, 38, 20), fill=(176, 138, 46, 255))
    d.rectangle((6, 24, 38, 27), fill=(176, 138, 46, 255))
    # gun silhouette
    d.rectangle((14, 27, 26, 35), fill=(28, 30, 32, 255))
    d.rectangle((18, 31, 34, 34), fill=(28, 30, 32, 255))
    d.rectangle((30, 32, 36, 34), fill=(18, 20, 22, 255))
    d.rectangle((16, 29, 18, 33), fill=(120, 132, 140, 255))
    d.rectangle((8, 8, 13, 13), fill=(118, 138, 100, 255))
    return img


def draw_decal(kind):
    """Blood splat (0), spatter (1) or scorch (2). 64x64."""
    img = new_img(64, 64)
    d = ImageDraw.Draw(img)
    if kind == 0:
        cx, cy = random.randint(28, 36), random.randint(28, 36)
        d.ellipse((cx - 14, cy - 12, cx + 14, cy + 12), fill=(104, 16, 14, 180))
        d.ellipse((cx - 8, cy - 7, cx + 8, cy + 7), fill=(134, 22, 18, 210))
        d.ellipse((cx - 3, cy - 3, cx + 3, cy + 3), fill=(92, 12, 10, 220))
        for _ in range(18):
            a = random.random() * math.tau
            rr = random.uniform(10, 30)
            r = random.randint(2, 5)
            d.ellipse((cx + math.cos(a) * rr - r, cy + math.sin(a) * rr - r, cx + math.cos(a) * rr + r, cy + math.sin(a) * rr + r), fill=(112, 18, 15, random.randint(120, 190)))
    elif kind == 1:
        cx, cy = random.randint(26, 38), random.randint(26, 38)
        for _ in range(26):
            a = random.random() * math.tau
            rr = random.uniform(2, 26)
            r = random.randint(1, 6)
            d.ellipse((cx + math.cos(a) * rr - r, cy + math.sin(a) * rr - r, cx + math.cos(a) * rr + r, cy + math.sin(a) * rr + r), fill=(116, 18, 15, random.randint(90, 200)))
        d.ellipse((cx - 10, cy - 8, cx + 10, cy + 8), fill=(96, 14, 12, 190))
    else:
        d.ellipse((20, 20, 44, 44), fill=(14, 14, 16, 150))
        d.ellipse((17, 17, 47, 47), fill=(40, 34, 32, 90))
        for _ in range(22):
            a = random.random() * math.tau
            rr = random.uniform(4, 24)
            r = random.randint(2, 5)
            d.ellipse((32 + math.cos(a) * rr - r, 32 + math.sin(a) * rr - r, 32 + math.cos(a) * rr + r, 32 + math.sin(a) * rr + r), fill=(20, 18, 18, random.randint(80, 170)))
        for _ in range(12):
            a = random.random() * math.tau
            rr = random.uniform(14, 28)
            r = random.randint(1, 3)
            d.ellipse((32 + math.cos(a) * rr - r, 32 + math.sin(a) * rr - r, 32 + math.cos(a) * rr + r, 32 + math.sin(a) * rr + r), fill=(150, 70, 30, random.randint(40, 90)))
    return img


def save(img, name):
    path = os.path.join(OUT, name)
    img.save(path)
    print("saved", path)


def main():
    os.makedirs(OUT, exist_ok=True)

    # player: 2 frames side by side
    sheet = new_img(96, 48)
    for f in range(2):
        sheet.paste(draw_player_frame(f), (f * 48, 0))
    save(sheet, "player.png")

    # player body (upright, weapon rendered by engine separately)
    body_sheet = new_img(96, 48)
    for f in range(2):
        body_sheet.paste(draw_player_body_frame(f), (f * 48, 0))
    save(body_sheet, "player_body.png")

    # zombies: 3 variants x 2 frames (rows)
    variants = [
        {
            "skin": (122, 158, 86, 255),
            "skin_dark": (98, 132, 66, 255),
            "shirt": (96, 104, 122, 255),
            "shirt_dark": (74, 82, 98, 255),
            "hair": (44, 38, 34, 255),
            "eye": (208, 44, 38, 255),
            "blood": (150, 30, 25, 255),
            "bloated": False,
        },
        {
            "skin": (148, 168, 92, 255),
            "skin_dark": (120, 140, 74, 255),
            "shirt": (118, 84, 122, 255),
            "shirt_dark": (94, 64, 98, 255),
            "hair": (28, 30, 36, 255),
            "eye": (232, 60, 40, 255),
            "blood": (166, 36, 28, 255),
            "bloated": True,
        },
        {
            "skin": (108, 142, 74, 255),
            "skin_dark": (86, 116, 58, 255),
            "shirt": (140, 58, 54, 255),
            "shirt_dark": (116, 44, 42, 255),
            "hair": (36, 30, 28, 255),
            "eye": (224, 70, 32, 255),
            "blood": (140, 24, 22, 255),
            "bloated": False,
        },
        {
            # spitter: bright green, teal clothes, glowing mouth
            "skin": (126, 192, 96, 255),
            "skin_dark": (100, 162, 74, 255),
            "shirt": (64, 112, 132, 255),
            "shirt_dark": (48, 88, 106, 255),
            "hair": (30, 38, 30, 255),
            "eye": (196, 244, 116, 255),
            "blood": (92, 152, 52, 255),
            "bloated": False,
            "glow": (150, 230, 90, 200),
        },
        {
            # boom: bloated red skin with glowing core
            "skin": (170, 86, 62, 255),
            "skin_dark": (140, 66, 48, 255),
            "shirt": (98, 54, 46, 255),
            "shirt_dark": (78, 40, 36, 255),
            "hair": (26, 22, 24, 255),
            "eye": (255, 170, 60, 255),
            "blood": (210, 74, 32, 255),
            "bloated": True,
            "glow": (255, 210, 90, 230),
        },
        {
            # boss: dark green colossus, red eyes
            "skin": (96, 128, 72, 255),
            "skin_dark": (74, 102, 56, 255),
            "shirt": (58, 52, 60, 255),
            "shirt_dark": (44, 40, 48, 255),
            "hair": (16, 16, 20, 255),
            "eye": (255, 40, 30, 255),
            "blood": (150, 22, 18, 255),
            "bloated": False,
        },
    ]
    sheet = new_img(96, 288)
    for row, pal in enumerate(variants):
        for f in range(2):
            sheet.paste(draw_zombie_frame(pal, f, pal["bloated"]), (f * 48, row * 48))
    save(sheet, "zombie.png")

    save(draw_ground_tile(), "ground.png")
    save(draw_crate(), "crate.png")
    save(draw_barrel(), "barrel.png")
    save(draw_medkit(), "medkit.png")
    save(draw_weapon_crate(), "weapon_crate.png")
    save(draw_decal(0), "decal_blood.png")
    save(draw_decal(1), "decal_spatter.png")
    save(draw_decal(2), "decal_scorch.png")


if __name__ == "__main__":
    main()
