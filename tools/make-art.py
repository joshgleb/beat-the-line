# Makes the game's artwork (art/) from the delivered artwork.
#   python3 -I tools/make-art.py <backgrounds masters folder> <characters folder>
# Backgrounds masters: character-roster.json (its categories), backgrounds/ and moments/, full size.
# Characters folder: characters.json and portraits/ (the final 12, one portrait each, 384x512 WebP).
# The masters stay out of the site; the game gets:
#   art/bg/<category>.webp and <category>-up.webp (sideways / upright), art/bg/<moment>.webp and -up.webp (light WebP copies),
#   art/c/<character>.webp (the portraits exactly as delivered),
#   art/ck/<character>.webp: each character's kid version for Kids games (delivered later, kept as they are),
#   art/roster.js: categories, moments and characters with their paths, for the game to read.
import json, os, shutil, sys
from PIL import Image

src, chars_src = sys.argv[1], sys.argv[2]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "art")
roster = json.load(open(os.path.join(src, "character-roster.json")))
made = 0
for old in ("p", "c"):  # the per-category outfits are gone; the portraits are copied afresh
    shutil.rmtree(os.path.join(out, old), ignore_errors=True)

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

WIDE, TALL = (1920, 1080), (1080, 1920)
cats = []
for c in roster["categories"]:
    cats.append({"id": c["id"], "label": c["label"],
                 "bg": save(c["background"]["landscape"], f"bg/{c['id']}.webp", WIDE, 84),
                 "bgUp": save(c["background"]["portrait"], f"bg/{c['id']}-up.webp", TALL, 84)})
# Categories added after the masters were delivered (their backgrounds went straight into art/bg): keep them.
try:
    prev = json.loads(open(os.path.join(out, "roster.js")).read().split("window.BTL_ART = ", 1)[1].rstrip().rstrip(";"))
    for c in prev["categories"]:
        if c["id"] not in {x["id"] for x in cats} and all(os.path.exists(os.path.join(out, "..", c[k])) for k in ("bg", "bgUp")):
            cats.append(c)
except (OSError, IndexError, ValueError):
    pass
moments = {}
for m, f in [("lightning", "lightning"), ("final", "final-round"), ("winner", "winner")]:
    moments[m] = {"bg": save(f"moments/{f}.jpg", f"bg/{m}.webp", WIDE, 84), "bgUp": save(f"moments/{f}-upright.jpg", f"bg/{m}-up.webp", TALL, 84)}
# The characters: the same portrait whatever the category (their kid versions in Kids games), in the delivered order,
# with the delivered IDs and names.
manifest = json.load(open(os.path.join(chars_src, "characters.json")))
assert manifest.get("categoryVariantsEnabled") is False and len(manifest["characters"]) == 12
chars = []
for ch in manifest["characters"]:
    im = Image.open(os.path.join(chars_src, ch["portrait"]))
    assert im.format == "WEBP" and im.size == (384, 512), (ch["id"], im.format, im.size)
    rel = f"c/{ch['id']}.webp"
    os.makedirs(os.path.join(out, "c"), exist_ok=True)
    shutil.copyfile(os.path.join(chars_src, ch["portrait"]), os.path.join(out, rel))
    made += 1
    c = {"id": ch["id"], "label": ch["name"], "portrait": "art/" + rel, "accent": ch["accentColor"]}
    if os.path.exists(os.path.join(out, "ck", ch["id"] + ".webp")):  # the kid version (Kids games), same ID
        c["kidPortrait"] = f"art/ck/{ch['id']}.webp"
    chars.append(c)

data = {"version": roster["version"], "categories": cats, "moments": moments, "characters": chars}
with open(os.path.join(out, "roster.js"), "w") as f:
    f.write("// Made by tools/make-art.py (backgrounds from character-roster.json, characters from characters.json). Don't edit by hand.\n")
    f.write("window.BTL_ART = " + json.dumps(data, indent=1) + ";\n")
total = sum(os.path.getsize(os.path.join(d, n)) for d, _, ns in os.walk(out) for n in ns)
print(f"{made} images, {total // 1024} KB in art/")
