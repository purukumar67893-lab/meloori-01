import { memo } from 'react';
import { Download, Home, Library, Plus, Search } from 'lucide-react';
import type { ViewRoute } from '../types/music';

interface MobileBottomNavProps {
  route: ViewRoute;
  lastSearchQuery?: string;
  onNavigate: (route: ViewRoute) => void;
  onOpenLibrary: () => void;
  onOpenCreatePlaylist: () => void;
}

export const MobileBottomNav = memo(function MobileBottomNav({
  route,
  lastSearchQuery = '',
  onNavigate,
  onOpenLibrary,
  onOpenCreatePlaylist,
}: MobileBottomNavProps) {
  const items: Array<{
    id: 'home' | 'search' | 'library' | 'downloads' | 'create';
    label: string;
    active: boolean;
    onClick: () => void;
    icon: typeof Home;
  }> = [
    {
      id: 'home',
      label: 'Home',
      active: route.view === 'home',
      onClick: () => onNavigate({ view: 'home' }),
      icon: Home,
    },
    {
      id: 'search',
      label: 'Search',
      active:
        route.view === 'search' ||
        route.view === 'explore' ||
        route.view === 'charts' ||
        route.view === 'moods',
      onClick: () => onNavigate({ view: 'search', query: lastSearchQuery, filter: 'all' }),
      icon: Search,
    },
    {
      id: 'library',
      label: 'Library',
      active: route.view === 'library',
      onClick: onOpenLibrary,
      icon: Library,
    },
    {
      id: 'downloads',
      label: 'Downloads',
      active: route.view === 'downloads',
      onClick: () => onNavigate({ view: 'downloads' }),
      icon: Download,
    },
    {
      id: 'create',
      label: 'Create',
      active: false,
      onClick: onOpenCreatePlaylist,
      icon: Plus,
    },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden shrink-0 bg-black/95 backdrop-blur-md border-t border-white/[0.08] px-1 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] z-40"
    >
      <div className="grid grid-cols-5 items-center max-w-lg mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg transition-colors cursor-pointer ${
                item.active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon
                className={`w-5 h-5 ${item.active ? 'text-[#1ED760]' : ''}`}
                strokeWidth={item.active ? 2.25 : 1.75}
                aria-hidden="true"
              />
              <span
                className={`text-[10px] leading-tight whitespace-nowrap truncate max-w-full px-0.5 ${
                  item.active ? 'font-semibold text-white' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});
