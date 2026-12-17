import { memo, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ListVideo, Menu, Search, X } from 'lucide-react';
import { ytMusicApi } from '../lib/api';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  pageTitle: string;
  canGoBack: boolean;
  onGoBack: () => void;
  searchQuery: string;
  onSearchSubmit: (query: string) => void;
  mobileNavOpen?: boolean;
  onOpenMobileNav: () => void;
  queueOpen: boolean;
  onToggleQueue: () => void;
  queueCount: number;
}

export const TopBar = memo(function TopBar({
  pageTitle,
  canGoBack,
  onGoBack,
  searchQuery,
  onSearchSubmit,
  mobileNavOpen = false,
  onOpenMobileNav,
  queueOpen,
  onToggleQueue,
  queueCount,
}: TopBarProps) {
  const [input, setInput] = useState(searchQuery);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setInput(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    const trimmed = input.trim();
    if (!trimmed || trimmed.length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = window.setTimeout(() => {
      ytMusicApi
        .getSuggestions(trimmed)
        .then((res) => setSuggestions(res.suggestions || []))
        .catch(() => setSuggestions([]));
    }, 220);

    return () => window.clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current && !containerRef.current.contains(target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const submitQuery = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setShowDropdown(false);
    onSearchSubmit(trimmed);
  };

  const suggestionsOpen = showDropdown && suggestions.length > 0;

  return (
    <header
      aria-label="Top search and navigation bar"
      className="h-14 md:h-16 px-4 md:px-8 border-b border-white/[0.06] bg-black/95 md:bg-[#0B0B0E]/90 backdrop-blur-md flex items-center justify-between gap-2.5 md:gap-6 shrink-0 z-30"
    >
      {/* Zone 1: Menu / Back + View Context */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          aria-expanded={mobileNavOpen}
          className="lg:hidden p-2 -ml-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/[0.06]"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <img
          src="/assets/aistudio/IMG-20261215-WA0003_a17a709e.jpg"
          alt="Meloori logo"
          width={44}
          height={30}
          className="lg:hidden w-11 h-[30px] rounded-lg object-cover shrink-0 bg-[#141418] ring-1 ring-white/10"
        />

        {canGoBack && (
          <button
            type="button"
            onClick={onGoBack}
            aria-label="Go back"
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg bg-white/[0.05] hover:bg-white/[0.1] transition-colors shrink-0"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        <span className="hidden sm:block text-sm font-medium text-zinc-300 truncate max-w-[160px]">
          {pageTitle}
        </span>
      </div>

      {/* Zone 2: Live Meloori Search (with Declarative WebMCP tool annotations) */}
      <div ref={containerRef} className="relative flex-1 max-w-xl">
        <form
          role="search"
          aria-label="Search Meloori music catalog"
          toolname="search_music"
          tooldescription="Search Meloori for songs, music videos, albums, artists, and playlists."
          onSubmit={(e) => {
            e.preventDefault();
            submitQuery(input);
          }}
          className="relative flex items-center"
        >
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 pointer-events-none" aria-hidden="true" />
          <label htmlFor="sonora-global-search" className="sr-only">
            Search songs, albums, artists, and playlists
          </label>
          <input
            id="sonora-global-search"
            name="query"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={suggestionsOpen}
            aria-controls="sonora-search-suggestions"
            aria-label="Search songs, albums, artists, playlists on Meloori"
            toolparamdescription="Search query such as a song title, artist name, album, or genre."
            value={input}
            onFocus={() => setShowDropdown(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setShowDropdown(false);
              }
            }}
            onChange={(e) => {
              setInput(e.target.value);
              setShowDropdown(true);
            }}
            placeholder="Search songs, albums, artists, playlists on Meloori..."
            className="w-full h-10 pl-10 pr-9 rounded-lg bg-[#141418] border border-white/[0.09] text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#FF4D6D] transition-colors"
          />
          {input && (
            <button
              type="button"
              onClick={() => {
                setInput('');
                setSuggestions([]);
              }}
              aria-label="Clear search"
              className="absolute right-2.5 p-1 text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </form>

        {suggestionsOpen && (
          <div
            id="sonora-search-suggestions"
            role="listbox"
            aria-label="Search suggestions"
            className="absolute left-0 right-0 mt-1.5 bg-[#16161C] border border-white/[0.1] rounded-xl shadow-2xl overflow-hidden z-50 py-1.5"
          >
            {suggestions.map((item) => (
              <button
                key={item}
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => {
                  setInput(item);
                  submitQuery(item);
                }}
                className="w-full px-4 py-2 text-left text-sm text-zinc-200 hover:bg-white/[0.06] flex items-center gap-3 transition-colors"
              >
                <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                <span className="truncate">{item}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Zone 3: Install App + Up Next Queue */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden sm:block">
          <PWAInstallButton variant="topbar" />
        </div>
        <button
          type="button"
          onClick={onToggleQueue}
          aria-expanded={queueOpen}
          aria-label={queueCount > 0 ? `Up Next queue, ${queueCount} upcoming tracks` : 'Up Next queue'}
          className={`h-9 px-3 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 border cursor-pointer ${
            queueOpen
              ? 'bg-[#D81B43] text-white border-[#D81B43]'
              : 'bg-[#141418] text-zinc-200 border-white/[0.09] hover:bg-white/[0.06]'
          }`}
        >
          <ListVideo className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="hidden md:inline">Up Next</span>
          {queueCount > 0 && (
            <span className="font-mono tabular-nums opacity-80">{queueCount}</span>
          )}
        </button>
      </div>
    </header>
  );
});
