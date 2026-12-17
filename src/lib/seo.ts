import type {
  AlbumDetailResponse,
  ArtistDetailResponse,
  MediaCardItem,
  PlaylistDetailResponse,
  TrackItem,
} from '../types/music';

export const SITE_URL = 'https://meloori.vercel.app';
export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

export const BASE_ORGANIZATION_SCHEMA: Record<string, unknown> = {
  '@type': 'Organization',
  '@id': ORG_ID,
  name: 'Meloori',
  url: `${SITE_URL}/`,
  logo: {
    '@type': 'ImageObject',
    url: `${SITE_URL}/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg`,
  },
  description:
    'Every Mood Has a Melody. Explore music on Meloori — search songs, discover albums and artists, create playlists and enjoy your favorite music.',
};

export const BASE_WEBSITE_SCHEMA: Record<string, unknown> = {
  '@type': 'WebSite',
  '@id': WEBSITE_ID,
  name: 'Meloori',
  url: `${SITE_URL}/`,
  description:
    'Every Mood Has a Melody. Explore music on Meloori — search songs, discover albums and artists, create playlists and enjoy your favorite music.',
  isAccessibleForFree: true,
  publisher: {
    '@id': ORG_ID,
  },
  potentialAction: {
    '@type': 'SearchAction',
    target: `${SITE_URL}/?q={search_term_string}`,
    'query-input': 'required name=search_term_string',
  },
};

export function formatIsoDuration(duration?: string): string | undefined {
  if (!duration) return undefined;
  const parts = duration
    .trim()
    .split(':')
    .map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return undefined;
  if (parts.length === 2) {
    const [m, s] = parts;
    return `PT${m}M${s}S`;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    return `PT${h}H${m}M${s}S`;
  }
  return undefined;
}

export function buildHomeGraph(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [BASE_ORGANIZATION_SCHEMA, BASE_WEBSITE_SCHEMA],
  };
}

export function buildCollectionPageGraph({
  name,
  description,
  path,
  items,
}: {
  name: string;
  description: string;
  path: string;
  items?: Array<{ type: 'MusicRecording' | 'MusicAlbum' | 'MusicGroup' | 'MusicPlaylist'; name: string; url: string; image?: string }>;
}): Record<string, unknown> {
  const pageUrl = `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const validItems = (items || []).slice(0, 12).filter((i) => i.name && i.url);

  const pageNode: Record<string, unknown> = {
    '@type': 'CollectionPage',
    '@id': `${pageUrl}#webpage`,
    name,
    description,
    url: pageUrl,
    isAccessibleForFree: true,
    isPartOf: { '@id': WEBSITE_ID },
  };

  if (validItems.length > 0) {
    pageNode.mainEntity = {
      '@type': 'ItemList',
      numberOfItems: validItems.length,
      itemListElement: validItems.map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        item: {
          '@type': item.type,
          name: item.name,
          url: item.url,
          ...(item.image ? { image: item.image } : {}),
        },
      })),
    };
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [BASE_ORGANIZATION_SCHEMA, BASE_WEBSITE_SCHEMA, pageNode],
  };
}

export function buildMusicRecordingGraph(track: TrackItem): Record<string, unknown> {
  const songUrl = `${SITE_URL}/song/${encodeURIComponent(track.id)}`;
  const isoDuration = formatIsoDuration(track.duration);

  const recordingNode: Record<string, unknown> = {
    '@type': 'MusicRecording',
    '@id': `${songUrl}#recording`,
    name: track.title,
    url: songUrl,
    mainEntityOfPage: songUrl,
    image: track.thumbnail || `${SITE_URL}/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg`,
    isAccessibleForFree: true,
    ...(isoDuration ? { duration: isoDuration } : {}),
    ...(track.artists.length > 0
      ? {
          byArtist: track.artists.map((a) => ({
            '@type': 'MusicGroup',
            name: a.name,
            ...(a.id ? { url: `${SITE_URL}/artist/${encodeURIComponent(a.id)}` } : {}),
          })),
        }
      : {}),
    ...(track.album?.name
      ? {
          inAlbum: {
            '@type': 'MusicAlbum',
            name: track.album.name,
            ...(track.album.id ? { url: `${SITE_URL}/album/${encodeURIComponent(track.album.id)}` } : {}),
          },
        }
      : {}),
  };

  const webPageNode: Record<string, unknown> = {
    '@type': 'WebPage',
    '@id': `${songUrl}#webpage`,
    url: songUrl,
    name: `${track.title} - ${track.artists.map((a) => a.name).join(', ') || 'Meloori'} | Meloori`,
    isAccessibleForFree: true,
    isPartOf: { '@id': WEBSITE_ID },
    mainEntity: { '@id': `${songUrl}#recording` },
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [BASE_ORGANIZATION_SCHEMA, BASE_WEBSITE_SCHEMA, webPageNode, recordingNode],
  };
}

export function buildMusicAlbumGraph(album: AlbumDetailResponse): Record<string, unknown> {
  const albumUrl = `${SITE_URL}/album/${encodeURIComponent(album.id)}`;

  const albumNode: Record<string, unknown> = {
    '@type': 'MusicAlbum',
    '@id': `${albumUrl}#album`,
    name: album.title,
    url: albumUrl,
    mainEntityOfPage: albumUrl,
    image: album.thumbnail || `${SITE_URL}/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg`,
    numTracks: album.tracks.length,
    isAccessibleForFree: true,
    ...(album.description ? { description: album.description } : {}),
    ...(album.artists.length > 0
      ? {
          byArtist: album.artists.map((a) => ({
            '@type': 'MusicGroup',
            name: a.name,
            ...(a.id ? { url: `${SITE_URL}/artist/${encodeURIComponent(a.id)}` } : {}),
          })),
        }
      : {}),
    ...(album.tracks.length > 0
      ? {
          track: album.tracks.slice(0, 25).map((t) => {
            const isoDuration = formatIsoDuration(t.duration);
            return {
              '@type': 'MusicRecording',
              name: t.title,
              url: `${SITE_URL}/song/${encodeURIComponent(t.id)}`,
              ...(isoDuration ? { duration: isoDuration } : {}),
            };
          }),
        }
      : {}),
  };

  const webPageNode: Record<string, unknown> = {
    '@type': 'WebPage',
    '@id': `${albumUrl}#webpage`,
    url: albumUrl,
    name: `${album.title} - ${album.artists.map((a) => a.name).join(', ') || 'Meloori'} | Meloori`,
    isAccessibleForFree: true,
    isPartOf: { '@id': WEBSITE_ID },
    mainEntity: { '@id': `${albumUrl}#album` },
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [BASE_ORGANIZATION_SCHEMA, BASE_WEBSITE_SCHEMA, webPageNode, albumNode],
  };
}

export function buildMusicGroupGraph(artist: ArtistDetailResponse): Record<string, unknown> {
  const artistUrl = `${SITE_URL}/artist/${encodeURIComponent(artist.id)}`;

  const artistNode: Record<string, unknown> = {
    '@type': 'MusicGroup',
    '@id': `${artistUrl}#artist`,
    name: artist.name,
    url: artistUrl,
    mainEntityOfPage: artistUrl,
    image: artist.thumbnail || `${SITE_URL}/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg`,
    description: artist.description || `Listen to ${artist.name} on Meloori.`,
    ...(artist.topSongs.length > 0
      ? {
          track: artist.topSongs.slice(0, 10).map((t) => {
            const isoDuration = formatIsoDuration(t.duration);
            return {
              '@type': 'MusicRecording',
              name: t.title,
              url: `${SITE_URL}/song/${encodeURIComponent(t.id)}`,
              ...(isoDuration ? { duration: isoDuration } : {}),
            };
          }),
        }
      : {}),
    ...(artist.albums.length > 0
      ? {
          album: artist.albums.slice(0, 10).map((a) => ({
            '@type': 'MusicAlbum',
            name: a.title,
            url: `${SITE_URL}/album/${encodeURIComponent(a.id)}`,
          })),
        }
      : {}),
  };

  const webPageNode: Record<string, unknown> = {
    '@type': 'ProfilePage',
    '@id': `${artistUrl}#webpage`,
    url: artistUrl,
    name: `${artist.name} | Meloori`,
    isAccessibleForFree: true,
    isPartOf: { '@id': WEBSITE_ID },
    mainEntity: { '@id': `${artistUrl}#artist` },
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [BASE_ORGANIZATION_SCHEMA, BASE_WEBSITE_SCHEMA, webPageNode, artistNode],
  };
}

export function buildMusicPlaylistGraph(playlist: PlaylistDetailResponse): Record<string, unknown> {
  const playlistUrl = `${SITE_URL}/playlist/${encodeURIComponent(playlist.id)}`;

  const playlistNode: Record<string, unknown> = {
    '@type': 'MusicPlaylist',
    '@id': `${playlistUrl}#playlist`,
    name: playlist.title,
    url: playlistUrl,
    mainEntityOfPage: playlistUrl,
    image: playlist.thumbnail || `${SITE_URL}/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg`,
    numTracks: playlist.tracks.length,
    isAccessibleForFree: true,
    ...(playlist.description ? { description: playlist.description } : {}),
    ...(playlist.tracks.length > 0
      ? {
          track: playlist.tracks.slice(0, 25).map((t) => {
            const isoDuration = formatIsoDuration(t.duration);
            return {
              '@type': 'MusicRecording',
              name: t.title,
              url: `${SITE_URL}/song/${encodeURIComponent(t.id)}`,
              ...(isoDuration ? { duration: isoDuration } : {}),
              ...(t.artists.length > 0
                ? {
                    byArtist: t.artists.map((a) => ({
                      '@type': 'MusicGroup',
                      name: a.name,
                    })),
                  }
                : {}),
            };
          }),
        }
      : {}),
  };

  const webPageNode: Record<string, unknown> = {
    '@type': 'WebPage',
    '@id': `${playlistUrl}#webpage`,
    url: playlistUrl,
    name: `${playlist.title} | Meloori`,
    isAccessibleForFree: true,
    isPartOf: { '@id': WEBSITE_ID },
    mainEntity: { '@id': `${playlistUrl}#playlist` },
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [BASE_ORGANIZATION_SCHEMA, BASE_WEBSITE_SCHEMA, webPageNode, playlistNode],
  };
}

export function mediaCardToSchemaItem(
  card: MediaCardItem
): { type: 'MusicRecording' | 'MusicAlbum' | 'MusicGroup' | 'MusicPlaylist'; name: string; url: string; image?: string } {
  if (card.itemType === 'album') {
    return {
      type: 'MusicAlbum',
      name: card.title,
      url: `${SITE_URL}/album/${encodeURIComponent(card.id)}`,
      image: card.thumbnail,
    };
  }
  if (card.itemType === 'artist') {
    return {
      type: 'MusicGroup',
      name: card.title,
      url: `${SITE_URL}/artist/${encodeURIComponent(card.id)}`,
      image: card.thumbnail,
    };
  }
  if (card.itemType === 'song') {
    return {
      type: 'MusicRecording',
      name: card.title,
      url: `${SITE_URL}/song/${encodeURIComponent(card.id)}`,
      image: card.thumbnail,
    };
  }
  return {
    type: 'MusicPlaylist',
    name: card.title,
    url: `${SITE_URL}/playlist/${encodeURIComponent(card.id)}`,
    image: card.thumbnail,
  };
}

export interface RouteSeoOptions {
  title: string;
  description: string;
  canonicalPath?: string;
  ogType?: string;
  ogDescription?: string;
  robots?: string;
  schema?: Record<string, unknown> | null;
}

function setMetaAttr(selector: string, attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

interface JsonLdTrustedPolicy {
  createScript: (input: string) => unknown;
}

function getJsonLdTrustedPolicy(): JsonLdTrustedPolicy | null {
  if (typeof window === 'undefined' || !('trustedTypes' in window)) {
    return null;
  }

  const win = window as unknown as {
    __sonoraJsonLdPolicy?: JsonLdTrustedPolicy | null;
    trustedTypes?: {
      createPolicy: (
        name: string,
        rules: { createScript: (input: string) => string }
      ) => JsonLdTrustedPolicy;
    };
  };

  if (win.__sonoraJsonLdPolicy !== undefined) {
    return win.__sonoraJsonLdPolicy;
  }

  const tt = win.trustedTypes;
  if (!tt) {
    win.__sonoraJsonLdPolicy = null;
    return null;
  }

  try {
    win.__sonoraJsonLdPolicy = tt.createPolicy('sonoraui', {
      createScript: (input: string) => {
        // Validate strict JSON so this policy can never wrap executable JavaScript
        JSON.parse(input);
        return input.replace(/</g, '\\u003c');
      },
    });
  } catch {
    win.__sonoraJsonLdPolicy = null;
  }

  return win.__sonoraJsonLdPolicy;
}

export function applyClientSeo({
  title,
  description,
  canonicalPath,
  ogType = 'website',
  ogDescription,
  robots = 'index, follow',
  schema,
}: RouteSeoOptions) {
  if (typeof document === 'undefined') return;

  document.title = title;
  setMetaAttr('meta[name="description"]', 'name', 'description', description);
  setMetaAttr('meta[name="robots"]', 'name', 'robots', robots);
  setMetaAttr('meta[property="og:type"]', 'property', 'og:type', ogType);
  setMetaAttr('meta[property="og:site_name"]', 'property', 'og:site_name', 'Meloori');
  setMetaAttr('meta[property="og:title"]', 'property', 'og:title', title);
  setMetaAttr(
    'meta[property="og:description"]',
    'property',
    'og:description',
    ogDescription || description
  );
  setMetaAttr('meta[name="twitter:title"]', 'name', 'twitter:title', title);
  setMetaAttr(
    'meta[name="twitter:description"]',
    'name',
    'twitter:description',
    ogDescription || description
  );

  if (canonicalPath) {
    const normalized = canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`;
    const canonicalUrl = `${SITE_URL}${normalized}`;
    let canonicalEl = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalUrl);
    setMetaAttr('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  }

  // Clean up any legacy secondary script node so only one JSON-LD script exists
  const legacyRouteSchema = document.getElementById('sonora-route-jsonld');
  if (legacyRouteSchema) {
    legacyRouteSchema.remove();
  }

  const baseSchemaEl =
    document.getElementById('sonora-base-jsonld') ||
    document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"]');

  const targetSchema = schema === undefined ? buildHomeGraph() : schema;

  if (targetSchema) {
    try {
      const scriptEl =
        baseSchemaEl instanceof HTMLScriptElement
          ? baseSchemaEl
          : (() => {
              const s = document.createElement('script');
              s.type = 'application/ld+json';
              s.id = 'sonora-base-jsonld';
              document.head.appendChild(s);
              return s;
            })();
      scriptEl.id = 'sonora-base-jsonld';
      scriptEl.type = 'application/ld+json';
      const serialized = JSON.stringify(targetSchema).replace(/</g, '\\u003c');
      if (scriptEl.textContent !== serialized) {
        const policy = getJsonLdTrustedPolicy();
        scriptEl.textContent = (policy ? policy.createScript(serialized) : serialized) as string;
      }
    } catch {
      // Never allow structured data DOM updates to break playback or rendering
    }
  } else if (baseSchemaEl) {
    baseSchemaEl.remove();
  }
}
