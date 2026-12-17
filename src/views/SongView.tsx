import { useEffect, useState } from 'react';
import { Check, Heart, ListPlus, Play, Share2 } from 'lucide-react';
import { ytMusicApi } from '../lib/api';
import { applyClientSeo, buildMusicRecordingGraph } from '../lib/seo';
import type { LyricsResponse, SongDetailResponse, TrackItem, UserPlaylist, ViewRoute } from '../types/music';
import { Artwork } from '../components/Artwork';
import { DownloadTrackButton } from '../components/DownloadTrackButton';
import { TrackRow } from '../components/TrackRow';

interface SongViewProps {
  id: string;
  currentTrack: TrackItem | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  userPlaylists: UserPlaylist[];
  onPlayTrack: (track: TrackItem, queue?: TrackItem[]) => void;
  onToggleLike: (track: TrackItem) => void;
  onAddToQueue: (track: TrackItem) => void;
  onAddToPlaylist: (playlistId: string, track: TrackItem) => void;
  onCreatePlaylistWithTrack: (track: TrackItem) => void;
  onNavigate: (route: ViewRoute) => void;
}

export function SongView({
  id,
  currentTrack,
  isPlaying,
  likedIds,
  userPlaylists,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onNavigate,
}: SongViewProps) {
  const [data, setData] = useState<SongDetailResponse | null>(null);
  const [lyrics, setLyrics] = useState<LyricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);
    setLyrics(null);

    Promise.all([
      ytMusicApi.getSong(id),
      ytMusicApi.getLyrics(id).catch(() => ({ videoId: id, lyrics: null })),
    ])
      .then(([songRes, lyricsRes]) => {
        if (cancelled) return;
        setData(songRes);
        setLyrics(lyricsRes);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load song details');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!data?.track) return;
    const track = data.track;
    const artistNames = track.artists.map((a) => a.name).join(', ') || 'Meloori';
    const songTitle = `${track.title} - ${artistNames} | Meloori`;
    const songDesc = `Listen to ${track.title} by ${artistNames} on Meloori. Explore the album and discover more music.`;

    applyClientSeo({
      title: songTitle,
      description: songDesc,
      canonicalPath: `/song/${encodeURIComponent(track.id)}`,
      ogType: 'music.song',
      schema: buildMusicRecordingGraph(track),
    });
  }, [data]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse pb-8">
        <div className="flex flex-col md:flex-row gap-6">
          <div className="w-52 h-52 rounded-xl bg-[#141418] shrink-0" />
          <div className="flex-1 space-y-3 py-4">
            <div className="h-8 w-2/3 bg-[#141418] rounded" />
            <div className="h-4 w-1/3 bg-[#141418] rounded" />
            <div className="h-10 w-40 bg-[#141418] rounded mt-6" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !data?.track) {
    return (
      <div className="py-16 text-center text-sm text-[#FF4D6D]">
        {error || 'Song could not be loaded.'}
      </div>
    );
  }

  const { track, relatedTracks } = data;
  const queue = [track, ...relatedTracks];
  const isCurrent = currentTrack?.id === track.id;
  const liked = likedIds.has(track.id);

  return (
    <div className="space-y-10 pb-8">
      <section
        aria-labelledby="song-page-title"
        className="flex flex-col md:flex-row md:items-end gap-6 pb-6 border-b border-white/[0.08]"
      >
        <Artwork
          src={track.thumbnail}
          alt={`${track.title} cover art`}
          className="w-48 h-48 md:w-56 md:h-56 shadow-2xl"
          rounded="lg"
          width={224}
          height={224}
          sizes="(max-width: 768px) 192px, 224px"
          priority
        />

        <div className="flex-1 min-w-0 space-y-3">
          <div className="text-xs font-medium text-zinc-400">Song</div>
          <h1
            id="song-page-title"
            className="font-display text-2xl md:text-4xl font-bold text-white tracking-tight [text-wrap:balance]"
          >
            {track.title}
          </h1>

          <div className="text-sm text-zinc-300 flex flex-wrap items-center gap-2">
            <span>
              {track.artists.map((a, idx) => (
                <span key={`${a.name}-${idx}`}>
                  {idx > 0 && ', '}
                  {a.id ? (
                    <a
                      href={`/artist/${encodeURIComponent(a.id)}`}
                      onClick={(e) => {
                        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                          e.preventDefault();
                          onNavigate({ view: 'artist', id: a.id! });
                        }
                      }}
                      className="font-medium text-white hover:underline"
                    >
                      {a.name}
                    </a>
                  ) : (
                    a.name
                  )}
                </span>
              ))}
            </span>
            {track.album?.name && (
              <>
                <span aria-hidden="true" className="text-zinc-400">
                  ·
                </span>
                {track.album.id ? (
                  <a
                    href={`/album/${encodeURIComponent(track.album.id)}`}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        onNavigate({ view: 'album', id: track.album!.id! });
                      }
                    }}
                    className="text-zinc-300 hover:text-white hover:underline"
                  >
                    {track.album.name}
                  </a>
                ) : (
                  <span className="text-zinc-400">{track.album.name}</span>
                )}
              </>
            )}
            {track.duration && (
              <>
                <span aria-hidden="true" className="text-zinc-400">
                  ·
                </span>
                <span className="font-mono text-zinc-400">{track.duration}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onPlayTrack(track, queue)}
              className="h-10 px-5 rounded-lg bg-[#D81B43] hover:bg-[#BE123C] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Play aria-hidden="true" className="w-4 h-4 fill-white" />
              <span>{isCurrent && isPlaying ? 'Pause' : 'Play Song'}</span>
            </button>
            <button
              type="button"
              onClick={() => onAddToQueue(track)}
              className="h-10 px-4 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <ListPlus aria-hidden="true" className="w-4 h-4" />
              <span>Add to Queue</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleLike(track)}
              aria-pressed={liked}
              aria-label={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
              className={`h-10 px-4 rounded-lg border text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                liked
                  ? 'bg-[#D81B43]/20 border-[#FF4D6D]/50 text-[#FF6B84]'
                  : 'bg-[#141418] border-white/[0.08] text-zinc-200 hover:text-white'
              }`}
            >
              <Heart aria-hidden="true" className={`w-4 h-4 ${liked ? 'fill-[#FF4D6D]' : ''}`} />
              <span>{liked ? 'Liked' : 'Like'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const shareUrl = `${window.location.origin}/song/${encodeURIComponent(track.id)}`;
                const artistText = track.artists.map((a) => a.name).filter(Boolean).join(', ');
                if (navigator.share) {
                  void navigator
                    .share({
                      title: `${track.title}${artistText ? ` - ${artistText}` : ''} | Meloori`,
                      text: `Listen to ${track.title} on Meloori`,
                      url: shareUrl,
                    })
                    .catch(() => {
                      // Ignore user-cancelled share sheet
                    });
                } else if (navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(shareUrl).then(() => {
                    setCopiedShare(true);
                    window.setTimeout(() => setCopiedShare(false), 2200);
                  });
                }
              }}
              aria-label="Share song link"
              className="h-10 px-4 rounded-lg bg-[#141418] border border-white/[0.08] text-sm font-medium text-zinc-200 hover:text-white inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              {copiedShare ? (
                <Check aria-hidden="true" className="w-4 h-4 text-emerald-400" />
              ) : (
                <Share2 aria-hidden="true" className="w-4 h-4" />
              )}
              <span>{copiedShare ? 'Link Copied' : 'Share'}</span>
            </button>
            <DownloadTrackButton track={track} variant="full" />
          </div>
        </div>
      </section>

      {lyrics?.lyrics && (
        <section aria-labelledby="song-lyrics-heading" className="rounded-xl bg-[#141418] border border-white/[0.08] p-6 space-y-3">
          <h2 id="song-lyrics-heading" className="font-display text-lg font-semibold text-white">
            Lyrics
          </h2>
          <pre className="font-sans text-sm leading-7 text-zinc-200 whitespace-pre-wrap break-words">
            {lyrics.lyrics}
          </pre>
          {lyrics.source && <p className="text-xs text-zinc-400">{lyrics.source}</p>}
        </section>
      )}

      {relatedTracks.length > 0 && (
        <section aria-labelledby="song-upnext-heading" className="space-y-4">
          <h2 id="song-upnext-heading" className="font-display text-xl font-semibold text-white">
            Up Next &amp; Similar Songs
          </h2>
          <div className="space-y-1">
            {relatedTracks.slice(0, 15).map((item, idx) => (
              <TrackRow
                key={`${item.id}-${idx}`}
                track={item}
                index={idx}
                isCurrent={currentTrack?.id === item.id}
                isPlaying={isPlaying}
                isLiked={likedIds.has(item.id)}
                userPlaylists={userPlaylists}
                onPlay={(t) => onPlayTrack(t, relatedTracks)}
                onToggleLike={onToggleLike}
                onAddToQueue={onAddToQueue}
                onAddToPlaylist={onAddToPlaylist}
                onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
