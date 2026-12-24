from pathlib import Path
import sys,io,base64
from PIL import Image, ImageChops, ImageStat
root=Path(sys.argv[1] if len(sys.argv)>1 else "frontend/validation/godot")
ims={f.stem:Image.open(f).convert("RGB") for f in root.glob("*.png")}
assert set(ims)>={"base","off","warm","focal"}
base=ims["base"]
assert base.width>=250 and base.height>=350
assert max(ImageStat.Stat(base).stddev)>10, "blank render"
for k in ["off","warm","focal"]+[k for k in ["pose","softbox"] if k in ims]:
    mad=sum(ImageStat.Stat(ImageChops.difference(base,ims[k])).mean)/3
    print(k, "mean absolute pixel difference",mad)
    assert mad>0.25, f"{k} failed to alter the image"
print("Actual Godot renderer image contract passed")

# Tiny JPEG contact sheet is printed in CI logs for human visual review,
# not stored as a paid Actions artifact.
order=[k for k in ["base","off","warm","focal","pose","softbox"] if k in ims]
board=Image.new("RGB",(120*len(order),180))
for i,k in enumerate(order):
    th=ims[k].copy();th.thumbnail((120,180));board.paste(th,(120*i,0))
buf=io.BytesIO();board.save(buf,"JPEG",quality=75)
print("GODOT_CONTACT_SHEET_BASE64="+base64.b64encode(buf.getvalue()).decode())
