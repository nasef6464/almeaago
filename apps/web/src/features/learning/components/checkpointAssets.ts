/** Legacy authored image URLs sometimes refer to the authenticated JSON
 * metadata endpoint instead of image bytes. Resolve that reference as an ID.
 */
export function checkpointMediaAssetId(url?: string): string {
  return /^\/api\/v1\/media\/assets\/([0-9a-f-]{36})$/i.exec(url?.trim() || '')?.[1] || '';
}

export function checkpointNeedsSignIn(question: {
  imageAssetId?: string;
  imageUrl?: string;
  optionAssetIds?: string[];
}) {
  return Boolean(question.imageAssetId?.trim() ||
    question.imageUrl?.trim().startsWith('/api/v1/media/assets/') ||
    question.optionAssetIds?.some(asset => asset.trim()));
}
