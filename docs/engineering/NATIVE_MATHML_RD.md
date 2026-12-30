# Native MathML RTL research gate (not production support)

The isolated test uses the already pinned KaTeX dependency, with MathML-only output, explicit `dir="rtl"`, and bounded rendering configuration. It does not alter the application renderer, authoring data, or existing questions. Run `npx playwright test tests/e2e/native-mathml-rd.spec.ts --workers=1` from apps/web with the project's supported local Chromium configuration. The test records screenshot and mixed-Latin integral geometry diagnostic.

Verified under Chromium: Arabic number atom ٢٣ remains intact, mixed fraction whole number is to its right, numerator above denominator; exponent left/above base; indexed-root index right of radicand; comparison logical source retained, operand order follows RTL; decimal atom retained; explicitly authored Arabic function label sits right of argument; matrix rows retain logical source, columns appear in RTL order; sum limits above/below; limit structure exists. Native RTL mixed Latin integral differential order is **not** approved; test attaches geometry without an assertion of semantic validity. Root glyphs and all complex notation still require validation across fonts, Firefox and Safari, mobile and access technology. Do not make this fixture a fallback or a general RTL renderer.

Local comparative evaluation:
- Temml 0.14.1 (MIT, source https://github.com/ronkok/Temml): its parser generated individual mtext nodes for every Arabic digit in ٢٣; native RTL displayed ٣٢. Not an acceptable replacement as tested. The package includes optional local font/CSS; no dependency adopted.
- MathJax4Arabic 1.1.4 (MIT declared in package metadata; https://github.com/AhmedAlmaghz/mathjax4arabic): the exported preprocessor transformed `\\begin{matrix}` environment names into Arabic macros, and auto-translated variables. It defaults to an external MathJax CDN in browser auto-setup and uses full-expression mirroring. Reject for current production path; no dependency adopted.
- Legacy Arabic MathJax v2 plugin (https://github.com/Edraak/arabic-mathjax): historical implementation; no integration trial. MathLive (https://mathlive.io/mathfield/) is principally an authoring editor, not proof of RTL learner display.

## Independent 30 Dec research (not production code)

Chromium 153, pinned KaTeX 0.19.1, Tajawal: 28 cases tested in both directions.
Fractions, roots, mixed numbers, exponent geometry, matrix rows and sum bounds were promising.
Arabic comma coordinate `(٢٣،٤٥)` becomes one mtext atom, whereas ASCII comma
separates atoms with different physical order. RTL colon ratios and ungrouped
Latin differential letters also exhibit ambiguity. Explicit `\text{dx}` preserves
the Latin letters in the measured case. Source annotation preservation does not
prove semantic correctness. Native MathML remains R&D only, pending cross-engine
and assistive-technology evidence. No automatic renderer fallback.

Trusted server approval R&D: same pinned TS lint + KaTeX ran in Goja and Sobek,
14 cases matched Node. Isolated one-shot Goja (GOMAXPROCS=1) measured ~28–31 MiB
RSS; 120 Arabic formulas ~8 ms lint, 120 LTR fractions ~57 ms lint, 121 yielded
a limit warning. These are local measurements, not Render capacity. Runtime
interrupt is not a complete bound on native methods, and the current lint is
syntax-only (e.g. disallowed trust-based commands may render an error marker
without throwing). A generated single-source validator must check actual
renderability, reject incomplete/budget cases, use one bounded isolated worker
with a finite deadline and independent memory constraints, never trust a client
verdict, and recheck question version atomically after validation. No provider
calls or production settings. Do not enable until exact corpus parity and
resource/failure-mode proof.
