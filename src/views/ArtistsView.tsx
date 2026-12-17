import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ytMusicApi } from '../lib/api';
import { applyClientSeo, buildCollectionPageGraph, mediaCardToSchemaItem } from '../lib/seo';
import type { MediaCardItem, ViewRoute } from '../types/music';
import { MediaCard } from '../components/MediaCard';

interface ArtistsViewProps {
  onNavigate: (route: ViewRoute) => void;
}

export function ArtistsView({ onNavigate }: ArtistsViewProps) {
  const [artists, setArtists] = useState<MediaCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadArtists = () => {
    setLoading(true);
    setError(null);
    ytMusicApi
      .search('popular music artists', 'artist')
      .then((res) => setArtists(res.artists || []))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load artists'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadArtists();
  }, []);

  useEffect(() => {
    if (artists.length === 0) return;
    applyClientSeo({
      title: 'Artists - Explore Top Musicians | Meloori',
      description: 'Discover popular artists, top songs, albums, and discographies on Meloori.',
      canonicalPath: '/artists',
      schema: buildCollectionPageGraph({
        name: 'Artists on Meloori',
        description: 'Discover popular artists, top songs, albums, and discographies on Meloori.',
        path: '/artists',
        items: artists.map(mediaCardToSchemaItem),
      }),
    });
  }, [artists]);

  if (loading && artists.length === 0) {
    return (
      <div className="space-y-6 animate-pulse pb-8">
        <div className="h-8 w-48 bg-[#141418] rounded" />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="aspect-[3/4] rounded-xl bg-[#141418]" />
          ))}
        </div>
      </div>
    );
  }

  if (error && artists.length === 0) {
    return (
      <div className="py-20 text-center space-y-4">
        <h1 className="font-display text-xl font-semibold text-zinc-200">Unable to load artists</h1>
        <p className="text-sm text-zinc-400">{error}</p>
        <button
          type="button"
          onClick={loadArtists}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D81B43] hover:bg-[#BE123C] text-white text-sm font-medium transition-colors"
        >
          <RefreshCw aria-hidden="true" className="w-4 h-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-8">
      <div>
        <h1 id="artists-page-title" className="font-display text-2xl md:text-3xl font-bold text-white">
          Artists
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Discover top musicians, singers, bands, and artist discographies on Meloori.
        </p>
      </div>

      <section aria-labelledby="artists-page-title" className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {artists.map((artist, idx) => (
          <MediaCard key={artist.id} item={artist} priority={idx < 4} onNavigate={onNavigate} />
        ))}
      </section>
    </div>
  );
}
