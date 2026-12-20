const ARABIC_UNICODE_RANGE =
  'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC';
const LATIN_UNICODE_RANGE =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';

export interface FontAssetModule {
  default: string;
}

export interface TajawalFontSources {
  arabic400: () => Promise<FontAssetModule>;
  arabic700: () => Promise<FontAssetModule>;
  latin400: () => Promise<FontAssetModule>;
  latin700: () => Promise<FontAssetModule>;
}

const DEFAULT_FONT_SOURCES: TajawalFontSources = {
  arabic400: () => import('@fontsource/tajawal/files/tajawal-arabic-400-normal.woff2?inline'),
  arabic700: () => import('@fontsource/tajawal/files/tajawal-arabic-700-normal.woff2?inline'),
  latin400: () => import('@fontsource/tajawal/files/tajawal-latin-400-normal.woff2?inline'),
  latin700: () => import('@fontsource/tajawal/files/tajawal-latin-700-normal.woff2?inline'),
};

function normalizeWoff2DataUri(raw: string): string {
  const trimmed = raw.trim();
  const base64Match = /^data:[^;,]+(?:;charset=[^;,]+)?;base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
  if (!base64Match) {
    throw new Error('Tajawal font embed requires a valid base64 data:font/woff2 URI');
  }
  return `data:font/woff2;base64,${base64Match[1]}`;
}

function buildFontFaceRule(weight: 400 | 700, dataUri: string, unicodeRange: string): string {
  return (
    `@font-face {\n` +
    `  font-family: "Tajawal";\n` +
    `  font-style: normal;\n` +
    `  font-weight: ${weight};\n` +
    `  src: url("${dataUri}") format("woff2");\n` +
    `  unicode-range: ${unicodeRange};\n` +
    `}`
  );
}

/** Creates a cached lazy loader that builds embedded data:font/woff2 @font-face CSS rules. */
export function createTajawalFontLoader(sources: TajawalFontSources = DEFAULT_FONT_SOURCES): () => Promise<string> {
  let cachedPromise: Promise<string> | null = null;

  return () => {
    if (!cachedPromise) {
      cachedPromise = Promise.all([
        sources.arabic400(),
        sources.arabic700(),
        sources.latin400(),
        sources.latin700(),
      ])
        .then(([arabic400, arabic700, latin400, latin700]) =>
          [
            buildFontFaceRule(400, normalizeWoff2DataUri(arabic400.default), ARABIC_UNICODE_RANGE),
            buildFontFaceRule(700, normalizeWoff2DataUri(arabic700.default), ARABIC_UNICODE_RANGE),
            buildFontFaceRule(400, normalizeWoff2DataUri(latin400.default), LATIN_UNICODE_RANGE),
            buildFontFaceRule(700, normalizeWoff2DataUri(latin700.default), LATIN_UNICODE_RANGE),
          ].join('\n'),
        )
        .catch((err) => {
          cachedPromise = null;
          throw err;
        });
    }
    return cachedPromise;
  };
}

/** Lazily loads, normalizes, and caches embedded Tajawal 400/700 @font-face CSS for SVG-to-WebP rendering. */
export const loadTajawalFontFaceCss = createTajawalFontLoader();
