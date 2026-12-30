"""Regenerate the offline, math-only Noto-derived WOFF2 asset.
Requires fontTools + brotli (developer-only). No runtime Python or CDN requests.
Run from apps/web after npm ci. The upstream asset is pinned and hash checked.
"""
from pathlib import Path
import hashlib
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "node_modules/@fontsource/noto-sans-math"
INPUT = PACKAGE / "files/noto-sans-math-math-400-normal.woff2"
DEST = ROOT / "src/assets/math"
SOURCE_SHA = "74cabc46a55149853ccb4c1dc0c4611094898c2c082fdb87fbf5fc6797cf90b9"
assert hashlib.sha256(INPUT.read_bytes()).hexdigest() == SOURCE_SHA, "Unexpected upstream font; review before replacing."
ranges = "U+0020-007E,U+00A0-00FF,U+0370-03FF,U+0600-06FF,U+2000-206F,U+2070-209F,U+2100-23FF,U+25A0-25FF,U+27C0-27FF,U+2900-2AFF,U+1EE00-1EEFF"
options = subset.Options()
options.layout_features = ["*"]
options.name_IDs = ["*"]
options.name_legacy = True
options.name_languages = ["*"]
options.recalc_timestamp = False
font = TTFont(INPUT, recalcTimestamp=False)
subsetter = subset.Subsetter(options=options)
subsetter.populate(unicodes=subset.parse_unicodes(ranges))
subsetter.subset(font)
# Derived family is intentionally distinguishable from the upstream font.
names = {1:"Almeaa Math",4:"Almeaa Math Regular",6:"AlmeaaMath-Regular",16:"Almeaa Math",17:"Regular"}
for record in list(font["name"].names):
    if record.nameID in names:
        font["name"].setName(names[record.nameID],record.nameID,record.platformID,record.platEncID,record.langID)
font.flavor = "woff2"
DEST.mkdir(parents=True,exist_ok=True)
out = DEST / "AlmeaaMath-Regular.woff2"
font.save(out)
assert out.stat().st_size <= 153600, "Font budget exceeded"
assert "MATH" in font
assert all(ord(c) in font.getBestCmap() for c in "٠١٢٣٤٥٦٧٨٩√×÷±≤≥≠∞∠⊥∥Σπسص")
(DEST/"NOTO-OFL.txt").write_bytes((PACKAGE/"LICENSE").read_bytes())
print(out.stat().st_size,hashlib.sha256(out.read_bytes()).hexdigest())
