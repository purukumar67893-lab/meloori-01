import { ytMusicApi } from './api';
import type { SearchFilterType, TrackItem, ViewRoute } from '../types/music';

interface WebMcpToolSchema {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  annotations?: {
    readOnlyHint?: boolean;
  };
  execute: (args: Record<string, unknown>) => Promise<unknown> | unknown;
}

interface ModelContextLike {
  registerTool?: (tool: WebMcpToolSchema) => Promise<void> | void;
  unregisterTool?: (name: string) => Promise<void> | void;
}

export interface SonoraWebMcpCallbacks {
  onNavigate: (route: ViewRoute) => void;
  onPlayTrack: (track: TrackItem, queue?: TrackItem[]) => void;
}

const VALID_SECTIONS = new Set<ViewRoute['view']>([
  'home',
  'songs',
  'albums',
  'artists',
  'playlists',
  'explore',
  'charts',
  'moods',
]);

function getModelContextTargets(): ModelContextLike[] {
  if (typeof window === 'undefined') return [];
  const targets: ModelContextLike[] = [];
  const docCtx = (document as unknown as { modelContext?: ModelContextLike }).modelContext;
  const navCtx = (navigator as unknown as { modelContext?: ModelContextLike }).modelContext;
  if (docCtx && typeof docCtx.registerTool === 'function') targets.push(docCtx);
  if (navCtx && navCtx !== docCtx && typeof navCtx.registerTool === 'function') {
    targets.push(navCtx);
  }
  return targets;
}

export function registerSonoraWebMcpTools(callbacks: SonoraWebMcpCallbacks): () => void {
  const targets = getModelContextTargets();
  if (targets.length === 0) {
    return () => {};
  }

  const tools: WebMcpToolSchema[] = [
    {
      name: 'search_music',
      description:
        'Search Meloori for public songs, music videos, albums, artists, and playlists, open the results page, and return top public matches.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Search query such as a song title, artist name, album, or genre.',
          },
          type: {
            type: 'string',
            enum: ['all', 'song', 'video', 'album', 'artist', 'playlist'],
            description: 'Optional result category filter. Defaults to all.',
          },
        },
        required: ['query'],
      },
      annotations: { readOnlyHint: true },
      execute: async (args) => {
        const query = typeof args.query === 'string' ? args.query.trim() : '';
        if (!query) {
          return { ok: false, error: 'A non-empty query is required.' };
        }
        const rawType = typeof args.type === 'string' ? args.type : 'all';
        const filter: SearchFilterType =
          rawType === 'song' ||
          rawType === 'video' ||
          rawType === 'album' ||
          rawType === 'artist' ||
          rawType === 'playlist'
            ? rawType
            : 'all';

        callbacks.onNavigate({ view: 'search', query, filter });
        const result = await ytMusicApi.search(query, filter);
        return {
          ok: true,
          query: result.query,
          filter,
          songs: result.tracks.slice(0, 8).map((t) => ({
            id: t.id,
            title: t.title,
            artists: t.artists.map((a) => a.name),
            album: t.album?.name || null,
            duration: t.duration || null,
            url: `/song/${encodeURIComponent(t.id)}`,
          })),
          albums: result.albums.slice(0, 5).map((a) => ({
            id: a.id,
            title: a.title,
            subtitle: a.subtitle,
            url: `/album/${encodeURIComponent(a.id)}`,
          })),
          artists: result.artists.slice(0, 5).map((a) => ({
            id: a.id,
            name: a.title,
            subtitle: a.subtitle,
            url: `/artist/${encodeURIComponent(a.id)}`,
          })),
          playlists: result.playlists.slice(0, 5).map((p) => ({
            id: p.id,
            title: p.title,
            subtitle: p.subtitle,
            url: `/playlist/${encodeURIComponent(p.id)}`,
          })),
        };
      },
    },
    {
      name: 'navigate_music_section',
      description:
        'Navigate Meloori to a public discovery page such as home, songs, albums, artists, playlists, explore, charts, or moods.',
      inputSchema: {
        type: 'object',
        properties: {
          section: {
            type: 'string',
            enum: ['home', 'songs', 'albums', 'artists', 'playlists', 'explore', 'charts', 'moods'],
            description: 'Target public discovery section on Meloori.',
          },
        },
        required: ['section'],
      },
      annotations: { readOnlyHint: true },
      execute: (args) => {
        const section = typeof args.section === 'string' ? args.section.trim() : '';
        if (!VALID_SECTIONS.has(section as ViewRoute['view'])) {
          return {
            ok: false,
            error:
              'Invalid section. Choose one of: home, songs, albums, artists, playlists, explore, charts, moods.',
          };
        }
        callbacks.onNavigate({ view: section } as ViewRoute);
        return {
          ok: true,
          navigatedTo: section === 'home' ? '/' : `/${section}`,
        };
      },
    },
    {
      name: 'open_music_item',
      description: 'Open a public song, album, artist, or playlist detail page on Meloori by its ID.',
      inputSchema: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: ['song', 'album', 'artist', 'playlist'],
            description: 'Type of public catalog page to open.',
          },
          id: {
            type: 'string',
            description: 'Public Meloori song, album, artist, or playlist identifier.',
          },
        },
        required: ['kind', 'id'],
      },
      annotations: { readOnlyHint: true },
      execute: (args) => {
        const kind = typeof args.kind === 'string' ? args.kind.trim() : '';
        const id = typeof args.id === 'string' ? args.id.trim() : '';
        if (!id) {
          return { ok: false, error: 'A non-empty item id is required.' };
        }
        if (kind === 'song' || kind === 'album' || kind === 'artist' || kind === 'playlist') {
          callbacks.onNavigate({ view: kind, id });
          return { ok: true, url: `/${kind}/${encodeURIComponent(id)}` };
        }
        return { ok: false, error: 'kind must be song, album, artist, or playlist.' };
      },
    },
    {
      name: 'play_song',
      description:
        'Search Meloori for a song matching the query and start streaming it in the embedded web audio player.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Song title and optional artist name to search and play.',
          },
        },
        required: ['query'],
      },
      annotations: { readOnlyHint: false },
      execute: async (args) => {
        const query = typeof args.query === 'string' ? args.query.trim() : '';
        if (!query) {
          return { ok: false, error: 'A non-empty song query is required.' };
        }
        const searchRes = await ytMusicApi.search(query, 'song');
        const firstTrack = searchRes.tracks[0];
        if (!firstTrack) {
          return { ok: false, error: `No playable song found for "${query}".` };
        }
        callbacks.onPlayTrack(firstTrack, searchRes.tracks);
        return {
          ok: true,
          playing: {
            id: firstTrack.id,
            title: firstTrack.title,
            artists: firstTrack.artists.map((a) => a.name),
            duration: firstTrack.duration || null,
          },
        };
      },
    },
  ];

  let active = true;

  for (const ctx of targets) {
    for (const tool of tools) {
      try {
        if (active) {
          void Promise.resolve(ctx.registerTool?.(tool)).catch(() => {
            // Ignore unsupported registration errors in experimental environments
          });
        }
      } catch {
        // Ignore synchronous errors from experimental WebMCP shims
      }
    }
  }

  return () => {
    active = false;
    for (const ctx of targets) {
      if (typeof ctx.unregisterTool === 'function') {
        for (const tool of tools) {
          try {
            void Promise.resolve(ctx.unregisterTool(tool.name)).catch(() => {});
          } catch {
            // Ignore cleanup errors
          }
        }
      }
    }
  };
}
