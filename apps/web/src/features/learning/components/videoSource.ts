
type YouTubeEmbedPlayback = {
  host:'www.youtube.com'|'www.youtube-nocookie.com';
  start?:number;
  end?:number;
  autoplay?:0|1;
};
type VideoSource =
  | { kind: 'youtube'; id: string; embedPlayback?:YouTubeEmbedPlayback }
  | { kind: 'vimeo'; url: string }
  | { kind: 'drive'; url: string }
  | { kind: 'file'; url: string };

// These are seconds, bounded consistently with the existing lesson timeline
// limit. Reject duplicates/ambiguous values rather than forwarding raw queries.
function embedPlayback(url:URL):YouTubeEmbedPlayback {
  const result:YouTubeEmbedPlayback={host:url.hostname.endsWith('youtube-nocookie.com')?'www.youtube-nocookie.com':'www.youtube.com'};
  for(const name of ['start','end'] as const){
    const values=url.searchParams.getAll(name);
    if(values.length===1&&/^\d{1,10}$/.test(values[0])){
      const seconds=Number(values[0]);
      if(seconds<=86400)result[name]=seconds;
    }
  }
  const autoplay=url.searchParams.getAll('autoplay');
  if(autoplay.length===1&&(autoplay[0]==='0'||autoplay[0]==='1'))result.autoplay=autoplay[0]==='1'?1:0;
  return result;
}

export function resolveVideoSource(raw: string, options:{includeEmbedPlayback?:boolean}={}): VideoSource | null {
  try {
    let value = (raw || '').trim().replace(/^['"]|['"]$/g, '');
    if (!value) return null;

    // Editor-only local preview of a just-uploaded file (URL.createObjectURL).
    // Only http(s)-origin blob URLs the app itself minted are playable.
    if (/^blob:https?:\/\/[^\s'"]+$/i.test(value)) {
      return { kind: 'file', url: value };
    }

    if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) {
      value = new URL(value, window.location.origin).href;
    }
    if (/^(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(value)) {
      value = `https://${value}`;
    }

    const url = new URL(value);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();

    // 1. YouTube
    if (
      ['youtu.be', 'www.youtu.be', 'youtube.com', 'www.youtube.com',
       'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com',
       'www.youtube-nocookie.com'].includes(host)
    ) {
      // The canonical tracked player keeps its historical identifier-only
      // contract. Passive explicit embed links retain just intended playback
      // controls, and never allow a query parameter to replace the path ID.
      if(options.includeEmbedPlayback&&!host.endsWith('youtu.be')&&url.pathname.startsWith('/embed/')){
        const match=url.pathname.match(/^\/embed\/([A-Za-z0-9_-]{11})\/?$/);
        return match?{kind:'youtube',id:match[1],embedPlayback:embedPlayback(url)}:null;
      }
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

    // 2. Vimeo: existing public numeric ID contract only. No private/unlisted
    // hash or arbitrary access token forwarding.
    if (['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(host)) {
      const match = url.pathname.match(/(?:\/video\/|\/)(\d+)(?=\/|$)/);
      if (match && match[1]) {
        return { kind: 'vimeo', url: `https://player.vimeo.com/video/${match[1]}` };
      }
      return null;
    }

    // 3. Google Drive
    if (host === 'drive.google.com') {
      const id =
        url.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] ||
        (url.pathname === '/open' ? url.searchParams.get('id') : null);
      if (id && /^[\w-]+$/.test(id)) {
        return { kind: 'drive', url: `https://drive.google.com/file/d/${id}/preview` };
      }
      return null;
    }

    // 4. Dropbox
    if (['dropbox.com', 'www.dropbox.com', 'dl.dropbox.com'].includes(host)) {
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
