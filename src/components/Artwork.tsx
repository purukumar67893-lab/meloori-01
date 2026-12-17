import { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';

interface ArtworkProps {
  src?: string;
  alt: string;
  className?: string;
  rounded?: 'sm' | 'md' | 'lg' | 'full';
  width?: number;
  height?: number;
  sizes?: string;
  priority?: boolean;
}

interface ResponsiveImageMeta {
  primarySrc: string;
  fallbackSrc: string;
  srcSet?: string;
}

function buildGoogleThumbVariant(url: string, size: number, webp: boolean): string {
  const suffix = webp ? '-l85-rj-rw' : '';
  if (/=w\d+-h\d+([^&]*)/.test(url)) {
    return url.replace(/=w\d+-h\d+[^&]*/, `=w${size}-h${size}${suffix}`);
  }
  if (/=s\d+([^&]*)/.test(url)) {
    return url.replace(/=s\d+[^&]*/, `=s${size}${suffix}`);
  }
  return url;
}

function getResponsiveImageMeta(rawSrc: string, maxTargetWidth: number): ResponsiveImageMeta {
  if (rawSrc.includes('googleusercontent.com') || rawSrc.includes('ggpht.com')) {
    const widths = maxTargetWidth <= 120 ? [96, 120, 240] : maxTargetWidth <= 320 ? [180, 240, 360, 480] : [240, 360, 544];
    const primarySize = maxTargetWidth <= 120 ? 120 : maxTargetWidth <= 320 ? 360 : 544;
    const primarySrc = buildGoogleThumbVariant(rawSrc, primarySize, true);
    const srcSet = widths.map((w) => `${buildGoogleThumbVariant(rawSrc, w, true)} ${w}w`).join(', ');
    return {
      primarySrc,
      fallbackSrc: rawSrc,
      srcSet,
    };
  }

  const ytMatch = rawSrc.match(/^https?:\/\/i\.ytimg\.com\/vi\/([a-zA-Z0-9_-]{6,})\/([^/?#]+)/);
  if (ytMatch) {
    const videoId = ytMatch[1];
    const primarySrc =
      maxTargetWidth <= 240
        ? `https://i.ytimg.com/vi_webp/${videoId}/mqdefault.webp`
        : `https://i.ytimg.com/vi_webp/${videoId}/hqdefault.webp`;
    const srcSet = [
      `https://i.ytimg.com/vi_webp/${videoId}/mqdefault.webp 320w`,
      `https://i.ytimg.com/vi_webp/${videoId}/hqdefault.webp 480w`,
    ].join(', ');
    return {
      primarySrc,
      fallbackSrc: rawSrc,
      srcSet,
    };
  }

  return {
    primarySrc: rawSrc,
    fallbackSrc: rawSrc,
  };
}

export function Artwork({
  src,
  alt,
  className = 'w-12 h-12',
  rounded = 'md',
  width = 240,
  height = 240,
  sizes,
  priority = false,
}: ArtworkProps) {
  const [useFallback, setUseFallback] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setUseFallback(false);
    setFailed(false);
  }, [src]);

  const radiusClass =
    rounded === 'full'
      ? 'rounded-full'
      : rounded === 'lg'
        ? 'rounded-xl'
        : rounded === 'md'
          ? 'rounded-lg'
          : 'rounded';

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${className} ${radiusClass} bg-[#1C1C22] border border-white/[0.08] flex items-center justify-center shrink-0 select-none overflow-hidden`}
      >
        <Disc3 className="w-1/2 h-1/2 text-zinc-400" strokeWidth={1.5} aria-hidden="true" />
      </div>
    );
  }

  const meta = getResponsiveImageMeta(src, width);
  const activeSrc = useFallback ? meta.fallbackSrc : meta.primarySrc;
  const activeSrcSet = useFallback ? undefined : meta.srcSet;

  return (
    <img
      src={activeSrc}
      srcSet={activeSrcSet}
      sizes={activeSrcSet ? sizes || `${width}px` : undefined}
      alt={alt}
      width={width}
      height={height}
      referrerPolicy="no-referrer"
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      onError={() => {
        if (!useFallback && meta.primarySrc !== meta.fallbackSrc) {
          setUseFallback(true);
        } else {
          setFailed(true);
        }
      }}
      className={`${className} ${radiusClass} object-cover bg-[#18181D] shrink-0 select-none`}
    />
  );
}
