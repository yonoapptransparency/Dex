import React from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn, normalizeBannerLink } from '../../lib/utilsPublic';
import { getOptimizedImageUrl } from '../../seo/utils';
import { preloadAppDetails } from '../../lib/preloadHelper';

interface BannerProps {
  items: any[];
  intervalSeconds?: number;
}

export const FeaturedBanner = React.memo(({ items, intervalSeconds }: BannerProps) => {
  const validItems = React.useMemo(() => {
    if (!Array.isArray(items)) return [];
    return items.filter(
      (item) => item && !(item.link && String(item.link).trim().toLowerCase().startsWith('javascript:'))
    );
  }, [items]);

  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [isHovered, setIsHovered] = React.useState(false);
  const [isDragging, setIsDragging] = React.useState(false);
  const [isVisible, setIsVisible] = React.useState(true);
  const [isTabActive, setIsTabActive] = React.useState(
    () => (typeof document === 'undefined' ? true : !document.hidden)
  );
  const containerRef = React.useRef<HTMLDivElement>(null);
  const touchStartXRef = React.useRef<number | null>(null);
  const touchStartYRef = React.useRef<number | null>(null);
  const swipedRef = React.useRef<boolean>(false);

  const parsedSeconds = Number(intervalSeconds);
  const delayMs =
    Number.isFinite(parsedSeconds) && parsedSeconds > 0
      ? Math.round(Math.max(0.5, Math.min(30, Math.round(parsedSeconds * 10) / 10)) * 1000)
      : 1200;

  React.useEffect(() => {
    if (validItems.length > 0 && currentIndex >= validItems.length) {
      setCurrentIndex(0);
    }
  }, [validItems.length, currentIndex]);

  React.useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisChange = () => setIsTabActive(!document.hidden);
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  React.useEffect(() => {
    if (!containerRef.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      setIsVisible(entry.isIntersecting);
    }, { rootMargin: '100px' });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (validItems.length <= 1 || isHovered || isDragging || !isVisible || !isTabActive) return;

    const timer = setTimeout(() => {
      setCurrentIndex((prev) => (prev + 1) % validItems.length);
    }, delayMs);

    return () => clearTimeout(timer);
  }, [currentIndex, validItems.length, isHovered, isDragging, isVisible, isTabActive, delayMs]);

  if (validItems.length === 0) return null;

  const safeIndex = currentIndex < validItems.length ? currentIndex : 0;

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % validItems.length);
  };

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + validItems.length) % validItems.length);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    setIsDragging(true);
    swipedRef.current = false;
    if (e.touches.length === 1) {
      touchStartXRef.current = e.touches[0].clientX;
      touchStartYRef.current = e.touches[0].clientY;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    setIsDragging(false);
    if (
      validItems.length > 1 &&
      touchStartXRef.current !== null &&
      touchStartYRef.current !== null &&
      e.changedTouches.length > 0
    ) {
      const dx = e.changedTouches[0].clientX - touchStartXRef.current;
      const dy = e.changedTouches[0].clientY - touchStartYRef.current;
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        swipedRef.current = true;
        if (dx < 0) handleNext();
        else handlePrev();
      }
    }
    touchStartXRef.current = null;
    touchStartYRef.current = null;
  };

  const handleTouchCancel = () => {
    setIsDragging(false);
    touchStartXRef.current = null;
    touchStartYRef.current = null;
  };

  const handleSlideClickCapture = (e: React.MouseEvent) => {
    if (swipedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      swipedRef.current = false;
    }
  };

  return (
    <div 
      ref={containerRef}
      data-nosnippet
      className="w-full relative px-0 sm:px-4 max-w-4xl mx-auto mt-1 mb-1.5 xs:mb-2 sm:mb-2.5 group/carousel select-none"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onClickCapture={handleSlideClickCapture}
    >
      <div className="w-full overflow-hidden rounded-2xl sm:rounded-[20px] shadow-md sm:border border-zinc-200/70 dark:border-zinc-800/80 bg-zinc-900/10 dark:bg-zinc-950/60 relative aspect-[16/7] max-h-[340px]">
        <div 
          className={cn(
            "flex h-full w-full transition-transform ease-out",
            delayMs <= 800 ? "duration-200" : "duration-300"
          )}
          style={{ width: `${validItems.length * 100}%`, transform: `translateX(-${(safeIndex * 100) / validItems.length}%)` }}
        >
          {validItems.map((item, i) => {
            const { href: resolvedHref, isExternal } = normalizeBannerLink(item.link);
            const rawBannerImg = item.image_url || item.image || '';
            const hasMetaText = Boolean((item.title && String(item.title).trim()) || (item.subtitle && String(item.subtitle).trim()));

            const content = (
              <div className="w-full h-full relative overflow-hidden select-none pointer-events-none">
                <img 
                  loading={i === 0 ? "eager" : "lazy"}
                  decoding="async"
                  {...(i === 0 ? { fetchPriority: "high" as const } : { fetchPriority: "low" as const })}
                  width={1200}
                  height={525}
                  src={getOptimizedImageUrl(rawBannerImg, 900) || `https://images.unsplash.com/photo-1611162617474-5b21e879e113?w=900&h=400&fit=crop`}
                  srcSet={rawBannerImg ? `${getOptimizedImageUrl(rawBannerImg, 480)} 480w, ${getOptimizedImageUrl(rawBannerImg, 800)} 800w, ${getOptimizedImageUrl(rawBannerImg, 1200)} 1200w` : undefined}
                  sizes="(max-width: 640px) 100vw, 864px"
                  className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-500 pointer-events-none"
                  alt={item.title || "Featured banner"}
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = `https://images.unsplash.com/photo-1611162617474-5b21e879e113?w=900&h=400&fit=crop`;
                  }}
                />

                {hasMetaText && (
                  <div className="absolute bottom-1.5 left-1.5 sm:bottom-2.5 sm:left-2.5 z-10 max-w-[58%] sm:max-w-[44%] bg-black/55 backdrop-blur-xs border border-white/15 rounded-lg px-2 py-1 sm:px-2.5 sm:py-1.5 shadow-sm">
                    <div className="flex items-center gap-1 min-w-0">
                      <Sparkles className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-amber-300 fill-amber-300 shrink-0" />
                      {item.title && (
                        <h3 className="text-white text-[9.5px] xs:text-[10.5px] sm:text-xs font-extrabold tracking-tight leading-tight truncate text-left">
                          {item.title}
                        </h3>
                      )}
                    </div>
                    {item.subtitle && (
                      <p className="text-white/90 text-[7.5px] xs:text-[8.5px] sm:text-[10px] font-medium leading-tight truncate text-left mt-0.5">
                        {item.subtitle}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );

            const slideStyle = { width: `${100 / validItems.length}%` };

            if (isExternal) {
              return (
                <a 
                  key={`banner-ext-${item.id || i}`}
                  href={resolvedHref} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="h-full block flex-shrink-0"
                  style={slideStyle}
                  draggable={false}
                >
                  {content}
                </a>
              );
            }

            const targetSlug = resolvedHref.startsWith('/app/') ? resolvedHref.replace(/^\/app\//, '').split(/[?#]/)[0] : '';
            return (
              <Link
                key={`banner-int-${item.id || i}`}
                to={resolvedHref}
                onMouseEnter={() => targetSlug && preloadAppDetails(targetSlug)}
                onFocus={() => targetSlug && preloadAppDetails(targetSlug)}
                onTouchStart={() => targetSlug && preloadAppDetails(targetSlug)}
                className="h-full block flex-shrink-0"
                style={slideStyle}
                draggable={false}
              >
                {content}
              </Link>
            );
          })}
        </div>
      </div>

      {validItems.length > 1 && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            className="absolute left-2 sm:left-6 top-1/2 -translate-y-1/2 z-10 w-8 h-8 flex items-center justify-center rounded-full bg-black/45 hover:bg-black/65 border border-white/15 text-white opacity-0 group-hover/carousel:opacity-100 transition-opacity duration-200 focus:outline-none cursor-pointer hidden md:flex"
            aria-label="Previous slide"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="absolute right-2 sm:right-6 top-1/2 -translate-y-1/2 z-10 w-8 h-8 flex items-center justify-center rounded-full bg-black/45 hover:bg-black/65 border border-white/15 text-white opacity-0 group-hover/carousel:opacity-100 transition-opacity duration-200 focus:outline-none cursor-pointer hidden md:flex"
            aria-label="Next slide"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}

      {validItems.length > 1 && (
        <div className="absolute bottom-1.5 right-2 sm:bottom-2.5 sm:right-6 flex items-center gap-1 bg-black/45 backdrop-blur-xs border border-white/15 rounded-full px-1.5 py-1 z-10">
          {validItems.map((_, i) => (
            <button
              key={`dot-${i}`}
              type="button"
              onClick={() => setCurrentIndex(i)}
              className="group/dot focus:outline-none cursor-pointer p-0.5"
              aria-label={`Go to slide ${i + 1}`}
            >
              <div 
                className={cn(
                  "h-1.5 rounded-full transition-all duration-300", 
                  i === safeIndex ? "w-[14px] bg-white" : "w-[5px] bg-white/45 group-hover/dot:bg-white/75"
                )}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
