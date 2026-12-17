import { memo, useEffect } from 'react';
import {
  Compass,
  Download,
  Flame,
  Heart,
  History,
  Home,
  Library,
  ListMusic,
  Plus,
  Radio,
  TrendingUp,
  X,
} from 'lucide-react';
import { useDownloads } from '../lib/downloadContext';
import type { UserPlaylist, ViewRoute } from '../types/music';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  route: ViewRoute;
  onNavigate: (route: ViewRoute) => void;
  userPlaylists: UserPlaylist[];
  likedCount: number;
  recentCount: number;
  onOpenCreatePlaylist: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar = memo(function Sidebar({
  route,
  onNavigate,
  userPlaylists,
  likedCount,
  recentCount,
  onOpenCreatePlaylist,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { downloadedIds } = useDownloads();

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const navItems: Array<{
    id: ViewRoute['view'];
    href: string;
    label: string;
    icon: typeof Home;
    badge?: number;
  }> = [
    { id: 'home', href: '/', label: 'Home', icon: Home },
    { id: 'explore', href: '/explore', label: 'Explore', icon: Compass },
    { id: 'phonk', href: '/phonk', label: 'Phonk Hub', icon: Flame },
    { id: 'songs', href: '/songs', label: 'Songs', icon: TrendingUp },
    { id: 'artists', href: '/artists', label: 'Artists', icon: Radio },
    { id: 'library', href: '/library', label: 'Your Library', icon: Library },
    {
      id: 'downloads',
      href: '/downloads',
      label: 'Downloads',
      icon: Download,
      badge: downloadedIds.size > 0 ? downloadedIds.size : undefined,
    },
  ];

  const handleNav = (nextRoute: ViewRoute) => {
    onNavigate(nextRoute);
    onCloseMobile();
  };

  const renderContent = (scope: 'desktop' | 'mobile') => (
    <div className="flex flex-col h-full bg-[#0E0E12] border-r border-white/[0.08] w-[240px] select-none">
      {/* Brand Wordmark */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/[0.06] shrink-0">
        <a
          href="/"
          aria-label="Meloori - Every Mood Has a Melody home"
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              handleNav({ view: 'home' });
            }
          }}
          className="flex items-center gap-2.5 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D] rounded-md"
        >
          <img
            src="/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg"
            alt="Meloori logo"
            width={48}
            height={32}
            className="w-12 h-8 rounded-lg object-cover shrink-0 bg-[#141418] ring-1 ring-white/10"
          />
          <span className="min-w-0 flex flex-col">
            <span className="font-display text-[17px] font-bold tracking-tight text-white leading-tight whitespace-nowrap truncate">
              Meloori
            </span>
            <span className="text-[10px] text-zinc-400 leading-tight whitespace-nowrap truncate">
              Every Mood Has a Melody
            </span>
          </span>
        </a>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-zinc-400 hover:text-white rounded-md"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label={scope === 'mobile' ? 'Mobile navigation' : 'Primary navigation'} className="px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            route.view === item.id &&
            !(
              route.view === 'library' &&
              (route.tab === 'liked' ||
                route.tab === 'recent' ||
                route.playlistId)
            );

          return (
            <a
              key={item.id}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  handleNav({ view: item.id } as ViewRoute);
                }
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D] ${
                isActive
                  ? 'bg-white/[0.09] text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#FF4D6D]' : ''}`}
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="truncate flex-1">{item.label}</span>
              {typeof item.badge === 'number' && (
                <span className="font-mono text-[11px] text-[#1ED760] tabular-nums shrink-0">
                  {item.badge}
                </span>
              )}
            </a>
          );
        })}
      </nav>

      <div className="mx-5 border-t border-white/[0.08]" />

      {/* Quick Collection & Playlists */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <section aria-labelledby={`sidebar-collection-${scope}`} className="space-y-1">
          <div id={`sidebar-collection-${scope}`} className="px-3 pb-1.5 text-xs font-medium text-zinc-400">
            Your Collection
          </div>
          <button
            type="button"
            onClick={() => handleNav({ view: 'library', tab: 'liked' })}
            aria-current={route.view === 'library' && route.tab === 'liked' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
              route.view === 'library' && route.tab === 'liked'
                ? 'bg-white/[0.09] text-white'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <span className="flex items-center gap-3 truncate">
              <Heart className="w-4 h-4 text-[#FF4D6D] shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span className="truncate">Liked Songs</span>
            </span>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">{likedCount}</span>
          </button>

          <button
            type="button"
            onClick={() => handleNav({ view: 'library', tab: 'recent' })}
            aria-current={route.view === 'library' && route.tab === 'recent' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
              route.view === 'library' && route.tab === 'recent'
                ? 'bg-white/[0.09] text-white'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <span className="flex items-center gap-3 truncate">
              <History className="w-4 h-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span className="truncate">Recently Played</span>
            </span>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">{recentCount}</span>
          </button>
        </section>

        <section aria-labelledby={`sidebar-playlists-${scope}`} className="space-y-1.5">
          <div className="px-3 flex items-center justify-between">
            <span id={`sidebar-playlists-${scope}`} className="text-xs font-medium text-zinc-400">
              Playlists
            </span>
            <button
              type="button"
              onClick={onOpenCreatePlaylist}
              aria-label="Create new playlist"
              className="p-1 text-zinc-400 hover:text-white hover:bg-white/[0.06] rounded-md transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {userPlaylists.length === 0 ? (
            <button
              type="button"
              onClick={onOpenCreatePlaylist}
              className="w-full text-left px-3 py-2 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] transition-colors"
            >
              Create your first playlist
            </button>
          ) : (
            userPlaylists.map((pl) => {
              const active = route.view === 'library' && route.playlistId === pl.id;
              return (
                <button
                  key={pl.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleNav({ view: 'library', tab: 'playlists', playlistId: pl.id })}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                    active
                      ? 'bg-white/[0.09] text-white'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex items-center gap-3 truncate">
                    <ListMusic className="w-4 h-4 shrink-0 text-zinc-400" strokeWidth={1.8} aria-hidden="true" />
                    <span className="truncate">{pl.name}</span>
                  </span>
                  <span className="font-mono text-xs text-zinc-400 tabular-nums shrink-0">
                    {pl.tracks.length}
                  </span>
                </button>
              );
            })
          )}
        </section>
      </div>

      {/* App Install */}
      <div className="p-3 border-t border-white/[0.06] shrink-0">
        <PWAInstallButton variant="sidebar" />
      </div>
    </div>
  );

  return (
    <>
      <aside aria-label="Sidebar navigation and library" className="hidden lg:block shrink-0 h-full">
        {renderContent('desktop')}
      </aside>

      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onCloseMobile} aria-hidden="true" />
          <div className="relative z-10 h-full">{renderContent('mobile')}</div>
        </div>
      )}
    </>
  );
});
