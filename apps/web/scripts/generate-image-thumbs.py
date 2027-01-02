#!/usr/bin/env python3
"""Generate 168px-wide WebP thumbs for public/images/*.webp.

The homepage hero thumb strip renders at 56x38 CSS px; serving the full
1264px slide there forced every gallery image to download on first load.
168px covers 3x retina. Run after adding/replacing a public image:

    python3 scripts/generate-image-thumbs.py   (requires Pillow)
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "images"
DST = SRC / "thumbs"
WIDTH = 168


def main() -> None:
    DST.mkdir(exist_ok=True)
    for path in sorted(SRC.glob("*.webp")):
        with Image.open(path) as img:
            if img.width <= WIDTH:
                continue
            height = round(img.height * WIDTH / img.width)
            thumb = img.convert("RGB").resize((WIDTH, height), Image.LANCZOS)
            out = DST / path.name
            thumb.save(out, "WEBP", quality=80, method=6)
            print(f"{path.name}: {path.stat().st_size} -> {out.stat().st_size} bytes")


if __name__ == "__main__":
    main()
