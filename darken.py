import sys
from PIL import Image, ImageOps
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
g = ImageOps.grayscale(ImageOps.invert(im))
out = ImageOps.colorize(g, black="#0a0d12", white="#cfd8e3")
out = out.quantize(colors=64, method=Image.MEDIANCUT)
out.save(dst, format="PNG", optimize=True)
