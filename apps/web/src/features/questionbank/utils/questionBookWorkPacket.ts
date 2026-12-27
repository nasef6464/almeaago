// Local-only PDF review data. No canonical import fields or authoring writes.
type Rect = { x: number; y: number; w: number; h: number };
export type BookTextSpan = { id: string; text: string; rect: Rect };
export type BookPacketInput = {
  sourcePdfSha256: string;
  physicalPage: number;
  pageCount: number;
  viewport: { width: number; height: number; scale: number; rotation: number };
  candidateRect: Rect;
  scope: { pathId: string; subjectId: string; taxonomySnapshot: string; skillCodes: string[] };
  spans: BookTextSpan[];
};
export type BookWorkPacket = Awaited<ReturnType<typeof buildBookWorkPacket>>;
type Suggestion = { status: 'suggested' | 'needs_manual'; stemSpanIds: string[]; optionSpanIds: string[][]; skillCode: string | null };
const fail = () => { throw new Error('book_candidate_requires_manual_review'); };
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const keys = (x: unknown, expected: string[]): x is Record<string, unknown> => object(x) && Object.keys(x).length === expected.length && Object.keys(x).every(k => expected.includes(k));
const bounded = (x: unknown, max: number): x is string => typeof x === 'string' && x.trim().length > 0 && new TextEncoder().encode(x).length <= max;
const validRect = (r: Rect) => [r.x,r.y,r.w,r.h].every(Number.isFinite) && r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0;
const inside = (r: Rect, b: Rect) => r.x >= b.x && r.y >= b.y && r.x+r.w <= b.x+b.w && r.y+r.h <= b.y+b.h;
const intersects = (a: Rect,b: Rect) => a.x < b.x+b.w && b.x < a.x+a.w && a.y < b.y+b.h && b.y < a.y+a.h;
const sameRow = (a: Rect,b: Rect) => Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y) > Math.min(a.h,b.h)*0.5;
const horizontalGap = (a: Rect,b: Rect) => Math.max(a.x,b.x)-Math.min(a.x+a.w,b.x+b.w);
const questionStart = /^\s*(?:(?:س|Q)\s*[0-9٠-٩]{1,3}\s*[-.)ـ:]|\([0-9٠-٩]{1,3}\))/i;

export async function buildBookWorkPacket(input: BookPacketInput) {
  const { sourcePdfSha256, physicalPage, pageCount, viewport, candidateRect, scope } = input;
  if (!/^[a-f0-9]{64}$/.test(sourcePdfSha256) || !Number.isInteger(physicalPage) || !Number.isInteger(pageCount) || physicalPage < 1 || physicalPage > pageCount || pageCount > 200 ||
      !Number.isInteger(viewport.width) || !Number.isInteger(viewport.height) || viewport.width <= 0 || viewport.height <= 0 || viewport.scale !== 1.2 || viewport.rotation !== 0 ||
      !validRect(candidateRect) || !inside(candidateRect,{x:0,y:0,w:viewport.width,h:viewport.height}) ||
      !bounded(scope.pathId,128) || !bounded(scope.subjectId,128) || !bounded(scope.taxonomySnapshot,128) || scope.skillCodes.length < 1 || scope.skillCodes.length > 500 ||
      scope.skillCodes.some(code=>!bounded(code,128)) || new Set(scope.skillCodes).size !== scope.skillCodes.length) fail();
  const spans = input.spans.filter(span=>intersects(span.rect,candidateRect));
  if (spans.length < 2 || spans.length > 80 || spans.some(span=>!/^s\d{1,6}$/.test(span.id) || !validRect(span.rect) || !inside(span.rect,candidateRect) || !bounded(span.text,4000)) ||
      new Set(spans.map(s=>s.id)).size !== spans.length || spans.filter(s=>questionStart.test(s.text)).length > 1) fail();
  // Conservative pilot: if separate columns can overlap in the selected
  // visual band, leave it to the existing manual cropper instead.
  for (const [i,a] of spans.entries()) for (const b of spans.slice(i+1)) {
    if (sameRow(a.rect,b.rect) && horizontalGap(a.rect,b.rect) > Math.max(32,viewport.width*0.12)) fail();
    if (a.text === b.text && intersects(a.rect,b.rect)) fail(); // hidden duplicate layer
  }
  const core = {
    schemaVersion:1 as const,kind:'almeaa-book-candidate/v1' as const,
    sourcePdfSha256,physicalPage,pageCount,viewport,candidateRect,
    scope:{...scope,skillCodes:[...scope.skillCodes].sort()},
    spans:spans.map(({id,text,rect})=>({id,text,rect})),
    unknown:{printedPageNumber:null,printedQuestionNumber:null,correctOptionIndex:null},
    rightsStatus:'local-analysis-operator-confirmed-review-required' as const,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(core));
  if (bytes.length > 20 * 1024) fail();
  const packetId = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
  return {...core,packetId};
}

export function verifyBookSuggestion(packet: BookWorkPacket, raw: unknown): Suggestion {
  if (!keys(raw,['schemaVersion','kind','packetId','sourcePdfSha256','taxonomySnapshot','model','modelDigest','suggestion']) ||
      raw.schemaVersion !== 1 || raw.kind !== 'almeaa-book-suggestion/v1' || raw.packetId !== packet.packetId ||
      raw.sourcePdfSha256 !== packet.sourcePdfSha256 || raw.taxonomySnapshot !== packet.scope.taxonomySnapshot ||
      !bounded(raw.model,128) || typeof raw.modelDigest !== 'string' || !/^(?:sha256:)?[a-f0-9]{64}$/.test(raw.modelDigest)) return fail();
  const suggestion = raw.suggestion;
  if (!keys(suggestion,['status','stemSpanIds','optionSpanIds','skillCode']) || !Array.isArray(suggestion.stemSpanIds) || !Array.isArray(suggestion.optionSpanIds) ||
      (suggestion.skillCode !== null && (typeof suggestion.skillCode !== 'string' || !packet.scope.skillCodes.includes(suggestion.skillCode)))) return fail();
  const { status, stemSpanIds, optionSpanIds, skillCode } = suggestion;
  if (status === 'needs_manual' && stemSpanIds.length === 0 && optionSpanIds.length === 0 && skillCode === null) return {status,stemSpanIds:[],optionSpanIds:[],skillCode:null};
  if (status !== 'suggested' || stemSpanIds.length === 0 || optionSpanIds.length < 2 || optionSpanIds.length > 6 || !optionSpanIds.every(group=>Array.isArray(group)&&group.length>0)) return fail();
  const ids = [...stemSpanIds,...optionSpanIds.flat()];
  if (ids.length !== packet.spans.length || new Set(ids).size !== ids.length || !ids.every(id=>typeof id === 'string' && packet.spans.some(span=>span.id===id))) return fail();
  return {status,stemSpanIds:stemSpanIds as string[],optionSpanIds:optionSpanIds as string[][],skillCode:skillCode as string|null};
}
