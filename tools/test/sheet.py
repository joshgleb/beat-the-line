# contact sheet: sheet.py out.png cols w file1 file2 ...
import sys
from PIL import Image, ImageDraw
out, cols, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
ims = [Image.open(f).convert('RGB') for f in sys.argv[4:]]
ths = [im.resize((w, int(im.height * w / im.width))) for im in ims]
h = max(t.height for t in ths); rows = (len(ths) + cols - 1) // cols
sheet = Image.new('RGB', (cols * (w + 6), rows * (h + 22)), (40, 40, 40)); d = ImageDraw.Draw(sheet)
for i, (t, f) in enumerate(zip(ths, sys.argv[4:])):
    x, y = (i % cols) * (w + 6), (i // cols) * (h + 22)
    sheet.paste(t, (x, y + 18)); d.text((x + 2, y + 2), f.split('/')[-1], fill=(255, 255, 255))
sheet.save(out)
