from pathlib import Path
from PIL import Image, ImageChops, ImageStat
root=Path("frontend/validation/godot")
ims={f.stem:Image.open(f).convert("RGB") for f in root.glob("*.png")}
assert set(ims)>={"base","off","warm","focal"}
base=ims["base"]
assert base.width>=250 and base.height>=350
assert max(ImageStat.Stat(base).stddev)>10, "blank render"
for k in ["off","warm","focal"]:
    mad=sum(ImageStat.Stat(ImageChops.difference(base,ims[k])).mean)/3
    print(k, "mean absolute pixel difference",mad)
    assert mad>0.25, f"{k} failed to alter the image"
print("Actual Godot renderer image contract passed")
