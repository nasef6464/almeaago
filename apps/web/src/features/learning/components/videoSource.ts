
type VideoSource =
  | { kind: 'youtube'; id: string }
  | { kind: 'vimeo'; url: string }
  | { kind: 'drive'; url: string }
  | { kind: 'file'; url: string };

export function resolveVideoSource(raw: string): VideoSource | null {
  try {
    let value = (raw || '').trim().replace(/^['"]|['"]$/g, '');
    if (!value) return null;

    if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) {
      value = new URL(value, window.location.origin).href;
    }
    if (/^(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(value)) {
      value = `https://${value}`;
    }

    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = url.hostname.toLowerCase();

    // 1. YouTube
    if (
      host === 'youtu.be' ||
      host === 'www.youtu.be' ||
      host.includes('youtube.com') ||
      host.includes('youtube-nocookie.com')
    ) {
      let id = '';
      if (host.endsWith('youtu.be')) {
        id = url.pathname.split('/').filter(Boolean)[0] || '';
      } else {
        id =
          url.searchParams.get('v') ||
          url.pathname.match(/\/(?:embed|shorts|live)\/([^/?#]+)/)?.[1] ||
          '';
      }
      return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? { kind: 'youtube', id } : null;
    }

    // 2. Vimeo
    if (host.includes('vimeo.com')) {
      const match = url.pathname.match(/(?:\/video\/|\/)(\d+)/);
      if (match && match[1]) {
        return { kind: 'vimeo', url: `https://player.vimeo.com/video/${match[1]}` };
      }
    }

    // 3. Google Drive
    if (host === 'drive.google.com') {
      const id =
        url.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] ||
        (url.pathname === '/open' ? url.searchParams.get('id') : null);
      if (id && /^[\w-]+$/.test(id)) {
        return { kind: 'drive', url: `https://drive.google.com/file/d/${id}/preview` };
      }
    }

    // 4. Dropbox
    if (host.includes('dropbox.com')) {
      url.searchParams.set('raw', '1');
      url.searchParams.delete('dl');
      return { kind: 'file', url: url.toString() };
    }

    // 5. Direct Media / R2 file
    return { kind: 'file', url: url.href };
  } catch {
    return null;
  }
}
