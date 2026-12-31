# Apple TV icon layers and Top Shelf images from the game's own art (stage background) and title type (Inter Black Italic).
# Writes tvos/Resources/Assets.xcassets (committed; run again only if the look changes). Needs Pillow with WebP.
#   python3 tools/make-tvos-icons.py . tvos/Resources
import json, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
repo = sys.argv[1]; out = sys.argv[2]
bg = Image.open(f"{repo}/art/bg/main.webp").convert("RGB")
font = f"{repo}/tvos/Resources/Fonts/inter-900-italic.ttf"
small = f"{repo}/tvos/Resources/Fonts/inter-800.ttf"
ACCENT = (255, 79, 185); IVORY = (255, 246, 224); GOLD = (255, 216, 148)

def cover(img, w, h, y=0.45):
    s = max(w / img.width, h / img.height); im = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    x0 = (im.width - w) // 2; y0 = int((im.height - h) * y)
    return im.crop((x0, y0, x0 + w, y0 + h))

def back(w, h):
    im = cover(bg, w, h)
    dim = Image.new("RGB", (w, h), (11, 11, 18))
    return Image.blend(im, dim, 0.45)

def title(w, h, scale=1.0, tagline=False):
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    size = int(h * 0.30 * scale)
    f = ImageFont.truetype(font, size)
    lines = ["BEAT THE", "LINE"]
    boxes = [d.textbbox((0, 0), t, font=f) for t in lines]
    lh = [b[3] - b[1] for b in boxes]; gap = int(size * 0.08)
    total = sum(lh) + gap + (int(size * 0.5) if tagline else 0)
    y = (h - total) // 2
    # a soft shadow so the type reads over the stage
    sh = Image.new("RGBA", (w, h), (0, 0, 0, 0)); sd = ImageDraw.Draw(sh)
    yy = y
    for t, b, hh in zip(lines, boxes, lh):
        x = (w - (b[2] - b[0])) // 2 - b[0]
        sd.text((x, yy - b[1] + int(size * 0.05)), t, font=f, fill=(0, 0, 0, 170)); yy += hh + gap
    layer = Image.alpha_composite(layer, sh.filter(ImageFilter.GaussianBlur(size * 0.06)))
    d = ImageDraw.Draw(layer); yy = y
    for i, (t, b, hh) in enumerate(zip(lines, boxes, lh)):
        x = (w - (b[2] - b[0])) // 2 - b[0]
        d.text((x, yy - b[1]), t, font=f, fill=IVORY if i == 0 else ACCENT); yy += hh + gap
    if tagline:
        f2 = ImageFont.truetype(small, int(size * 0.28)); t = "You know the song. Prove it."
        b = d.textbbox((0, 0), t, font=f2); d.text(((w - (b[2] - b[0])) // 2 - b[0], yy + int(size * 0.12)), t, font=f2, fill=(248, 247, 255, 230))
    return layer

def save(im, path):
    os.makedirs(os.path.dirname(path), exist_ok=True); im.save(path)

def imageset(folder, files, idiom="tv"):
    imgs = [{"idiom": idiom, "filename": fn, "scale": sc} for fn, sc in files]
    save_json(f"{folder}/Contents.json", {"images": imgs, "info": {"version": 1, "author": "xcode"}})

def save_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True); json.dump(obj, open(path, "w"), indent=2)

A = f"{out}/Assets.xcassets"; B = f"{A}/App Icon & Top Shelf Image.brandassets"
save_json(f"{A}/Contents.json", {"info": {"version": 1, "author": "xcode"}})
# the home-screen icon (layers move with the remote's touch: parallax) and the App Store icon
for stack, (w, h), scales in [("App Icon", (400, 240), [1, 2]), ("App Icon - App Store", (1280, 768), [1])]:
    S = f"{B}/{stack}.imagestack"
    save_json(f"{S}/Contents.json", {"layers": [{"filename": "Front.imagestacklayer"}, {"filename": "Back.imagestacklayer"}], "info": {"version": 1, "author": "xcode"}})
    for layer in ["Front", "Back"]:
        L = f"{S}/{layer}.imagestacklayer"
        save_json(f"{L}/Contents.json", {"info": {"version": 1, "author": "xcode"}})
        files = []
        for sc in scales:
            W, H = w * sc, h * sc
            im = back(W, H) if layer == "Back" else title(W, H, scale=0.82)
            fn = f"{layer.lower()}{'' if sc == 1 else '@2x'}.png"; save(im, f"{L}/Content.imageset/{fn}"); files.append((fn, f"{sc}x"))
        imageset(f"{L}/Content.imageset", files)
# Top Shelf: shown above the app row when the app is in the top row
for name, (w, h) in [("Top Shelf Image", (1920, 720)), ("Top Shelf Image Wide", (2320, 720))]:
    files = []
    for sc in [1, 2]:
        W, H = w * sc, h * sc
        im = back(W, H).convert("RGBA"); im = Image.alpha_composite(im, title(W, H, scale=0.85, tagline=True)).convert("RGB")
        fn = f"shelf{'' if sc == 1 else '@2x'}.png"; save(im, f"{B}/{name}.imageset/{fn}"); files.append((fn, f"{sc}x"))
    imageset(f"{B}/{name}.imageset", files)
save_json(f"{B}/Contents.json", {"assets": [
    {"filename": "App Icon - App Store.imagestack", "idiom": "tv", "role": "primary-app-icon", "size": "1280x768"},
    {"filename": "App Icon.imagestack", "idiom": "tv", "role": "primary-app-icon", "size": "400x240"},
    {"filename": "Top Shelf Image Wide.imageset", "idiom": "tv", "role": "top-shelf-image-wide", "size": "2320x720"},
    {"filename": "Top Shelf Image.imageset", "idiom": "tv", "role": "top-shelf-image", "size": "1920x720"}],
    "info": {"version": 1, "author": "xcode"}})
print("ok")
