import {
  CheckCircle2,
  FileText,
  ListMusic,
  MonitorPlay,
  MonitorSpeaker,
  Moon,
  Pause,
  Play,
  PlusCircle,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { usePlaybackClock } from '../lib/playbackClock';
import type { TrackItem, ViewRoute } from '../types/music';
import { Artwork } from './Artwork';
import { DownloadTrackButton } from './DownloadTrackButton';

interface PlayerBarProps {
  track: TrackItem | null;
  isPlaying: boolean;
  isBuffering: boolean;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  isLiked: boolean;
  showVideo: boolean;
  queueOpen: boolean;
  activePanelTab: 'queue' | 'lyrics';
  playbackError: string | null;
  sleepRemainingSec: number | null;
  sleepEndOfTrack: boolean;
  onSetSleepTimer: (minutes: number) => void;
  onToggleSleepEndOfTrack: () => void;
  onCancelSleepTimer: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: (track: TrackItem) => void;
  onToggleVideo: () => void;
  onOpenPanelTab: (tab: 'queue' | 'lyrics') => void;
  onOpenNowPlaying: () => void;
  onNavigate: (route: ViewRoute) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function MarqueeTitle({
  title,
  onClick,
}: {
  title: string;
  onClick: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const check = () => {
      const container = containerRef.current;
      const measure = measureRef.current;
      if (!container || !measure) return;
      setOverflows(measure.scrollWidth > container.clientWidth + 4);
    };

    check();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', check);
      return () => window.removeEventListener('resize', check);
    }
    const ro = new ResizeObserver(check);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [title]);

  return (
    <button
      type="button"
      onClick={onClick}
      className="relative w-full text-left overflow-hidden focus-visible:outline-none focus-visible:underline cursor-pointer block"
      aria-label={`Open full player for ${title}`}
    >
      {/* Hidden single-line width probe */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap text-[14px] md:text-[15px] font-bold tracking-[-0.01em]"
      >
        {title}
      </span>

      <div
        ref={containerRef}
        className={`w-full overflow-hidden ${
          overflows
            ? '[mask-image:linear-gradient(to_right,transparent,black_8px,black_calc(100%-16px),transparent)]'
            : ''
        }`}
      >
        {overflows ? (
          <div className="animate-meloori-marquee whitespace-nowrap text-[14px] md:text-[15px] font-bold text-white leading-tight tracking-[-0.01em]">
            <span className="pr-10">{title}</span>
            <span className="pr-10" aria-hidden="true">
              {title}
            </span>
          </div>
        ) : (
          <span className="block truncate whitespace-nowrap text-[14px] md:text-[15px] font-bold text-white leading-tight tracking-[-0.01em]">
            {title}
          </span>
        )}
      </div>
    </button>
  );
}

export const PlayerBar = memo(function PlayerBar({
  track,
  isPlaying,
  isBuffering,
  volume,
  muted,
  shuffle,
  repeat,
  isLiked,
  showVideo,
  queueOpen,
  activePanelTab,
  playbackError,
  sleepRemainingSec,
  sleepEndOfTrack,
  onSetSleepTimer,
  onToggleSleepEndOfTrack,
  onCancelSleepTimer,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onToggleVideo,
  onOpenPanelTab,
  onOpenNowPlaying,
  onNavigate,
}: PlayerBarProps) {
  const { currentTime, duration } = usePlaybackClock();
  const [deviceMenuOpen, setDeviceMenuOpen] = useState(false);
  const [customMinutes, setCustomMinutes] = useState('');
  const deviceMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!deviceMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (deviceMenuRef.current && !deviceMenuRef.current.contains(target)) {
        setDeviceMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDeviceMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [deviceMenuOpen]);

  const sleepActive = sleepRemainingSec !== null || sleepEndOfTrack;
  const effectiveDuration = duration > 0 ? duration : track?.durationSeconds || 0;
  const progressPct = effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;
  const formattedTotal = effectiveDuration > 0 ? formatTime(effectiveDuration) : track?.duration || '0:00';
  const seekValueText = `${formatTime(currentTime)} of ${formattedTotal}`;

  return (
    <footer
      aria-label="Music player controls"
      className="mx-2 mb-1.5 md:mx-auto md:mb-3 md:w-[calc(100%-2rem)] md:max-w-[780px] rounded-xl bg-[#1D1D20]/95 backdrop-blur-xl border border-white/[0.08] px-2.5 pt-2 pb-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.65)] shrink-0 z-40 relative"
    >
      {/* Inline playback error banner */}
      {playbackError && (
        <div
          role="status"
          aria-live="polite"
          className="absolute -top-11 left-1/2 -translate-x-1/2 max-w-[92vw] px-3.5 py-1.5 rounded-lg bg-[#1F171A] border border-[#FF2D55]/40 text-xs text-zinc-200 flex items-center gap-3 shadow-lg whitespace-nowrap overflow-x-auto no-scrollbar"
        >
          <span>{playbackError}</span>
          <button
            type="button"
            onClick={onNext}
            className="text-[#1ED760] font-semibold hover:underline cursor-pointer"
          >
            Skip Track
          </button>
        </div>
      )}

      {/* Device & Quick Player Controls Popover */}
      {deviceMenuOpen && (
        <div
          ref={deviceMenuRef}
          role="dialog"
          aria-label="Playback options and device output"
          className="absolute bottom-full right-0 mb-3 w-[min(320px,calc(100vw-1.5rem))] rounded-2xl bg-[#18181D] border border-white/[0.12] shadow-2xl p-4 z-50 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">Playback & Device</span>
            <button
              type="button"
              onClick={() => setDeviceMenuOpen(false)}
              aria-label="Close playback menu"
              className="p-1 text-zinc-400 hover:text-white rounded cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="rounded-xl bg-[#1ED760]/12 border border-[#1ED760]/35 px-3.5 py-2.5 flex items-center gap-3">
            <MonitorSpeaker className="w-5 h-5 text-[#1ED760] shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#1ED760]">Current Device</div>
              <div className="text-xs text-zinc-200 truncate">
                {showVideo ? 'Video Embed Output' : 'Background Audio · Active'}
              </div>
            </div>
          </div>

          {/* Quick Transport + Volume inside Popover */}
          {track && (
            <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  aria-pressed={shuffle}
                  aria-label="Toggle shuffle"
                  className={`p-1.5 rounded-md cursor-pointer ${shuffle ? 'text-[#1ED760]' : 'text-zinc-400 hover:text-white'}`}
                >
                  <Shuffle className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Previous track"
                  className="p-1.5 text-zinc-200 hover:text-white cursor-pointer"
                >
                  <SkipBack className="w-4 h-4 fill-current" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-black" aria-hidden="true" />
                  ) : (
                    <Play className="w-4 h-4 fill-black ml-0.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next track"
                  className="p-1.5 text-zinc-200 hover:text-white cursor-pointer"
                >
                  <SkipForward className="w-4 h-4 fill-current" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onCycleRepeat}
                  aria-label={`Repeat mode: ${repeat}`}
                  className={`p-1.5 rounded-md cursor-pointer ${repeat !== 'off' ? 'text-[#1ED760]' : 'text-zinc-400 hover:text-white'}`}
                >
                  {repeat === 'one' ? (
                    <Repeat1 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Repeat className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={muted ? 0 : volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="flex-1 accent-[#1ED760] h-1 cursor-pointer"
                />
                <span className="font-mono text-[11px] tabular-nums text-zinc-400 w-8 text-right">
                  {muted ? 0 : volume}%
                </span>
              </div>
            </div>
          )}

          {/* Quick Action Buttons */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                onOpenNowPlaying();
                setDeviceMenuOpen(false);
              }}
              disabled={!track}
              className="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-zinc-200 flex items-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
              <span>Full Player</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenPanelTab('queue');
                setDeviceMenuOpen(false);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2 cursor-pointer ${
                queueOpen && activePanelTab === 'queue'
                  ? 'bg-[#1ED760]/15 text-[#1ED760]'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Queue</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenPanelTab('lyrics');
                setDeviceMenuOpen(false);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2 cursor-pointer ${
                queueOpen && activePanelTab === 'lyrics'
                  ? 'bg-[#1ED760]/15 text-[#1ED760]'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lyrics</span>
            </button>

            <button
              type="button"
              disabled={!track}
              onClick={() => {
                onToggleVideo();
                setDeviceMenuOpen(false);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2 disabled:opacity-40 cursor-pointer ${
                showVideo
                  ? 'bg-[#1ED760]/15 text-[#1ED760]'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200'
              }`}
            >
              <MonitorPlay className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showVideo ? 'Audio Mode' : 'Video Mode'}</span>
            </button>
          </div>

          {/* Compact Sleep Timer */}
          <div className="space-y-2 pt-1 border-t border-white/[0.08]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Moon className="w-3.5 h-3.5 text-[#1ED760]" aria-hidden="true" />
                <span>
                  Sleep Timer
                  {sleepRemainingSec !== null ? ` (${formatTime(sleepRemainingSec)})` : ''}
                </span>
              </span>
              {sleepActive && (
                <button
                  type="button"
                  onClick={() => {
                    onCancelSleepTimer();
                    setDeviceMenuOpen(false);
                  }}
                  className="text-xs font-medium text-[#1ED760] hover:underline cursor-pointer"
                >
                  Turn off
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {[15, 30, 45, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    onSetSleepTimer(mins);
                    setDeviceMenuOpen(false);
                  }}
                  className="py-1.5 rounded-lg bg-[#222229] hover:bg-white/[0.12] text-[11px] font-mono text-zinc-200 cursor-pointer"
                >
                  {mins}m
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!track}
                onClick={() => {
                  onToggleSleepEndOfTrack();
                  setDeviceMenuOpen(false);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium disabled:opacity-40 cursor-pointer ${
                  sleepEndOfTrack
                    ? 'bg-[#1ED760]/15 text-[#1ED760]'
                    : 'bg-[#222229] hover:bg-white/[0.12] text-zinc-300'
                }`}
              >
                End of track
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number.parseInt(customMinutes, 10);
                  if (Number.isFinite(parsed) && parsed > 0) {
                    onSetSleepTimer(Math.min(480, parsed));
                    setCustomMinutes('');
                    setDeviceMenuOpen(false);
                  }
                }}
                className="flex-1 flex items-center gap-1"
              >
                <input
                  type="number"
                  min={1}
                  max={480}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  placeholder="Min"
                  aria-label="Custom sleep timer minutes"
                  className="w-full min-w-0 h-7 px-2 rounded-lg bg-[#0E0E12] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 font-mono"
                />
                <button
                  type="submit"
                  className="h-7 px-2.5 rounded-lg bg-[#1ED760] text-black text-[11px] font-semibold cursor-pointer"
                >
                  Set
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Floating Mini-Player Row (Artwork + Scrolling Bold Title & Subtitle + Device + Plus + Play) */}
      <div className="flex items-center justify-between gap-2.5">
        {/* Left: Album Artwork + Scrolling Title + Artist */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {track ? (
            <>
              <button
                type="button"
                onClick={onOpenNowPlaying}
                aria-label={`Open full player for ${track.title}`}
                className="w-12 h-11 shrink-0 rounded-[6px] overflow-hidden bg-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1ED760] cursor-pointer"
              >
                <Artwork
                  src={track.thumbnail}
                  alt={`${track.title} album cover`}
                  className="w-full h-full object-cover"
                  rounded="md"
                  width={48}
                  height={44}
                  sizes="48px"
                />
              </button>

              <div className="min-w-0 flex-1 flex flex-col justify-center">
                <MarqueeTitle title={track.title} onClick={onOpenNowPlaying} />
                <div className="text-[12.5px] md:text-[13px] text-zinc-300/80 leading-tight truncate mt-0.5">
                  {track.artists.map((a, idx) => (
                    <span key={`${a.name}-${idx}`} className="inline">
                      {idx > 0 && ', '}
                      {a.id ? (
                        <button
                          type="button"
                          onClick={() => onNavigate({ view: 'artist', id: a.id! })}
                          className="hover:text-white hover:underline cursor-pointer"
                        >
                          {a.name}
                        </button>
                      ) : (
                        <span>{a.name}</span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3 min-w-0 py-0.5">
              <div className="w-12 h-11 rounded-[6px] bg-white/[0.06] border border-white/[0.06] flex items-center justify-center shrink-0">
                <Play className="w-4 h-4 text-zinc-400" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">Ready to play</div>
                <div className="text-xs text-zinc-400 truncate">Tap any track to play on Meloori</div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Clean Icon Cluster (Device, Plus/Check, Play/Pause) */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setDeviceMenuOpen((v) => !v)}
            aria-label="Connect to a device or open playback options"
            aria-expanded={deviceMenuOpen}
            className={`w-10 h-10 flex items-center justify-center rounded-full transition-colors cursor-pointer ${
              deviceMenuOpen || sleepActive ? 'text-[#1ED760]' : 'text-zinc-200 hover:text-white'
            }`}
          >
            <MonitorSpeaker className="w-[22px] h-[22px]" aria-hidden="true" />
          </button>

          {track && (
            <>
              <DownloadTrackButton track={track} variant="icon" className="hidden sm:inline-flex" />
              <button
                type="button"
                onClick={() => onToggleLike(track)}
              aria-pressed={isLiked}
              aria-label={isLiked ? `Remove ${track.title} from Liked Songs` : `Add ${track.title} to Liked Songs`}
              className={`w-10 h-10 flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                isLiked ? 'text-[#1ED760]' : 'text-white hover:text-zinc-200'
              }`}
            >
              {isLiked ? (
                <CheckCircle2 className="w-[22px] h-[22px] fill-[#1ED760] text-black" aria-hidden="true" />
              ) : (
                <PlusCircle className="w-[22px] h-[22px]" aria-hidden="true" />
              )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!track}
            aria-busy={isBuffering}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-10 h-10 text-white hover:scale-105 active:scale-95 disabled:opacity-35 transition-transform flex items-center justify-center shrink-0 cursor-pointer"
          >
            {isBuffering ? (
              <span
                aria-hidden="true"
                className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"
              />
            ) : isPlaying ? (
              <Pause className="w-[22px] h-[22px] fill-white" aria-hidden="true" />
            ) : (
              <Play className="w-[22px] h-[22px] fill-white ml-0.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Bottom Slim Progress Track + White Indicator Dot */}
      {track && (
        <div className="absolute inset-x-2.5 bottom-0 h-3 flex items-end pb-[1px]">
          <div className="w-full h-[2.5px] bg-white/20 rounded-full relative overflow-visible pointer-events-none">
            <div
              className="h-full bg-white rounded-full transition-[width] duration-150 relative"
              style={{ width: `${progressPct}%` }}
            >
              <span
                aria-hidden="true"
                className="w-[5px] h-[5px] rounded-full bg-white absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 shadow-[0_0_4px_rgba(255,255,255,0.9)]"
              />
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={effectiveDuration || 100}
            step={1}
            value={Math.min(currentTime, effectiveDuration || 100)}
            disabled={effectiveDuration === 0}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Seek track position"
            aria-valuetext={seekValueText}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>
      )}
    </footer>
  );
});
