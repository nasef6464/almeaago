// Normalizes API request paths before they leave the client.
//
// Root cause of LIVE-02 (#419): the Vercel edge drops requests whose path
// ends with a trailing slash (`/api/v1/study-plans/`) with a NOT_FOUND of its
// own, before the rewrite to the API host can match. The Go server accepts
// both forms, so the client must always send the canonical no-slash form.

export function normalizeApiPath(path: string): string {
  if (!path.startsWith('/api/')) {
    return path;
  }
  const queryIndex = path.indexOf('?');
  const pathname = queryIndex === -1 ? path : path.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : path.slice(queryIndex);
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1) + query;
  }
  return path;
}

// Vercel's edge NOT_FOUND body carries this exact English sentence. It is a
// gateway artifact, not an API message, so it must never reach the user.
export function isGatewayNotFoundMessage(message: string): boolean {
  return message.trim() === 'The page could not be found';
}
