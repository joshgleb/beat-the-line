# Makes the game's artwork (art/) from the full-size master images.
#   python3 tools/make-art.py <masters folder>
# The masters folder holds character-roster.json, backgrounds/, moments/ and portraits/ (as delivered).
# The masters stay out of the site; the game gets light WebP copies:
#   art/bg/<category>.webp and <category>-up.webp (sideways / upright), art/bg/<moment>.webp and -up.webp,
#   art/p/<category>/<character>.webp (square, 640px), art/p/legacy/<character>.webp,
#   art/roster.js: the roster (from character-roster.json) with the WebP paths, for the game to read.
import json, os, sys
from PIL import Image

src = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "art")
roster = json.load(open(os.path.join(src, "character-roster.json")))
made = 0

def save(rel_in, rel_out, size, q):
    global made
    im = Image.open(os.path.join(src, rel_in)).convert("RGB")
    if im.size != size:  # cover-fit, then centre-crop to the exact size
        s = max(size[0] / im.width, size[1] / im.height)
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        l, t = (im.width - size[0]) // 2, (im.height - size[1]) // 2
        im = im.crop((l, t, l + size[0], t + size[1]))
    p = os.path.join(out, rel_out)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    im.save(p, "WEBP", quality=q, method=6)
    made += 1
    return "art/" + rel_out

WIDE, TALL, PORTRAIT = (1920, 1080), (1080, 1920), (640, 640)
cats = []
for c in roster["categories"]:
    cats.append({"id": c["id"], "label": c["label"],
                 "bg": save(c["background"]["landscape"], f"bg/{c['id']}.webp", WIDE, 84),
                 "bgUp": save(c["background"]["portrait"], f"bg/{c['id']}-up.webp", TALL, 84)})
moments = {}
for m, f in [("lightning", "lightning"), ("final", "final-round"), ("winner", "winner")]:
    moments[m] = {"bg": save(f"moments/{f}.jpg", f"bg/{m}.webp", WIDE, 84), "bgUp": save(f"moments/{f}-upright.jpg", f"bg/{m}-up.webp", TALL, 84)}
chars = []
for ch in roster["characters"]:
    chars.append({"id": ch["id"], "label": ch["label"], "gender": ch["gender"],
                  "portraits": {cat: save(path, f"p/{cat}/{ch['id']}.webp", PORTRAIT, 82) for cat, path in ch["portraits"].items()}})
legacy = [save(path, f"p/legacy/{os.path.splitext(os.path.basename(path))[0]}.webp", PORTRAIT, 82) for path in roster.get("legacyPortraits", [])]

data = {"version": roster["version"], "categories": cats, "moments": moments, "characters": chars, "legacy": legacy}
with open(os.path.join(out, "roster.js"), "w") as f:
    f.write("// Made by tools/make-art.py from character-roster.json. Don't edit by hand.\n")
    f.write("window.BTL_ART = " + json.dumps(data, indent=1) + ";\n")
total = sum(os.path.getsize(os.path.join(d, n)) for d, _, ns in os.walk(out) for n in ns)
print(f"{made} images, {total // 1024} KB in art/")
