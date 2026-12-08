/**
 * Home landing page layout
 * Features the showcase carousel, real-time download tabs, and categorized app directories.
 */

import { useState, useEffect, useLayoutEffect, useMemo, useDeferredValue, useRef } from 'react';
import { useSearchParams, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, ArrowDown, ArrowUp } from 'lucide-react';
import { useData } from '../contexts/DataContextPublic';
import Meta from '../components/Meta';
import { FeaturedBanner, PlayStoreTabs, TopChartItem, AppListItem } from '../components/PlayStoreUI';
import { WebsiteTitleHero } from '../components/WebsiteTitleHero';
import NewAdditions from '../components/public/NewAdditions';
import HomeFilterBar from '../components/public/HomeFilterBar';
import HomeFaqSection from '../components/public/HomeFaqSection';
import HomeCategoryGrid from '../components/public/home/HomeCategoryGrid';
import HomeSearchResults from '../components/public/home/HomeSearchResults';
import { safeHtml } from '../lib/safeHtmlPublic';
import {
  HOME_MAX_APPS,
  normalizeCategorySlug,
  getCategorySeo,
  buildCategoryTitle,
  buildCategoryDescription,
  buildCategoryHeading,
  formatCategoryExplanationHtml,
  getCategorySummaryList,
  resolveCategoryLabel,
  matchesCategoryFilter,
} from '../lib/categorySeo';

const ITEMS_PER_PAGE = 24;
const STORAGE_KEY = 'home_feed_state_v2';
const DEFAULT_KNOWN_CATEGORIES = ['All Apps', 'Rummy Apps', 'Yono Apps', 'Teen Patti', 'Casino', 'Slot Games', 'Arcade', 'Board', 'Casual'];

interface SavedFeedEntry {
  visibleCount: number;
  scrollY: number;
  activeTab: string;
}

function readSavedFeedState(pathnameKey: string): SavedFeedEntry | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, SavedFeedEntry>;
    const entry = map?.[pathnameKey];
    if (entry && typeof entry.visibleCount === 'number' && entry.visibleCount > 0) {
      return entry;
    }
  } catch (_) {}
  return null;
}

function writeSavedFeedState(pathnameKey: string, entry: SavedFeedEntry): void {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const map: Record<string, SavedFeedEntry> = raw ? JSON.parse(raw) : {};
    map[pathnameKey] = entry;
    const keys = Object.keys(map);
    if (keys.length > 12) {
      delete map[keys[0]];
    }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (_) {}
}

function clearSavedFeedState(pathnameKey: string): void {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, SavedFeedEntry>;
    if (map && pathnameKey in map) {
      delete map[pathnameKey];
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    }
  } catch (_) {}
}

function resolveActiveTabFromRoute(
  pathname: string,
  tabParam: string | null,
  categoryParam?: string,
  configuredCategories?: string[],
  apps?: Array<{ category?: string }>
): string {
  const pathLower = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (tabParam) return tabParam;
  if (pathLower === '/categories') return 'Categories';
  if (pathLower === '/new-apps') return 'All Apps';
  if (categoryParam) {
    const allKnownCats = (configuredCategories && configuredCategories.length > 0)
      ? configuredCategories
      : DEFAULT_KNOWN_CATEGORIES;
    return resolveCategoryLabel(categoryParam, allKnownCats, apps);
  }
  return 'All Apps';
}

export default function Home() {
  const { apps: mockApps, settings: mockSettings } = useData();
  const { category: categoryParam } = useParams<{ category?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const navType = useNavigationType();

  const cleanPathKey = location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const [searchTerm, setSearchTerm] = useState(searchParams.get('q') || '');
  const [activeTab, setActiveTab] = useState<string>(() =>
    resolveActiveTabFromRoute(location.pathname, searchParams.get('tab'), categoryParam, mockSettings?.categories, mockApps)
  );
  const [ratingFilter, setRatingFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('default');

  const pageFromUrl = parseInt(searchParams.get('page') || '1', 10) || 1;
  const [visibleCount, setVisibleCount] = useState<number>(() => {
    if (navType === 'POP') {
      const saved = readSavedFeedState(cleanPathKey);
      if (saved && saved.visibleCount > 0) {
        return saved.visibleCount;
      }
    }
    return Math.max(ITEMS_PER_PAGE, pageFromUrl * ITEMS_PER_PAGE);
  });

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const skipNextFilterResetRef = useRef<boolean>(false);

  const deferredSearchTerm = useDeferredValue(searchTerm);
  const deferredRatingFilter = useDeferredValue(ratingFilter);
  const deferredSortBy = useDeferredValue(sortBy);

  useLayoutEffect(() => {
    if (navType === 'POP') {
      const saved = readSavedFeedState(cleanPathKey);
      if (saved) {
        if (saved.visibleCount > ITEMS_PER_PAGE) {
          skipNextFilterResetRef.current = true;
          setVisibleCount((prev) => Math.max(prev, saved.visibleCount));
        }
        if (typeof saved.scrollY === 'number' && saved.scrollY > 0) {
          window.scrollTo({ top: saved.scrollY, behavior: 'instant' });
          return;
        }
      }
    } else {
      clearSavedFeedState(cleanPathKey);
      if (!location.hash && window.scrollY > 0) {
        window.scrollTo(0, 0);
      }
    }
  }, [navType, cleanPathKey, location.hash]);

  const feedStateRef = useRef({ visibleCount, activeTab, pathnameKey: cleanPathKey });
  const isFirstPersistRef = useRef(true);
  useEffect(() => {
    feedStateRef.current = { visibleCount, activeTab, pathnameKey: cleanPathKey };
    if (isFirstPersistRef.current) {
      isFirstPersistRef.current = false;
      return;
    }
    writeSavedFeedState(cleanPathKey, {
      visibleCount,
      scrollY: window.scrollY,
      activeTab
    });
  }, [visibleCount, activeTab, cleanPathKey]);

  useEffect(() => {
    let scrollDebounceTimer: any = null;

    const saveFeedState = () => {
      writeSavedFeedState(feedStateRef.current.pathnameKey, {
        visibleCount: feedStateRef.current.visibleCount,
        scrollY: window.scrollY,
        activeTab: feedStateRef.current.activeTab
      });
    };

    const handleScroll = () => {
      if (scrollDebounceTimer) clearTimeout(scrollDebounceTimer);
      scrollDebounceTimer = setTimeout(saveFeedState, 250);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('beforeunload', saveFeedState);
    return () => {
      if (scrollDebounceTimer) clearTimeout(scrollDebounceTimer);
      saveFeedState();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('beforeunload', saveFeedState);
    };
  }, []);

  const prevRouteKeyRef = useRef<string>(`${location.pathname}?${searchParams.toString()}|${categoryParam || ''}`);
  useLayoutEffect(() => {
    const routeKey = `${location.pathname}?${searchParams.toString()}|${categoryParam || ''}`;
    const routeChanged = prevRouteKeyRef.current !== routeKey;
    prevRouteKeyRef.current = routeKey;

    const q = searchParams.get('q');
    if (q !== null) {
      setSearchTerm(prev => (prev === q ? prev : q));
    } else if (routeChanged) {
      setSearchTerm(prev => (prev === '' ? prev : ''));
    }

    if (routeChanged || categoryParam) {
      const nextTab = resolveActiveTabFromRoute(
        location.pathname,
        searchParams.get('tab'),
        categoryParam,
        mockSettings?.categories,
        mockApps
      );
      if (navType === 'POP' && readSavedFeedState(cleanPathKey)) {
        skipNextFilterResetRef.current = true;
      }
      setActiveTab(prev => (prev === nextTab ? prev : nextTab));
    }
  }, [searchParams, categoryParam, location.pathname, cleanPathKey, navType, mockSettings?.categories, mockApps]);

  const isInitialFilterMount = useRef(true);
  useEffect(() => {
    if (isInitialFilterMount.current) {
      isInitialFilterMount.current = false;
      return;
    }
    if (skipNextFilterResetRef.current) {
      skipNextFilterResetRef.current = false;
      return;
    }
    setVisibleCount(ITEMS_PER_PAGE);
  }, [deferredSearchTerm, activeTab, deferredRatingFilter, deferredSortBy]);

  const filteredApps = useMemo(() => {
    const term = deferredSearchTerm.toLowerCase().trim();
    let baseApps = [...mockApps];

    if (deferredRatingFilter !== 'all') {
      const minRating = parseFloat(deferredRatingFilter);
      if (!isNaN(minRating)) {
        baseApps = baseApps.filter(app => {
          const r = typeof app.rating === 'number' ? app.rating : parseFloat(app.rating) || 0;
          return r >= minRating;
        });
      }
    }

    if (!term) {
      if (deferredSortBy === 'newest') {
        baseApps.sort((a, b) => {
          const na = a.is_new ? 1 : 0;
          const nb = b.is_new ? 1 : 0;
          if (nb !== na) return nb - na;
          const da = a.updated_at || a.created_at ? new Date(a.updated_at || a.created_at).getTime() : 0;
          const db = b.updated_at || b.created_at ? new Date(b.updated_at || b.created_at).getTime() : 0;
          if (db !== da) return db - da;
          const sa = typeof a.serial_number === 'number' && a.serial_number > 0 ? a.serial_number : 999999;
          const sb = typeof b.serial_number === 'number' && b.serial_number > 0 ? b.serial_number : 999999;
          return sa - sb;
        });
      } else if (deferredSortBy === 'rating_desc') {
        baseApps.sort((a, b) => {
          const ra = typeof a.rating === 'number' ? a.rating : parseFloat(a.rating) || 0;
          const rb = typeof b.rating === 'number' ? b.rating : parseFloat(b.rating) || 0;
          return rb - ra;
        });
      } else if (deferredSortBy === 'rating_asc') {
        baseApps.sort((a, b) => {
          const ra = typeof a.rating === 'number' ? a.rating : parseFloat(a.rating) || 0;
          const rb = typeof b.rating === 'number' ? b.rating : parseFloat(b.rating) || 0;
          return ra - rb;
        });
      } else {
        baseApps.sort((a, b) => {
          const sa = typeof a.serial_number === 'number' && a.serial_number > 0 ? a.serial_number : 999999;
          const sb = typeof b.serial_number === 'number' && b.serial_number > 0 ? b.serial_number : 999999;
          return sa - sb;
        });
      }
      return baseApps;
    }

    const scored = baseApps
      .map(app => {
        let score = 0;
        const name = (app.name || "").toLowerCase();
        const cat = (app.category || "").toLowerCase();
        const keywords = app.seo_keywords?.toLowerCase() || "";

        if (name === term) score += 1000;
        if (name.startsWith(term)) score += 500;

        const nameWords = name.split(/\s+/);
        if (nameWords.some(w => w === term)) score += 300;
        if (nameWords.some(w => w.startsWith(term))) score += 200;

        if (keywords.includes(term)) {
          const keywordList = keywords.split(/,\s*/);
          if (keywordList.some(k => k === term)) score += 250;
          else score += 100;
        }

        if (name.includes(term)) score += 50;
        if (cat.includes(term)) score += 30;

        return { app, score };
      })
      .filter(item => item.score > 0);

    const resultingApps = scored
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        const sa = typeof a.app.serial_number === 'number' && a.app.serial_number > 0 ? a.app.serial_number : 999999;
        const sb = typeof b.app.serial_number === 'number' && b.app.serial_number > 0 ? b.app.serial_number : 999999;
        return sa - sb;
      })
      .map(item => item.app);

    if (deferredSortBy === 'newest') {
      resultingApps.sort((a, b) => {
        const na = a.is_new ? 1 : 0;
        const nb = b.is_new ? 1 : 0;
        if (nb !== na) return nb - na;
        const da = a.updated_at || a.created_at ? new Date(a.updated_at || a.created_at).getTime() : 0;
        const db = b.updated_at || b.created_at ? new Date(b.updated_at || b.created_at).getTime() : 0;
        return db - da;
      });
    } else if (deferredSortBy === 'rating_desc') {
      resultingApps.sort((a, b) => {
        const ra = typeof a.rating === 'number' ? a.rating : parseFloat(a.rating) || 0;
        const rb = typeof b.rating === 'number' ? b.rating : parseFloat(b.rating) || 0;
        return rb - ra;
      });
    } else if (deferredSortBy === 'rating_asc') {
      resultingApps.sort((a, b) => {
        const ra = typeof a.rating === 'number' ? a.rating : parseFloat(a.rating) || 0;
        const rb = typeof b.rating === 'number' ? b.rating : parseFloat(b.rating) || 0;
        return ra - rb;
      });
    }

    return resultingApps;
  }, [mockApps, deferredSearchTerm, deferredRatingFilter, deferredSortBy]);

  const cleanPathLower = location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const isNewAppsRoute = cleanPathLower === '/new-apps';
  const isCategoriesIndexRoute = cleanPathLower === '/categories';
  const isPureHomeRoute = cleanPathLower === '/';

  const activeTabLower = activeTab.toLowerCase().trim();
  const isHomeTab = !isNewAppsRoute && !isCategoriesIndexRoute && !categoryParam && (
    activeTabLower === 'all apps' || 
    activeTabLower === 'all' || 
    activeTabLower === 'home' || 
    activeTabLower === 'apps'
  );

  const tabFilteredApps = useMemo(() => {
    if (deferredSearchTerm) return filteredApps;
    if (isNewAppsRoute) {
      const newOnly = filteredApps.filter(app => Boolean(app.is_new || app.is_hot));
      return newOnly.length > 0 ? newOnly : filteredApps.slice(0, 24);
    }
    if (isHomeTab) return filteredApps.slice(0, HOME_MAX_APPS);
    if (activeTabLower === 'top charts' || activeTabLower === 'categories' || isCategoriesIndexRoute) return filteredApps;
    return filteredApps.filter(app => matchesCategoryFilter(app.category, categoryParam || activeTab));
  }, [filteredApps, deferredSearchTerm, isNewAppsRoute, isHomeTab, activeTabLower, isCategoriesIndexRoute, categoryParam, activeTab]);

  const homeOverflowCount = useMemo(() => {
    if (!isHomeTab || deferredSearchTerm) return 0;
    return Math.max(0, filteredApps.length - HOME_MAX_APPS);
  }, [isHomeTab, deferredSearchTerm, filteredApps.length]);

  const categorySummaries = useMemo(() => {
    if (homeOverflowCount <= 0) return [];
    return getCategorySummaryList(filteredApps, mockSettings.categories);
  }, [homeOverflowCount, filteredApps, mockSettings.categories]);

  const hasMore = visibleCount < tabFilteredApps.length;

  useEffect(() => {
    if (!sentinelRef.current || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + ITEMS_PER_PAGE, tabFilteredApps.length));
        }
      },
      { rootMargin: '0px 0px 300px 0px', threshold: 0 }
    );

    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [hasMore, tabFilteredApps.length]);

  const bannerItems = mockSettings.banners || [];
  const siteTitleLabel = mockSettings.site_title || 'RummyDex';

  const activeCategorySeo = useMemo(() => {
    if (!categoryParam) return null;
    return getCategorySeo(mockSettings, categoryParam) || getCategorySeo(mockSettings, activeTab);
  }, [mockSettings, categoryParam, activeTab]);

  const activeCategoryExplanationHtml = useMemo(() => {
    if (!activeCategorySeo?.explanation) return '';
    return safeHtml(formatCategoryExplanationHtml(activeCategorySeo.explanation));
  }, [activeCategorySeo]);

  const categoryAvgRating = useMemo(() => {
    if (!categoryParam || tabFilteredApps.length === 0) return '';
    const ratings = tabFilteredApps
      .map((a) => (typeof a.rating === 'number' ? a.rating : parseFloat(a.rating)))
      .filter((n) => Number.isFinite(n) && n > 0 && n <= 5);
    if (ratings.length === 0) return '';
    const avg = ratings.reduce((sum, n) => sum + n, 0) / ratings.length;
    return avg.toFixed(1);
  }, [categoryParam, tabFilteredApps]);

  const allCategorySummaries = useMemo(() => {
    if (!categoryParam && !isCategoriesIndexRoute) return [];
    return getCategorySummaryList(mockApps, mockSettings.categories);
  }, [categoryParam, isCategoriesIndexRoute, mockApps, mockSettings.categories]);

  const siblingCategories = useMemo(() => {
    if (!categoryParam) return [];
    const currentSlug = normalizeCategorySlug(categoryParam || activeTab);
    return allCategorySummaries.filter((cat) => cat.slug !== currentSlug);
  }, [categoryParam, activeTab, allCategorySummaries]);

  const resolvedTitle = isNewAppsRoute
    ? ((mockSettings as any).new_apps_meta_title || 'New Apps & Latest Releases')
    : isCategoriesIndexRoute
    ? ((mockSettings as any).categories_meta_title || 'App Categories & Genres')
    : categoryParam
    ? buildCategoryTitle(activeTab, activeCategorySeo)
    : (mockSettings.seo_title || mockSettings.site_title);

  const resolvedDescription = isNewAppsRoute
    ? ((mockSettings as any).new_apps_meta_description || `Explore the newest released Rummy, Teen Patti, and card game apps with verified ratings.`)
    : isCategoriesIndexRoute
    ? ((mockSettings as any).categories_meta_description || `Browse all gaming and entertainment application categories.`)
    : categoryParam
    ? buildCategoryDescription(activeTab, activeCategorySeo)
    : (mockSettings.seo_description || mockSettings.meta_description);

  const resolvedKeywords = categoryParam && activeCategorySeo?.seo_keywords
    ? activeCategorySeo.seo_keywords
    : mockSettings.seo_keywords;

  const resolvedCanonical = isNewAppsRoute
    ? 'https://www.rummydex.com/new-apps'
    : isCategoriesIndexRoute
    ? 'https://www.rummydex.com/categories'
    : categoryParam
    ? `https://www.rummydex.com/category/${categoryParam}`
    : 'https://www.rummydex.com';

  const collectionSchema = useMemo(() => {
    if (isPureHomeRoute) return undefined;
    const itemListEntries = isCategoriesIndexRoute
      ? getCategorySummaryList(mockApps, mockSettings.categories).map((cat, idx) => {
          const catSeo = getCategorySeo(mockSettings, cat.slug);
          return {
            "@type": "ListItem",
            "position": idx + 1,
            "name": cat.name,
            "url": `https://www.rummydex.com/category/${cat.slug}`,
            "description": catSeo?.meta_description || `Browse ${cat.name} applications and reviews`,
          };
        })
      : tabFilteredApps.slice(0, 20).map((app, idx) => ({
          "@type": "ListItem",
          "position": idx + 1,
          "name": app.name,
          "url": `https://www.rummydex.com/app/${app.slug || app.id}`,
          ...(app.icon_url ? { "image": app.icon_url } : {}),
        }));

    return {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      "@id": `${resolvedCanonical}#collection`,
      "url": resolvedCanonical,
      "name": resolvedTitle,
      "headline": resolvedTitle,
      "description": resolvedDescription,
      "inLanguage": "en",
      "isPartOf": {
        "@type": "WebSite",
        "@id": "https://www.rummydex.com/#website",
        "name": siteTitleLabel,
        "url": "https://www.rummydex.com"
      },
      ...(itemListEntries.length > 0 ? {
        "mainEntity": {
          "@type": "ItemList",
          "numberOfItems": itemListEntries.length,
          "itemListElement": itemListEntries
        }
      } : {})
    };
  }, [isPureHomeRoute, isCategoriesIndexRoute, mockApps, mockSettings, tabFilteredApps, resolvedCanonical, resolvedTitle, resolvedDescription, siteTitleLabel]);

  const collectionBreadcrumbSchema = useMemo(() => {
    if (isPureHomeRoute) return undefined;
    const items: any[] = [
      { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://www.rummydex.com" }
    ];
    if (isNewAppsRoute) {
      items.push({ "@type": "ListItem", "position": 2, "name": "New Apps", "item": resolvedCanonical });
    } else if (isCategoriesIndexRoute) {
      items.push({ "@type": "ListItem", "position": 2, "name": "Categories", "item": resolvedCanonical });
    } else if (categoryParam) {
      items.push({ "@type": "ListItem", "position": 2, "name": "Categories", "item": "https://www.rummydex.com/categories" });
      items.push({ "@type": "ListItem", "position": 3, "name": activeTab, "item": resolvedCanonical });
    }
    return {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": items
    };
  }, [isPureHomeRoute, isNewAppsRoute, isCategoriesIndexRoute, categoryParam, activeTab, resolvedCanonical]);

  return (
    <div className="select-none min-h-screen">
      <Meta 
        title={resolvedTitle}
        description={resolvedDescription}
        keywords={resolvedKeywords}
        canonical={resolvedCanonical}
        schema={collectionSchema}
        breadcrumbSchema={collectionBreadcrumbSchema}
      />
      {isPureHomeRoute && !deferredSearchTerm && (
        <WebsiteTitleHero settings={mockSettings} />
      )}

      {!isPureHomeRoute && !deferredSearchTerm && (
        <section aria-label="Collection Header" className="pt-1 pb-3 mb-2 border-b border-zinc-200/70 dark:border-white/[0.08] px-0.5 sm:px-1">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <a
              href="/"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  setActiveTab('All Apps');
                  navigate('/');
                }
              }}
              className="inline-flex items-center gap-1.5 min-h-[38px] pr-2 text-xs sm:text-sm font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors group no-underline whitespace-nowrap shrink-0"
            >
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-blue-50 dark:bg-blue-900/25 flex items-center justify-center group-hover:-translate-x-0.5 transition-transform">
                <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </span>
              <span>Back to Home</span>
            </a>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
              {categoryParam ? (
                <>
                  <a
                    href="/categories"
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        setActiveTab('Categories');
                        navigate('/categories');
                      }
                    }}
                    className="inline-flex items-center gap-0.5 min-h-[34px] px-1.5 text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors no-underline whitespace-nowrap shrink-0"
                  >
                    <span>All Categories</span>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                  </a>
                </>
              ) : (
                <span className="font-medium text-zinc-500 dark:text-zinc-400 truncate">
                  {isNewAppsRoute ? 'Home / New Apps' : 'Home / Categories'}
                </span>
              )}
            </nav>
          </div>

          <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white leading-tight [text-wrap:balance]">
            {isNewAppsRoute
              ? 'Newly Added & Updated Applications'
              : isCategoriesIndexRoute
              ? 'Application Categories'
              : buildCategoryHeading(activeTab, activeCategorySeo)}
          </h1>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {categoryParam ? (
              <>
                <span className="font-medium text-zinc-700 dark:text-zinc-300">
                  {tabFilteredApps.length} verified {tabFilteredApps.length === 1 ? 'app' : 'apps'}
                </span>
                {categoryAvgRating && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{categoryAvgRating}★ avg rating</span>
                  </>
                )}
                {activeCategoryExplanationHtml && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href="#category-overview"
                      onClick={(e) => {
                        e.preventDefault();
                        const el = document.getElementById('category-overview');
                        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline no-underline"
                    >
                      <span>Category guide</span>
                      <ArrowDown className="w-3 h-3" />
                    </a>
                  </>
                )}
              </>
            ) : isCategoriesIndexRoute ? (
              <>
                <span className="font-medium text-zinc-700 dark:text-zinc-300">
                  {allCategorySummaries.length} {allCategorySummaries.length === 1 ? 'category' : 'categories'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{mockApps.length} total apps</span>
              </>
            ) : (
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {tabFilteredApps.length} latest {tabFilteredApps.length === 1 ? 'release' : 'releases'}
              </span>
            )}
          </div>

          <p className="text-[13px] sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed mt-1.5 max-w-3xl">
            {isNewAppsRoute
              ? `Discover the latest verified card, arcade, and gaming applications added to ${siteTitleLabel}.`
              : isCategoriesIndexRoute
              ? `Browse apps by game genre and category on ${siteTitleLabel}.`
              : (activeCategorySeo?.meta_description || `Explore all ${tabFilteredApps.length} verified ${activeTab} applications, ratings, download specifications, and reviews on ${siteTitleLabel}.`)}
          </p>
        </section>
      )}

      {isPureHomeRoute && !deferredSearchTerm && activeTab.toLowerCase() !== 'categories' && activeTab.toLowerCase() !== 'top charts' && (
        <FeaturedBanner items={bannerItems} intervalSeconds={mockSettings.banner_scroll_seconds} />
      )}

      {isPureHomeRoute && !deferredSearchTerm && isHomeTab && (
        <NewAdditions loading={false} apps={tabFilteredApps} hasBanner={bannerItems.length > 0} />
      )}

      <PlayStoreTabs activeTab={activeTab} onTabChange={setActiveTab} hideOnSearch={!!deferredSearchTerm} />

      <HomeFilterBar 
        ratingFilter={ratingFilter}
        setRatingFilter={setRatingFilter}
        sortBy={sortBy}
        setSortBy={setSortBy}
        searchTerm={deferredSearchTerm}
        activeTab={isNewAppsRoute ? 'New Apps' : activeTab}
        totalCount={deferredSearchTerm ? filteredApps.length : tabFilteredApps.length}
        hideHeading={!isPureHomeRoute && !deferredSearchTerm}
      />

      <HomeSearchResults 
        searchTerm={deferredSearchTerm} 
        filteredApps={filteredApps} 
        visibleCount={visibleCount} 
        onClearSearch={() => {
          setSearchTerm('');
          navigate('/', { replace: true });
        }} 
      />

      {activeTab.toLowerCase() === 'top charts' && !deferredSearchTerm && (
        <div className="space-y-1 px-0 sm:px-1">
          {filteredApps.slice(0, visibleCount).map((app, index) => (
            <TopChartItem key={`${app.id}-${index}`} rank={index + 1} app={app} />
          ))}
          {mockApps.length === 0 && (
            <div className="p-8 text-center bg-zinc-50 dark:bg-zinc-900 rounded-2xl mx-4 mt-8 border border-zinc-200 dark:border-zinc-800">
              <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mb-2">No apps available</h3>
              <p className="text-sm text-zinc-500">
                The database might be temporarily unavailable. Please check back later.
              </p>
            </div>
          )}
        </div>
      )}

      {!deferredSearchTerm && isHomeTab && (
        <div className="px-0 sm:px-1">
          <div className="space-y-2">
            {tabFilteredApps.slice(0, visibleCount).map((app, index) => (
              <AppListItem key={`${app.id}-${index}`} app={app} index={index + 1} hasBanner={bannerItems.length > 0} />
            ))}
          </div>
        </div>
      )}

      {(activeTab.toLowerCase() === 'categories' || isCategoriesIndexRoute) && !deferredSearchTerm && (
        <HomeCategoryGrid categories={mockSettings.categories || []} apps={mockApps} settings={mockSettings} setActiveTab={setActiveTab} />
      )}

      {(() => {
        const isExcluded = isHomeTab || activeTabLower === 'top charts' || activeTabLower === 'categories' || isCategoriesIndexRoute;
        
        return !isExcluded && !deferredSearchTerm && (
          <div className="animate-fade-in space-y-2 px-0 sm:px-1">
            {tabFilteredApps.length > 0 ? (
              tabFilteredApps.slice(0, visibleCount).map((app, index) => <AppListItem key={`${app.id}-${index}`} app={app} index={index + 1} />)
            ) : (
              <div className="text-center py-20 text-slate-400">
                <p className="text-lg">No apps found in {isNewAppsRoute ? 'New Apps' : activeTab}</p>
              </div>
            )}
          </div>
        );
      })()}

      {hasMore && (
        <div ref={sentinelRef} className="h-[72px] flex items-center justify-center">
          <div className="w-2 h-2 opacity-0" />
        </div>
      )}

      {!hasMore && tabFilteredApps.length > 0 && !deferredSearchTerm && activeTabLower !== 'categories' && !isCategoriesIndexRoute && (
        <div className="pt-4 pb-2 flex flex-col items-center justify-center text-center">
          <div className="flex items-center gap-3 w-full max-w-xs justify-center mb-1">
            <div className="h-px flex-1 bg-slate-200 dark:bg-zinc-800" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
              You're all caught up
            </span>
            <div className="h-px flex-1 bg-slate-200 dark:bg-zinc-800" />
          </div>
          <p className="text-xs text-slate-400 dark:text-zinc-600">
            Showing all {tabFilteredApps.length} verified applications
          </p>
        </div>
      )}

      {isPureHomeRoute && !deferredSearchTerm && isHomeTab && homeOverflowCount > 0 && (
        <nav aria-label="Explore more apps by category" className="mt-6 px-2 max-w-5xl mx-auto">
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/80 dark:bg-zinc-900/60 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                  Explore More Apps by Category
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Top {HOME_MAX_APPS} apps are shown on Home. Browse all {filteredApps.length} apps across categories.
                </p>
              </div>
              <a
                href="/categories"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    setActiveTab('Categories');
                    navigate('/categories');
                  }
                }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline no-underline shrink-0"
              >
                View All Categories &rarr;
              </a>
            </div>
            <div className="flex flex-wrap gap-2">
              {categorySummaries.map((cat) => (
                <a
                  key={`home-overflow-${cat.slug}`}
                  href={`/category/${encodeURIComponent(cat.slug)}`}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      setActiveTab(cat.name);
                      navigate(`/category/${encodeURIComponent(cat.slug)}`);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200/80 dark:border-white/10 hover:border-blue-500/40 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:text-blue-600 dark:hover:text-blue-400 no-underline transition-colors"
                >
                  <span>{cat.name}</span>
                  {cat.count > 0 && (
                    <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 tabular-nums">
                      ({cat.count})
                    </span>
                  )}
                </a>
              ))}
            </div>
          </div>
        </nav>
      )}

      {isPureHomeRoute && !deferredSearchTerm && isHomeTab && hasMore && (
        <nav aria-label="Complete Application Directory" data-nosnippet className="mt-8 pt-6 border-t border-black/5 dark:border-white/5 px-2 max-w-5xl mx-auto">
          <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-3">
            More Applications in Catalog ({tabFilteredApps.length - visibleCount})
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 text-xs">
            {tabFilteredApps.slice(visibleCount).map((app: any, idx: number) => {
              const appSlug = app.slug || app.id;
              return (
                <a
                  key={`${app.id || appSlug}-${idx}`}
                  href={`/app/${encodeURIComponent(appSlug)}`}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      navigate(`/app/${encodeURIComponent(appSlug)}`);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 hover:bg-blue-50 dark:hover:bg-blue-950/30 border border-zinc-200/60 dark:border-zinc-800/60 text-zinc-700 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium truncate no-underline transition-colors"
                >
                  {app.name}
                </a>
              );
            })}
          </div>
        </nav>
      )}

      {categoryParam && !deferredSearchTerm && activeCategoryExplanationHtml && (
        <section id="category-overview" aria-label={`${activeTab} Overview`} className="mt-8 mb-6 px-0.5 sm:px-1 max-w-5xl mx-auto text-left select-text scroll-mt-24">
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#080c18]/80 p-4 sm:p-6">
            <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-zinc-200/70 dark:border-white/[0.07]">
              <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-white tracking-tight">
                About {activeTab}
              </h2>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Top</span>
                <ArrowUp className="w-3 h-3" />
              </button>
            </div>
            <div
              className="prose prose-zinc dark:prose-invert prose-sm max-w-none text-[13.5px] sm:text-sm text-zinc-600 dark:text-zinc-300 leading-7 break-words"
              dangerouslySetInnerHTML={{ __html: activeCategoryExplanationHtml }}
            />
          </div>
        </section>
      )}

      {categoryParam && !deferredSearchTerm && siblingCategories.length > 0 && (
        <nav aria-label="Browse Other Categories" className="mt-6 mb-4 px-0.5 sm:px-1 max-w-5xl mx-auto text-left">
          <div className="pt-5 border-t border-zinc-200/70 dark:border-white/[0.08]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                Explore Other Categories
              </h2>
              <a
                href="/categories"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    setActiveTab('Categories');
                    navigate('/categories');
                  }
                }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline no-underline whitespace-nowrap shrink-0"
              >
                All Categories &rarr;
              </a>
            </div>
            <div className="flex flex-wrap gap-2">
              {siblingCategories.map((cat) => (
                <a
                  key={`sibling-cat-${cat.slug}`}
                  href={`/category/${encodeURIComponent(cat.slug)}`}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      setActiveTab(cat.name);
                      navigate(`/category/${encodeURIComponent(cat.slug)}`);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 hover:border-blue-500/40 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:text-blue-600 dark:hover:text-blue-400 no-underline transition-colors"
                >
                  <span>{cat.name}</span>
                  {cat.count > 0 && (
                    <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 tabular-nums">
                      ({cat.count})
                    </span>
                  )}
                </a>
              ))}
            </div>
          </div>
        </nav>
      )}

      {isPureHomeRoute && (
        <HomeFaqSection faqs={mockSettings.website_faqs} searchTerm={deferredSearchTerm} />
      )}
    </div>
  );
}
