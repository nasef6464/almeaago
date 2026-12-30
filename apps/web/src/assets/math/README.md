# Local math face

Almeaa Math is a subset of Noto Sans Math, upstream Noto Project Authors,
OFL-1.1 (see NOTO-OFL.txt), pinned @fontsource/noto-sans-math 6.0.0.
Regenerate using scripts/subset-math-font.py after npm ci; the generator
verifies upstream SHA, keeps required math glyphs/Arabic digits and MATH table,
renames the derived font, and enforces the 150 KiB transfer budget.
Used only by the lazy Arabic math stylesheet, not UI prose or home.
