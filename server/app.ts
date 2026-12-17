import express from 'express';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { Innertube, Log, Parser } from 'youtubei.js';
import type {
  AlbumDetailResponse,
  ArtistDetailResponse,
  ArtistRef,
  DownloadCatalogResponse,
  DownloadCategory,
  DownloadProvider,
  DownloadResolveResponse,
  ExploreResponse,
  GenreFeedResponse,
  HomeFeedResponse,
  LyricsResponse,
  MediaCardItem,
  MoodCategory,
  MoodDetailResponse,
  PhonkHubResponse,
  PhonkSubgenreMeta,
  PlaylistDetailResponse,
  SearchFilterType,
  SearchMoreResponse,
  SearchResponse,
  ShelfSection,
  TrackItem,
} from '../src/types/music.ts';

dotenv.config();

// Suppress benign YouTube InnerTube JIT node schema warnings (e.g. TextBadge / LiveBadge)
Log.setLevel(Log.Level.NONE);
Parser.setParserErrorHandler(() => {
  // Handled silently; youtubei.js automatically JIT-generates unknown nodes
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export const IS_VERCEL = Boolean(process.env.VERCEL);

export const IS_TSX_DEV =
  process.env.npm_lifecycle_event === 'dev' ||
  process.execArgv.some((arg) => arg.includes('tsx'));

export function resolveProjectFile(...segments: string[]): string | null {
  const candidates = [
    path.resolve(ROOT_DIR, ...segments),
    path.resolve(process.cwd(), ...segments),
    path.resolve(__dirname, ...segments),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export const IS_PROD =
  IS_VERCEL ||
  process.env.NODE_ENV === 'production' ||
  process.env.npm_lifecycle_event === 'start' ||
  (!IS_TSX_DEV && resolveProjectFile('dist', 'index.html') !== null);

// Simple TTL Cache for live Meloori API responses
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): T {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

// Continuation store for unlimited Search / Genre scrolling
interface ContinuationEntry {
  result: unknown;
  expiresAt: number;
}

const continuations = new Map<string, ContinuationEntry>();
let continuationSeq = 0;

function saveContinuation(result: unknown): string | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const obj = result as Record<string, unknown>;
  if (!obj.has_continuation || typeof obj.getContinuation !== 'function') return undefined;

  if (continuations.size > 150) {
    const firstKey = continuations.keys().next().value;
    if (firstKey) continuations.delete(firstKey);
  }

  const token = `cont_${++continuationSeq}_${Date.now()}`;
  continuations.set(token, {
    result,
    expiresAt: Date.now() + 15 * 60 * 1000,
  });
  return token;
}

function getContinuationEntry(token: string): unknown | null {
  const entry = continuations.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    continuations.delete(token);
    return null;
  }
  return entry.result;
}

const PHONK_SUBGENRES: Array<PhonkSubgenreMeta & { query: string; ccQuery: string }> = [
  {
    slug: 'brazilian-phonk',
    name: 'Brazilian Phonk',
    description: 'Heavy distorted baile basslines, montagem drops, and high-BPM club percussion.',
    bpmRange: '130-160 BPM',
    accent: '#1ED760',
    query: 'brazilian phonk',
    ccQuery: '(brazilian phonk OR montagem OR baile bass)',
  },
  {
    slug: 'drift-phonk',
    name: 'Drift Phonk',
    description: 'Cowbell-driven 808 rhythms and street racing adrenaline.',
    bpmRange: '125-145 BPM',
    accent: '#FF4D6D',
    query: 'drift phonk',
    ccQuery: '(drift phonk OR cowbell phonk OR synth phonk)',
  },
  {
    slug: 'aggressive-phonk',
    name: 'Aggressive Phonk',
    description: 'Overdriven 808s, industrial textures, and raw vocal chops.',
    bpmRange: '135-165 BPM',
    accent: '#EF4444',
    query: 'aggressive phonk',
    ccQuery: '(aggressive phonk OR hard phonk OR industrial bass)',
  },
  {
    slug: 'memphis-phonk',
    name: 'Memphis Phonk',
    description: 'Classic 90s tape-hiss vocal loops, analog drums, and dark southern Bounce.',
    bpmRange: '85-115 BPM',
    accent: '#A855F7',
    query: 'memphis phonk',
    ccQuery: '(memphis phonk OR underground trap instrumental)',
  },
  {
    slug: 'dark-phonk',
    name: 'Dark Phonk',
    description: 'Brooding synths, eerie minor chords, and sub-heavy midnight bass.',
    bpmRange: '110-138 BPM',
    accent: '#6366F1',
    query: 'dark phonk',
    ccQuery: '(dark phonk OR dark synthwave OR dark bass)',
  },
  {
    slug: 'atmospheric-phonk',
    name: 'Atmospheric Phonk',
    description: 'Reverb-drenched pads, dreamy lo-fi cowbells, and chilled bounce.',
    bpmRange: '95-124 BPM',
    accent: '#06B6D4',
    query: 'atmospheric phonk',
    ccQuery: '(atmospheric phonk OR chillwave phonk OR ambient phonk)',
  },
  {
    slug: 'workout-phonk',
    name: 'Workout Phonk',
    description: 'Relentless PR-breaking energy built for gym sets and sprints.',
    bpmRange: '135-165 BPM',
    accent: '#F59E0B',
    query: 'workout phonk',
    ccQuery: '(workout phonk OR gym electronic bass)',
  },
  {
    slug: 'night-drive-phonk',
    name: 'Night Drive Phonk',
    description: 'Neon highway cruisers, smooth sub-bass, and late-night synths.',
    bpmRange: '108-132 BPM',
    accent: '#EC4899',
    query: 'night drive phonk',
    ccQuery: '(night drive phonk OR nightdrive synth)',
  },
  {
    slug: 'slowed-phonk',
    name: 'Slowed Phonk',
    description: 'Slowed and reverbed phonk edits with deep pitch-shifted grooves.',
    bpmRange: '80-112 BPM',
    accent: '#3B82F6',
    query: 'slowed phonk',
    ccQuery: '(slowed reverb OR chill electronic bass)',
  },
  {
    slug: 'viral-phonk',
    name: 'Viral Phonk',
    description: 'Most-played phonk anthems, viral cuts, and global chart crossovers.',
    bpmRange: '120-155 BPM',
    accent: '#10B981',
    query: 'phonk',
    ccQuery: '(phonk OR cyberfunk OR electronic phonk)',
  },
];

const GENRE_CONFIG: Record<string, { title: string; query: string }> = {
  phonk: { title: 'Phonk & Drift', query: 'phonk' },
  'brazilian-phonk': { title: 'Brazilian Phonk', query: 'brazilian phonk' },
  'drift-phonk': { title: 'Drift Phonk', query: 'drift phonk' },
  'aggressive-phonk': { title: 'Aggressive Phonk', query: 'aggressive phonk' },
  'memphis-phonk': { title: 'Memphis Phonk', query: 'memphis phonk' },
  'dark-phonk': { title: 'Dark Phonk', query: 'dark phonk' },
  'atmospheric-phonk': { title: 'Atmospheric Phonk', query: 'atmospheric phonk' },
  'workout-phonk': { title: 'Workout Phonk', query: 'workout phonk' },
  'night-drive-phonk': { title: 'Night Drive Phonk', query: 'night drive phonk' },
  'slowed-phonk': { title: 'Slowed Phonk', query: 'slowed phonk' },
  'viral-phonk': { title: 'Viral Phonk', query: 'phonk' },
  funk: { title: 'Funk & Groove', query: 'baile funk' },
  edm: { title: 'EDM & Festival', query: 'edm electronic' },
  'hip-hop': { title: 'Hip-Hop & Trap', query: 'hip hop trap' },
  rap: { title: 'Rap & Bars', query: 'rap hip hop' },
  electronic: { title: 'Electronic & Dance', query: 'electronic dance' },
  pop: { title: 'Pop Hits', query: 'pop music' },
  bollywood: { title: 'Bollywood Hits', query: 'bollywood' },
  lofi: { title: 'Lo-Fi & Chill', query: 'lofi chill' },
  'slowed-reverb': { title: 'Slowed + Reverb', query: 'slowed reverb' },
  instrumental: { title: 'Instrumental', query: 'instrumental beats' },
  workout: { title: 'Workout & Gym', query: 'workout gym' },
  desi: { title: 'Bollywood & Desi', query: 'bollywood punjabi' },
  rock: { title: 'Rock & Alt', query: 'rock alternative' },
  rnb: { title: 'R&B & Soul', query: 'rnb soul' },
};

let ytPromise: Promise<Innertube> | null = null;
let ytStreamPromise: Promise<Innertube> | null = null;
let youtubePlayerBlockedUntil = 0;
let youtubeNextBlockedUntil = 0;

async function getYouTubeClient(): Promise<Innertube> {
  if (!ytPromise) {
    ytPromise = Innertube.create({
      lang: 'en',
      location: 'US',
      retrieve_player: false,
    }).catch((err) => {
      ytPromise = null;
      throw err;
    });
  }
  return ytPromise;
}

async function getStreamYouTubeClient(): Promise<Innertube> {
  if (!ytStreamPromise) {
    const ytCookie = (process.env.YT_COOKIE || '').trim();
    ytStreamPromise = Innertube.create({
      lang: 'en',
      location: 'US',
      retrieve_player: true,
      ...(ytCookie ? { cookie: ytCookie } : {}),
    }).catch((err) => {
      ytStreamPromise = null;
      throw err;
    });
  }
  return ytStreamPromise;
}

interface ResolvedAudioStream {
  url: string;
  mimeType: string;
  contentLength: number | null;
  source: 'youtube' | 'saavn' | 'audius' | 'archive' | 'podcast';
}

interface StoredDirectAudio {
  track: TrackItem;
  url: string;
  mimeType: string;
  fileSizeBytes: number | null;
  format: string;
  provider: string;
  category: string;
  identifier?: string;
}

const directAudioRegistry = new Map<string, StoredDirectAudio>();

function registerDirectAudio(id: string, entry: StoredDirectAudio): void {
  if (directAudioRegistry.size >= 2500) {
    const oldest = directAudioRegistry.keys().next().value;
    if (oldest) directAudioRegistry.delete(oldest);
  }
  directAudioRegistry.set(id, entry);
}

const STREAM_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{6,120}$/;
const MAX_VERCEL_CHUNK_BYTES = 1572864; // 1.5 MB per range chunk (safe under Vercel 4.5 MB response cap)
const NSFW_FILTER_RE = /\b(nsfw|porn|xxx|erotic|hentai|sex\s+tape|hardcore)\b/i;

function isSafePublicMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^\[?(fe80|fc00|fd00):/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isAllowedMediaStreamUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'googlevideo.com' ||
      host.endsWith('.googlevideo.com') ||
      host === 'saavncdn.com' ||
      host.endsWith('.saavncdn.com') ||
      host === 'archive.org' ||
      host.endsWith('.archive.org') ||
      host === 'audius.co' ||
      host.endsWith('.audius.co')
    );
  } catch {
    return false;
  }
}

function getStreamUrlExpiryMs(rawUrl: string): number {
  try {
    const parsed = new URL(rawUrl);
    const expireSec = Number.parseInt(parsed.searchParams.get('expire') || '', 10);
    if (Number.isFinite(expireSec) && expireSec > 0) {
      return expireSec * 1000;
    }
  } catch {
    // Fallback TTL below
  }
  return Date.now() + 20 * 60 * 1000;
}

function cleanMatchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(
      /\([^)]*(official|video|audio|lyrics|lyric|hd|4k|live|visualizer|mv|remaster|feat\.?|ft\.?|from\s|original|soundtrack|motion picture|bonus|explicit|clean)[^)]*\)/gi,
      ' '
    )
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\|\|.*$/g, ' ')
    .replace(/\|.*$/g, ' ')
    .replace(/\b(official music video|official video|official audio|lyrical video|lyric video|full video|full audio|full song)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const EXPLICIT_AI_MUSIC_RE =
  /(?:\b(?:ai\s+(?:cover|song|music|version|remix|vocal|vocals|generated|singer|voice)|suno\s+ai|udio\s+ai|ai[- ]generated\s+(?:song|music|track|audio))\b)/i;

function isExplicitAiMusic(...fields: Array<string | undefined>): boolean {
  return fields.some((f) => typeof f === 'string' && EXPLICIT_AI_MUSIC_RE.test(f));
}

function isUpstreamRateLimitedError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.message} ${String((err as { info?: unknown }).info || '')}`
      : String(err || '');
  return /status code 403|status code 429|automated queries|Too Many Requests/i.test(msg);
}

async function fetchYouTubeOEmbedMetadata(
  videoId: string
): Promise<{ title: string; artist: string } | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: unknown; author_name?: unknown };
    const title = typeof data.title === 'string' ? data.title.trim() : '';
    const artist = typeof data.author_name === 'string' ? data.author_name.trim() : '';
    return title ? { title, artist } : null;
  } catch {
    return null;
  }
}

interface CandidateMatchTarget {
  cleanTitle: string;
  cleanArtist: string;
  requireArtist: boolean;
}

function scoreSingleTarget(
  target: CandidateMatchTarget,
  candTitleRaw: string,
  candArtistsRaw: string
): number {
  const cTitle = cleanMatchText(candTitleRaw);
  const cTitleNoParen = cleanMatchText(candTitleRaw.replace(/\([^)]*\)/g, ' '));
  const cArtists = cleanMatchText(candArtistsRaw);
  if (!cTitle || !target.cleanTitle) return -1;

  const titleTokens = target.cleanTitle.split(' ').filter((w) => w.length >= 2);
  const artistTokens = target.cleanArtist.split(' ').filter((w) => w.length >= 2);
  if (titleTokens.length === 0) return -1;

  const exactTitle = cTitle === target.cleanTitle || cTitleNoParen === target.cleanTitle;
  const matchedOnFull = titleTokens.filter((w) => cTitle.includes(w)).length;
  const matchedOnNoParen = titleTokens.filter((w) => cTitleNoParen.includes(w)).length;
  const titleRatio = Math.max(matchedOnFull, matchedOnNoParen) / titleTokens.length;

  if (!exactTitle && titleRatio < 0.75) return -1;

  const artistMatch =
    artistTokens.length > 0 && artistTokens.some((a) => cArtists.includes(a));
  if (target.requireArtist && artistTokens.length > 0 && !artistMatch) return -1;

  const candWordCount = (cTitleNoParen || cTitle).split(' ').filter(Boolean).length;
  const targetWordCount = target.cleanTitle.split(' ').filter(Boolean).length;
  const extraWordsPenalty = Math.abs(candWordCount - targetWordCount) > 3 ? -1.5 : 0;

  return (exactTitle ? 5 : titleRatio * 3) + (artistMatch ? 3 : 0) + extraWordsPenalty;
}

function scoreAudioCandidate(
  targets: CandidateMatchTarget[],
  candTitleRaw: string,
  candArtistsRaw: string
): number {
  let best = -1;
  for (const target of targets) {
    const score = scoreSingleTarget(target, candTitleRaw, candArtistsRaw);
    if (score > best) best = score;
  }
  return best;
}

function buildSaavnMatchPlan(
  rawTitle: string,
  rawArtist: string,
  fromOembed: boolean
): { searchQuery: string; targets: CandidateMatchTarget[] } | null {
  if (!fromOembed) {
    const primarySegment = rawTitle.split(/\s*(?:\|\||\|)\s*/)[0] || rawTitle;
    const dashParts = primarySegment.split(/\s+-\s+/).map((s) => cleanMatchText(s.replace(/\([^)]*\)/g, ' '))).filter(Boolean);
    const cleanTitle = cleanMatchText(primarySegment.replace(/\([^)]*\)/g, ' ')) || cleanMatchText(rawTitle);
    const cleanArtist = cleanMatchText(rawArtist.replace(/\s*-\s*topic$/i, ''));
    let finalTitle = cleanTitle;
    if (cleanArtist && finalTitle.startsWith(`${cleanArtist} `)) {
      finalTitle = finalTitle.slice(cleanArtist.length).trim();
    }
    if (!finalTitle || finalTitle.length < 2) return null;
    const targets: CandidateMatchTarget[] = [
      {
        cleanTitle: finalTitle,
        cleanArtist,
        requireArtist: Boolean(cleanArtist),
      },
    ];
    if (dashParts.length >= 2 && dashParts[0].length >= 2 && dashParts[1].length >= 2) {
      targets.push({ cleanTitle: dashParts[0], cleanArtist: dashParts[1], requireArtist: true });
      targets.push({ cleanTitle: dashParts[1], cleanArtist: dashParts[0], requireArtist: true });
    }
    if (cleanArtist) {
      targets.push({ cleanTitle: finalTitle, cleanArtist, requireArtist: false });
    }
    return {
      searchQuery: `${dashParts[0] || finalTitle} ${cleanArtist || dashParts[1] || ''}`.trim(),
      targets,
    };
  }

  // Parse YouTube oEmbed titles such as:
  // "Song - Artist | Cast | Official Video" or "Artist - Song / OtherLang" or "✓ Song | Artist | Label"
  const latinPart = rawTitle.split(/\s+\/\s+/)[0] || rawTitle;
  const segments = latinPart
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
  const head = segments[0] || latinPart;

  const segmentArtistRaw = segments
    .slice(1, 3)
    .find(
      (seg) =>
        seg.length >= 2 &&
        seg.length <= 60 &&
        !/official|video|audio|song|music|20\d\d|new|latest|hd|4k/i.test(seg)
    );
  const cleanedChannel = cleanMatchText(
    rawArtist
      .replace(/\s*-\s*topic$/i, '')
      .replace(/(official|vevo|records|productions|entertainment|studios)/gi, ' ')
  );
  const segmentArtist = cleanMatchText(segmentArtistRaw || '');

  const dashSplit = head.split(/\s+-\s+/).map((s) => cleanMatchText(s.replace(/\([^)]*\)/g, ' ')));
  if (dashSplit.length >= 2 && dashSplit[0].length >= 2 && dashSplit[1].length >= 2) {
    const left = dashSplit[0];
    const right = dashSplit[1];
    return {
      searchQuery: `${left} ${right}`.trim(),
      targets: [
        { cleanTitle: left, cleanArtist: right, requireArtist: true },
        { cleanTitle: right, cleanArtist: left, requireArtist: true },
        ...(cleanedChannel
          ? [
              { cleanTitle: left, cleanArtist: cleanedChannel, requireArtist: true },
              { cleanTitle: right, cleanArtist: cleanedChannel, requireArtist: true },
            ]
          : []),
      ],
    };
  }

  const cleanHead = cleanMatchText(head.replace(/\([^)]*\)/g, ' ')) || cleanMatchText(head);
  if (!cleanHead || cleanHead.length < 2) return null;

  const bestArtist = segmentArtist || cleanedChannel;
  return {
    searchQuery: `${cleanHead} ${bestArtist}`.trim(),
    targets: [
      ...(segmentArtist ? [{ cleanTitle: cleanHead, cleanArtist: segmentArtist, requireArtist: true }] : []),
      { cleanTitle: cleanHead, cleanArtist: bestArtist, requireArtist: false },
    ],
  };
}

const PLACEHOLDER_ARTIST_NAMES = new Set([
  'meloori',
  'meloori artist',
  'unknown artist',
  'various artists',
]);

async function resolveSaavnAudioStream(
  videoId: string,
  titleHint?: string,
  artistHint?: string
): Promise<ResolvedAudioStream | null> {
  let rawTitle = (titleHint || '').trim();
  let rawArtist = (artistHint || '').trim();
  if (PLACEHOLDER_ARTIST_NAMES.has(rawArtist.toLowerCase())) {
    rawArtist = '';
  }
  let fromOembed = false;

  if (!rawTitle || !rawArtist) {
    const oembed = await fetchYouTubeOEmbedMetadata(videoId);
    if (oembed) {
      if (!rawTitle) {
        rawTitle = oembed.title;
        if (!rawArtist) rawArtist = oembed.artist;
        fromOembed = true;
      } else if (!rawArtist && oembed.artist) {
        const cleanedAuthor = oembed.artist.replace(/\s*-\s*topic$/i, '').trim();
        if (cleanedAuthor && !/records|productions|vevo|official|entertainment|music|tv/i.test(cleanedAuthor)) {
          rawArtist = cleanedAuthor;
        }
      }
    }
  }

  const plan = buildSaavnMatchPlan(rawTitle, rawArtist, fromOembed);
  if (!plan) return null;

  const searchQuery = encodeURIComponent(plan.searchQuery);

  // 1. Primary JioSaavn JSON search
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const res = await fetch(
      `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${searchQuery}`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as {
        data?: {
          results?: Array<{
            name?: string;
            primaryArtists?: string;
            downloadUrl?: Array<{ quality?: string; link?: string }>;
          }>;
        };
      };
      const results = Array.isArray(json?.data?.results) ? json.data.results : [];
      let bestUrl = '';
      let bestScore = -1;

      for (const item of results.slice(0, 6)) {
        const score = scoreAudioCandidate(
          plan.targets,
          String(item.name || ''),
          String(item.primaryArtists || '')
        );
        if (score <= bestScore) continue;
        const dl = Array.isArray(item.downloadUrl) ? item.downloadUrl : [];
        const picked =
          dl.find((d) => d.quality === '320kbps')?.link ||
          dl.find((d) => d.quality === '160kbps')?.link ||
          dl[dl.length - 1]?.link ||
          '';
        if (picked && isAllowedMediaStreamUrl(picked)) {
          bestScore = score;
          bestUrl = picked;
        }
      }

      if (bestUrl) {
        let contentLength: number | null = null;
        try {
          const head = await fetch(bestUrl, { method: 'HEAD' });
          const len = Number.parseInt(head.headers.get('content-length') || '', 10);
          if (Number.isFinite(len) && len > 0) contentLength = len;
        } catch {
          // Optional metadata
        }
        return {
          url: bestUrl,
          mimeType: 'audio/mp4',
          contentLength,
          source: 'saavn',
        };
      }
    }
  } catch {
    // Fall through to official JioSaavn endpoint
  }

  // 2. Official JioSaavn API fallback (song.getDetails + song.generateAuthToken)
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const searchRes = await fetch(
      `https://www.jiosaavn.com/api.php?__call=search.getResults&q=${searchQuery}&_format=json&_marker=0&includeMetaTags=1&ctx=web6dot0&n=5`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: ctrl.signal,
      }
    );
    clearTimeout(timer);
    if (!searchRes.ok) return null;

    const searchJson = (await searchRes.json()) as {
      results?: Array<{ id?: string; title?: string; song?: string }>;
    };
    const pids = (searchJson.results || [])
      .slice(0, 4)
      .map((r) => r.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    if (pids.length === 0) return null;

    const detailsRes = await fetch(
      `https://www.jiosaavn.com/api.php?__call=song.getDetails&pids=${encodeURIComponent(pids.join(','))}&_format=json&_marker=0&ctx=web6dot0`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    );
    if (!detailsRes.ok) return null;

    const detailsJson = (await detailsRes.json()) as {
      songs?: Array<{ song?: string; primary_artists?: string; encrypted_media_url?: string }>;
    } & Record<string, { song?: string; primary_artists?: string; encrypted_media_url?: string }>;

    const items = Array.isArray(detailsJson.songs)
      ? detailsJson.songs
      : pids.map((pid) => detailsJson[pid]).filter(Boolean);

    let bestEncrypted = '';
    let bestScore = -1;
    for (const item of items) {
      if (!item?.encrypted_media_url) continue;
      const score = scoreAudioCandidate(
        plan.targets,
        String(item.song || ''),
        String(item.primary_artists || '')
      );
      if (score > bestScore) {
        bestScore = score;
        bestEncrypted = item.encrypted_media_url;
      }
    }
    if (!bestEncrypted) return null;

    const authRes = await fetch(
      `https://www.jiosaavn.com/api.php?__call=song.generateAuthToken&url=${encodeURIComponent(bestEncrypted)}&bitrate=320&api_version=4&_format=json&ctx=web6dot0&_marker=0`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    );
    if (!authRes.ok) return null;
    const authJson = (await authRes.json()) as { auth_url?: string };
    if (!authJson.auth_url) return null;

    const parsed = new URL(authJson.auth_url);
    const directAacUrl = `https://aac.saavncdn.com${parsed.pathname}`;
    if (!isAllowedMediaStreamUrl(directAacUrl)) return null;

    let contentLength: number | null = null;
    try {
      const head = await fetch(directAacUrl, { method: 'HEAD' });
      const len = Number.parseInt(head.headers.get('content-length') || '', 10);
      if (Number.isFinite(len) && len > 0) contentLength = len;
    } catch {
      // Optional metadata
    }
    return {
      url: directAacUrl,
      mimeType: 'audio/mp4',
      contentLength,
      source: 'saavn',
    };
  } catch {
    return null;
  }
}

async function tryResolveYouTubeDirectStream(
  videoId: string,
  cacheKey: string
): Promise<ResolvedAudioStream | null> {
  if (Date.now() < youtubePlayerBlockedUntil) {
    return null;
  }

  try {
    const yt = await getStreamYouTubeClient();
    const clientOrder = ['IOS', 'ANDROID_VR'] as const;

    for (const client of clientOrder) {
      try {
        const info = await Promise.race([
          yt.getBasicInfo(videoId, { client }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('YouTube player lookup timeout')), 3500)
          ),
        ]);
        const status = info.playability_status?.status;
        if (status && status !== 'OK' && status !== 'LIVE_STREAM_OFFLINE') {
          continue;
        }

        const adaptive = Array.isArray(info.streaming_data?.adaptive_formats)
          ? info.streaming_data.adaptive_formats
          : [];
        const audioFormats = adaptive.filter(
          (fmt) => typeof fmt.mime_type === 'string' && fmt.mime_type.startsWith('audio/')
        );
        if (audioFormats.length === 0) continue;

        const mp4Formats = audioFormats
          .filter((f) => f.mime_type.includes('audio/mp4'))
          .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
        const webmFormats = audioFormats
          .filter((f) => !f.mime_type.includes('audio/mp4'))
          .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

        const preferred =
          mp4Formats.find((f) => (f.bitrate || 0) <= 192000) ||
          mp4Formats[0] ||
          webmFormats.find((f) => (f.bitrate || 0) <= 192000) ||
          webmFormats[0];

        if (!preferred) continue;

        const decipheredUrl = await preferred.decipher(yt.session.player);
        if (typeof decipheredUrl !== 'string' || !isAllowedMediaStreamUrl(decipheredUrl)) {
          continue;
        }

        const contentLength =
          typeof preferred.content_length === 'number' &&
          Number.isFinite(preferred.content_length) &&
          preferred.content_length > 0
            ? preferred.content_length
            : null;

        const baseMime = preferred.mime_type.split(';')[0]?.trim() || 'audio/mp4';
        const resolved: ResolvedAudioStream = {
          url: decipheredUrl,
          mimeType: baseMime,
          contentLength,
          source: 'youtube',
        };

        const expiryMs = getStreamUrlExpiryMs(decipheredUrl);
        const ttlMs = Math.max(60_000, Math.min(25 * 60 * 1000, expiryMs - Date.now() - 90_000));
        return setCached(cacheKey, resolved, ttlMs);
      } catch (err) {
        if (isUpstreamRateLimitedError(err)) {
          youtubePlayerBlockedUntil = Date.now() + 10 * 60 * 1000;
          break;
        }
      }
    }
  } catch (err) {
    if (isUpstreamRateLimitedError(err)) {
      youtubePlayerBlockedUntil = Date.now() + 10 * 60 * 1000;
    }
  }
  return null;
}

async function resolveAudiusAudioStream(
  titleHint?: string,
  artistHint?: string
): Promise<ResolvedAudioStream | null> {
  const rawTitle = cleanMatchText(titleHint || '');
  const rawArtist = cleanMatchText(artistHint || '');
  if (!rawTitle || rawTitle.length < 2) return null;

  const q = [rawTitle, rawArtist].filter(Boolean).join(' ').trim();
  const plan = buildSaavnMatchPlan(rawTitle, rawArtist, false);
  if (!plan) return null;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const res = await fetch(
      `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=meloori`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;

    const json = (await res.json()) as {
      data?: Array<{
        id?: string;
        title?: string;
        is_streamable?: boolean;
        user?: { name?: string };
      }>;
    };
    const items = (json.data || []).filter(
      (item) => item.is_streamable !== false && typeof item.id === 'string' && typeof item.title === 'string'
    );
    let bestId = '';
    let bestScore = -1;
    for (const item of items.slice(0, 8)) {
      const score = scoreAudioCandidate(
        plan.targets,
        String(item.title || ''),
        String(item.user?.name || '')
      );
      if (score > bestScore) {
        bestScore = score;
        bestId = String(item.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      }
    }

    if (!bestId || bestScore < 42) return null;
    const streamUrl = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(bestId)}/stream?app_name=meloori`;
    let contentLength: number | null = null;
    let mimeType = 'audio/mpeg';
    try {
      const head = await fetch(streamUrl, { method: 'HEAD', redirect: 'follow' });
      const len = Number.parseInt(head.headers.get('content-length') || '', 10);
      if (Number.isFinite(len) && len > 0) contentLength = len;
      const ctype = head.headers.get('content-type')?.split(';')[0]?.trim();
      if (ctype && ctype.startsWith('audio/')) mimeType = ctype;
    } catch {
      // Optional metadata
    }
    return {
      url: streamUrl,
      mimeType,
      contentLength,
      source: 'audius',
    };
  } catch {
    return null;
  }
}

async function resolveAudioStreamForVideo(
  videoId: string,
  forceRefresh = false,
  titleHint?: string,
  artistHint?: string,
  skipYouTube = false
): Promise<ResolvedAudioStream | null> {
  const cacheKey = `audio-stream-url:${videoId}`;
  if (!forceRefresh) {
    const cached = getCached<ResolvedAudioStream>(cacheKey);
    if (cached && isAllowedMediaStreamUrl(cached.url) && (!skipYouTube || cached.source !== 'youtube')) {
      return cached;
    }
  } else {
    cache.delete(cacheKey);
  }

  // Run fast direct audio lookup in parallel with a single bounded YouTube player check
  // so tracks resolve in < 1s when YouTube blocks datacenter IPs instead of stalling 40s.
  const saavnPromise = resolveSaavnAudioStream(videoId, titleHint, artistHint).catch(() => null);
  const ytPromiseDirect = skipYouTube
    ? Promise.resolve(null)
    : tryResolveYouTubeDirectStream(videoId, cacheKey);

  const saavnStream = await saavnPromise;
  if (saavnStream && isAllowedMediaStreamUrl(saavnStream.url)) {
    return setCached(cacheKey, saavnStream, 20 * 60 * 1000);
  }

  const ytStream = await ytPromiseDirect;
  if (ytStream && isAllowedMediaStreamUrl(ytStream.url)) {
    return ytStream;
  }

  if (titleHint) {
    const audiusStream = await resolveAudiusAudioStream(titleHint, artistHint).catch(() => null);
    if (audiusStream && isAllowedMediaStreamUrl(audiusStream.url)) {
      return setCached(cacheKey, audiusStream, 20 * 60 * 1000);
    }
  }

  return null;
}

function extractText(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.text === 'string') return obj.text;
    if (Array.isArray(obj.runs)) {
      return obj.runs
        .map((r) => (r && typeof r === 'object' ? String((r as Record<string, unknown>).text ?? '') : ''))
        .join('');
    }
    if (typeof obj.simpleText === 'string') return obj.simpleText;
  }
  return '';
}

function upgradeThumbnailUrl(url: string, size = 544): string {
  if (!url) return '';
  if (url.startsWith('//')) url = `https:${url}`;
  // Upgrade Googleusercontent square sizes for sharp album art
  if (url.includes('googleusercontent.com') || url.includes('ggpht.com')) {
    return url.replace(/=w\d+-h\d+([^&]*)/, `=w${size}-h${size}$1`);
  }
  return url;
}

function extractThumbnail(item: unknown, size = 544): string {
  if (!item || typeof item !== 'object') return '';
  const obj = item as Record<string, unknown>;

  const candidates: Array<Array<{ url?: string; width?: number }>> = [];

  if (Array.isArray(obj.thumbnails)) {
    candidates.push(obj.thumbnails as Array<{ url?: string; width?: number }>);
  }
  if (obj.thumbnail && typeof obj.thumbnail === 'object') {
    const t = obj.thumbnail as Record<string, unknown>;
    if (Array.isArray(t.contents)) candidates.push(t.contents as Array<{ url?: string; width?: number }>);
    if (Array.isArray(t.thumbnails)) candidates.push(t.thumbnails as Array<{ url?: string; width?: number }>);
  }
  if (Array.isArray(obj.thumbnail)) {
    candidates.push(obj.thumbnail as Array<{ url?: string; width?: number }>);
  }
  if (obj.thumbnailRenderer && typeof obj.thumbnailRenderer === 'object') {
    const tr = obj.thumbnailRenderer as Record<string, unknown>;
    const mtr = tr.musicThumbnailRenderer as Record<string, unknown> | undefined;
    const thumbs = (mtr?.thumbnail as Record<string, unknown> | undefined)?.thumbnails;
    if (Array.isArray(thumbs)) candidates.push(thumbs as Array<{ url?: string; width?: number }>);
  }

  for (const list of candidates) {
    if (list.length > 0) {
      const sorted = [...list].sort((a, b) => (b.width || 0) - (a.width || 0));
      const best = sorted[0]?.url || list[0]?.url;
      if (best) return upgradeThumbnailUrl(best, size);
    }
  }
  return '';
}

function extractArtists(item: Record<string, unknown>): ArtistRef[] {
  const rawList = Array.isArray(item.artists)
    ? item.artists
    : Array.isArray(item.authors)
      ? item.authors
      : [];

  const parsed: ArtistRef[] = [];
  for (const a of rawList) {
    if (!a || typeof a !== 'object') continue;
    const artistObj = a as Record<string, unknown>;
    const name = extractText(artistObj.name || artistObj.text);
    const channelId =
      typeof artistObj.channel_id === 'string'
        ? artistObj.channel_id
        : typeof (artistObj.endpoint as Record<string, unknown> | undefined)?.payload === 'object'
          ? String(
              ((artistObj.endpoint as Record<string, unknown>).payload as Record<string, unknown>)?.browseId || ''
            )
          : undefined;
    if (name) {
      parsed.push({ name, id: channelId || undefined });
    }
  }

  if (parsed.length > 0) return parsed;

  if (item.author && typeof item.author === 'object') {
    const auth = item.author as Record<string, unknown>;
    const name = extractText(auth.name);
    if (name) {
      return [
        {
          name,
          id: typeof auth.channel_id === 'string' ? auth.channel_id : undefined,
        },
      ];
    }
  }

  const subtitle = extractText(item.subtitle);
  if (subtitle) {
    const firstPart = subtitle.split('•')[0]?.trim();
    if (firstPart && !/^\d+:\d+$/.test(firstPart) && !['Song', 'Video', 'Album', 'Single'].includes(firstPart)) {
      return [{ name: firstPart }];
    }
  }

  // Fallback to flex_columns[1]
  if (Array.isArray(item.flex_columns) && item.flex_columns[1]) {
    const col1 = item.flex_columns[1] as Record<string, unknown>;
    const colTitle = col1.title as Record<string, unknown> | undefined;
    if (colTitle && Array.isArray(colTitle.runs)) {
      const artistRuns: ArtistRef[] = [];
      for (const run of colTitle.runs as Array<Record<string, unknown>>) {
        const browseId = String(
          ((run.endpoint as Record<string, unknown> | undefined)?.payload as Record<string, unknown> | undefined)
            ?.browseId || ''
        );
        const text = extractText(run.text).trim();
        if (text && text !== '•' && text !== ',' && text !== '&' && browseId.startsWith('UC')) {
          artistRuns.push({ name: text, id: browseId });
        }
      }
      if (artistRuns.length > 0) return artistRuns;
    }
    const rawSub = extractText(col1.title);
    if (rawSub) {
      const parts = rawSub.split('•').map((s) => s.trim()).filter(Boolean);
      const candidate = parts.find((p) => !['Song', 'Video'].includes(p) && !/^\d+:\d+$/.test(p));
      if (candidate) return [{ name: candidate }];
    }
  }

  return [{ name: 'Meloori' }];
}

function normalizeTrack(raw: unknown, fallbackThumb = '', fallbackAlbum?: { id?: string; name: string }): TrackItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;

  const videoId =
    (typeof item.id === 'string' ? item.id : '') ||
    (typeof item.video_id === 'string' ? item.video_id : '') ||
    String(
      ((item.endpoint as Record<string, unknown> | undefined)?.payload as Record<string, unknown> | undefined)
        ?.videoId || ''
    );

  if (!videoId || videoId.length < 6) return null;

  const title = extractText(item.title || item.name) || 'Untitled Track';
  const artists = extractArtists(item);
  const subtitle = extractText(item.subtitle);
  if (isExplicitAiMusic(title, subtitle, ...artists.map((a) => a.name))) {
    return null;
  }

  let album: { id?: string; name: string } | undefined = fallbackAlbum;
  if (item.album && typeof item.album === 'object') {
    const alb = item.album as Record<string, unknown>;
    const albName = extractText(alb.name || alb.title);
    if (albName) {
      album = {
        name: albName,
        id: typeof alb.id === 'string' ? alb.id : undefined,
      };
    }
  }

  let duration = '';
  let durationSeconds: number | undefined;
  if (item.duration && typeof item.duration === 'object') {
    const dur = item.duration as Record<string, unknown>;
    duration = extractText(dur.text);
    if (typeof dur.seconds === 'number') durationSeconds = dur.seconds;
  } else if (typeof item.duration === 'string') {
    duration = item.duration;
  }

  const thumbnail = extractThumbnail(item, 544) || fallbackThumb;
  const itemType = item.item_type === 'video' ? 'video' : 'song';
  const views = extractText(item.views);

  return {
    id: videoId,
    title,
    artists,
    album,
    duration: duration || undefined,
    durationSeconds,
    thumbnail,
    subtitle: subtitle || undefined,
    itemType,
    views: views || undefined,
    sourceProvider: 'youtube',
    externalUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
  };
}

function normalizeCard(raw: unknown): MediaCardItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;

  const endpointPayload = (item.endpoint as Record<string, unknown> | undefined)?.payload as
    | Record<string, unknown>
    | undefined;

  const id =
    (typeof item.id === 'string' && item.id) ||
    (typeof endpointPayload?.browseId === 'string' && endpointPayload.browseId) ||
    (typeof endpointPayload?.videoId === 'string' && endpointPayload.videoId) ||
    '';

  if (!id) return null;

  const title = extractText(item.title || item.name);
  if (!title) return null;

  const artists = extractArtists(item);
  const subtitleText = extractText(item.subtitle);
  if (isExplicitAiMusic(title, subtitleText, ...artists.map((a) => a.name))) {
    return null;
  }

  const rawType = String(item.item_type || '').toLowerCase();
  let itemType: MediaCardItem['itemType'] = 'playlist';
  if (rawType === 'album' || id.startsWith('MPRE')) itemType = 'album';
  else if (rawType === 'artist' || id.startsWith('UC')) itemType = 'artist';
  else if (rawType === 'video') itemType = 'video';
  else if (rawType === 'song' || (!id.startsWith('VL') && !id.startsWith('PL') && !id.startsWith('RD') && !id.startsWith('UC') && !id.startsWith('MPRE') && id.length === 11)) {
    itemType = rawType === 'video' ? 'video' : 'song';
  }

  const authorText = item.author && typeof item.author === 'object' ? extractText((item.author as Record<string, unknown>).name) : '';
  const year = extractText(item.year);

  let subtitle = subtitleText;
  if (!subtitle) {
    if (itemType === 'album') {
      subtitle = [artists.map((a) => a.name).join(', '), year].filter(Boolean).join(' · ') || 'Album';
    } else if (itemType === 'artist') {
      subtitle = extractText(item.subscribers) || 'Artist';
    } else if (itemType === 'playlist') {
      subtitle = authorText || extractText(item.item_count) || 'Playlist';
    } else {
      subtitle = artists.map((a) => a.name).join(', ');
    }
  }

  const thumbnail = extractThumbnail(item, 544);

  return {
    id,
    title,
    subtitle,
    thumbnail,
    itemType,
    year: year || undefined,
    artists,
  };
}

function normalizeSectionList(sections: unknown[]): ShelfSection[] {
  const result: ShelfSection[] = [];

  for (const sec of sections) {
    if (!sec || typeof sec !== 'object') continue;
    const s = sec as Record<string, unknown>;
    if (s.type === 'MusicTasteBuilderShelf') continue;

    const title = extractText((s.header as Record<string, unknown> | undefined)?.title || s.title);
    const contents = Array.isArray(s.contents) ? s.contents : [];
    if (!title || contents.length === 0) continue;

    // Check if Moods & genres navigation buttons
    if ((contents[0] as Record<string, unknown> | undefined)?.type === 'MusicNavigationButton') {
      const moods: MoodCategory[] = [];
      for (const btn of contents) {
        const b = btn as Record<string, unknown>;
        const label = extractText(b.button_text);
        const payload = (b.endpoint as Record<string, unknown> | undefined)?.payload as
          | Record<string, unknown>
          | undefined;
        const browseId = String(payload?.browseId || '');
        const params = String(payload?.params || '');
        if (label && browseId) {
          moods.push({ title: label, browseId, params });
        }
      }
      if (moods.length > 0) {
        result.push({ title, kind: 'moods', moods });
      }
      continue;
    }

    const firstType = String((contents[0] as Record<string, unknown> | undefined)?.item_type || '');
    const isTrackShelf =
      firstType === 'song' ||
      firstType === 'video' ||
      (contents[0] as Record<string, unknown> | undefined)?.type === 'MusicResponsiveListItem';

    if (isTrackShelf) {
      const tracks = contents
        .map((c) => normalizeTrack(c))
        .filter((t): t is TrackItem => t !== null);
      if (tracks.length > 0) {
        result.push({ title, kind: 'tracks', tracks });
      }
    } else {
      const cards = contents
        .map((c) => normalizeCard(c))
        .filter((c): c is MediaCardItem => c !== null);
      if (cards.length > 0) {
        result.push({ title, kind: 'cards', cards });
      }
    }
  }

  return result;
}

function normalizeRawBrowseItem(raw: Record<string, unknown>): MediaCardItem | null {
  const twoRow = raw.musicTwoRowItemRenderer as Record<string, unknown> | undefined;
  if (!twoRow) return null;

  const title = extractText(twoRow.title);
  const subtitle = extractText(twoRow.subtitle);
  const nav = twoRow.navigationEndpoint as Record<string, unknown> | undefined;
  const browseId = String((nav?.browseEndpoint as Record<string, unknown> | undefined)?.browseId || '');
  const videoId = String((nav?.watchEndpoint as Record<string, unknown> | undefined)?.videoId || '');
  const id = browseId || videoId;
  if (!id || !title) return null;

  const thumbs = (
    ((twoRow.thumbnailRenderer as Record<string, unknown> | undefined)?.musicThumbnailRenderer as Record<string, unknown> | undefined)
      ?.thumbnail as Record<string, unknown> | undefined
  )?.thumbnails as Array<{ url?: string; width?: number }> | undefined;

  let thumbnail = '';
  if (Array.isArray(thumbs) && thumbs.length > 0) {
    const sorted = [...thumbs].sort((a, b) => (b.width || 0) - (a.width || 0));
    thumbnail = upgradeThumbnailUrl(sorted[0]?.url || '', 544);
  }

  let itemType: MediaCardItem['itemType'] = 'playlist';
  if (browseId.startsWith('MPRE')) itemType = 'album';
  else if (browseId.startsWith('UC')) itemType = 'artist';
  else if (videoId) itemType = 'song';

  return {
    id,
    title,
    subtitle: subtitle || (itemType === 'playlist' ? 'Playlist' : ''),
    thumbnail,
    itemType,
  };
}

const COMPRESSIBLE_CONTENT_TYPE =
  /^(?:text\/|application\/(?:javascript|json|xml|manifest\+json|xhtml\+xml|ld\+json)|image\/svg\+xml)/i;

function createCompressionMiddleware(): express.RequestHandler {
  return (req, res, next) => {
    if (req.method === 'HEAD') return next();
    const accept = String(req.headers['accept-encoding'] || '');
    const encoding: 'br' | 'gzip' | null = /\bbr\b/i.test(accept)
      ? 'br'
      : /\bgzip\b/i.test(accept)
        ? 'gzip'
        : null;
    if (!encoding) return next();

    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    let decided = false;
    let compressor: zlib.BrotliCompress | zlib.Gzip | null = null;

    const init = () => {
      if (decided) return;
      decided = true;

      if (
        res.headersSent ||
        res.statusCode === 204 ||
        res.statusCode === 304 ||
        res.getHeader('content-encoding')
      ) {
        return;
      }

      const cacheControl = String(res.getHeader('cache-control') || '');
      if (/no-transform/i.test(cacheControl)) return;

      const contentType = String(res.getHeader('content-type') || '');
      if (!COMPRESSIBLE_CONTENT_TYPE.test(contentType)) return;

      const contentLengthHeader = res.getHeader('content-length');
      if (contentLengthHeader !== undefined && Number(contentLengthHeader) < 1024) {
        return;
      }

      res.removeHeader('content-length');
      res.setHeader('Content-Encoding', encoding);
      res.vary('Accept-Encoding');

      compressor =
        encoding === 'br'
          ? zlib.createBrotliCompress({
              params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 },
            })
          : zlib.createGzip({ level: 6 });

      let compressorPaused = false;
      compressor.on('data', (chunk: Buffer) => {
        if (!origWrite(chunk)) {
          compressorPaused = true;
          compressor?.pause();
        }
      });
      compressor.on('drain', () => {
        res.emit('drain');
      });
      res.on('drain', () => {
        if (compressorPaused) {
          compressorPaused = false;
          compressor?.resume();
        }
      });
      compressor.on('end', () => {
        origEnd();
      });
      compressor.on('error', () => {
        if (!res.writableEnded) origEnd();
      });
    };

    res.on('close', () => {
      if (compressor) compressor.destroy();
    });

    res.write = ((
      chunk: unknown,
      encodingOrCb?: BufferEncoding | ((error?: Error | null) => void),
      cb?: (error?: Error | null) => void
    ) => {
      init();
      if (!compressor) {
        return origWrite(
          chunk as never,
          encodingOrCb as never,
          cb as never
        );
      }
      if (typeof encodingOrCb === 'function') {
        return compressor.write(chunk as Buffer, encodingOrCb);
      }
      if (encodingOrCb !== undefined) {
        return compressor.write(chunk as Buffer, encodingOrCb, cb);
      }
      return compressor.write(chunk as Buffer, cb);
    }) as typeof res.write;

    res.end = ((
      chunk?: unknown,
      encodingOrCb?: BufferEncoding | (() => void),
      cb?: () => void
    ) => {
      init();
      if (!compressor) {
        return origEnd(
          chunk as never,
          encodingOrCb as never,
          cb as never
        );
      }
      if (typeof chunk === 'function') {
        compressor.end(chunk as () => void);
      } else if (chunk === undefined) {
        compressor.end();
      } else if (typeof encodingOrCb === 'function') {
        compressor.end(chunk as Buffer, encodingOrCb);
      } else if (encodingOrCb !== undefined) {
        compressor.end(chunk as Buffer, encodingOrCb, cb);
      } else {
        compressor.end(chunk as Buffer, cb);
      }
      return res;
    }) as typeof res.end;

    next();
  };
}

const FRAME_ANCESTORS_DIRECTIVE =
  "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.ai.studio https://*.google.com https://*.googleusercontent.com";

const PROD_HTML_CSP = [
  "default-src 'self'",
  "script-src 'self' https://apis.google.com https://www.gstatic.com https://ssl.gstatic.com https://www.google.com https://accounts.google.com https://*.firebaseapp.com https://www.youtube.com https://s.ytimg.com https://va.vercel-scripts.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://securetoken.googleapis.com https://identitytoolkit.googleapis.com https://*.firebaseapp.com https://accounts.google.com https://www.google.com https://va.vercel-scripts.com https://vitals.vercel-insights.com https://archive.org https://*.archive.org https://discoveryprovider.audius.co https://*.audius.co",
  "media-src 'self' https: blob: data:",
  "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://*.firebaseapp.com https://accounts.google.com https://www.google.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  FRAME_ANCESTORS_DIRECTIVE,
].join('; ');

const DEV_BASELINE_CSP = [
  "object-src 'none'",
  "base-uri 'self'",
  FRAME_ANCESTORS_DIRECTIVE,
].join('; ');

const CANONICAL_SITE_URL = (process.env.APP_URL || 'https://meloori.vercel.app').replace(/\/+$/, '');
const ORG_ID = `${CANONICAL_SITE_URL}/#organization`;
const WEBSITE_ID = `${CANONICAL_SITE_URL}/#website`;

const BASE_ORG_SCHEMA = {
  '@type': 'Organization',
  '@id': ORG_ID,
  name: 'Meloori',
  url: `${CANONICAL_SITE_URL}/`,
  logo: {
    '@type': 'ImageObject',
    url: `${CANONICAL_SITE_URL}/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg`,
  },
  description:
    'Every Mood Has a Melody — Explore music on Meloori. Search songs, discover albums and artists, create playlists and enjoy your favorite music.',
};

const BASE_SITE_SCHEMA = {
  '@type': 'WebSite',
  '@id': WEBSITE_ID,
  name: 'Meloori',
  url: `${CANONICAL_SITE_URL}/`,
  description:
    'Every Mood Has a Melody — Explore music on Meloori. Search songs, discover albums and artists, create playlists and enjoy your favorite music.',
  isAccessibleForFree: true,
  publisher: { '@id': ORG_ID },
  potentialAction: {
    '@type': 'SearchAction',
    target: `${CANONICAL_SITE_URL}/?q={search_term_string}`,
    'query-input': 'required name=search_term_string',
  },
};

function formatServerIsoDuration(duration?: string): string | undefined {
  if (!duration) return undefined;
  const parts = duration
    .trim()
    .split(':')
    .map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return undefined;
  if (parts.length === 2) return `PT${parts[0]}M${parts[1]}S`;
  if (parts.length === 3) return `PT${parts[0]}H${parts[1]}M${parts[2]}S`;
  return undefined;
}

function buildCollectionGraphServer(
  name: string,
  description: string,
  pathUrl: string,
  items?: Array<{ type: string; name: string; url: string; image?: string }>
) {
  const pageUrl = `${CANONICAL_SITE_URL}${pathUrl}`;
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
    '@graph': [BASE_ORG_SCHEMA, BASE_SITE_SCHEMA, pageNode],
  };
}

const ROUTE_SEO_META: Record<
  string,
  { title: string; description: string; ogDescription?: string; ogType?: string; canonicalPath: string; robots: string }
> = {
  '/': {
    title: 'Meloori - Every Mood Has a Melody',
    description:
      'Every Mood Has a Melody — Explore music on Meloori. Search songs, discover albums and artists, create playlists and enjoy your favorite music.',
    ogDescription: 'Every Mood Has a Melody — Discover songs, albums, artists and playlists on Meloori.',
    ogType: 'website',
    canonicalPath: '/',
    robots: 'index, follow',
  },
  '/songs': {
    title: 'Songs - Listen to Top Tracks | Meloori',
    description:
      'Stream trending songs and popular music tracks on Meloori. Listen instantly and build your playlists.',
    ogType: 'website',
    canonicalPath: '/songs',
    robots: 'index, follow',
  },
  '/albums': {
    title: 'Albums - Discover New Music Releases | Meloori',
    description:
      'Browse new album releases, singles, and complete tracklists on Meloori.',
    ogType: 'website',
    canonicalPath: '/albums',
    robots: 'index, follow',
  },
  '/artists': {
    title: 'Artists - Explore Top Musicians | Meloori',
    description:
      'Discover popular artists, top songs, albums, and discographies on Meloori.',
    ogType: 'website',
    canonicalPath: '/artists',
    robots: 'index, follow',
  },
  '/playlists': {
    title: 'Playlists - Curated Moods & Mixes | Meloori',
    description:
      'Explore curated playlists, moods, workout mixes, and radio stations on Meloori.',
    ogType: 'website',
    canonicalPath: '/playlists',
    robots: 'index, follow',
  },
  '/explore': {
    title: 'Explore Music, Albums & Genres | Meloori',
    description:
      'Explore new music releases, trending tracks, featured genres, and curated playlists on Meloori.',
    ogType: 'website',
    canonicalPath: '/explore',
    robots: 'index, follow',
  },
  '/charts': {
    title: 'Trending Music Charts & Top Songs | Meloori',
    description:
      'Listen to the latest top charts, viral songs, and trending music videos worldwide on Meloori.',
    ogType: 'website',
    canonicalPath: '/charts',
    robots: 'index, follow',
  },
  '/moods': {
    title: 'Moods, Genres & Curated Radio Mixes | Meloori',
    description:
      'Every Mood Has a Melody — Browse mood playlists, workout beats, chill vibes, phonk, lo-fi, and music genres on Meloori.',
    ogType: 'website',
    canonicalPath: '/moods',
    robots: 'index, follow',
  },
  '/phonk': {
    title: 'Phonk Music Hub - Brazilian, Drift, Memphis & Aggressive Phonk | Meloori',
    description:
      'Explore dedicated Phonk subgenres on Meloori including Brazilian Phonk, Drift Phonk, Aggressive Phonk, Memphis Phonk, Dark Phonk, and Night Drive Phonk.',
    ogType: 'website',
    canonicalPath: '/phonk',
    robots: 'index, follow',
  },
  '/library': {
    title: 'Your Music Library | Meloori',
    description: 'Access your liked songs, listening history, and custom playlists on Meloori.',
    ogType: 'website',
    canonicalPath: '/library',
    robots: 'noindex, follow',
  },
  '/downloads': {
    title: 'Download Library & Offline Audio | Meloori',
    description: 'Manage your downloaded songs, podcasts, and audiobooks for offline playback on Meloori.',
    ogType: 'website',
    canonicalPath: '/downloads',
    robots: 'noindex, follow',
  },
};

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resolveRouteSeoMeta(reqPath: string) {
  const cleanPath = reqPath.replace(/\/+$/, '') || '/';
  const homeCached = getCached<HomeFeedResponse>('home');
  const exploreCached = getCached<ExploreResponse>('explore');

  if (ROUTE_SEO_META[cleanPath]) {
    const base = ROUTE_SEO_META[cleanPath];
    if (cleanPath === '/') {
      return {
        ...base,
        schema: {
          '@context': 'https://schema.org',
          '@graph': [BASE_ORG_SCHEMA, BASE_SITE_SCHEMA],
        },
      };
    }
    if (cleanPath === '/library' || cleanPath === '/downloads') {
      return { ...base, schema: null };
    }
    if (cleanPath === '/songs' || cleanPath === '/charts') {
      const tracks = (
        cleanPath === '/charts'
          ? exploreCached?.trending
          : homeCached?.sections.flatMap((s) => s.tracks || [])
      )?.slice(0, 12);
      return {
        ...base,
        schema: buildCollectionGraphServer(
          base.title,
          base.description,
          cleanPath,
          tracks?.map((t) => ({
            type: 'MusicRecording',
            name: t.title,
            url: `${CANONICAL_SITE_URL}/song/${encodeURIComponent(t.id)}`,
            image: t.thumbnail,
          }))
        ),
      };
    }
    if (cleanPath === '/albums' || cleanPath === '/explore') {
      const cards = (
        exploreCached?.newReleases ||
        homeCached?.sections.flatMap((s) => s.cards || []).filter((c) => c.itemType === 'album')
      )?.slice(0, 12);
      return {
        ...base,
        schema: buildCollectionGraphServer(
          base.title,
          base.description,
          cleanPath,
          cards?.map((c) => ({
            type: c.itemType === 'playlist' ? 'MusicPlaylist' : 'MusicAlbum',
            name: c.title,
            url: `${CANONICAL_SITE_URL}/${c.itemType === 'playlist' ? 'playlist' : 'album'}/${encodeURIComponent(c.id)}`,
            image: c.thumbnail,
          }))
        ),
      };
    }
    if (cleanPath === '/playlists') {
      const cards = homeCached?.sections
        .flatMap((s) => s.cards || [])
        .filter((c) => c.itemType === 'playlist')
        .slice(0, 12);
      return {
        ...base,
        schema: buildCollectionGraphServer(
          base.title,
          base.description,
          cleanPath,
          cards?.map((c) => ({
            type: 'MusicPlaylist',
            name: c.title,
            url: `${CANONICAL_SITE_URL}/playlist/${encodeURIComponent(c.id)}`,
            image: c.thumbnail,
          }))
        ),
      };
    }
    return {
      ...base,
      schema: buildCollectionGraphServer(base.title, base.description, cleanPath),
    };
  }

  if (cleanPath.startsWith('/song/')) {
    const id = decodeURIComponent(cleanPath.slice('/song/'.length));
    const cached = getCached<{ track: TrackItem }>(`song:${id}`);
    const songTitle = cached?.track?.title || 'Song';
    const artistName = cached?.track?.artists?.map((a) => a.name).join(', ') || 'Artist';
    const canonicalPath = `/song/${encodeURIComponent(id)}`;
    const songUrl = `${CANONICAL_SITE_URL}${canonicalPath}`;
    const isoDuration = formatServerIsoDuration(cached?.track?.duration);
    const recordingNode: Record<string, unknown> = {
      '@type': 'MusicRecording',
      '@id': `${songUrl}#recording`,
      name: songTitle,
      url: songUrl,
      mainEntityOfPage: songUrl,
      image: cached?.track?.thumbnail || `${CANONICAL_SITE_URL}/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg`,
      isAccessibleForFree: true,
      ...(isoDuration ? { duration: isoDuration } : {}),
      ...(cached?.track?.artists?.length
        ? {
            byArtist: cached.track.artists.map((a) => ({
              '@type': 'MusicGroup',
              name: a.name,
              ...(a.id ? { url: `${CANONICAL_SITE_URL}/artist/${encodeURIComponent(a.id)}` } : {}),
            })),
          }
        : {}),
      ...(cached?.track?.album?.name
        ? {
            inAlbum: {
              '@type': 'MusicAlbum',
              name: cached.track.album.name,
              ...(cached.track.album.id
                ? { url: `${CANONICAL_SITE_URL}/album/${encodeURIComponent(cached.track.album.id)}` }
                : {}),
            },
          }
        : {}),
    };
    return {
      title: `${songTitle} - ${artistName} | Meloori`,
      description: `Listen to ${songTitle} by ${artistName} on Meloori. Explore the album and discover more music.`,
      ogType: 'music.song',
      canonicalPath,
      robots: 'index, follow',
      schema: {
        '@context': 'https://schema.org',
        '@graph': [
          BASE_ORG_SCHEMA,
          BASE_SITE_SCHEMA,
          {
            '@type': 'WebPage',
            '@id': `${songUrl}#webpage`,
            url: songUrl,
            name: `${songTitle} - ${artistName} | Meloori`,
            isAccessibleForFree: true,
            isPartOf: { '@id': WEBSITE_ID },
            mainEntity: { '@id': `${songUrl}#recording` },
          },
          recordingNode,
        ],
      },
    };
  }

  if (cleanPath.startsWith('/album/')) {
    const id = decodeURIComponent(cleanPath.slice('/album/'.length));
    const cached = getCached<AlbumDetailResponse>(`album:${id}`);
    const albumTitle = cached?.title || 'Album';
    const artistName = cached?.artists?.map((a) => a.name).join(', ') || 'Artist';
    const canonicalPath = `/album/${encodeURIComponent(id)}`;
    const albumUrl = `${CANONICAL_SITE_URL}${canonicalPath}`;
    const albumNode: Record<string, unknown> = {
      '@type': 'MusicAlbum',
      '@id': `${albumUrl}#album`,
      name: albumTitle,
      url: albumUrl,
      mainEntityOfPage: albumUrl,
      image: cached?.thumbnail || `${CANONICAL_SITE_URL}/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg`,
      isAccessibleForFree: true,
      ...(cached?.tracks ? { numTracks: cached.tracks.length } : {}),
      ...(cached?.artists?.length
        ? {
            byArtist: cached.artists.map((a) => ({
              '@type': 'MusicGroup',
              name: a.name,
              ...(a.id ? { url: `${CANONICAL_SITE_URL}/artist/${encodeURIComponent(a.id)}` } : {}),
            })),
          }
        : {}),
      ...(cached?.tracks?.length
        ? {
            track: cached.tracks.slice(0, 25).map((t) => {
              const iso = formatServerIsoDuration(t.duration);
              return {
                '@type': 'MusicRecording',
                name: t.title,
                url: `${CANONICAL_SITE_URL}/song/${encodeURIComponent(t.id)}`,
                ...(iso ? { duration: iso } : {}),
              };
            }),
          }
        : {}),
    };
    return {
      title: `${albumTitle} - ${artistName} | Meloori`,
      description: `Listen to ${albumTitle} by ${artistName} on Meloori. Stream full album tracks and discover more music.`,
      ogType: 'music.album',
      canonicalPath,
      robots: 'index, follow',
      schema: {
        '@context': 'https://schema.org',
        '@graph': [
          BASE_ORG_SCHEMA,
          BASE_SITE_SCHEMA,
          {
            '@type': 'WebPage',
            '@id': `${albumUrl}#webpage`,
            url: albumUrl,
            name: `${albumTitle} - ${artistName} | Meloori`,
            isAccessibleForFree: true,
            isPartOf: { '@id': WEBSITE_ID },
            mainEntity: { '@id': `${albumUrl}#album` },
          },
          albumNode,
        ],
      },
    };
  }

  if (cleanPath.startsWith('/artist/')) {
    const id = decodeURIComponent(cleanPath.slice('/artist/'.length));
    const cached = getCached<ArtistDetailResponse>(`artist:${id}`);
    const artistName = cached?.name || 'Artist';
    const canonicalPath = `/artist/${encodeURIComponent(id)}`;
    const artistUrl = `${CANONICAL_SITE_URL}${canonicalPath}`;
    const artistNode: Record<string, unknown> = {
      '@type': 'MusicGroup',
      '@id': `${artistUrl}#artist`,
      name: artistName,
      url: artistUrl,
      mainEntityOfPage: artistUrl,
      image: cached?.thumbnail || `${CANONICAL_SITE_URL}/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg`,
      description: cached?.description || `Listen to ${artistName} on Meloori.`,
    };
    return {
      title: `${artistName} | Meloori`,
      description: `Listen to top songs, albums, and singles by ${artistName} on Meloori.`,
      ogType: 'music.musician',
      canonicalPath,
      robots: 'index, follow',
      schema: {
        '@context': 'https://schema.org',
        '@graph': [
          BASE_ORG_SCHEMA,
          BASE_SITE_SCHEMA,
          {
            '@type': 'ProfilePage',
            '@id': `${artistUrl}#webpage`,
            url: artistUrl,
            name: `${artistName} | Meloori`,
            isAccessibleForFree: true,
            isPartOf: { '@id': WEBSITE_ID },
            mainEntity: { '@id': `${artistUrl}#artist` },
          },
          artistNode,
        ],
      },
    };
  }

  if (cleanPath.startsWith('/playlist/')) {
    const id = decodeURIComponent(cleanPath.slice('/playlist/'.length));
    const cached = getCached<PlaylistDetailResponse>(`playlist:${id}`);
    const playlistTitle = cached?.title || 'Playlist';
    const canonicalPath = `/playlist/${encodeURIComponent(id)}`;
    const playlistUrl = `${CANONICAL_SITE_URL}${canonicalPath}`;
    const playlistNode: Record<string, unknown> = {
      '@type': 'MusicPlaylist',
      '@id': `${playlistUrl}#playlist`,
      name: playlistTitle,
      url: playlistUrl,
      mainEntityOfPage: playlistUrl,
      image: cached?.thumbnail || `${CANONICAL_SITE_URL}/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg`,
      isAccessibleForFree: true,
      ...(cached?.tracks ? { numTracks: cached.tracks.length } : {}),
      ...(cached?.tracks?.length
        ? {
            track: cached.tracks.slice(0, 25).map((t) => {
              const iso = formatServerIsoDuration(t.duration);
              return {
                '@type': 'MusicRecording',
                name: t.title,
                url: `${CANONICAL_SITE_URL}/song/${encodeURIComponent(t.id)}`,
                ...(iso ? { duration: iso } : {}),
              };
            }),
          }
        : {}),
    };
    return {
      title: `${playlistTitle} | Meloori`,
      description: `Listen to the ${playlistTitle} playlist on Meloori. Stream curated tracks and discover new music.`,
      ogType: 'music.playlist',
      canonicalPath,
      robots: 'index, follow',
      schema: {
        '@context': 'https://schema.org',
        '@graph': [
          BASE_ORG_SCHEMA,
          BASE_SITE_SCHEMA,
          {
            '@type': 'WebPage',
            '@id': `${playlistUrl}#webpage`,
            url: playlistUrl,
            name: `${playlistTitle} | Meloori`,
            isAccessibleForFree: true,
            isPartOf: { '@id': WEBSITE_ID },
            mainEntity: { '@id': `${playlistUrl}#playlist` },
          },
          playlistNode,
        ],
      },
    };
  }

  return {
    ...ROUTE_SEO_META['/'],
    schema: {
      '@context': 'https://schema.org',
      '@graph': [BASE_ORG_SCHEMA, BASE_SITE_SCHEMA],
    },
  };
}

export function applyRouteSeoToHtml(html: string, reqPath: string): string {
  const meta = resolveRouteSeoMeta(reqPath);
  const canonicalUrl = `${CANONICAL_SITE_URL}${meta.canonicalPath}`;
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeOgDesc = escapeHtmlAttr(meta.ogDescription || meta.description);
  const safeOgType = escapeHtmlAttr(meta.ogType || 'website');
  const jsonLdReplacement = meta.schema
    ? `<script id="sonora-base-jsonld" type="application/ld+json">${JSON.stringify(meta.schema).replace(/</g, '\\u003c')}</script>`
    : '';

  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="robots"[\s\S]*?\/>/,
      `<meta name="robots" content="${escapeHtmlAttr(meta.robots)}" />`
    )
    .replace(
      /<meta\s+name="description"[\s\S]*?\/>/,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:type"[\s\S]*?\/>/,
      `<meta property="og:type" content="${safeOgType}" />`
    )
    .replace(
      /<meta\s+property="og:url"[\s\S]*?\/>/,
      `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`
    )
    .replace(
      /<meta\s+property="og:title"[\s\S]*?\/>/,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"[\s\S]*?\/>/,
      `<meta property="og:description" content="${safeOgDesc}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"[\s\S]*?\/>/,
      `<meta name="twitter:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"[\s\S]*?\/>/,
      `<meta name="twitter:description" content="${safeOgDesc}" />`
    )
    .replace(
      /<link\s+rel="canonical"[\s\S]*?\/>/,
      `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`
    )
    .replace(
      /<script\s+id="sonora-base-jsonld"\s+type="application\/ld\+json">[\s\S]*?<\/script>/,
      jsonLdReplacement
    );
}

export async function createApiApp(): Promise<express.Express> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (IS_PROD || req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (!req.path.startsWith('/api/') && !req.path.startsWith('/assets/')) {
      res.setHeader('Content-Security-Policy', IS_PROD ? PROD_HTML_CSP : DEV_BASELINE_CSP);
    }
    next();
  });

  app.use('/api/ytmusic', (req, res, next) => {
    if (req.path.startsWith('/stream/')) {
      return next();
    }
    if (req.method === 'GET') {
      const forceRefresh = req.query.refresh === '1';
      if (forceRefresh) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
      } else {
        const shortTtl =
          req.path.startsWith('/suggestions') ||
          req.path.startsWith('/search') ||
          req.path.startsWith('/up-next') ||
          req.path.startsWith('/fallback');
        res.setHeader(
          'Cache-Control',
          shortTtl
            ? 'public, max-age=60, s-maxage=60, stale-while-revalidate=120'
            : 'public, max-age=120, s-maxage=300, stale-while-revalidate=300'
        );
      }

      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      const syncErrorCacheHeader = () => {
        if (!res.headersSent && res.statusCode >= 400) {
          res.setHeader('Cache-Control', 'no-store, max-age=0');
        }
      };
      res.write = ((...args: unknown[]) => {
        syncErrorCacheHeader();
        return origWrite(...(args as [unknown]));
      }) as typeof res.write;
      res.end = ((...args: unknown[]) => {
        syncErrorCacheHeader();
        return origEnd(...(args as []));
      }) as typeof res.end;
    }
    next();
  });

  // On Vercel, edge proxy manages Brotli/Gzip compression automatically
  if (!IS_VERCEL) {
    app.use(createCompressionMiddleware());
  }

  // Safely skip express.json() when Vercel @vercel/node already pre-parsed req.body
  const jsonMiddleware = express.json();
  app.use((req, res, next) => {
    if (
      req.method !== 'GET' &&
      req.method !== 'HEAD' &&
      (req.readableEnded ||
        (req.body !== undefined && req.body !== null && !Buffer.isBuffer(req.body)))
    ) {
      return next();
    }
    return jsonMiddleware(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.json({ ok: true, service: 'meloori-ytmusic-api' });
  });

  const GLOBAL_TOP_100_PLAYLIST_ID = 'PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i';
  const TODAYS_HITS_PLAYLIST_ID = 'PLO7-VO1D0_6MlO4UxJWFBUq3U-7zoIBf7';
  const DAILY_FEED_TTL_MS = 15 * 60 * 1000;

  function parseDateKey(raw: unknown): string {
    const val = typeof raw === 'string' ? raw.trim() : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      return val;
    }
    return new Date().toISOString().slice(0, 10);
  }

  function hashSeed(input: string): number {
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seededShuffle<T>(items: T[], seedKey: string): T[] {
    const copy = [...items];
    let state = hashSeed(seedKey) || 1;
    const nextRand = () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function dedupeTracks(tracks: TrackItem[]): TrackItem[] {
    const seen = new Set<string>();
    const out: TrackItem[] = [];
    for (const track of tracks) {
      if (!track?.id || seen.has(track.id)) continue;
      seen.add(track.id);
      out.push(track);
    }
    return out;
  }

  function dedupeCards(cards: MediaCardItem[]): MediaCardItem[] {
    const seen = new Set<string>();
    const out: MediaCardItem[] = [];
    for (const card of cards) {
      if (!card?.id || seen.has(card.id)) continue;
      seen.add(card.id);
      out.push(card);
    }
    return out;
  }

  async function fetchLivePlaylistTracks(
    yt: Innertube,
    playlistId: string,
    forceRefresh: boolean
  ): Promise<TrackItem[]> {
    const cacheKey = `raw-chart-pl:${playlistId}`;
    if (!forceRefresh) {
      const cached = getCached<TrackItem[]>(cacheKey);
      if (cached) return cached;
    }
    try {
      const playlist = await yt.music.getPlaylist(playlistId);
      const rawItems = (playlist.contents || playlist.items || []) as unknown[];
      const tracks = dedupeTracks(
        rawItems.map((c) => normalizeTrack(c)).filter((t): t is TrackItem => t !== null)
      );
      if (tracks.length > 0) {
        setCached(cacheKey, tracks, DAILY_FEED_TTL_MS);
      }
      return tracks;
    } catch {
      return [];
    }
  }

  function parseUpNextContents(contents: unknown[]): TrackItem[] {
    const tracks: TrackItem[] = [];
    for (const raw of contents || []) {
      const item = raw as Record<string, unknown>;
      const id = typeof item.video_id === 'string' ? item.video_id : '';
      if (!id) continue;
      const title = extractText(item.title) || 'Untitled';
      const byline = extractText(item.short_byline);
      const duration = extractText(item.length_text);
      const thumbnail = extractThumbnail(item, 544);

      const artists: ArtistRef[] = [];
      const bylineObj = item.short_byline as Record<string, unknown> | undefined;
      if (bylineObj && Array.isArray(bylineObj.runs)) {
        for (const run of bylineObj.runs as Array<Record<string, unknown>>) {
          const runText = extractText(run.text).trim();
          const browseId = String(
            ((run.endpoint as Record<string, unknown> | undefined)?.payload as Record<string, unknown> | undefined)
              ?.browseId || ''
          );
          if (browseId.startsWith('UC') && runText) {
            artists.push({ name: runText, id: browseId });
          }
        }
      }
      if (artists.length === 0) {
        artists.push({ name: byline.split('•')[0]?.trim() || 'Meloori' });
      }

      tracks.push({
        id,
        title,
        artists,
        duration: duration || undefined,
        thumbnail,
        itemType: 'song',
        sourceProvider: 'youtube',
        externalUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(id)}`,
      });
    }
    return tracks;
  }

  async function getBrowseRadioTrackPool(yt: Innertube): Promise<TrackItem[]> {
    const cacheKey = 'browse-radio-pool';
    const cached = getCached<TrackItem[]>(cacheKey);
    if (cached) return cached;

    const [hitsRes, globalRes, exploreRes] = await Promise.allSettled([
      fetchLivePlaylistTracks(yt, TODAYS_HITS_PLAYLIST_ID, false),
      fetchLivePlaylistTracks(yt, GLOBAL_TOP_100_PLAYLIST_ID, false),
      yt.music.getExplore(),
    ]);

    const pool: TrackItem[] = [];
    if (hitsRes.status === 'fulfilled') pool.push(...hitsRes.value);
    if (globalRes.status === 'fulfilled') pool.push(...globalRes.value);
    if (exploreRes.status === 'fulfilled' && exploreRes.value?.sections) {
      const sections = normalizeSectionList(exploreRes.value.sections as unknown[]);
      for (const sec of sections) {
        if (sec.tracks?.length) pool.push(...sec.tracks);
      }
    }

    const deduped = dedupeTracks(pool);
    if (deduped.length > 0) {
      setCached(cacheKey, deduped, 10 * 60 * 1000);
    }
    return deduped;
  }

  async function buildFallbackRadioTracks(
    yt: Innertube,
    excludeVideoId: string,
    hints?: { title?: string; artist?: string; artistId?: string }
  ): Promise<TrackItem[]> {
    const artistTracks: TrackItem[] = [];
    const artistId = (hints?.artistId || '').trim();
    if (artistId.startsWith('UC')) {
      try {
        const artistData = await yt.music.getArtist(artistId);
        for (const sec of (artistData.sections as unknown as Array<Record<string, unknown>>) || []) {
          const secType = String(sec.type || '');
          const secTitle = extractText(sec.title || (sec.header as Record<string, unknown> | undefined)?.title).toLowerCase();
          if (secType === 'MusicShelf' || secTitle.includes('song') || secTitle.includes('top')) {
            const contents = Array.isArray(sec.contents) ? sec.contents : [];
            for (const c of contents) {
              const t = normalizeTrack(c);
              if (t && t.id !== excludeVideoId) artistTracks.push(t);
            }
          }
        }
      } catch {
        // Ignore artist browse error and continue with global radio pool
      }
    }

    let hintTitle = (hints?.title || '').trim();
    let hintArtist = (hints?.artist || '').trim();
    if (!hintTitle && !hintArtist) {
      const oembed = await fetchYouTubeOEmbedMetadata(excludeVideoId);
      if (oembed) {
        hintTitle = oembed.title;
        hintArtist = oembed.artist;
      }
    }

    const pool = await getBrowseRadioTrackPool(yt);
    const filteredPool = pool.filter((t) => t.id !== excludeVideoId);

    const queryTokens = cleanMatchText(`${hintTitle} ${hintArtist}`)
      .split(' ')
      .filter((w) => w.length >= 3);

    const matchingTracks: TrackItem[] = [];
    const remainingTracks: TrackItem[] = [];

    for (const track of filteredPool) {
      if (queryTokens.length > 0) {
        const hay = cleanMatchText(`${track.title} ${track.artists.map((a) => a.name).join(' ')}`);
        if (queryTokens.some((tok) => hay.includes(tok))) {
          matchingTracks.push(track);
          continue;
        }
      }
      remainingTracks.push(track);
    }

    const shuffledRemaining = seededShuffle(remainingTracks, `radio:${excludeVideoId}`);
    return dedupeTracks([...artistTracks, ...matchingTracks, ...shuffledRemaining])
      .filter((t) => t.id !== excludeVideoId)
      .slice(0, 24);
  }

  function buildDailyPopularTracks(
    dateKey: string,
    exploreTrending: TrackItem[],
    todaysHits: TrackItem[],
    top100Global: TrackItem[]
  ): TrackItem[] {
    const rotatedHits = seededShuffle(todaysHits, `${dateKey}:hits`).slice(0, 18);
    const rotatedGlobal = seededShuffle(top100Global, `${dateKey}:global`).slice(0, 18);
    const rotatedTrending = [
      ...seededShuffle(exploreTrending.slice(0, 10), `${dateKey}:trend-top`),
      ...exploreTrending.slice(10),
    ];

    const interleaved: TrackItem[] = [];
    const maxLen = Math.max(rotatedTrending.length, rotatedHits.length, rotatedGlobal.length);
    for (let i = 0; i < maxLen; i++) {
      if (i < rotatedHits.length) interleaved.push(rotatedHits[i]);
      if (i < rotatedTrending.length) interleaved.push(rotatedTrending[i]);
      if (i < rotatedGlobal.length) interleaved.push(rotatedGlobal[i]);
    }
    return dedupeTracks(interleaved);
  }

  // 1. Home Feed (daily-refreshed popular songs + Explore + Phonk & Drift live tracks)
  app.get('/api/ytmusic/home', async (req, res) => {
    try {
      const dateKey = parseDateKey(req.query.date);
      const forceRefresh = req.query.refresh === '1';
      const cacheKey = `home:${dateKey}`;

      if (!forceRefresh) {
        const cached = getCached<HomeFeedResponse>(cacheKey);
        if (cached) return res.json(cached);
      }

      const yt = await getYouTubeClient();
      const [home, explore, todaysHits, top100Global, phonkSongs, phonkPlaylists] = await Promise.all([
        yt.music.getHomeFeed(),
        yt.music.getExplore().catch(() => null),
        fetchLivePlaylistTracks(yt, TODAYS_HITS_PLAYLIST_ID, forceRefresh),
        fetchLivePlaylistTracks(yt, GLOBAL_TOP_100_PLAYLIST_ID, forceRefresh),
        yt.music.search('phonk', { type: 'song' }).catch(() => null),
        yt.music.search('phonk', { type: 'playlist' }).catch(() => null),
      ]);

      const rawHomeSections = normalizeSectionList((home.sections as unknown[]) || []);
      const exploreSections = explore?.sections
        ? normalizeSectionList(explore.sections as unknown[])
        : [];

      const exploreTrackSections = exploreSections.filter(
        (s) => s.kind === 'tracks' && Array.isArray(s.tracks) && s.tracks.length > 0
      );
      const exploreTrendingSection =
        exploreTrackSections.find((s) => /trend/i.test(s.title)) || exploreTrackSections[0];
      const exploreVideosSection =
        exploreTrackSections.find((s) => /video/i.test(s.title)) || exploreTrackSections[1];

      const exploreTrending = exploreTrendingSection?.tracks || [];
      const exploreMusicVideos = exploreVideosSection?.tracks || [];
      const exploreReleases = exploreSections.find((s) => s.kind === 'cards')?.cards || [];
      const homeNewReleases =
        rawHomeSections.find((s) => s.kind === 'cards' && /new release/i.test(s.title))?.cards || [];

      const sections: ShelfSection[] = [];

      // 1. Daily-rotated New Releases & Popular Albums
      const combinedReleases = dedupeCards([...homeNewReleases, ...exploreReleases]);
      if (combinedReleases.length > 0) {
        sections.push({
          title: 'New Releases & Popular Albums',
          kind: 'cards',
          cards: seededShuffle(combinedReleases, `${dateKey}:releases`),
        });
      }

      // 2. Trending Music Videos (rotated daily with live popular hits)
      const dailyPopularTracks = buildDailyPopularTracks(
        dateKey,
        exploreTrending,
        todaysHits,
        top100Global
      );
      const combinedVideos = dedupeTracks([...exploreMusicVideos, ...dailyPopularTracks]);
      if (combinedVideos.length > 0) {
        sections.push({
          title: 'Trending Music Videos',
          kind: 'tracks',
          tracks: seededShuffle(combinedVideos, `${dateKey}:videos`),
        });
      }

      // 4. Phonk & Drift live tracks shelf
      const phonkTrackShelf = (phonkSongs?.contents as Array<Record<string, unknown>> | undefined)?.find(
        (c) => c.type === 'MusicShelf'
      );
      if (Array.isArray(phonkTrackShelf?.contents)) {
        const tracks = phonkTrackShelf.contents
          .map((item) => normalizeTrack(item))
          .filter((t): t is TrackItem => t !== null);
        if (tracks.length > 0) {
          sections.push({
            title: 'Phonk & Drift Beats',
            kind: 'tracks',
            tracks,
          });
        }
      }

      const phonkPlShelf = (phonkPlaylists?.contents as Array<Record<string, unknown>> | undefined)?.find(
        (c) => c.type === 'MusicShelf'
      );
      if (Array.isArray(phonkPlShelf?.contents)) {
        const cards = phonkPlShelf.contents
          .map((item) => normalizeCard(item))
          .filter((c): c is MediaCardItem => c !== null);
        if (cards.length > 0) {
          sections.push({
            title: 'Phonk Mixes & Playlists',
            kind: 'cards',
            cards,
          });
        }
      }

      // 5. Remaining non-duplicate Home & Explore shelves
      for (const sec of rawHomeSections) {
        if (/^new releases$/i.test(sec.title)) continue;
        if (!sections.some((s) => s.title === sec.title)) {
          sections.push(sec);
        }
      }
      for (const sec of exploreSections) {
        if (sec.kind === 'moods') continue;
        if (/^(trending|new music videos|new albums & singles)$/i.test(sec.title)) continue;
        if (!sections.some((s) => s.title === sec.title)) {
          sections.push(sec);
        }
      }

      const payload: HomeFeedResponse = { sections, updatedDate: dateKey };
      setCached('home', payload, DAILY_FEED_TTL_MS);
      return res.json(setCached(cacheKey, payload, DAILY_FEED_TTL_MS));
    } catch (err) {
      console.error('Error fetching Meloori home:', err);
      return res.status(500).json({ error: 'Failed to load Meloori home feed' });
    }
  });

  // Official YouTube Data API v3 helper (only active when server-side YOUTUBE_API_KEY is configured)
  async function searchOfficialYouTubeDataApi(q: string, maxResults = 10): Promise<TrackItem[]> {
    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    if (!apiKey || !q.trim()) return [];
    const cacheKey = `yt-v3:${q.toLowerCase()}:${maxResults}`;
    const cached = getCached<TrackItem[]>(cacheKey);
    if (cached) return cached;

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const searchUrl =
        `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10` +
        `&maxResults=${Math.min(20, Math.max(1, maxResults))}&q=${encodeURIComponent(q)}&key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(searchUrl, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) return [];

      const json = (await res.json()) as {
        items?: Array<{
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            channelId?: string;
            thumbnails?: {
              high?: { url?: string };
              medium?: { url?: string };
              default?: { url?: string };
            };
          };
        }>;
      };

      const tracks: TrackItem[] = [];
      for (const item of json.items || []) {
        const videoId = item.id?.videoId;
        const title = item.snippet?.title;
        if (!videoId || !title || isExplicitAiMusic(title, item.snippet?.channelTitle)) continue;
        const thumb =
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
        tracks.push({
          id: videoId,
          title,
          artists: [
            {
              name: (item.snippet?.channelTitle || 'YouTube Music').replace(/\s*-\s*Topic$/i, ''),
              ...(item.snippet?.channelId ? { id: item.snippet.channelId } : {}),
            },
          ],
          thumbnail: thumb,
          itemType: 'video',
          sourceProvider: 'youtube',
          externalUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
        });
      }

      return setCached(cacheKey, tracks, 10 * 60 * 1000);
    } catch {
      return [];
    }
  }

  // Creative Commons & Public Domain full-length audio resolver via Internet Archive
  function normalizeIaIdToken(raw: string): string {
    return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  }

  function extFromAudioFile(name: string): { format: string; mimeType: string } {
    const lower = name.toLowerCase();
    if (lower.endsWith('.ogg') || lower.endsWith('.oga')) {
      return { format: 'ogg', mimeType: 'audio/ogg' };
    }
    if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) {
      return { format: 'm4a', mimeType: 'audio/mp4' };
    }
    if (lower.endsWith('.flac')) {
      return { format: 'flac', mimeType: 'audio/flac' };
    }
    if (lower.endsWith('.wav')) {
      return { format: 'wav', mimeType: 'audio/wav' };
    }
    return { format: 'mp3', mimeType: 'audio/mpeg' };
  }

  function parseArchiveDuration(rawLen?: string): { durationSeconds?: number; duration?: string } {
    if (!rawLen) return {};
    if (rawLen.includes(':')) {
      const parts = rawLen.split(':').map((p) => Number.parseInt(p, 10));
      if (parts.every((n) => Number.isFinite(n) && n >= 0)) {
        const secs =
          parts.length === 3
            ? parts[0] * 3600 + parts[1] * 60 + parts[2]
            : parts.length === 2
              ? parts[0] * 60 + parts[1]
              : parts[0];
        if (secs > 5) {
          return { durationSeconds: secs, duration: rawLen };
        }
      }
    }
    const rawNum = Number.parseFloat(String(rawLen));
    if (Number.isFinite(rawNum) && rawNum > 5) {
      const total = Math.round(rawNum);
      const hrs = Math.floor(total / 3600);
      const mins = Math.floor((total % 3600) / 60);
      const secs = total % 60;
      return {
        durationSeconds: total,
        duration:
          hrs > 0
            ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
            : `${mins}:${String(secs).padStart(2, '0')}`,
      };
    }
    return {};
  }

  async function searchCreativeCommonsArchiveTracks(
    queryText: string,
    limitCount = 8,
    category = 'song',
    includePublicDomain = false
  ): Promise<TrackItem[]> {
    const cacheKey = `cc-archive:${queryText.toLowerCase()}:${limitCount}:${category}:${includePublicDomain ? 1 : 0}`;
    const cached = getCached<TrackItem[]>(cacheKey);
    if (cached) {
      for (const t of cached) {
        const existing = directAudioRegistry.get(t.id);
        if (!existing && t.audioUrl) {
          registerDirectAudio(t.id, {
            track: t,
            url: t.audioUrl,
            mimeType: t.mimeType || 'audio/mpeg',
            fileSizeBytes: t.fileSizeBytes ?? null,
            format: t.audioFormat || 'mp3',
            provider: 'internet-archive',
            category,
          });
        }
      }
      return cached;
    }

    try {
      const licenseClause = includePublicDomain
        ? '(licenseurl:*creativecommons* OR licenseurl:*publicdomain* OR collection:librivoxaudio)'
        : 'licenseurl:*creativecommons*';
      const fullQuery = `${queryText} AND mediatype:audio AND ${licenseClause} AND (format:"VBR MP3" OR format:"MP3" OR format:"128Kbps MP3")`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5500);
      const searchRes = await fetch(
        `https://archive.org/advancedsearch.php?q=${encodeURIComponent(fullQuery)}&fl[]=identifier&fl[]=title&fl[]=creator&sort[]=downloads+desc&rows=${Math.min(20, Math.max(limitCount + 4, 12))}&output=json`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (!searchRes.ok) return [];

      const searchJson = (await searchRes.json()) as {
        response?: { docs?: Array<{ identifier?: string; title?: string; creator?: string | string[] }> };
      };
      const docs = (searchJson.response?.docs || []).filter((d) => {
        if (typeof d.identifier !== 'string' || !d.identifier || typeof d.title !== 'string') return false;
        return !NSFW_FILTER_RE.test(d.title) && !NSFW_FILTER_RE.test(d.identifier);
      });
      if (docs.length === 0) return [];

      const resolved = await Promise.all(
        docs.slice(0, limitCount + 2).map(async (doc): Promise<TrackItem | null> => {
          const identifier = String(doc.identifier);
          try {
            const metaCtrl = new AbortController();
            const metaTimer = setTimeout(() => metaCtrl.abort(), 4000);
            const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
              signal: metaCtrl.signal,
            });
            clearTimeout(metaTimer);
            if (!metaRes.ok) return null;
            const metaJson = (await metaRes.json()) as {
              files?: Array<{ name?: string; format?: string; length?: string; size?: string }>;
            };
            const mp3Candidates = (metaJson.files || []).filter((f) => {
              if (typeof f.name !== 'string') return false;
              const lower = f.name.toLowerCase();
              return lower.endsWith('.mp3') && !lower.includes('_64kb.mp3');
            });
            const mp3File =
              mp3Candidates.find((f) => f.format === 'VBR MP3') ||
              mp3Candidates[0] ||
              (metaJson.files || []).find(
                (f) => typeof f.name === 'string' && f.name.toLowerCase().endsWith('.mp3')
              );
            if (!mp3File?.name) return null;

            const audioUrl = `https://archive.org/download/${encodeURIComponent(identifier)}/${mp3File.name
              .split('/')
              .map((seg) => encodeURIComponent(seg))
              .join('/')}`;
            if (!isAllowedMediaStreamUrl(audioUrl)) return null;

            const { durationSeconds, duration } = parseArchiveDuration(mp3File.length);
            const rawSize = Number.parseInt(String(mp3File.size || ''), 10);
            const fileSizeBytes = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : undefined;
            const { format, mimeType } = extFromAudioFile(mp3File.name);

            const rawArtist = Array.isArray(doc.creator)
              ? String(doc.creator[0] || 'Creative Commons Artist')
              : String(doc.creator || 'Creative Commons Artist');

            const trackId = `cc_${normalizeIaIdToken(identifier)}`;
            const track: TrackItem = {
              id: trackId,
              title: String(doc.title || 'Open Audio Track'),
              artists: [{ name: rawArtist.slice(0, 100) }],
              album:
                mp3Candidates.length > 1
                  ? { id: `ia_alb_${normalizeIaIdToken(identifier)}`, name: String(doc.title || 'Collection') }
                  : undefined,
              duration,
              durationSeconds,
              thumbnail: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
              subtitle:
                category === 'audiobook'
                  ? 'Public Domain Audiobook · Full Audio'
                  : 'Creative Commons · Open Stream',
              itemType: 'song',
              audioUrl,
              sourceProvider: 'internet-archive',
              audioFormat: format,
              mimeType,
              fileSizeBytes,
            };

            registerDirectAudio(trackId, {
              track,
              url: audioUrl,
              mimeType,
              fileSizeBytes: fileSizeBytes ?? null,
              format,
              provider: 'internet-archive',
              category,
              identifier,
            });
            return track;
          } catch {
            return null;
          }
        })
      );

      const clean = resolved.filter((t): t is TrackItem => t !== null).slice(0, limitCount);
      return setCached(cacheKey, clean, 15 * 60 * 1000);
    } catch {
      return [];
    }
  }

  async function searchInternetArchiveCollections(
    queryText: string,
    category: string,
    limitCount = 6
  ): Promise<MediaCardItem[]> {
    const cacheKey = `ia-cols:${queryText.toLowerCase()}:${category}:${limitCount}`;
    const cached = getCached<MediaCardItem[]>(cacheKey);
    if (cached) return cached;

    try {
      const fullQuery = `${queryText} AND mediatype:audio AND (licenseurl:*creativecommons* OR licenseurl:*publicdomain* OR collection:librivoxaudio) AND (format:"VBR MP3" OR format:"MP3")`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(
        `https://archive.org/advancedsearch.php?q=${encodeURIComponent(fullQuery)}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&sort[]=downloads+desc&rows=${limitCount}&output=json`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return [];
      const json = (await res.json()) as {
        response?: { docs?: Array<{ identifier?: string; title?: string; creator?: string | string[]; year?: string }> };
      };
      const cards: MediaCardItem[] = [];
      for (const doc of json.response?.docs || []) {
        const ident = typeof doc.identifier === 'string' ? doc.identifier.trim() : '';
        const title = typeof doc.title === 'string' ? doc.title.trim() : '';
        if (!ident || !title || NSFW_FILTER_RE.test(title)) continue;
        const safeToken = normalizeIaIdToken(ident);
        setCached(`ia-ident-map:${safeToken}`, ident, 24 * 60 * 60 * 1000);
        const creator = Array.isArray(doc.creator)
          ? String(doc.creator[0] || 'Open Archive')
          : String(doc.creator || 'Open Archive');
        cards.push({
          id: `ia_alb_${safeToken}`,
          title: title.slice(0, 140),
          subtitle: `${category === 'audiobook' ? 'Audiobook' : 'Album'} · ${creator.slice(0, 80)}`,
          thumbnail: `https://archive.org/services/img/${encodeURIComponent(ident)}`,
          itemType: 'album',
          year: doc.year ? String(doc.year) : undefined,
          artists: [{ name: creator.slice(0, 80) }],
        });
      }
      return setCached(cacheKey, cards, 20 * 60 * 1000);
    } catch {
      return [];
    }
  }

  async function resolveInternetArchiveAlbum(rawTokenOrId: string): Promise<AlbumDetailResponse | null> {
    const cleanToken = rawTokenOrId.replace(/^ia_alb_/, '');
    const mappedIdent = getCached<string>(`ia-ident-map:${cleanToken}`) || cleanToken;
    const cacheKey = `ia-album-detail:${mappedIdent}`;
    const cached = getCached<AlbumDetailResponse>(cacheKey);
    if (cached) {
      for (const t of cached.tracks) {
        if (t.audioUrl && !directAudioRegistry.has(t.id)) {
          registerDirectAudio(t.id, {
            track: t,
            url: t.audioUrl,
            mimeType: t.mimeType || 'audio/mpeg',
            fileSizeBytes: t.fileSizeBytes ?? null,
            format: t.audioFormat || 'mp3',
            provider: 'internet-archive',
            category: 'song',
            identifier: mappedIdent,
          });
        }
      }
      return cached;
    }

    try {
      const fetchMeta = async (ident: string) => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 5000);
        const r = await fetch(`https://archive.org/metadata/${encodeURIComponent(ident)}`, {
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (!r.ok) return null;
        return (await r.json()) as {
          metadata?: {
            identifier?: string;
            title?: string;
            creator?: string | string[];
            description?: string | string[];
            date?: string;
            collection?: string | string[];
          };
          files?: Array<{
            name?: string;
            title?: string;
            format?: string;
            length?: string;
            size?: string;
            track?: string;
          }>;
        };
      };

      let meta = await fetchMeta(mappedIdent);
      let resolvedIdent = mappedIdent;
      if ((!meta || !meta.files?.length) && mappedIdent.includes('_')) {
        const dotCandidate = mappedIdent.replace(/_/g, '-');
        const alt = await fetchMeta(dotCandidate);
        if (alt?.files?.length) {
          meta = alt;
          resolvedIdent = dotCandidate;
        }
      }
      if (!meta || !Array.isArray(meta.files)) return null;

      const albumTitle = String(meta.metadata?.title || resolvedIdent);
      const rawCreator = Array.isArray(meta.metadata?.creator)
        ? String(meta.metadata?.creator[0] || 'Creative Commons Artist')
        : String(meta.metadata?.creator || 'Creative Commons Artist');
      const collections = Array.isArray(meta.metadata?.collection)
        ? meta.metadata?.collection.join(' ')
        : String(meta.metadata?.collection || '');
      const isAudiobook = /librivox/i.test(collections);
      const category = isAudiobook ? 'audiobook' : 'song';
      const thumb = `https://archive.org/services/img/${encodeURIComponent(resolvedIdent)}`;

      const mp3Files = meta.files
        .filter((f) => {
          if (typeof f.name !== 'string') return false;
          const lower = f.name.toLowerCase();
          return lower.endsWith('.mp3') && !lower.includes('_64kb.mp3');
        })
        .sort((a, b) => {
          const ta = Number.parseInt(String(a.track || '9999'), 10);
          const tb = Number.parseInt(String(b.track || '9999'), 10);
          if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
          return String(a.name || '').localeCompare(String(b.name || ''));
        });

      const fallbackFiles =
        mp3Files.length > 0
          ? mp3Files
          : meta.files.filter((f) => typeof f.name === 'string' && f.name.toLowerCase().endsWith('.mp3'));

      const tracks: TrackItem[] = [];
      for (let i = 0; i < Math.min(40, fallbackFiles.length); i++) {
        const f = fallbackFiles[i];
        if (!f.name) continue;
        const audioUrl = `https://archive.org/download/${encodeURIComponent(resolvedIdent)}/${f.name
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/')}`;
        if (!isAllowedMediaStreamUrl(audioUrl)) continue;
        const { durationSeconds, duration } = parseArchiveDuration(f.length);
        const rawSize = Number.parseInt(String(f.size || ''), 10);
        const fileSizeBytes = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : undefined;
        const { format, mimeType } = extFromAudioFile(f.name);
        const baseName = f.name.split('/').pop()?.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') || `Track ${i + 1}`;
        const trackTitle = (f.title && f.title.trim()) || baseName;
        const trackId = `ia_${normalizeIaIdToken(resolvedIdent)}__t${i}`;

        const track: TrackItem = {
          id: trackId,
          title: trackTitle.slice(0, 200),
          artists: [{ name: rawCreator.slice(0, 100) }],
          album: { id: `ia_alb_${normalizeIaIdToken(resolvedIdent)}`, name: albumTitle.slice(0, 160) },
          duration,
          durationSeconds,
          thumbnail: thumb,
          subtitle: isAudiobook ? 'Public Domain Audiobook' : 'Creative Commons · Open Stream',
          itemType: 'song',
          audioUrl,
          sourceProvider: 'internet-archive',
          audioFormat: format,
          mimeType,
          fileSizeBytes,
        };
        tracks.push(track);
        registerDirectAudio(trackId, {
          track,
          url: audioUrl,
          mimeType,
          fileSizeBytes: fileSizeBytes ?? null,
          format,
          provider: 'internet-archive',
          category,
          identifier: resolvedIdent,
        });
      }

      if (tracks.length === 0) return null;
      const descRaw = Array.isArray(meta.metadata?.description)
        ? meta.metadata?.description[0]
        : meta.metadata?.description;
      const descClean = typeof descRaw === 'string' ? descRaw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : undefined;

      const album: AlbumDetailResponse = {
        id: `ia_alb_${normalizeIaIdToken(resolvedIdent)}`,
        title: albumTitle.slice(0, 200),
        subtitle: `${isAudiobook ? 'Audiobook' : 'Creative Commons Album'} · ${rawCreator}`,
        description: descClean ? descClean.slice(0, 500) : undefined,
        thumbnail: thumb,
        year: meta.metadata?.date ? String(meta.metadata.date).slice(0, 4) : undefined,
        trackCount: `${tracks.length} tracks`,
        artists: [{ name: rawCreator.slice(0, 100) }],
        tracks,
      };
      return setCached(cacheKey, album, 20 * 60 * 1000);
    } catch {
      return null;
    }
  }

  // Decode XML entities cleanly for Podcast RSS parsing
  function decodeXmlText(raw: string): string {
    return raw
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function extractRssTag(block: string, tag: string): string {
    const escaped = tag.replace(/:/g, '\\:');
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const m = re.exec(block);
    return m ? decodeXmlText(m[1]) : '';
  }

  function formatPodcastShowResult(
    collectionId: string,
    showName: string,
    artistName: string,
    artworkUrl: string,
    rssXml: string,
    maxEpisodes = 20
  ): PlaylistDetailResponse | null {
    const items = rssXml.match(/<item[\s\S]*?<\/item>/gi) || [];
    const tracks: TrackItem[] = [];
    for (let i = 0; i < Math.min(maxEpisodes, items.length); i++) {
      const itemXml = items[i];
      const encMatch = /<enclosure\b([^>]*?)\/?>/i.exec(itemXml);
      if (!encMatch) continue;
      const attrs = encMatch[1];
      const urlMatch = /\burl=["']([^"']+)["']/i.exec(attrs);
      if (!urlMatch) continue;
      const rawUrl = decodeXmlText(urlMatch[1]).replace(/^http:\/\//i, 'https://');
      if (!isSafePublicMediaUrl(rawUrl)) continue;

      const typeMatch = /\btype=["']([^"']+)["']/i.exec(attrs);
      const lenMatch = /\blength=["'](\d+)["']/i.exec(attrs);
      const epTitle = extractRssTag(itemXml, 'title') || `${showName} Episode ${i + 1}`;
      if (NSFW_FILTER_RE.test(epTitle)) continue;
      const rawDur = extractRssTag(itemXml, 'itunes:duration');
      const { durationSeconds, duration } = parseArchiveDuration(rawDur);
      const rawBytes = lenMatch ? Number.parseInt(lenMatch[1], 10) : 0;
      const fileSizeBytes = Number.isFinite(rawBytes) && rawBytes > 0 ? rawBytes : undefined;

      let mimeType = (typeMatch?.[1] || 'audio/mpeg').split(';')[0].trim().toLowerCase();
      if (!mimeType.startsWith('audio/')) mimeType = 'audio/mpeg';
      const audioFormat = mimeType.includes('mp4') || mimeType.includes('m4a') || rawUrl.toLowerCase().includes('.m4a')
        ? 'm4a'
        : mimeType.includes('ogg')
          ? 'ogg'
          : 'mp3';

      const trackId = `pod_${collectionId}_${i}`;
      const track: TrackItem = {
        id: trackId,
        title: epTitle.slice(0, 200),
        artists: [{ name: (artistName || showName).slice(0, 100) }],
        album: { id: `pod_show_${collectionId}`, name: showName.slice(0, 140) },
        duration,
        durationSeconds,
        thumbnail: artworkUrl,
        subtitle: `Podcast · ${showName}`,
        itemType: 'song',
        audioUrl: rawUrl,
        sourceProvider: 'podcast',
        audioFormat,
        mimeType,
        fileSizeBytes,
      };
      tracks.push(track);
      registerDirectAudio(trackId, {
        track,
        url: rawUrl,
        mimeType,
        fileSizeBytes: fileSizeBytes ?? null,
        format: audioFormat,
        provider: 'podcast',
        category: 'podcast',
      });
    }

    if (tracks.length === 0) return null;
    return {
      id: `pod_show_${collectionId}`,
      title: showName,
      subtitle: `Podcast Show · ${artistName}`,
      description: `Full-length podcast episodes from ${showName}.`,
      thumbnail: artworkUrl,
      author: artistName,
      trackCount: `${tracks.length} episodes`,
      tracks,
    };
  }

  async function resolvePodcastShow(collectionIdRaw: string): Promise<PlaylistDetailResponse | null> {
    const collectionId = collectionIdRaw.replace(/[^0-9]/g, '');
    if (!collectionId) return null;
    const cacheKey = `pod-show:${collectionId}`;
    const cached = getCached<PlaylistDetailResponse>(cacheKey);
    if (cached) {
      for (const t of cached.tracks) {
        if (t.audioUrl && !directAudioRegistry.has(t.id)) {
          registerDirectAudio(t.id, {
            track: t,
            url: t.audioUrl,
            mimeType: t.mimeType || 'audio/mpeg',
            fileSizeBytes: t.fileSizeBytes ?? null,
            format: t.audioFormat || 'mp3',
            provider: 'podcast',
            category: 'podcast',
          });
        }
      }
      return cached;
    }

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const lookupRes = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(collectionId)}`, {
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!lookupRes.ok) return null;
      const lookupJson = (await lookupRes.json()) as {
        results?: Array<{
          collectionId?: number;
          collectionName?: string;
          artistName?: string;
          feedUrl?: string;
          artworkUrl600?: string;
          artworkUrl100?: string;
        }>;
      };
      const show = lookupJson.results?.[0];
      if (!show?.feedUrl || !isSafePublicMediaUrl(show.feedUrl)) return null;

      const rssCtrl = new AbortController();
      const rssTimer = setTimeout(() => rssCtrl.abort(), 5500);
      const rssRes = await fetch(show.feedUrl, {
        headers: { 'User-Agent': 'Meloori/1.0' },
        signal: rssCtrl.signal,
      });
      clearTimeout(rssTimer);
      if (!rssRes.ok) return null;
      const rssXml = await rssRes.text();
      const parsed = formatPodcastShowResult(
        collectionId,
        show.collectionName || 'Podcast',
        show.artistName || 'Podcast Host',
        show.artworkUrl600 || show.artworkUrl100 || '',
        rssXml,
        25
      );
      if (!parsed) return null;
      return setCached(cacheKey, parsed, 20 * 60 * 1000);
    } catch {
      return null;
    }
  }

  async function searchPodcastsViaItunes(
    queryText: string,
    maxShows = 4,
    episodesPerShow = 3
  ): Promise<{ tracks: TrackItem[]; shows: MediaCardItem[] }> {
    const q = queryText.trim();
    if (!q) return { tracks: [], shows: [] };
    const cacheKey = `itunes-pod:${q.toLowerCase()}:${maxShows}:${episodesPerShow}`;
    const cached = getCached<{ tracks: TrackItem[]; shows: MediaCardItem[] }>(cacheKey);
    if (cached) return cached;

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=podcast&limit=${Math.min(10, maxShows + 2)}`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return { tracks: [], shows: [] };
      const json = (await res.json()) as {
        results?: Array<{
          collectionId?: number;
          collectionName?: string;
          artistName?: string;
          feedUrl?: string;
          artworkUrl600?: string;
          artworkUrl100?: string;
        }>;
      };
      const showCandidates = (json.results || []).filter(
        (s) => s.collectionId && s.feedUrl && isSafePublicMediaUrl(s.feedUrl) && !NSFW_FILTER_RE.test(String(s.collectionName || ''))
      );

      const tracks: TrackItem[] = [];
      const shows: MediaCardItem[] = [];

      await Promise.all(
        showCandidates.slice(0, maxShows).map(async (s) => {
          const cid = String(s.collectionId);
          const feedUrl = String(s.feedUrl);
          try {
            const rssCtrl = new AbortController();
            const rssTimer = setTimeout(() => rssCtrl.abort(), 4500);
            const rssRes = await fetch(feedUrl, {
              headers: { 'User-Agent': 'Meloori/1.0' },
              signal: rssCtrl.signal,
            });
            clearTimeout(rssTimer);
            if (!rssRes.ok) return;
            const xml = await rssRes.text();
            const showResult = formatPodcastShowResult(
              cid,
              String(s.collectionName || 'Podcast'),
              String(s.artistName || 'Host'),
              String(s.artworkUrl600 || s.artworkUrl100 || ''),
              xml,
              20
            );
            if (!showResult || showResult.tracks.length === 0) return;
            setCached(`pod-show:${cid}`, showResult, 20 * 60 * 1000);
            shows.push({
              id: showResult.id,
              title: showResult.title,
              subtitle: showResult.subtitle,
              thumbnail: showResult.thumbnail,
              itemType: 'playlist',
            });
            tracks.push(...showResult.tracks.slice(0, episodesPerShow));
          } catch {
            // Skip slow or dead RSS feed
          }
        })
      );

      return setCached(cacheKey, { tracks, shows }, 15 * 60 * 1000);
    } catch {
      return { tracks: [], shows: [] };
    }
  }

  async function resolveDirectAudioEntry(videoId: string): Promise<StoredDirectAudio | null> {
    const existing = directAudioRegistry.get(videoId);
    if (existing) return existing;

    if (videoId.startsWith('pod_')) {
      const m = /^pod_(\d+)_(\d+)$/.exec(videoId);
      if (m) {
        await resolvePodcastShow(m[1]);
        return directAudioRegistry.get(videoId) || null;
      }
      return null;
    }

    if (videoId.startsWith('ia_')) {
      const m = /^ia_(.+)__t(\d+)$/.exec(videoId);
      if (m) {
        await resolveInternetArchiveAlbum(m[1]);
        return directAudioRegistry.get(videoId) || null;
      }
    }

    if (videoId.startsWith('cc_')) {
      const safeToken = videoId.slice('cc_'.length);
      const alb = await resolveInternetArchiveAlbum(safeToken);
      if (alb && alb.tracks.length > 0) {
        const first = alb.tracks[0];
        const entry: StoredDirectAudio = {
          track: { ...first, id: videoId },
          url: first.audioUrl || '',
          mimeType: first.mimeType || 'audio/mpeg',
          fileSizeBytes: first.fileSizeBytes ?? null,
          format: first.audioFormat || 'mp3',
          provider: 'internet-archive',
          category: 'song',
        };
        if (entry.url) {
          registerDirectAudio(videoId, entry);
          return entry;
        }
      }
    }

    return null;
  }

  interface AudiusApiTrack {
    id?: string;
    title?: string;
    duration?: number;
    is_streamable?: boolean;
    is_downloadable?: boolean;
    download?: { is_downloadable?: boolean };
    genre?: string;
    permalink?: string;
    artwork?: Record<string, string>;
    user?: { id?: string; name?: string; handle?: string };
  }

  function mapAudiusTrack(item: AudiusApiTrack): TrackItem | null {
    const rawId = typeof item.id === 'string' ? item.id.trim() : '';
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!rawId || !title || item.is_streamable === false) return null;
    if (isExplicitAiMusic(title, item.user?.name)) return null;

    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeId) return null;

    const durSec =
      typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 3
        ? Math.round(item.duration)
        : undefined;
    const duration = durSec
      ? `${Math.floor(durSec / 60)}:${String(durSec % 60).padStart(2, '0')}`
      : undefined;

    const thumb =
      item.artwork?.['480x480'] ||
      item.artwork?.['1000x1000'] ||
      item.artwork?.['150x150'] ||
      '';

    const isDownloadable = Boolean(item.is_downloadable || item.download?.is_downloadable);

    return {
      id: `aud_${safeId}`,
      title,
      artists: [
        {
          name: item.user?.name?.trim() || 'Independent Artist',
          ...(item.user?.id ? { id: String(item.user.id) } : {}),
        },
      ],
      duration,
      durationSeconds: durSec,
      thumbnail: thumb,
      subtitle: item.genre ? `${item.genre} · Direct Audio` : 'Direct Background Audio',
      itemType: 'song',
      audioUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(safeId)}/stream?app_name=meloori`,
      sourceProvider: 'royalty-free',
      isDownloadable,
      ...(isDownloadable ? { licenseLabel: 'Artist Free Download (Audius)' } : {}),
      ...(item.permalink ? { externalUrl: `https://audius.co${item.permalink}` } : {}),
    };
  }

  async function searchAudiusTracks(queryText: string, limitCount = 14): Promise<TrackItem[]> {
    const q = queryText.trim();
    if (!q) return [];
    const cacheKey = `audius-tracks:${q.toLowerCase()}:${limitCount}`;
    const cached = getCached<TrackItem[]>(cacheKey);
    if (cached) return cached;

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(
        `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=meloori`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return [];
      const json = (await res.json()) as { data?: AudiusApiTrack[] };
      const mapped = (json.data || [])
        .map((t) => mapAudiusTrack(t))
        .filter((t): t is TrackItem => t !== null)
        .slice(0, limitCount);
      return setCached(cacheKey, mapped, 5 * 60 * 1000);
    } catch {
      return [];
    }
  }

  async function searchAudiusPlaylists(queryText: string, limitCount = 8): Promise<MediaCardItem[]> {
    const q = queryText.trim();
    if (!q) return [];
    const cacheKey = `audius-playlists:${q.toLowerCase()}:${limitCount}`;
    const cached = getCached<MediaCardItem[]>(cacheKey);
    if (cached) return cached;

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(
        `https://discoveryprovider.audius.co/v1/playlists/search?query=${encodeURIComponent(q)}&app_name=meloori`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return [];
      const json = (await res.json()) as {
        data?: Array<{
          id?: string;
          playlist_name?: string;
          artwork?: Record<string, string>;
          user?: { name?: string };
        }>;
      };
      const mapped = (json.data || [])
        .map((p): MediaCardItem | null => {
          const safeId = typeof p.id === 'string' ? p.id.replace(/[^a-zA-Z0-9_-]/g, '') : '';
          const title = typeof p.playlist_name === 'string' ? p.playlist_name.trim() : '';
          if (!safeId || !title) return null;
          const thumb =
            p.artwork?.['480x480'] ||
            p.artwork?.['1000x1000'] ||
            p.artwork?.['150x150'] ||
            '';
          return {
            id: `aud_pl_${safeId}`,
            title,
            subtitle: `Playlist • ${p.user?.name?.trim() || 'Meloori'}`,
            thumbnail: thumb,
            itemType: 'playlist',
          };
        })
        .filter((p): p is MediaCardItem => p !== null)
        .slice(0, limitCount);
      return setCached(cacheKey, mapped, 5 * 60 * 1000);
    } catch {
      return [];
    }
  }

  // 1b. Live Genre Feed (Phonk, Hip-Hop, Electronic, etc.)
  app.get('/api/ytmusic/genre/:slug', async (req, res) => {
    try {
      const slug = String(req.params.slug || 'phonk').toLowerCase();
      const config = GENRE_CONFIG[slug] || { title: slug, query: slug };
      const cacheKey = `genre:${slug}`;
      const cached = getCached<GenreFeedResponse>(cacheKey);
      if (cached) return res.json(cached);

      const yt = await getYouTubeClient();
      const [songsRes, playlistsRes, albumsRes, officialTracks] = await Promise.all([
        yt.music.search(config.query, { type: 'song' }).catch(() => null),
        yt.music.search(config.query, { type: 'playlist' }).catch(() => null),
        yt.music.search(config.query, { type: 'album' }).catch(() => null),
        searchOfficialYouTubeDataApi(config.query, 8),
      ]);

      const extractItems = (r: typeof songsRes): unknown[] => {
        const shelf = (r?.contents as Array<Record<string, unknown>> | undefined)?.find(
          (c) => c.type === 'MusicShelf'
        );
        return Array.isArray(shelf?.contents) ? shelf.contents : [];
      };

      const ytMusicTracks = extractItems(songsRes)
        .map((item) => normalizeTrack(item))
        .filter((t): t is TrackItem => t !== null);

      let tracks = dedupeTracks([...ytMusicTracks, ...officialTracks]);
      let playlists = extractItems(playlistsRes)
        .map((item) => normalizeCard(item))
        .filter((c): c is MediaCardItem => c !== null);

      if (tracks.length < 4 || playlists.length === 0) {
        const [audiusTracks, audiusPlaylists] = await Promise.all([
          tracks.length < 4 ? searchAudiusTracks(config.query, 15) : Promise.resolve([]),
          playlists.length === 0 ? searchAudiusPlaylists(config.query, 8) : Promise.resolve([]),
        ]);
        if (audiusTracks.length > 0) {
          tracks = dedupeTracks([...tracks, ...audiusTracks]);
        }
        if (playlists.length === 0 && audiusPlaylists.length > 0) {
          playlists = audiusPlaylists;
        }
      }

      const albums = extractItems(albumsRes)
        .map((item) => normalizeCard(item))
        .filter((c): c is MediaCardItem => c !== null);

      const nextToken = saveContinuation(songsRes);

      const payload: GenreFeedResponse = {
        slug,
        title: config.title,
        tracks,
        playlists,
        albums,
        nextToken,
      };
      return res.json(setCached(cacheKey, payload, 5 * 60 * 1000));
    } catch (err) {
      console.error('Error fetching genre feed:', err);
      return res.status(500).json({ error: 'Failed to load genre feed' });
    }
  });

  // 1c. Dedicated Phonk Hub (All 10 Phonk Subgenres + Direct CC & Open Phonk Audio)
  app.get('/api/ytmusic/phonk', async (req, res) => {
    try {
      const requested = String(req.query.subgenre || 'brazilian-phonk').toLowerCase();
      const activeMeta =
        PHONK_SUBGENRES.find((s) => s.slug === requested) || PHONK_SUBGENRES[0];
      const cacheKey = `phonk-hub:${activeMeta.slug}`;
      const cached = getCached<PhonkHubResponse>(cacheKey);
      if (cached) return res.json(cached);

      const yt = await getYouTubeClient();
      const [
        songsRes,
        playlistsRes,
        albumsRes,
        officialTracks,
        audiusTracks,
        audiusPlaylists,
        royaltyFreeTracks,
      ] = await Promise.all([
        yt.music.search(activeMeta.query, { type: 'song' }).catch(() => null),
        yt.music.search(activeMeta.query, { type: 'playlist' }).catch(() => null),
        yt.music.search(activeMeta.query, { type: 'album' }).catch(() => null),
        searchOfficialYouTubeDataApi(activeMeta.query, 8),
        searchAudiusTracks(activeMeta.query, 14),
        searchAudiusPlaylists(activeMeta.name, 8),
        searchCreativeCommonsArchiveTracks(activeMeta.ccQuery, 8, 'phonk'),
      ]);

      const extractItems = (r: typeof songsRes): unknown[] => {
        const shelf = (r?.contents as Array<Record<string, unknown>> | undefined)?.find(
          (c) => c.type === 'MusicShelf'
        );
        return Array.isArray(shelf?.contents) ? shelf.contents : [];
      };

      const ytMusicTracks = extractItems(songsRes)
        .map((item) => normalizeTrack(item))
        .filter((t): t is TrackItem => t !== null);

      const tracks = dedupeTracks([...ytMusicTracks, ...officialTracks, ...audiusTracks]);
      const ytPlaylists = extractItems(playlistsRes)
        .map((item) => normalizeCard(item))
        .filter((c): c is MediaCardItem => c !== null);
      const playlists = ytPlaylists.length > 0 ? ytPlaylists : audiusPlaylists;
      const albums = extractItems(albumsRes)
        .map((item) => normalizeCard(item))
        .filter((c): c is MediaCardItem => c !== null);

      const nextToken = saveContinuation(songsRes);

      const payload: PhonkHubResponse = {
        subgenres: PHONK_SUBGENRES.map(({ slug, name, description, bpmRange, accent }) => ({
          slug,
          name,
          description,
          bpmRange,
          accent,
        })),
        activeSubgenre: activeMeta.slug,
        title: activeMeta.name,
        description: activeMeta.description,
        tracks,
        playlists,
        albums,
        royaltyFreeTracks,
        nextToken,
      };
      return res.json(setCached(cacheKey, payload, 5 * 60 * 1000));
    } catch (err) {
      console.error('Error fetching Phonk hub:', err);
      return res.status(500).json({ error: 'Failed to load Phonk Music hub' });
    }
  });

  // 2. Explore (New Releases, Daily Trending / Charts, Moods & Genres)
  app.get('/api/ytmusic/explore', async (req, res) => {
    try {
      const dateKey = parseDateKey(req.query.date);
      const forceRefresh = req.query.refresh === '1';
      const cacheKey = `explore:${dateKey}`;

      if (!forceRefresh) {
        const cached = getCached<ExploreResponse>(cacheKey);
        if (cached) return res.json(cached);
      }

      const yt = await getYouTubeClient();
      const [explore, todaysHits, top100Global] = await Promise.all([
        yt.music.getExplore(),
        fetchLivePlaylistTracks(yt, TODAYS_HITS_PLAYLIST_ID, forceRefresh),
        fetchLivePlaylistTracks(yt, GLOBAL_TOP_100_PLAYLIST_ID, forceRefresh),
      ]);

      const sections = normalizeSectionList((explore.sections as unknown[]) || []);

      const rawNewReleases = sections.find((s) => s.kind === 'cards')?.cards || [];
      const rawTrending = sections.find((s) => s.kind === 'tracks')?.tracks || [];
      const moods = sections.find((s) => s.kind === 'moods')?.moods || [];

      const newReleases = seededShuffle(dedupeCards(rawNewReleases), `${dateKey}:explore-releases`);
      const trending = buildDailyPopularTracks(
        dateKey,
        rawTrending,
        todaysHits,
        top100Global
      ).slice(0, 40);

      const payload: ExploreResponse = {
        newReleases,
        trending,
        moods,
        sections,
        updatedDate: dateKey,
      };

      setCached('explore', payload, DAILY_FEED_TTL_MS);
      return res.json(setCached(cacheKey, payload, DAILY_FEED_TTL_MS));
    } catch (err) {
      console.error('Error fetching Meloori explore:', err);
      return res.status(500).json({ error: 'Failed to load Meloori explore' });
    }
  });

  // 3. Moods & Genres Detail
  app.get('/api/ytmusic/mood', async (req, res) => {
    try {
      const browseId = String(req.query.browseId || 'FEmusic_moods_and_genres_category');
      const params = String(req.query.params || '');
      if (!params) {
        return res.status(400).json({ error: 'Missing params for mood category' });
      }

      const cacheKey = `mood:${browseId}:${params}`;
      const cached = getCached<MoodDetailResponse>(cacheKey);
      if (cached) return res.json(cached);

      const yt = await getYouTubeClient();
      const raw = await yt.actions.execute('/browse', {
        browseId,
        params,
        client: 'YTMUSIC',
      });

      const data = raw.data as Record<string, unknown>;
      const header = data?.header as Record<string, unknown> | undefined;
      const title =
        extractText((header?.musicHeaderRenderer as Record<string, unknown> | undefined)?.title) || 'Mood & Genre';

      const tabs = (
        (data?.contents as Record<string, unknown> | undefined)?.singleColumnBrowseResultsRenderer as
          | Record<string, unknown>
          | undefined
      )?.tabs as Array<Record<string, unknown>> | undefined;

      const sectionContents = (
        ((tabs?.[0]?.tabRenderer as Record<string, unknown> | undefined)?.content as Record<string, unknown> | undefined)
          ?.sectionListRenderer as Record<string, unknown> | undefined
      )?.contents as Array<Record<string, unknown>> | undefined;

      const sections: ShelfSection[] = [];

      for (const sec of sectionContents || []) {
        const shelf = (sec.musicCarouselShelfRenderer || sec.gridRenderer) as Record<string, unknown> | undefined;
        if (!shelf) continue;

        const shelfHeader = shelf.header as Record<string, unknown> | undefined;
        const shelfTitle =
          extractText((shelfHeader?.musicCarouselShelfBasicHeaderRenderer as Record<string, unknown> | undefined)?.title) ||
          extractText((shelfHeader?.gridHeaderRenderer as Record<string, unknown> | undefined)?.title) ||
          'Curated Playlists';

        const rawItems = (shelf.contents || shelf.items) as Array<Record<string, unknown>> | undefined;
        const cards = (rawItems || [])
          .map((item) => normalizeRawBrowseItem(item))
          .filter((c): c is MediaCardItem => c !== null);

        if (cards.length > 0) {
          sections.push({
            title: shelfTitle,
            kind: 'cards',
            cards,
          });
        }
      }

      const payload: MoodDetailResponse = { title, sections };
      return res.json(setCached(cacheKey, payload, 5 * 60 * 1000));
    } catch (err) {
      console.error('Error fetching mood category:', err);
      return res.status(500).json({ error: 'Failed to load mood playlists' });
    }
  });

  // 4. Search Suggestions
  app.get('/api/ytmusic/suggestions', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) return res.json({ suggestions: [] });

      const cacheKey = `sugg:${q.toLowerCase()}`;
      const cached = getCached<{ suggestions: string[] }>(cacheKey);
      if (cached) return res.json(cached);

      const yt = await getYouTubeClient();
      const raw = await yt.music.getSearchSuggestions(q);
      const suggestions: string[] = [];

      if (Array.isArray(raw)) {
        for (const section of raw) {
          const contents = (section as unknown as Record<string, unknown>)?.contents;
          if (Array.isArray(contents)) {
            for (const item of contents) {
              const obj = item as Record<string, unknown>;
              const text = extractText(obj.suggestion || obj.title || obj.query);
              if (text && !suggestions.includes(text)) suggestions.push(text);
            }
          }
        }
      }

      return res.json(setCached(cacheKey, { suggestions: suggestions.slice(0, 8) }, 2 * 60 * 1000));
    } catch (err) {
      console.error('Error fetching suggestions:', err);
      return res.json({ suggestions: [] });
    }
  });

  // 5. Search
  app.get('/api/ytmusic/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const type = (String(req.query.type || 'all') as SearchFilterType) || 'all';
      if (!q) {
        return res.json({
          query: '',
          type,
          topResult: null,
          tracks: [],
          albums: [],
          artists: [],
          playlists: [],
        } satisfies SearchResponse);
      }

      const cacheKey = `search:${type}:${q.toLowerCase()}`;
      const cached = getCached<SearchResponse>(cacheKey);
      if (cached) return res.json(cached);

      const yt = await getYouTubeClient();

      if (type === 'all') {
        const [allRes, songsRes, albumsRes, artistsRes, playlistsRes] = await Promise.all([
          yt.music.search(q).catch(() => null),
          yt.music.search(q, { type: 'song' }).catch(() => null),
          yt.music.search(q, { type: 'album' }).catch(() => null),
          yt.music.search(q, { type: 'artist' }).catch(() => null),
          yt.music.search(q, { type: 'playlist' }).catch(() => null),
        ]);

        let topResult: MediaCardItem | TrackItem | null = null;
        const cardShelf = (allRes?.contents as Array<Record<string, unknown>> | undefined)?.find(
          (c) => c.type === 'MusicCardShelf'
        );
        if (cardShelf) {
          const title = extractText(cardShelf.title);
          const subtitle = extractText(cardShelf.subtitle);
          const thumb = extractThumbnail(cardShelf, 544);
          const payload = (cardShelf.on_tap as Record<string, unknown> | undefined)?.payload as
            | Record<string, unknown>
            | undefined;
          const browseId = String(payload?.browseId || '');
          const videoId = String(payload?.videoId || '');

          if (browseId.startsWith('UC')) {
            topResult = { id: browseId, title, subtitle, thumbnail: thumb, itemType: 'artist' };
          } else if (browseId.startsWith('MPRE')) {
            topResult = { id: browseId, title, subtitle, thumbnail: thumb, itemType: 'album' };
          } else if (videoId) {
            topResult = {
              id: videoId,
              title,
              artists: [{ name: subtitle.split('•')[1]?.trim() || 'Meloori' }],
              thumbnail: thumb,
              itemType: 'song',
            };
          } else if (title) {
            // Fallback from artists/songs first item
            const artistShelf = (artistsRes?.contents as Array<Record<string, unknown>> | undefined)?.find(
              (c) => c.type === 'MusicShelf'
            );
            const firstArtist = Array.isArray(artistShelf?.contents) ? artistShelf.contents[0] : undefined;
            const firstArtistCard = firstArtist ? normalizeCard(firstArtist) : null;
            if (firstArtistCard && firstArtistCard.title.toLowerCase() === title.toLowerCase()) {
              topResult = firstArtistCard;
            }
          }
        }

        const extractShelfItems = (resObj: typeof songsRes): unknown[] => {
          const shelf = (resObj?.contents as Array<Record<string, unknown>> | undefined)?.find(
            (c) => c.type === 'MusicShelf'
          );
          return Array.isArray(shelf?.contents) ? shelf.contents : [];
        };

        const tracks = extractShelfItems(songsRes)
          .map((item) => normalizeTrack(item))
          .filter((t): t is TrackItem => t !== null);

        const albums = extractShelfItems(albumsRes)
          .map((item) => normalizeCard(item))
          .filter((c): c is MediaCardItem => c !== null);

        const artists = extractShelfItems(artistsRes)
          .map((item) => normalizeCard(item))
          .filter((c): c is MediaCardItem => c !== null);

        const playlists = extractShelfItems(playlistsRes)
          .map((item) => normalizeCard(item))
          .filter((c): c is MediaCardItem => c !== null);

        if (!topResult) {
          topResult = tracks[0] || artists[0] || albums[0] || null;
        }

        let resolvedTracks = tracks;
        let resolvedPlaylists = playlists;
        if (resolvedTracks.length === 0) {
          const officialFallback = await searchOfficialYouTubeDataApi(q, 12);
          if (officialFallback.length > 0) {
            resolvedTracks = officialFallback;
          }
        }
        if (resolvedTracks.length === 0) {
          const [audiusTracks, audiusPlaylists] = await Promise.all([
            searchAudiusTracks(q, 15),
            resolvedPlaylists.length === 0 ? searchAudiusPlaylists(q, 8) : Promise.resolve([]),
          ]);
          if (audiusTracks.length > 0) {
            resolvedTracks = audiusTracks;
          }
          if (resolvedPlaylists.length === 0 && audiusPlaylists.length > 0) {
            resolvedPlaylists = audiusPlaylists;
          }
        }
        if (resolvedTracks.length === 0 && !topResult) {
          const tokens = cleanMatchText(q).split(' ').filter((w) => w.length >= 2);
          if (tokens.length > 0) {
            const pool = await getBrowseRadioTrackPool(yt);
            resolvedTracks = pool
              .filter((t) => {
                const hay = cleanMatchText(`${t.title} ${t.artists.map((a) => a.name).join(' ')}`);
                return tokens.every((tok) => hay.includes(tok));
              })
              .slice(0, 20);
          }
        }
        if (!topResult && resolvedTracks.length > 0) {
          topResult = resolvedTracks[0];
        }

        const response: SearchResponse = {
          query: q,
          type,
          topResult,
          tracks: resolvedTracks,
          albums,
          artists,
          playlists: resolvedPlaylists,
          nextToken: saveContinuation(songsRes),
        };
        return res.json(setCached(cacheKey, response, 2 * 60 * 1000));
      }

      const typedRes = await yt.music.search(q, { type }).catch(() => null);
      const shelf = (typedRes?.contents as Array<Record<string, unknown>> | undefined)?.find(
        (c) => c.type === 'MusicShelf'
      );
      const rawItems = Array.isArray(shelf?.contents) ? shelf.contents : [];
      const nextToken = saveContinuation(typedRes);

      let typedTracks =
        type === 'song' || type === 'video'
          ? rawItems.map((i) => normalizeTrack(i)).filter((t): t is TrackItem => t !== null)
          : [];

      if ((type === 'song' || type === 'video') && typedTracks.length === 0) {
        const officialFallback = await searchOfficialYouTubeDataApi(q, 15);
        if (officialFallback.length > 0) {
          typedTracks = officialFallback;
        }
      }
      if ((type === 'song' || type === 'video') && typedTracks.length === 0) {
        typedTracks = await searchAudiusTracks(q, 15);
      }
      if ((type === 'song' || type === 'video') && typedTracks.length === 0) {
        const tokens = cleanMatchText(q).split(' ').filter((w) => w.length >= 2);
        if (tokens.length > 0) {
          const pool = await getBrowseRadioTrackPool(yt);
          typedTracks = pool
            .filter((t) => {
              const hay = cleanMatchText(`${t.title} ${t.artists.map((a) => a.name).join(' ')}`);
              return tokens.every((tok) => hay.includes(tok));
            })
            .slice(0, 20);
        }
      }

      let typedPlaylists =
        type === 'playlist'
          ? rawItems.map((i) => normalizeCard(i)).filter((c): c is MediaCardItem => c !== null)
          : [];
      if (type === 'playlist' && typedPlaylists.length === 0) {
        typedPlaylists = await searchAudiusPlaylists(q, 10);
      }

      const response: SearchResponse = {
        query: q,
        type,
        topResult: null,
        tracks: typedTracks,
        albums:
          type === 'album'
            ? rawItems.map((i) => normalizeCard(i)).filter((c): c is MediaCardItem => c !== null)
            : [],
        artists:
          type === 'artist'
            ? rawItems.map((i) => normalizeCard(i)).filter((c): c is MediaCardItem => c !== null)
            : [],
        playlists: typedPlaylists,
        nextToken,
      };

      return res.json(setCached(cacheKey, response, 2 * 60 * 1000));
    } catch (err) {
      if (!isUpstreamRateLimitedError(err)) {
        console.error('Error searching Meloori:', err);
      }
      return res.json({
        query: String(req.query.q || '').trim(),
        type: (String(req.query.type || 'all') as SearchFilterType) || 'all',
        topResult: null,
        tracks: [],
        albums: [],
        artists: [],
        playlists: [],
      } satisfies SearchResponse);
    }
  });

  // 5b. Unlimited Search Continuation
  app.get('/api/ytmusic/search-more', async (req, res) => {
    try {
      const token = String(req.query.token || '');
      const type = (String(req.query.type || 'song') as SearchFilterType) || 'song';
      if (!token) {
        return res.status(400).json({ error: 'Missing continuation token' });
      }

      const prev = getContinuationEntry(token) as
        | { getContinuation?: () => Promise<Record<string, unknown>> }
        | null;
      if (!prev || typeof prev.getContinuation !== 'function') {
        return res.json({
          tracks: [],
          albums: [],
          artists: [],
          playlists: [],
        } satisfies SearchMoreResponse);
      }

      const nextRes = await prev.getContinuation();
      const contentsObj = nextRes.contents as Record<string, unknown> | unknown[] | undefined;
      const rawItems: unknown[] = Array.isArray(contentsObj)
        ? contentsObj
        : Array.isArray((contentsObj as Record<string, unknown> | undefined)?.contents)
          ? ((contentsObj as Record<string, unknown>).contents as unknown[])
          : [];

      const nextToken = saveContinuation(nextRes);
      const effectiveType = type === 'all' ? 'song' : type;

      const payload: SearchMoreResponse = {
        tracks:
          effectiveType === 'song' || effectiveType === 'video'
            ? rawItems.map((i) => normalizeTrack(i)).filter((t): t is TrackItem => t !== null)
            : [],
        albums:
          effectiveType === 'album'
            ? rawItems.map((i) => normalizeCard(i)).filter((c): c is MediaCardItem => c !== null)
            : [],
        artists:
          effectiveType === 'artist'
            ? rawItems.map((i) => normalizeCard(i)).filter((c): c is MediaCardItem => c !== null)
            : [],
        playlists:
          effectiveType === 'playlist'
            ? rawItems.map((i) => normalizeCard(i)).filter((c): c is MediaCardItem => c !== null)
            : [],
        nextToken,
      };

      return res.json(payload);
    } catch (err) {
      console.error('Error loading more search results:', err);
      return res.status(500).json({ error: 'Failed to load more results' });
    }
  });

  // 5c. Playable Fallback Resolver (for tracks whose video ID blocks third-party embedding)
  app.get('/api/ytmusic/fallback', async (req, res) => {
    try {
      const title = String(req.query.title || '').trim();
      const artist = String(req.query.artist || '').trim();
      const excludeId = String(req.query.excludeId || '').trim();
      if (!title) return res.json({ tracks: [] });

      const query = `${title} ${artist} audio`.trim();
      const yt = await getYouTubeClient();
      const [songsRes, videosRes] = await Promise.all([
        yt.music.search(query, { type: 'song' }).catch(() => null),
        yt.music.search(`${title} ${artist} lyrics`, { type: 'video' }).catch(() => null),
      ]);

      const extractShelf = (r: typeof songsRes): TrackItem[] => {
        const shelf = (r?.contents as Array<Record<string, unknown>> | undefined)?.find(
          (c) => c.type === 'MusicShelf'
        );
        return (Array.isArray(shelf?.contents) ? shelf.contents : [])
          .map((i) => normalizeTrack(i))
          .filter((t): t is TrackItem => t !== null && t.id !== excludeId);
      };

      const candidates = [...extractShelf(songsRes), ...extractShelf(videosRes)];
      const seen = new Set<string>();
      let unique = candidates.filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      });

      if (unique.length === 0) {
        const tokens = cleanMatchText(`${title} ${artist}`)
          .split(' ')
          .filter((w) => w.length >= 3);
        if (tokens.length > 0) {
          const pool = await getBrowseRadioTrackPool(yt);
          unique = pool.filter((t) => {
            if (t.id === excludeId) return false;
            const hay = cleanMatchText(`${t.title} ${t.artists.map((a) => a.name).join(' ')}`);
            return tokens.some((tok) => hay.includes(tok));
          });
        }
      }

      return res.json({ tracks: unique.slice(0, 5) });
    } catch (err) {
      if (!isUpstreamRateLimitedError(err)) {
        console.error('Error finding playable fallback:', err);
      }
      return res.json({ tracks: [] });
    }
  });

  // 6. Album Detail
  app.get('/api/ytmusic/album/:id', async (req, res) => {
    try {
      const id = req.params.id;
      const cacheKey = `album:${id}`;
      const cached = getCached<AlbumDetailResponse>(cacheKey);
      if (cached) return res.json(cached);

      if (id.startsWith('ia_alb_')) {
        const iaAlbum = await resolveInternetArchiveAlbum(id);
        if (!iaAlbum) return res.status(404).json({ error: 'Album collection not found' });
        return res.json(setCached(cacheKey, iaAlbum, 15 * 60 * 1000));
      }

      const yt = await getYouTubeClient();
      const album = await yt.music.getAlbum(id);
      const header = (album.header as unknown as Record<string, unknown>) || {};
      const title = extractText(header.title) || 'Album';
      const subtitle = extractText(header.subtitle);
      const description = extractText(header.description);
      const thumbnail = extractThumbnail(header, 544);
      const artists = extractArtists(header);
      const year = extractText(header.year);
      const secondSubtitle = extractText(header.second_subtitle);

      const tracks = ((album.contents as unknown[]) || [])
        .map((c) => normalizeTrack(c, thumbnail, { id, name: title }))
        .filter((t): t is TrackItem => t !== null)
        .map((t) => ({
          ...t,
          artists: t.artists.length > 0 && t.artists[0].name !== 'Meloori' ? t.artists : artists,
        }));

      const payload: AlbumDetailResponse = {
        id,
        title,
        subtitle: subtitle || artists.map((a) => a.name).join(', '),
        description: description || undefined,
        thumbnail,
        year: year || undefined,
        trackCount: secondSubtitle || `${tracks.length} tracks`,
        artists,
        tracks,
      };

      return res.json(setCached(cacheKey, payload, 10 * 60 * 1000));
    } catch (err) {
      console.error('Error fetching album:', err);
      return res.status(500).json({ error: 'Failed to load album' });
    }
  });

  // 7. Playlist Detail
  app.get('/api/ytmusic/playlist/:id', async (req, res) => {
    try {
      const id = req.params.id;
      const cacheKey = `playlist:${id}`;
      const cached = getCached<PlaylistDetailResponse>(cacheKey);
      if (cached) return res.json(cached);

      if (id.startsWith('ia_alb_')) {
        const iaAlbum = await resolveInternetArchiveAlbum(id);
        if (!iaAlbum) return res.status(404).json({ error: 'Collection not found' });
        const payload: PlaylistDetailResponse = {
          id: iaAlbum.id,
          title: iaAlbum.title,
          subtitle: iaAlbum.subtitle,
          description: iaAlbum.description,
          thumbnail: iaAlbum.thumbnail,
          author: iaAlbum.artists[0]?.name,
          trackCount: iaAlbum.trackCount,
          tracks: iaAlbum.tracks,
        };
        return res.json(setCached(cacheKey, payload, 15 * 60 * 1000));
      }

      if (id.startsWith('pod_show_')) {
        const podPl = await resolvePodcastShow(id.slice('pod_show_'.length));
        if (!podPl) return res.status(404).json({ error: 'Podcast show not found' });
        return res.json(setCached(cacheKey, podPl, 15 * 60 * 1000));
      }

      if (id.startsWith('aud_pl_')) {
        const audPlId = id.slice('aud_pl_'.length).replace(/[^a-zA-Z0-9_-]/g, '');
        if (!audPlId) return res.status(400).json({ error: 'Invalid playlist ID' });
        const [metaRes, tracksRes] = await Promise.all([
          fetch(`https://discoveryprovider.audius.co/v1/playlists/${encodeURIComponent(audPlId)}?app_name=meloori`),
          fetch(`https://discoveryprovider.audius.co/v1/playlists/${encodeURIComponent(audPlId)}/tracks?app_name=meloori`),
        ]);
        const metaJson = metaRes.ok
          ? ((await metaRes.json()) as { data?: Array<{ playlist_name?: string; description?: string; artwork?: Record<string, string>; user?: { name?: string } }> })
          : null;
        const tracksJson = tracksRes.ok
          ? ((await tracksRes.json()) as { data?: AudiusApiTrack[] })
          : null;
        const plMeta = metaJson?.data?.[0];
        const tracks = (tracksJson?.data || [])
          .map((t) => mapAudiusTrack(t))
          .filter((t): t is TrackItem => t !== null);
        const payload: PlaylistDetailResponse = {
          id,
          title: plMeta?.playlist_name?.trim() || 'Playlist',
          subtitle: `Playlist • ${plMeta?.user?.name?.trim() || 'Meloori'}`,
          description: plMeta?.description?.trim() || undefined,
          thumbnail:
            plMeta?.artwork?.['480x480'] ||
            plMeta?.artwork?.['150x150'] ||
            tracks[0]?.thumbnail ||
            '',
          author: plMeta?.user?.name?.trim() || undefined,
          trackCount: `${tracks.length} tracks`,
          tracks,
        };
        return res.json(setCached(cacheKey, payload, 10 * 60 * 1000));
      }

      const yt = await getYouTubeClient();
      const playlist = await yt.music.getPlaylist(id);
      const header = (playlist.header as unknown as Record<string, unknown>) || {};
      const title = extractText(header.title) || 'Playlist';
      const subtitle = extractText(header.subtitle);
      const description = extractText(header.description);
      const thumbnail = extractThumbnail(header, 544);
      const author = extractText((header.author as Record<string, unknown> | undefined)?.name);
      const secondSubtitle = extractText(header.second_subtitle);

      const rawItems = (playlist.contents || playlist.items || []) as unknown[];
      const tracks = rawItems
        .map((c) => normalizeTrack(c, thumbnail))
        .filter((t): t is TrackItem => t !== null);

      const payload: PlaylistDetailResponse = {
        id,
        title,
        subtitle: subtitle || 'Playlist',
        description: description || undefined,
        thumbnail: thumbnail || tracks[0]?.thumbnail || '',
        author: author || undefined,
        trackCount: secondSubtitle || `${tracks.length} tracks`,
        tracks,
      };

      return res.json(setCached(cacheKey, payload, 10 * 60 * 1000));
    } catch (err) {
      console.error('Error fetching playlist:', err);
      return res.status(500).json({ error: 'Failed to load playlist' });
    }
  });

  // 8. Artist Detail
  app.get('/api/ytmusic/artist/:id', async (req, res) => {
    try {
      const id = req.params.id;
      const cacheKey = `artist:${id}`;
      const cached = getCached<ArtistDetailResponse>(cacheKey);
      if (cached) return res.json(cached);

      const yt = await getYouTubeClient();
      const artist = await yt.music.getArtist(id);
      const header = (artist.header as unknown as Record<string, unknown>) || {};
      const name = extractText(header.title) || 'Artist';
      const description = extractText(header.description);
      const subscribers = extractText(
        (header.subscription_button as Record<string, unknown> | undefined)?.subscribe_accessibility_label ||
          header.subscribers ||
          header.subtitle
      );
      const thumbnail = extractThumbnail(header, 800);

      let topSongs: TrackItem[] = [];
      let albums: MediaCardItem[] = [];
      let singles: MediaCardItem[] = [];
      let relatedArtists: MediaCardItem[] = [];

      for (const sec of (artist.sections as unknown[]) || []) {
        const s = sec as Record<string, unknown>;
        const secTitle = extractText(
          (s.header as Record<string, unknown> | undefined)?.title || s.title
        ).toLowerCase();
        const contents = Array.isArray(s.contents) ? s.contents : [];

        if (secTitle.includes('song')) {
          topSongs = contents
            .map((c) => normalizeTrack(c))
            .filter((t): t is TrackItem => t !== null);
        } else if (secTitle.includes('album')) {
          albums = contents
            .map((c) => normalizeCard(c))
            .filter((c): c is MediaCardItem => c !== null)
            .map((c) => ({ ...c, itemType: 'album' }));
        } else if (secTitle.includes('single')) {
          singles = contents
            .map((c) => normalizeCard(c))
            .filter((c): c is MediaCardItem => c !== null)
            .map((c) => ({ ...c, itemType: 'album' }));
        } else if (secTitle.includes('fans might also like') || secTitle.includes('similar')) {
          relatedArtists = contents
            .map((c) => normalizeCard(c))
            .filter((c): c is MediaCardItem => c !== null)
            .map((c) => ({ ...c, itemType: 'artist' }));
        }
      }

      const payload: ArtistDetailResponse = {
        id,
        name,
        description: description || undefined,
        subscribers: subscribers || undefined,
        thumbnail,
        topSongs,
        albums,
        singles,
        relatedArtists,
      };

      return res.json(setCached(cacheKey, payload, 10 * 60 * 1000));
    } catch (err) {
      console.error('Error fetching artist:', err);
      return res.status(500).json({ error: 'Failed to load artist' });
    }
  });

  // 9. Up Next / Radio Queue
  app.get('/api/ytmusic/up-next/:videoId', async (req, res) => {
    const videoId = String(req.params.videoId || '').trim();
    const titleHint = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 180) : '';
    const artistHint = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 120) : '';
    const artistIdHint = typeof req.query.artistId === 'string' ? req.query.artistId.trim().slice(0, 64) : '';

    try {
      const cacheKey = `upnext:${videoId}`;
      const cached = getCached<{ tracks: TrackItem[] }>(cacheKey);
      if (cached) return res.json(cached);

      const yt = await getYouTubeClient();
      let tracks: TrackItem[] = [];

      if (Date.now() >= youtubeNextBlockedUntil) {
        try {
          const upNext = await yt.music.getUpNext(videoId);
          tracks = parseUpNextContents((upNext.contents as unknown[]) || []);
        } catch (err) {
          if (isUpstreamRateLimitedError(err)) {
            youtubeNextBlockedUntil = Date.now() + 10 * 60 * 1000;
          } else {
            console.warn('Up Next upstream unavailable, using radio fallback:', err instanceof Error ? err.message : err);
          }
        }
      }

      if (tracks.length === 0) {
        tracks = await buildFallbackRadioTracks(yt, videoId, {
          title: titleHint,
          artist: artistHint,
          artistId: artistIdHint,
        });
      }

      if (tracks.length > 0) {
        return res.json(setCached(cacheKey, { tracks }, 5 * 60 * 1000));
      }
      return res.json({ tracks: [] });
    } catch (err) {
      if (!isUpstreamRateLimitedError(err)) {
        console.warn('Error fetching up next:', err instanceof Error ? err.message : err);
      }
      return res.json({ tracks: [] });
    }
  });

  // 9b. Individual Song Detail & Related Tracks
  app.get('/api/ytmusic/song/:videoId', async (req, res) => {
    try {
      const videoId = req.params.videoId;
      const cacheKey = `song:${videoId}`;
      const cached = getCached<{ track: TrackItem; relatedTracks: TrackItem[] }>(cacheKey);
      if (cached) return res.json(cached);

      if (videoId.startsWith('cc_') || videoId.startsWith('ia_') || videoId.startsWith('pod_')) {
        const direct = await resolveDirectAudioEntry(videoId);
        if (!direct) return res.status(404).json({ error: 'Song not found' });
        const related = Array.from(directAudioRegistry.values())
          .map((d) => d.track)
          .filter((t) => t.id !== direct.track.id)
          .slice(0, 8);
        return res.json(setCached(cacheKey, { track: direct.track, relatedTracks: related }, 10 * 60 * 1000));
      }

      if (videoId.startsWith('aud_')) {
        const audId = videoId.slice('aud_'.length).replace(/[^a-zA-Z0-9_-]/g, '');
        if (!audId) return res.status(400).json({ error: 'Invalid song ID' });
        const trackRes = await fetch(
          `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(audId)}?app_name=meloori`
        );
        const trackJson = trackRes.ok ? ((await trackRes.json()) as { data?: AudiusApiTrack }) : null;
        const mappedTrack = trackJson?.data ? mapAudiusTrack(trackJson.data) : null;
        if (!mappedTrack) {
          return res.status(404).json({ error: 'Song not found' });
        }
        const relatedPool = await searchAudiusTracks(mappedTrack.subtitle?.split('·')[0] || mappedTrack.title, 10);
        const relatedTracks = relatedPool.filter((t) => t.id !== mappedTrack.id).slice(0, 8);
        return res.json(setCached(cacheKey, { track: mappedTrack, relatedTracks }, 10 * 60 * 1000));
      }

      const yt = await getYouTubeClient();
      const canCallNext = Date.now() >= youtubeNextBlockedUntil;
      const [infoRes, upNextRes] = canCallNext
        ? await Promise.allSettled([
            yt.music.getInfo(videoId),
            yt.music.getUpNext(videoId),
          ])
        : ([
            { status: 'rejected', reason: new Error('cooldown') },
            { status: 'rejected', reason: new Error('cooldown') },
          ] as const);

      if (
        (infoRes.status === 'rejected' && isUpstreamRateLimitedError(infoRes.reason)) ||
        (upNextRes.status === 'rejected' && isUpstreamRateLimitedError(upNextRes.reason))
      ) {
        youtubeNextBlockedUntil = Date.now() + 10 * 60 * 1000;
      }

      let relatedTracks: TrackItem[] =
        upNextRes.status === 'fulfilled'
          ? parseUpNextContents((upNextRes.value.contents as unknown[]) || [])
          : [];

      const matchedFromUpNext = relatedTracks.find((t) => t.id === videoId) || null;
      const basicInfo =
        infoRes.status === 'fulfilled'
          ? (infoRes.value as unknown as {
              basic_info?: {
                id?: string;
                title?: string;
                author?: string;
                channel_id?: string;
                duration?: number;
                thumbnail?: Array<{ url?: string; width?: number }>;
              };
            })?.basic_info
          : undefined;

      const oembed =
        !basicInfo?.title && !matchedFromUpNext
          ? await fetchYouTubeOEmbedMetadata(videoId)
          : null;

      const infoThumbs = Array.isArray(basicInfo?.thumbnail) ? basicInfo.thumbnail : [];
      const bestThumb =
        infoThumbs[infoThumbs.length - 1]?.url ||
        matchedFromUpNext?.thumbnail ||
        `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;

      const durationSec =
        typeof basicInfo?.duration === 'number' && basicInfo.duration > 0
          ? basicInfo.duration
          : undefined;

      const formatSecs = (s: number) => {
        const mins = Math.floor(s / 60);
        const secs = Math.floor(s % 60);
        return `${mins}:${String(secs).padStart(2, '0')}`;
      };

      const resolvedArtists =
        matchedFromUpNext &&
        matchedFromUpNext.artists.length > 0 &&
        matchedFromUpNext.artists[0].name !== 'Meloori'
          ? matchedFromUpNext.artists
          : [
              {
                name:
                  basicInfo?.author ||
                  oembed?.artist?.replace(/\s*-\s*topic$/i, '').trim() ||
                  matchedFromUpNext?.artists?.[0]?.name ||
                  'Meloori Artist',
                ...(basicInfo?.channel_id ? { id: basicInfo.channel_id } : {}),
              },
            ];

      const track: TrackItem = matchedFromUpNext
        ? {
            ...matchedFromUpNext,
            title: basicInfo?.title || matchedFromUpNext.title,
            artists: resolvedArtists,
            thumbnail: bestThumb,
            durationSeconds: durationSec ?? matchedFromUpNext.durationSeconds,
            duration: matchedFromUpNext.duration || (durationSec ? formatSecs(durationSec) : undefined),
          }
        : {
            id: videoId,
            title: basicInfo?.title || oembed?.title || 'Song on Meloori',
            artists: resolvedArtists,
            thumbnail: bestThumb,
            durationSeconds: durationSec,
            duration: durationSec ? formatSecs(durationSec) : undefined,
            itemType: 'song',
          };

      if (relatedTracks.filter((t) => t.id !== videoId).length === 0) {
        relatedTracks = await buildFallbackRadioTracks(yt, videoId, {
          title: track.title,
          artist: track.artists[0]?.name,
          artistId: track.artists[0]?.id,
        });
      }

      const payload = {
        track,
        relatedTracks: relatedTracks.filter((t) => t.id !== videoId),
      };

      return res.json(setCached(cacheKey, payload, 10 * 60 * 1000));
    } catch (err) {
      console.error('Error fetching song detail:', err);
      return res.status(500).json({ error: 'Failed to load song details' });
    }
  });

  // 10. Lyrics
  app.get('/api/ytmusic/lyrics/:videoId', async (req, res) => {
    try {
      const videoId = req.params.videoId;
      const cacheKey = `lyrics:${videoId}`;
      const cached = getCached<LyricsResponse>(cacheKey);
      if (cached) return res.json(cached);

      const yt = await getYouTubeClient();
      const lyrics = await yt.music.getLyrics(videoId).catch(() => null);

      const payload: LyricsResponse = {
        videoId,
        lyrics: lyrics?.description?.text || null,
        source: lyrics?.footer?.text || undefined,
      };

      return res.json(setCached(cacheKey, payload, 30 * 60 * 1000));
    } catch (err) {
      console.error('Error fetching lyrics:', err);
      return res.json({ videoId: req.params.videoId, lyrics: null } satisfies LyricsResponse);
    }
  });

  // 10b. HTML5 Audio Stream Proxy (Range-capable for iOS Safari, Android Chrome, and Vercel)
  const handleAudioStreamRequest = async (req: express.Request, res: express.Response) => {
    const videoId = String(req.params.videoId || '').trim();
    if (!STREAM_VIDEO_ID_RE.test(videoId)) {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.status(400).json({ error: 'Invalid video ID' });
    }

    if (videoId.startsWith('cc_') || videoId.startsWith('ia_') || videoId.startsWith('pod_')) {
      const direct = await resolveDirectAudioEntry(videoId);
      if (!direct || !direct.url || !isSafePublicMediaUrl(direct.url)) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        return res.status(404).json({ error: 'Audio track not found' });
      }
      res.setHeader('Cache-Control', 'private, no-store, no-transform');
      return res.redirect(302, direct.url);
    }

    if (videoId.startsWith('aud_')) {
      const audId = videoId.slice('aud_'.length).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!audId) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        return res.status(400).json({ error: 'Invalid audio track ID' });
      }
      res.setHeader('Cache-Control', 'private, no-store, no-transform');
      return res.redirect(
        302,
        `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(audId)}/stream?app_name=meloori`
      );
    }

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const titleHint = typeof req.query.title === 'string' ? req.query.title.slice(0, 180) : undefined;
    const artistHint = typeof req.query.artist === 'string' ? req.query.artist.slice(0, 120) : undefined;
    const forceRefresh = req.query.refresh === '1';

    try {
      let resolved = await resolveAudioStreamForVideo(videoId, forceRefresh, titleHint, artistHint);
      if (!resolved) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        return res.status(422).json({
          error: 'Direct audio stream is unavailable for this track',
          code: 'STREAM_UNAVAILABLE',
        });
      }

      const rawRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
      let rangeStart = 0;
      let rangeEnd: number | null = null;
      let hasExplicitRange = false;

      if (rawRange) {
        const match = /^bytes=(\d+)-(\d*)$/i.exec(rawRange);
        if (!match) {
          if (resolved.contentLength) {
            res.setHeader('Content-Range', `bytes */${resolved.contentLength}`);
          }
          res.setHeader('Cache-Control', 'no-store, max-age=0');
          return res.status(416).end();
        }
        hasExplicitRange = true;
        rangeStart = Number.parseInt(match[1], 10);
        rangeEnd = match[2] ? Number.parseInt(match[2], 10) : null;

        if (
          !Number.isFinite(rangeStart) ||
          rangeStart < 0 ||
          (resolved.contentLength !== null && rangeStart >= resolved.contentLength)
        ) {
          if (resolved.contentLength) {
            res.setHeader('Content-Range', `bytes */${resolved.contentLength}`);
          }
          res.setHeader('Cache-Control', 'no-store, max-age=0');
          return res.status(416).end();
        }

        if (rangeEnd !== null && (!Number.isFinite(rangeEnd) || rangeEnd < rangeStart)) {
          if (resolved.contentLength) {
            res.setHeader('Content-Range', `bytes */${resolved.contentLength}`);
          }
          res.setHeader('Cache-Control', 'no-store, max-age=0');
          return res.status(416).end();
        }
      }

      if (req.method === 'HEAD') {
        res.status(200);
        res.setHeader('Content-Type', resolved.mimeType);
        res.setHeader('Accept-Ranges', 'bytes');
        if (resolved.contentLength) {
          res.setHeader('Content-Length', String(resolved.contentLength));
        }
        res.setHeader('Cache-Control', 'private, no-store, no-transform');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.end();
      }

      // Direct CDN stream redirect for non-IP-locked audio/mp4 sources avoids Vercel
      // serverless chunk boundaries and timeout interruptions when mobile tabs run in background.
      if (resolved.source === 'saavn') {
        res.setHeader('Cache-Control', 'private, no-store, no-transform');
        return res.redirect(302, resolved.url);
      }

      const computeClampedEnd = (totalLen: number | null): number => {
        const maxEnd = rangeStart + MAX_VERCEL_CHUNK_BYTES - 1;
        let targetEnd = rangeEnd !== null ? Math.min(rangeEnd, maxEnd) : maxEnd;
        if (totalLen !== null) {
          targetEnd = Math.min(targetEnd, totalLen - 1);
        }
        return Math.max(rangeStart, targetEnd);
      };

      const fetchChunk = async (streamInfo: ResolvedAudioStream) => {
        const clampedEnd = computeClampedEnd(streamInfo.contentLength);
        const headers: Record<string, string> = {
          Range: `bytes=${rangeStart}-${clampedEnd}`,
        };
        if (streamInfo.source === 'youtube') {
          headers['User-Agent'] =
            'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)';
        }
        return fetch(streamInfo.url, {
          headers,
          signal: abortController.signal,
        });
      };

      let upstream = await fetchChunk(resolved);
      if (upstream.status === 403 || upstream.status === 404 || upstream.status === 410) {
        // When YouTube CDN rejects Vercel/datacenter IPs, immediately resolve direct non-IP-locked audio/mp4 fallback
        const saavnFallback = await resolveAudioStreamForVideo(videoId, true, titleHint, artistHint, true);
        if (saavnFallback?.source === 'saavn' && isAllowedMediaStreamUrl(saavnFallback.url)) {
          res.setHeader('Cache-Control', 'private, no-store, no-transform');
          return res.redirect(302, saavnFallback.url);
        }
        const refreshed = await resolveAudioStreamForVideo(videoId, true, titleHint, artistHint, false);
        if (refreshed) {
          resolved = refreshed;
          if (resolved.source === 'saavn') {
            res.setHeader('Cache-Control', 'private, no-store, no-transform');
            return res.redirect(302, resolved.url);
          }
          upstream = await fetchChunk(resolved);
        }
      }

      if (!upstream.ok && upstream.status !== 206) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        return res.status(422).json({
          error: 'Upstream audio stream rejected request',
          code: 'STREAM_UNAVAILABLE',
        });
      }

      const arrayBuf = await upstream.arrayBuffer();
      const bodyBuffer = Buffer.from(arrayBuf);
      const upstreamContentType = upstream.headers.get('content-type') || resolved.mimeType;
      const upstreamContentRange = upstream.headers.get('content-range');

      const totalMatch = upstreamContentRange ? /\/(\d+)$/.exec(upstreamContentRange) : null;
      const knownTotal = totalMatch
        ? Number.parseInt(totalMatch[1], 10)
        : resolved.contentLength;

      const isFullResponse =
        !hasExplicitRange &&
        rangeStart === 0 &&
        knownTotal !== null &&
        bodyBuffer.length === knownTotal;

      res.setHeader('Content-Type', upstreamContentType.split(';')[0] || resolved.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'private, no-store, no-transform');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', String(bodyBuffer.length));

      if (isFullResponse) {
        res.status(200);
      } else {
        const actualEnd = rangeStart + Math.max(0, bodyBuffer.length - 1);
        const totalLabel = knownTotal !== null ? String(knownTotal) : '*';
        res.status(206);
        res.setHeader(
          'Content-Range',
          upstreamContentRange || `bytes ${rangeStart}-${actualEnd}/${totalLabel}`
        );
      }

      return res.send(bodyBuffer);
    } catch (err) {
      if (abortController.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      console.error('Error streaming audio:', err);
      if (!res.headersSent) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        return res.status(422).json({
          error: 'Failed to stream audio track',
          code: 'STREAM_UNAVAILABLE',
        });
      }
    }
  };

  app.head('/api/ytmusic/stream/:videoId', handleAudioStreamRequest);
  app.get('/api/ytmusic/stream/:videoId', handleAudioStreamRequest);

  // 10c. Smart Download Availability Verification, Catalog & Range-Safe Download Proxy
  interface AudioProbeResult {
    accessible: boolean;
    finalUrl: string;
    mimeType: string;
    sizeBytes: number | null;
    supportsRange: boolean;
    format: string;
    reason?: string;
  }

  function inferFormatAndMime(
    rawMime: string | null | undefined,
    urlStr: string,
    fallbackFormat = 'mp3',
    fallbackMime = 'audio/mpeg'
  ): { format: string; mimeType: string; isHtmlLike: boolean } {
    const cleanMime = String(rawMime || '').split(';')[0].trim().toLowerCase();
    const isHtmlLike =
      cleanMime.includes('text/html') ||
      cleanMime.includes('application/xhtml') ||
      cleanMime.includes('application/json') ||
      cleanMime.includes('text/plain') ||
      cleanMime.includes('application/xml') ||
      cleanMime.includes('text/xml') ||
      cleanMime.startsWith('image/');

    if (cleanMime.includes('ogg')) return { format: 'ogg', mimeType: 'audio/ogg', isHtmlLike };
    if (cleanMime.includes('mp4') || cleanMime.includes('m4a') || cleanMime.includes('aac')) {
      return { format: 'm4a', mimeType: 'audio/mp4', isHtmlLike };
    }
    if (cleanMime.includes('flac')) return { format: 'flac', mimeType: 'audio/flac', isHtmlLike };
    if (cleanMime.includes('wav')) return { format: 'wav', mimeType: 'audio/wav', isHtmlLike };
    if (cleanMime.includes('mpeg') || cleanMime.includes('mp3')) {
      return { format: 'mp3', mimeType: 'audio/mpeg', isHtmlLike };
    }
    if (cleanMime.startsWith('audio/')) {
      return { format: cleanMime.slice('audio/'.length) || fallbackFormat, mimeType: cleanMime, isHtmlLike };
    }

    const lowerUrl = urlStr.split('?')[0].toLowerCase();
    if (lowerUrl.endsWith('.ogg') || lowerUrl.endsWith('.oga')) {
      return { format: 'ogg', mimeType: 'audio/ogg', isHtmlLike };
    }
    if (lowerUrl.endsWith('.m4a') || lowerUrl.endsWith('.mp4')) {
      return { format: 'm4a', mimeType: 'audio/mp4', isHtmlLike };
    }
    if (lowerUrl.endsWith('.flac')) {
      return { format: 'flac', mimeType: 'audio/flac', isHtmlLike };
    }
    if (lowerUrl.endsWith('.wav')) {
      return { format: 'wav', mimeType: 'audio/wav', isHtmlLike };
    }
    return { format: fallbackFormat, mimeType: fallbackMime, isHtmlLike };
  }

  function looksLikeHtmlOrJsonBuffer(buf: Buffer): boolean {
    const sample = buf
      .subarray(0, Math.min(256, buf.length))
      .toString('utf8')
      .trimStart()
      .toLowerCase();
    if (!sample) return false;
    return (
      sample.startsWith('<!doctype') ||
      sample.startsWith('<html') ||
      sample.startsWith('<head') ||
      sample.startsWith('<body') ||
      sample.startsWith('<?xml') ||
      sample.startsWith('{')
    );
  }

  async function probeAudioAccessibility(
    url: string,
    fallbackFormat = 'mp3',
    fallbackMime = 'audio/mpeg'
  ): Promise<AudioProbeResult> {
    if (!isSafePublicMediaUrl(url)) {
      return {
        accessible: false,
        finalUrl: url,
        mimeType: fallbackMime,
        sizeBytes: null,
        supportsRange: false,
        format: fallbackFormat,
        reason: 'Unsafe or invalid audio URL.',
      };
    }

    const cacheKey = `probe-audio:${url}`;
    const cached = getCached<AudioProbeResult>(cacheKey);
    if (cached) return cached;

    const fail = (reason: string): AudioProbeResult =>
      setCached(
        cacheKey,
        {
          accessible: false,
          finalUrl: url,
          mimeType: fallbackMime,
          sizeBytes: null,
          supportsRange: false,
          format: fallbackFormat,
          reason,
        },
        5 * 60 * 1000
      );

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      let res = await fetch(url, {
        method: 'HEAD',
        redirect: 'follow',
        headers: { 'User-Agent': 'Meloori/1.0' },
        signal: ctrl.signal,
      });
      clearTimeout(timer);

      let inspectedBytes: Buffer | null = null;
      if (res.status === 405 || res.status === 403 || res.status === 501 || !res.ok) {
        const rangeCtrl = new AbortController();
        const rangeTimer = setTimeout(() => rangeCtrl.abort(), 4500);
        res = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
          headers: {
            'User-Agent': 'Meloori/1.0',
            Range: 'bytes=0-255',
          },
          signal: rangeCtrl.signal,
        });
        clearTimeout(rangeTimer);
        if (res.ok || res.status === 206) {
          const ab = await res.arrayBuffer().catch(() => null);
          if (ab) inspectedBytes = Buffer.from(ab);
        }
      }

      const finalUrl = res.url || url;
      if (!isSafePublicMediaUrl(finalUrl)) {
        return fail('Redirected to an unsafe URL.');
      }
      if (!res.ok && res.status !== 206) {
        return fail(`Audio server returned HTTP ${res.status}.`);
      }

      const rawCt = res.headers.get('content-type');
      const inferred = inferFormatAndMime(rawCt, finalUrl, fallbackFormat, fallbackMime);
      if (inferred.isHtmlLike) {
        return fail('Source returned a webpage or JSON instead of an audio file.');
      }

      const cleanCt = String(rawCt || '').split(';')[0].trim().toLowerCase();
      const isRecognizedAudioCt =
        cleanCt.startsWith('audio/') ||
        cleanCt === 'application/ogg' ||
        ((cleanCt === '' || cleanCt === 'application/octet-stream' || cleanCt === 'binary/octet-stream') &&
          (/\.(mp3|ogg|oga|m4a|mp4|flac|wav)(?:$|\?)/i.test(finalUrl) ||
            /\/(stream|download)(?:$|\?)/i.test(finalUrl)));

      if (!isRecognizedAudioCt) {
        return fail(`Unsupported file content-type (${cleanCt || 'unknown'}).`);
      }

      if (inspectedBytes && looksLikeHtmlOrJsonBuffer(inspectedBytes)) {
        return fail('Audio payload began with HTML/XML markup.');
      }

      const contentRange = res.headers.get('content-range');
      const totalMatch = contentRange ? /\/(\d+)$/.exec(contentRange) : null;
      const contentLenHeader = Number.parseInt(res.headers.get('content-length') || '', 10);
      const sizeBytes = totalMatch
        ? Number.parseInt(totalMatch[1], 10)
        : res.status === 200 && Number.isFinite(contentLenHeader) && contentLenHeader > 0
          ? contentLenHeader
          : null;

      if (sizeBytes !== null && sizeBytes < 1024) {
        return fail('Audio file is empty or too small.');
      }

      const acceptRanges = (res.headers.get('accept-ranges') || '').toLowerCase();
      const supportsRange = acceptRanges.includes('bytes') || res.status === 206;

      return setCached(
        cacheKey,
        {
          accessible: true,
          finalUrl,
          mimeType: inferred.mimeType,
          sizeBytes,
          supportsRange,
          format: inferred.format,
        },
        15 * 60 * 1000
      );
    } catch {
      return fail('Audio file could not be reached.');
    }
  }

  async function verifyAudiusDownloadInfo(
    audId: string
  ): Promise<{ downloadable: boolean; title?: string; artist?: string; thumbnail?: string; url?: string }> {
    const cacheKey = `audius-dl-meta:${audId}`;
    const cached = getCached<{
      downloadable: boolean;
      title?: string;
      artist?: string;
      thumbnail?: string;
      url?: string;
    }>(cacheKey);
    if (cached) return cached;

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(
        `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(audId)}?app_name=meloori`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (!res.ok) {
        return setCached(cacheKey, { downloadable: false }, 3 * 60 * 1000);
      }
      const json = (await res.json()) as { data?: AudiusApiTrack };
      const data = json.data;
      const downloadable = Boolean(data?.is_downloadable || data?.download?.is_downloadable);
      const info = {
        downloadable,
        title: data?.title?.trim(),
        artist: data?.user?.name?.trim(),
        thumbnail: data?.artwork?.['480x480'] || data?.artwork?.['150x150'],
        url: downloadable
          ? `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(audId)}/download?app_name=meloori`
          : undefined,
      };
      return setCached(cacheKey, info, 10 * 60 * 1000);
    } catch {
      return { downloadable: false };
    }
  }

  interface DownloadResolveHints {
    title?: string;
    artist?: string;
    thumbnail?: string;
    duration?: string;
    durationSeconds?: number;
    audioUrl?: string;
    sourceProvider?: string;
    audioFormat?: string;
    mimeType?: string;
    fileSizeBytes?: number;
    isDownloadable?: boolean;
  }

  function inferDownloadCategory(
    videoId: string,
    title: string,
    storedCategory?: string
  ): Exclude<DownloadCategory, 'all'> {
    if (videoId.startsWith('pod_') || storedCategory === 'podcast') return 'podcast';
    if (storedCategory === 'audiobook' || /\baudiobook|librivox\b/i.test(title)) return 'audiobook';
    if (storedCategory === 'phonk' || /\bphonk|montagem|cowbell|drift\b/i.test(title)) return 'phonk';
    return 'song';
  }

  async function resolveDownloadEligibility(
    videoId: string,
    hints: DownloadResolveHints = {}
  ): Promise<DownloadResolveResponse> {
    const cleanId = videoId.trim();
    const baseTitle = hints.title?.trim() || 'Audio Track';
    const baseArtist = hints.artist?.trim() || 'Meloori Artist';
    const baseThumb = hints.thumbnail?.trim() || '';

    const ineligible = (
      provider: DownloadProvider | 'youtube' | 'saavn',
      reason: string
    ): DownloadResolveResponse => ({
      eligible: false,
      trackId: cleanId,
      title: baseTitle,
      artist: baseArtist,
      thumbnail: baseThumb,
      duration: hints.duration,
      durationSeconds: hints.durationSeconds,
      provider,
      category: inferDownloadCategory(cleanId, baseTitle),
      format: hints.audioFormat || 'mp3',
      mimeType: hints.mimeType || 'audio/mpeg',
      fileSizeBytes: hints.fileSizeBytes ?? null,
      licenseLabel: 'Streaming Only',
      streamingOnly: true,
      reason,
    });

    if (!STREAM_VIDEO_ID_RE.test(cleanId)) {
      return ineligible('youtube', 'Invalid track identifier.');
    }

    const hintUrlKey = hints.audioUrl ? hints.audioUrl.slice(0, 160) : '';
    const cacheKey = `dl-elig:${cleanId}:${hintUrlKey}:${hints.sourceProvider || ''}`;
    const cached = getCached<DownloadResolveResponse>(cacheKey);
    if (cached) return cached;

    let candidateUrl = '';
    let candidateProvider: DownloadProvider = 'internet-archive';
    let licenseLabel = 'Creative Commons / Open Audio';
    let storedEntry: StoredDirectAudio | null = null;
    let resolvedTitle = baseTitle;
    let resolvedArtist = baseArtist;
    let resolvedThumb = baseThumb;
    let resolvedFormat = hints.audioFormat || 'mp3';
    let resolvedMime = hints.mimeType || 'audio/mpeg';
    let resolvedSize: number | null =
      typeof hints.fileSizeBytes === 'number' && Number.isFinite(hints.fileSizeBytes)
        ? hints.fileSizeBytes
        : null;

    if (cleanId.startsWith('cc_') || cleanId.startsWith('ia_')) {
      candidateProvider = 'internet-archive';
      licenseLabel = 'Creative Commons / Public Domain';
      storedEntry = await resolveDirectAudioEntry(cleanId);
      if (storedEntry) {
        candidateUrl = storedEntry.url;
        resolvedTitle = storedEntry.track.title || resolvedTitle;
        resolvedArtist = storedEntry.track.artists?.[0]?.name || resolvedArtist;
        resolvedThumb = storedEntry.track.thumbnail || resolvedThumb;
        resolvedFormat = storedEntry.format || resolvedFormat;
        resolvedMime = storedEntry.mimeType || resolvedMime;
        resolvedSize = storedEntry.fileSizeBytes ?? resolvedSize;
      } else if (hints.audioUrl && isAllowedMediaStreamUrl(hints.audioUrl)) {
        candidateUrl = hints.audioUrl;
      }
    } else if (cleanId.startsWith('pod_')) {
      candidateProvider = 'podcast';
      licenseLabel = 'Open Podcast RSS';
      storedEntry = await resolveDirectAudioEntry(cleanId);
      if (storedEntry) {
        candidateUrl = storedEntry.url;
        resolvedTitle = storedEntry.track.title || resolvedTitle;
        resolvedArtist = storedEntry.track.artists?.[0]?.name || resolvedArtist;
        resolvedThumb = storedEntry.track.thumbnail || resolvedThumb;
        resolvedFormat = storedEntry.format || resolvedFormat;
        resolvedMime = storedEntry.mimeType || resolvedMime;
        resolvedSize = storedEntry.fileSizeBytes ?? resolvedSize;
      } else if (hints.audioUrl && isSafePublicMediaUrl(hints.audioUrl)) {
        candidateUrl = hints.audioUrl;
      }
    } else if (cleanId.startsWith('aud_')) {
      const audId = cleanId.slice('aud_'.length).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!audId) {
        return setCached(
          cacheKey,
          ineligible('audius', 'Invalid Audius track identifier.'),
          5 * 60 * 1000
        );
      }
      const audMeta = await verifyAudiusDownloadInfo(audId);
      if (!audMeta.downloadable) {
        return setCached(
          cacheKey,
          ineligible('audius', 'Artist disabled downloads on Audius (streaming only).'),
          10 * 60 * 1000
        );
      }
      candidateProvider = 'audius';
      licenseLabel = 'Artist Free Download (Audius)';
      resolvedTitle = audMeta.title || resolvedTitle;
      resolvedArtist = audMeta.artist || resolvedArtist;
      resolvedThumb = audMeta.thumbnail || resolvedThumb;
      candidateUrl =
        audMeta.url ||
        `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(audId)}/stream?app_name=meloori`;
    } else if (
      hints.audioUrl &&
      (hints.sourceProvider === 'internet-archive' || hints.sourceProvider === 'podcast')
    ) {
      candidateProvider = hints.sourceProvider;
      licenseLabel =
        hints.sourceProvider === 'podcast'
          ? 'Open Podcast RSS'
          : 'Creative Commons / Public Domain';
      if (isSafePublicMediaUrl(hints.audioUrl)) {
        candidateUrl = hints.audioUrl;
      }
    } else {
      const provider: 'youtube' | 'saavn' =
        hints.sourceProvider === 'saavn' ? 'saavn' : 'youtube';
      return setCached(
        cacheKey,
        ineligible(provider, 'This source only permits streaming and cannot be downloaded.'),
        15 * 60 * 1000
      );
    }

    if (!candidateUrl || !isSafePublicMediaUrl(candidateUrl)) {
      return setCached(
        cacheKey,
        ineligible(candidateProvider, 'No valid downloadable audio URL is available.'),
        5 * 60 * 1000
      );
    }

    let probe = await probeAudioAccessibility(candidateUrl, resolvedFormat, resolvedMime);
    // Audius /download can redirect or occasionally fail where /stream works when is_downloadable=true
    if (!probe.accessible && candidateProvider === 'audius' && cleanId.startsWith('aud_')) {
      const audId = cleanId.slice('aud_'.length).replace(/[^a-zA-Z0-9_-]/g, '');
      const fallbackUrl = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(audId)}/stream?app_name=meloori`;
      if (fallbackUrl !== candidateUrl) {
        const secondProbe = await probeAudioAccessibility(fallbackUrl, resolvedFormat, resolvedMime);
        if (secondProbe.accessible) {
          probe = secondProbe;
          candidateUrl = fallbackUrl;
        }
      }
    }

    if (!probe.accessible) {
      return setCached(
        cacheKey,
        ineligible(candidateProvider, probe.reason || 'Audio file is inaccessible or broken.'),
        5 * 60 * 1000
      );
    }

    const category = inferDownloadCategory(cleanId, resolvedTitle, storedEntry?.category);
    const finalFileSize = probe.sizeBytes ?? resolvedSize;

    // Ensure registry has the verified downloadable file URL for /api/ytmusic/download/:videoId
    registerDirectAudio(cleanId, {
      track: {
        id: cleanId,
        title: resolvedTitle,
        artists: [{ name: resolvedArtist }],
        duration: hints.duration || storedEntry?.track.duration,
        durationSeconds: hints.durationSeconds ?? storedEntry?.track.durationSeconds,
        thumbnail: resolvedThumb,
        itemType: 'song',
        audioUrl: probe.finalUrl,
        sourceProvider: candidateProvider === 'audius' ? 'royalty-free' : candidateProvider,
        audioFormat: probe.format,
        mimeType: probe.mimeType,
        fileSizeBytes: finalFileSize ?? undefined,
        isDownloadable: true,
        downloadEligible: true,
        licenseLabel,
      },
      url: probe.finalUrl,
      mimeType: probe.mimeType,
      fileSizeBytes: finalFileSize,
      format: probe.format,
      provider: candidateProvider,
      category,
      identifier: storedEntry?.identifier,
    });

    const result: DownloadResolveResponse = {
      eligible: true,
      trackId: cleanId,
      title: resolvedTitle,
      artist: resolvedArtist,
      thumbnail: resolvedThumb,
      duration: hints.duration || storedEntry?.track.duration,
      durationSeconds: hints.durationSeconds ?? storedEntry?.track.durationSeconds,
      provider: candidateProvider,
      category,
      format: probe.format,
      mimeType: probe.mimeType,
      fileSizeBytes: finalFileSize,
      licenseLabel,
      streamingOnly: false,
      supportsRange: probe.supportsRange,
      fileUrl: `/api/ytmusic/download/${encodeURIComponent(cleanId)}`,
    };

    return setCached(cacheKey, result, 15 * 60 * 1000);
  }

  async function mapConcurrent<T, R>(
    items: T[],
    concurrency: number,
    fn: (item: T) => Promise<R>
  ): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let idx = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (idx < items.length) {
        const current = idx++;
        results[current] = await fn(items[current]);
      }
    });
    await Promise.all(workers);
    return results;
  }

  function sanitizeDownloadFilename(title: string, artist: string, format: string): string {
    const base = `${title}${artist && artist !== 'Meloori Artist' ? ` - ${artist}` : ''}`
      .replace(/[^\p{L}\p{N}\s._-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 96);
    const ext = format.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp3';
    return `${base || 'meloori-track'}.${ext}`;
  }

  app.get('/api/downloads/catalog', async (req, res) => {
    try {
      const rawCat = String(req.query.category || 'all').toLowerCase();
      const category: DownloadCategory =
        rawCat === 'song' || rawCat === 'phonk' || rawCat === 'podcast' || rawCat === 'audiobook'
          ? rawCat
          : 'all';
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
      const cacheKey = `dl-catalog:${category}:${q.toLowerCase()}`;
      const cached = getCached<DownloadCatalogResponse>(cacheKey);
      if (cached) return res.json(cached);

      const candidates: TrackItem[] = [];
      const collections: MediaCardItem[] = [];

      if (category === 'all' || category === 'song') {
        const [songTracks, songAlbums] = await Promise.all([
          searchCreativeCommonsArchiveTracks(
            q || '(electronic OR indie OR chill OR instrumental OR acoustic)',
            8,
            'song',
            false
          ),
          searchInternetArchiveCollections(q || 'creative commons music album', 'song', 4),
        ]);
        candidates.push(...songTracks);
        collections.push(...songAlbums);
      }

      if (category === 'all' || category === 'phonk') {
        const phonkTracks = await searchCreativeCommonsArchiveTracks(
          q || '(phonk OR drift phonk OR synthwave OR bass)',
          6,
          'phonk',
          false
        );
        candidates.push(...phonkTracks);
      }

      if (category === 'all' || category === 'podcast') {
        const podRes = await searchPodcastsViaItunes(q || 'music story podcast', 4, 3);
        candidates.push(...podRes.tracks);
        collections.push(...podRes.shows);
      }

      if (category === 'all' || category === 'audiobook') {
        const [bookTracks, bookCols] = await Promise.all([
          searchCreativeCommonsArchiveTracks(
            q ? `(${q}) AND collection:librivoxaudio` : 'collection:librivoxaudio',
            6,
            'audiobook',
            true
          ),
          searchInternetArchiveCollections(
            q ? `(${q}) AND collection:librivoxaudio` : 'collection:librivoxaudio',
            'audiobook',
            4
          ),
        ]);
        candidates.push(...bookTracks);
        collections.push(...bookCols);
      }

      const uniqueCandidates = dedupeTracks(candidates).slice(0, 28);
      const checked = await mapConcurrent(uniqueCandidates, 5, async (t): Promise<TrackItem | null> => {
        const eligibility = await resolveDownloadEligibility(t.id, {
          title: t.title,
          artist: t.artists?.[0]?.name,
          thumbnail: t.thumbnail,
          duration: t.duration,
          durationSeconds: t.durationSeconds,
          audioUrl: t.audioUrl,
          sourceProvider: t.sourceProvider,
          audioFormat: t.audioFormat,
          mimeType: t.mimeType,
          fileSizeBytes: t.fileSizeBytes,
          isDownloadable: t.isDownloadable,
        });
        if (!eligibility.eligible) return null;
        return {
          ...t,
          audioFormat: eligibility.format,
          mimeType: eligibility.mimeType,
          fileSizeBytes: eligibility.fileSizeBytes ?? t.fileSizeBytes,
          downloadEligible: true,
          isDownloadable: true,
          licenseLabel: eligibility.licenseLabel,
        };
      });

      const verifiedTracks = checked.filter((t): t is TrackItem => t !== null);
      const payload: DownloadCatalogResponse = {
        category,
        tracks: verifiedTracks,
        collections: dedupeCards(collections),
      };
      return res.json(setCached(cacheKey, payload, 10 * 60 * 1000));
    } catch (err) {
      console.error('Error building download catalog:', err);
      return res.status(500).json({ error: 'Failed to load downloadable audio catalog' });
    }
  });

  app.get('/api/downloads/resolve/:videoId', async (req, res) => {
    try {
      const videoId = String(req.params.videoId || '').trim();
      const rawSize = Number.parseInt(String(req.query.fileSizeBytes || ''), 10);
      const result = await resolveDownloadEligibility(videoId, {
        title: typeof req.query.title === 'string' ? req.query.title.slice(0, 180) : undefined,
        artist: typeof req.query.artist === 'string' ? req.query.artist.slice(0, 120) : undefined,
        thumbnail: typeof req.query.thumbnail === 'string' ? req.query.thumbnail.slice(0, 400) : undefined,
        audioUrl: typeof req.query.audioUrl === 'string' ? req.query.audioUrl.slice(0, 600) : undefined,
        sourceProvider:
          typeof req.query.sourceProvider === 'string'
            ? req.query.sourceProvider.slice(0, 40)
            : undefined,
        audioFormat:
          typeof req.query.audioFormat === 'string' ? req.query.audioFormat.slice(0, 16) : undefined,
        mimeType:
          typeof req.query.mimeType === 'string' ? req.query.mimeType.slice(0, 64) : undefined,
        fileSizeBytes: Number.isFinite(rawSize) && rawSize > 0 ? rawSize : undefined,
        isDownloadable: req.query.isDownloadable === 'true',
      });
      res.setHeader('Cache-Control', 'private, max-age=120');
      return res.json(result);
    } catch (err) {
      console.error('Error resolving download availability:', err);
      return res.status(500).json({ error: 'Failed to verify download availability' });
    }
  });

  app.post('/api/downloads/check-batch', async (req, res) => {
    try {
      const rawTracks = Array.isArray(req.body?.tracks) ? (req.body.tracks as unknown[]) : [];
      const tracks = rawTracks
        .filter((item): item is TrackItem => Boolean(item && typeof item === 'object' && typeof (item as TrackItem).id === 'string'))
        .slice(0, 40);

      const resolved = await mapConcurrent(tracks, 5, async (t) => {
        const result = await resolveDownloadEligibility(t.id, {
          title: typeof t.title === 'string' ? t.title.slice(0, 180) : undefined,
          artist: Array.isArray(t.artists) && typeof t.artists[0]?.name === 'string' ? t.artists[0].name.slice(0, 120) : undefined,
          thumbnail: typeof t.thumbnail === 'string' ? t.thumbnail.slice(0, 400) : undefined,
          duration: typeof t.duration === 'string' ? t.duration.slice(0, 24) : undefined,
          durationSeconds: typeof t.durationSeconds === 'number' ? t.durationSeconds : undefined,
          audioUrl: typeof t.audioUrl === 'string' ? t.audioUrl.slice(0, 600) : undefined,
          sourceProvider: typeof t.sourceProvider === 'string' ? t.sourceProvider.slice(0, 40) : undefined,
          audioFormat: typeof t.audioFormat === 'string' ? t.audioFormat.slice(0, 16) : undefined,
          mimeType: typeof t.mimeType === 'string' ? t.mimeType.slice(0, 64) : undefined,
          fileSizeBytes: typeof t.fileSizeBytes === 'number' ? t.fileSizeBytes : undefined,
          isDownloadable: t.isDownloadable,
        });
        return [t.id, result] as const;
      });

      const results: Record<string, DownloadResolveResponse> = {};
      for (const [id, item] of resolved) {
        results[id] = item;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      return res.json({ results });
    } catch (err) {
      console.error('Error checking download batch:', err);
      return res.status(500).json({ error: 'Failed to check download availability' });
    }
  });

  const handleAudioDownloadRequest = async (req: express.Request, res: express.Response) => {
    const videoId = String(req.params.videoId || '').trim();
    if (!STREAM_VIDEO_ID_RE.test(videoId)) {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.status(400).json({ error: 'Invalid track ID', code: 'INVALID_TRACK_ID' });
    }

    const hints: DownloadResolveHints = {
      title: typeof req.query.title === 'string' ? req.query.title.slice(0, 180) : undefined,
      artist: typeof req.query.artist === 'string' ? req.query.artist.slice(0, 120) : undefined,
      audioUrl: typeof req.query.audioUrl === 'string' ? req.query.audioUrl.slice(0, 600) : undefined,
      sourceProvider:
        typeof req.query.sourceProvider === 'string'
          ? req.query.sourceProvider.slice(0, 40)
          : undefined,
    };

    const eligibility = await resolveDownloadEligibility(videoId, hints);
    if (!eligibility.eligible) {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.status(403).json({
        error: eligibility.reason || 'This track does not permit downloading.',
        code: 'DOWNLOAD_NOT_ALLOWED',
      });
    }

    const entry = directAudioRegistry.get(videoId);
    const sourceUrl = entry?.url || hints.audioUrl || '';
    if (!sourceUrl || !isSafePublicMediaUrl(sourceUrl)) {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.status(404).json({
        error: 'Verified audio file URL is unavailable.',
        code: 'AUDIO_URL_UNAVAILABLE',
      });
    }

    const filename = sanitizeDownloadFilename(
      eligibility.title,
      eligibility.artist,
      eligibility.format
    );
    const encodedFilename = encodeURIComponent(filename);

    const rawRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
    let rangeStart = 0;
    let rangeEnd: number | null = null;
    let hasExplicitRange = false;

    if (rawRange) {
      const m = /^bytes=(\d+)-(\d*)$/i.exec(rawRange);
      if (!m) {
        if (eligibility.fileSizeBytes) {
          res.setHeader('Content-Range', `bytes */${eligibility.fileSizeBytes}`);
        }
        return res.status(416).end();
      }
      hasExplicitRange = true;
      rangeStart = Number.parseInt(m[1], 10);
      rangeEnd = m[2] ? Number.parseInt(m[2], 10) : null;
      if (
        !Number.isFinite(rangeStart) ||
        rangeStart < 0 ||
        (eligibility.fileSizeBytes !== null && rangeStart >= eligibility.fileSizeBytes) ||
        (rangeEnd !== null && (!Number.isFinite(rangeEnd) || rangeEnd < rangeStart))
      ) {
        if (eligibility.fileSizeBytes) {
          res.setHeader('Content-Range', `bytes */${eligibility.fileSizeBytes}`);
        }
        return res.status(416).end();
      }
    }

    if (req.method === 'HEAD') {
      res.status(200);
      res.setHeader('Content-Type', eligibility.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      if (eligibility.fileSizeBytes !== null) {
        res.setHeader('Content-Length', String(eligibility.fileSizeBytes));
      }
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename.replace(/"/g, '')}"; filename*=UTF-8''${encodedFilename}`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store, no-transform');
      return res.end();
    }

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) abortController.abort();
    });

    try {
      const fetchHeaders: Record<string, string> = {
        'User-Agent': 'Meloori/1.0',
      };

      const maxSpan = MAX_VERCEL_CHUNK_BYTES; // 1.5 MB per chunk when Range requested
      if (hasExplicitRange) {
        const clampedEnd = Math.min(
          rangeEnd !== null ? rangeEnd : rangeStart + maxSpan - 1,
          rangeStart + maxSpan - 1
        );
        const boundedEnd =
          eligibility.fileSizeBytes !== null
            ? Math.min(clampedEnd, eligibility.fileSizeBytes - 1)
            : clampedEnd;
        fetchHeaders.Range = `bytes=${rangeStart}-${Math.max(rangeStart, boundedEnd)}`;
      } else if (
        IS_VERCEL &&
        eligibility.fileSizeBytes !== null &&
        eligibility.fileSizeBytes > 3.5 * 1024 * 1024
      ) {
        // Keep single serverless invocation under Vercel 4.5 MB cap
        fetchHeaders.Range = `bytes=0-${maxSpan - 1}`;
      }

      const upstream = await fetch(sourceUrl, {
        headers: fetchHeaders,
        redirect: 'follow',
        signal: abortController.signal,
      });

      if (!upstream.ok && upstream.status !== 206) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        return res.status(422).json({
          error: `Audio server returned HTTP ${upstream.status}`,
          code: 'UPSTREAM_DOWNLOAD_FAILED',
        });
      }

      const inferred = inferFormatAndMime(
        upstream.headers.get('content-type'),
        upstream.url || sourceUrl,
        eligibility.format,
        eligibility.mimeType
      );
      if (inferred.isHtmlLike) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        return res.status(422).json({
          error: 'Source returned a webpage instead of an audio file.',
          code: 'INVALID_AUDIO_PAYLOAD',
        });
      }

      const arrayBuf = await upstream.arrayBuffer();
      const bodyBuffer = Buffer.from(arrayBuf);
      if (bodyBuffer.length === 0 || looksLikeHtmlOrJsonBuffer(bodyBuffer)) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        return res.status(422).json({
          error: 'Downloaded payload was empty or HTML instead of audio.',
          code: 'INVALID_AUDIO_PAYLOAD',
        });
      }

      const upstreamContentRange = upstream.headers.get('content-range');
      const totalMatch = upstreamContentRange ? /\/(\d+)$/.exec(upstreamContentRange) : null;
      const knownTotal = totalMatch
        ? Number.parseInt(totalMatch[1], 10)
        : eligibility.fileSizeBytes;

      res.setHeader('Content-Type', inferred.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename.replace(/"/g, '')}"; filename*=UTF-8''${encodedFilename}`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store, no-transform');
      res.setHeader('Content-Length', String(bodyBuffer.length));

      if (upstream.status === 206) {
        res.status(206);
        const actualEnd = rangeStart + Math.max(0, bodyBuffer.length - 1);
        res.setHeader(
          'Content-Range',
          upstreamContentRange || `bytes ${rangeStart}-${actualEnd}/${knownTotal ?? '*'}`
        );
      } else {
        res.status(200);
      }

      return res.send(bodyBuffer);
    } catch (err) {
      if (abortController.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      console.error('Error downloading audio track:', err);
      if (!res.headersSent) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        return res.status(422).json({
          error: 'Failed to download audio file',
          code: 'DOWNLOAD_FAILED',
        });
      }
    }
  };

  app.head('/api/ytmusic/download/:videoId', handleAudioDownloadRequest);
  app.get('/api/ytmusic/download/:videoId', handleAudioDownloadRequest);

  // Return clean JSON 404 for unknown /api/* paths
  app.all('/api/*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    return res.status(404).json({ error: 'API endpoint not found' });
  });

  // 11. SEO Sitemap & Robots endpoints (must run before Vite/SPA fallback so XML is never served as HTML)
  const SITEMAP_PATHS: string[] = [
    '/',
    '/songs',
    '/albums',
    '/artists',
    '/playlists',
    '/explore',
    '/phonk',
    '/charts',
    '/moods',
  ];

  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  app.get(['/sitemap.xml', '/sitemap.xml/', '/sitemap_index.xml'], (_req, res) => {
    const urlEntries = SITEMAP_PATHS.map(
      (routePath) =>
        [
          '  <url>',
          `    <loc>${escapeXml(`${CANONICAL_SITE_URL}${routePath}`)}</loc>`,
          '  </url>',
        ].join('\n')
    ).join('\n');

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      urlEntries,
      '</urlset>',
      '',
    ].join('\n');

    res.status(200);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(xml);
  });

  app.get('/sitemap.txt', (_req, res) => {
    res.status(200);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(`${SITEMAP_PATHS.map((p) => `${CANONICAL_SITE_URL}${p}`).join('\n')}\n`);
  });

  app.get('/robots.txt', (_req, res) => {
    res.status(200);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(`User-agent: *\nAllow: /\n\nSitemap: ${CANONICAL_SITE_URL}/sitemap.xml\n`);
  });

  app.get('/llms.txt', (_req, res) => {
    const filePath =
      resolveProjectFile('dist', 'llms.txt') || resolveProjectFile('public', 'llms.txt');
    if (!filePath) {
      return res.status(404).end();
    }
    res.status(200);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.sendFile(filePath);
  });

  app.get('/.well-known/ard.json', (_req, res) => {
    const filePath =
      resolveProjectFile('dist', '.well-known', 'ard.json') ||
      resolveProjectFile('public', '.well-known', 'ard.json');
    if (!filePath) {
      return res.status(404).end();
    }
    res.status(200);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.sendFile(filePath);
  });

  app.get('/favicon.ico', (_req, res) => {
    const iconPath =
      resolveProjectFile('dist', 'assets', 'aistudio', 'IMG-20261215-WA0003_a17a709e.jpg') ||
      resolveProjectFile('public', 'assets', 'aistudio', 'IMG-20261215-WA0003_a17a709e.jpg');
    if (iconPath) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.sendFile(iconPath);
    }
    return res.status(204).end();
  });

  return app;
}
