import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import { useParams, Link, Navigate, useNavigate, useNavigationType, useLocation } from 'react-router-dom';
import Meta from '../components/Meta';
import { useData } from '../contexts/DataContextPublic';
import { mockNews as staticMockNews, loadFullStaticDataset } from '../lib/lightFallback';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { safeHtml } from '../lib/safeHtmlPublic';
import { NewsArticleHeader } from '../components/public/newsDetails/NewsArticleHeader';
import { NewsRelatedAppBox } from '../components/public/newsDetails/NewsRelatedAppBox';
import { formatNewsDate, calculateReadingTime, getNextNewsChain, resolveNewsRelatedApp } from '../lib/newsUtils';
import { getOptimizedImageUrl, normalizeIsoDate } from '../seo/utils';
import { formatPageTitle } from '../lib/seoUtils';

export default function NewsDetailPage() {
  const { news: mockNews = [], apps = [], settings: mockSettings, loading, refreshAll, updateNewsDetail } = useData();
  const { slug } = useParams();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const location = useLocation();

  const handleHtmlClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest('a');
    if (!target) return;
    const href = target.getAttribute('href');
    if (!href) return;
    if (href.startsWith('/') && !href.startsWith('//')) {
      e.preventDefault();
      navigate(href);
    } else if (href.startsWith('https://www.rummydex.com') || href.startsWith('http://www.rummydex.com')) {
      try {
        const url = new URL(href);
        e.preventDefault();
        navigate(url.pathname + url.search + url.hash);
      } catch (_) {}
    }
  };
  
  const cleanSlug = useMemo(() => {
    if (!slug) return '';
    try {
      return decodeURIComponent(slug).toLowerCase().trim().replace(/\/+$/, '');
    } catch (_) {
      return slug.toLowerCase().trim().replace(/\/+$/, '');
    }
  }, [slug]);

  const [fetchedNewsItem, setFetchedNewsItem] = useState<any | null>(null);
  const [staticAppsFallback, setStaticAppsFallback] = useState<any[]>([]);

  useEffect(() => {
    if (apps.length === 0 && staticAppsFallback.length === 0) {
      loadFullStaticDataset().then(dataset => {
        if (Array.isArray(dataset?.apps) && dataset.apps.length > 0) {
          setStaticAppsFallback(dataset.apps);
        }
      }).catch(() => {});
    }
  }, [apps.length, staticAppsFallback.length]);

  const activeSlugRef = useRef<string>(cleanSlug);
  activeSlugRef.current = cleanSlug;

  const contextNewsItem = useMemo(() => {
    if (!cleanSlug) return null;
    let fromInit = null;
    if (typeof window !== 'undefined' && (window as any).__INITIAL_DATA__?.news) {
      fromInit = (window as any).__INITIAL_DATA__.news.find((n: any) => 
        (n.slug || '').toLowerCase().trim() === cleanSlug || (n.id || '').toLowerCase().trim() === cleanSlug
      );
    }

    const fromMock = mockNews.find(n => (n.slug || '').toLowerCase().trim() === cleanSlug || (n.id || '').toLowerCase().trim() === cleanSlug);
    const fromStatic = staticMockNews.find(n => (n.slug || '').toLowerCase().trim() === cleanSlug || (n.id || '').toLowerCase().trim() === cleanSlug);

    const candidates = [fromInit, fromMock, fromStatic].filter(Boolean);
    if (candidates.length === 0) return null;

    // Pick candidate with richest content
    candidates.sort((a, b) => {
      const aLen = Math.max((a.content || '').length, (a.description_html || '').length);
      const bLen = Math.max((b.content || '').length, (b.description_html || '').length);
      return bLen - aLen;
    });

    const best = candidates[0];
    const fullHtml = (best.content && best.content.trim().length > 10)
      ? best.content
      : ((best.description_html && best.description_html.trim().length > 10) ? best.description_html : '');

    return {
      ...best,
      content: fullHtml,
      description_html: fullHtml,
      description: best.description || ''
    };
  }, [cleanSlug, mockNews]);

  const validFetchedNews = useMemo(() => {
    if (!fetchedNewsItem || !cleanSlug) return null;
    const fSlug = String(fetchedNewsItem.slug || '').toLowerCase().trim();
    const fId = String(fetchedNewsItem.id || '').toLowerCase().trim();
    return (fSlug === cleanSlug || fId === cleanSlug) ? fetchedNewsItem : null;
  }, [fetchedNewsItem, cleanSlug]);

  const newsItem = validFetchedNews || contextNewsItem;

  const [copied, setCopied] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [remoteCheckDoneSlug, setRemoteCheckDoneSlug] = useState<string>('');
  const syncAttemptedAtRef = useRef<Record<string, number>>({});
  const NEWS_DETAIL_REVALIDATE_TTL_MS = 90_000;
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (navType !== 'POP' && !location.hash && window.scrollY > 0) {
      window.scrollTo(0, 0);
    }
    setIsRefreshing(false);
    setCopied(false);
    setFetchedNewsItem((prev: any) => {
      if (!prev) return null;
      const prevSlug = String(prev.slug || prev.id || '').toLowerCase().trim();
      return prevSlug === cleanSlug ? prev : null;
    });
  }, [slug, cleanSlug, navType, location.hash]);

  const hasFullBody = useMemo(() => {
    if (!newsItem) return false;
    if ((newsItem as any)._isFullArticle) return true;
    const c = (newsItem.content || '').trim();
    const d = (newsItem.description_html || '').trim();
    return c.length > 250 || d.length > 250;
  }, [newsItem]);

  useEffect(() => {
    const slugKey = cleanSlug || '';
    if (!slugKey) return;

    const lastSyncedAt = syncAttemptedAtRef.current[slugKey] || 0;
    const isSyncFresh = lastSyncedAt > 0 && Date.now() - lastSyncedAt < NEWS_DETAIL_REVALIDATE_TTL_MS;

    // 1. If news item was pre-rendered specifically for this SSR route (_isFullArticle) and is still fresh, skip fetch
    if (newsItem && (newsItem as any)._isFullArticle && hasFullBody && isSyncFresh) {
      setRemoteCheckDoneSlug(slugKey);
      return;
    }

    // 2. Check if fetchedNewsItem is already loaded for this slug within freshness TTL
    const fetchedSlug = fetchedNewsItem ? String(fetchedNewsItem.slug || fetchedNewsItem.id || '').toLowerCase().trim() : '';
    if (fetchedNewsItem && fetchedSlug === slugKey && ((fetchedNewsItem.content || '').length > 250) && isSyncFresh) {
      setRemoteCheckDoneSlug(slugKey);
      return;
    }

    if (isSyncFresh && hasFullBody) {
      setRemoteCheckDoneSlug(slugKey);
      return;
    }

    let cancelled = false;
    const fallbackToStaticDataset = () => {
      loadFullStaticDataset().then(dataset => {
        if (cancelled || activeSlugRef.current !== slugKey) return;
        const match = (dataset?.news || []).find((n: any) =>
          (n.slug || '').toLowerCase().trim() === slugKey || (n.id || '').toLowerCase().trim() === slugKey
        );
        if (match && ((match.content || '').length > 250 || (match.description_html || '').length > 250)) {
          setFetchedNewsItem((prev: any) => prev || match);
          if (!newsItem?.content || newsItem.content.length < 250) {
            updateNewsDetail?.(match);
          }
        }
      }).catch(() => {});
    };

    syncAttemptedAtRef.current[slugKey] = Date.now();
    let activeController: AbortController | null = null;
    if (!hasFullBody) setIsRefreshing(true);

    const fetchNewsDetailWithRetry = async () => {
      const url = `/api/v1/public/news/${encodeURIComponent(slugKey)}`;
      for (let attempt = 0; attempt <= 1; attempt++) {
        if (cancelled || activeSlugRef.current !== slugKey) return;
        const controller = new AbortController();
        activeController = controller;
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        try {
          const res = await fetch(url, {
            headers: { Accept: 'application/json' },
            cache: 'no-cache',
            signal: controller.signal,
          });
          clearTimeout(timeoutId);
          if (res.status === 404) throw new Error('HTTP 404');
          if (res.ok) {
            const data = await res.json();
            if (cancelled || activeSlugRef.current !== slugKey) return;
            const resolvedNews = data?.news || data?.newsItem;
            if (data?.status === 'OK' && resolvedNews) {
              syncAttemptedAtRef.current[slugKey] = Date.now();
              setFetchedNewsItem(resolvedNews);
              updateNewsDetail?.(resolvedNews);
              return;
            }
            fallbackToStaticDataset();
            if (!newsItem && refreshAll) refreshAll(true);
            return;
          }
          if (res.status < 500 || attempt >= 1 || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
            throw new Error(`HTTP ${res.status}`);
          }
        } catch (err: any) {
          clearTimeout(timeoutId);
          if (err?.message === 'HTTP 404' || cancelled || attempt >= 1 || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
            throw err;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    };

    fetchNewsDetailWithRetry()
      .catch(err => {
        delete syncAttemptedAtRef.current[slugKey];
        if (err?.name === 'AbortError' || err?.message === 'HTTP 404') return;
        console.warn("News body fetch fallback notice:", err);
        if (!cancelled && activeSlugRef.current === slugKey) {
          fallbackToStaticDataset();
          if (!newsItem && refreshAll) refreshAll(true);
        }
      })
      .finally(() => {
        if (!cancelled && activeSlugRef.current === slugKey) {
          setIsRefreshing(false);
          setRemoteCheckDoneSlug(slugKey);
        }
      });

    return () => {
      cancelled = true;
      activeController?.abort();
    };
  }, [cleanSlug, hasFullBody]);

  const relatedApp = useMemo(() => {
    const candidateApps = apps.length > 0 ? apps : staticAppsFallback;
    return resolveNewsRelatedApp(newsItem, candidateApps);
  }, [newsItem, apps, staticAppsFallback]);

  const downloadTarget = useMemo(() => {
    if (relatedApp) {
      return { url: `/app/${relatedApp.slug || relatedApp.id}`, isInternal: true };
    }
    if (newsItem?.link) {
      const isInternal = newsItem.link.startsWith('/') || newsItem.link.includes('/app/');
      let cleanUrl = newsItem.link;
      if (isInternal && newsItem.link.includes('/app/')) {
        cleanUrl = '/app/' + newsItem.link.replace(/^.*\/app\//, '');
      }
      return { url: cleanUrl, isInternal };
    }
    return null;
  }, [relatedApp, newsItem]);

  const handleShare = () => {
    const url = newsItem?.canonical_url || window.location.href;
    const shareTitle = newsItem?.seo_title || newsItem?.title || 'News Article';
    const shareText = newsItem?.seo_description || newsItem?.description || '';
    if (navigator.share) {
      navigator.share({ title: shareTitle, text: shareText, url }).catch(() => {});
    } else {
      navigator.clipboard.writeText(url).then(() => {
        setCopied(true);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
      }).catch(() => {});
    }
  };

  if (!newsItem && (loading || isRefreshing || (cleanSlug && remoteCheckDoneSlug !== cleanSlug))) {
    return (
      <div className="flex flex-col items-center justify-center py-20 min-h-[40vh] text-center px-4 max-w-sm mx-auto">
        <div className="w-8 h-8 border-[3px] border-black/10 dark:border-white/10 border-t-blue-500 rounded-full animate-spin mb-4"></div>
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-2">Loading Article</h3>
        <p className="text-sm text-zinc-500 mt-2 leading-relaxed">
          Loading article content...
        </p>
      </div>
    );
  }

  if (!newsItem) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center px-4 max-w-md mx-auto">
        <Meta 
          title="404 - News Not Found" 
          description="The requested news article could not be located." 
          noindex={true} 
        />
        <div className="w-16 h-16 bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500 rounded-2xl flex items-center justify-center mb-6">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100 mb-2">News Not Found</h1>
        <p className="text-zinc-500 dark:text-zinc-400 text-sm mt-3 leading-relaxed mb-8">
          The requested article "<span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">{slug}</span>" could not be located.
        </p>
        <Link 
          to="/news" 
          className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-[16px] font-semibold text-sm transition-all hover:scale-[1.02] active:scale-[0.98] shadow-md"
        >
          <ArrowLeft className="w-4 h-4" /> Return to News Hub
        </Link>
      </div>
    );
  }

  const rawHeading = newsItem.title || 'News Article';
  const articleTitle = formatPageTitle(newsItem.seo_title || newsItem.meta_title || rawHeading, rawHeading);
  const bodyContent = newsItem.content || newsItem.description_html || newsItem.description || '';
  const plainBody = bodyContent
    .replace(/<(script|style|svg|head|title|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>?/gm, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
  const rawDesc = newsItem.seo_description || newsItem.meta_description || newsItem.description || plainBody.substring(0, 160);
  const articleDesc = String(rawDesc || '')
    .replace(/<[^>]*>?/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  const rawHeroLogo = newsItem.image || newsItem.image_url || newsItem.logo_url || newsItem.og_image_url || '';
  const rawOgImage = newsItem.og_image_url || newsItem.image_url || newsItem.logo_url || newsItem.image || '';
  const optimizedArticleImage = rawOgImage ? (getOptimizedImageUrl(rawOgImage, 1200) || rawOgImage) : '';
  const canonicalUrl = `https://www.rummydex.com/news/${newsItem.slug || newsItem.id}`;
  const rawDatePublished = newsItem.published_at || newsItem.publish_date || newsItem.created_at || newsItem.date || '';
  const datePublished = normalizeIsoDate(rawDatePublished);
  const dateModified = normalizeIsoDate(newsItem.updated_at || rawDatePublished, datePublished);
  const rawAuthorName = (newsItem.author || newsItem.ceo_name || 'Editorial Team').trim();
  const isGenericAuthor = !rawAuthorName || /^(?:team|admin(?:\s+team)?|cto|(?:the\s+)?editorial(?:\s+team)?|rummydex(?:\s+team|\s+editorial(?:\s+team)?)?|content(?:\s+upload|\s+team)?|upload|staff|system|official)$/i.test(rawAuthorName);
  const authorName = isGenericAuthor ? 'RummyDex Editorial Team' : rawAuthorName;
  const authorSchemaEntity = isGenericAuthor
    ? {
        "@type": "Organization",
        "name": "RummyDex Editorial Team",
        "url": "https://www.rummydex.com/about"
      }
    : {
        "@type": "Person",
        "name": authorName
      };
  const articleCategory = newsItem.category || 'General';

  const newsArticleSchema = {
    "@context": "https://schema.org",
    "@type": ["NewsArticle", "Article"],
    "@id": `${canonicalUrl}#article`,
    "mainEntityOfPage": {
      "@type": "WebPage",
      "@id": `${canonicalUrl}#webpage`
    },
    "name": articleTitle,
    "headline": articleTitle,
    "description": articleDesc,
    "articleBody": plainBody || articleDesc,
    "image": optimizedArticleImage ? [optimizedArticleImage] : [],
    "datePublished": datePublished,
    "dateModified": dateModified,
    "articleSection": articleCategory,
    "inLanguage": "en",
    "isAccessibleForFree": true,
    "author": authorSchemaEntity,
    "publisher": {
      "@type": "Organization",
      "name": mockSettings?.site_title || "RummyDex",
      "url": "https://www.rummydex.com",
      "logo": {
        "@type": "ImageObject",
        "url": mockSettings?.logo_url || "https://www.rummydex.com/logo.png"
      }
    }
  };

  const newsWebPageSchema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${canonicalUrl}#webpage`,
    "url": canonicalUrl,
    "name": articleTitle,
    "headline": articleTitle,
    "description": articleDesc,
    "inLanguage": "en",
    "mainEntity": {
      "@id": `${canonicalUrl}#article`
    }
  };

  const newsBreadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      {
        "@type": "ListItem",
        "position": 1,
        "name": "Home",
        "item": "https://www.rummydex.com"
      },
      {
        "@type": "ListItem",
        "position": 2,
        "name": "News",
        "item": "https://www.rummydex.com/news"
      },
      {
        "@type": "ListItem",
        "position": 3,
        "name": newsItem.title,
        "item": canonicalUrl
      }
    ]
  };

  return (
    <article className="max-w-3xl mx-auto px-3 sm:px-0 pb-20 text-left">
      <Meta 
        title={articleTitle}
        description={articleDesc}
        keywords={newsItem.seo_keywords}
        image={rawOgImage}
        type="article"
        publishedTime={datePublished}
        modifiedTime={dateModified}
        author={authorName}
        section={articleCategory}
        tags={Array.isArray(newsItem.tags) ? newsItem.tags : undefined}
        canonical={canonicalUrl}
        schema={[newsArticleSchema, newsWebPageSchema]}
        breadcrumbSchema={newsBreadcrumbSchema}
      />

      <NewsArticleHeader 
        title={newsItem.title || 'News Article'}
        category={articleCategory}
        formattedDate={formatNewsDate(newsItem.date, newsItem.published_at, newsItem.created_at)}
        author={authorName}
        readingTime={newsItem.read_time || calculateReadingTime(bodyContent)}
        logoUrl={rawHeroLogo}
        copied={copied}
        onShare={handleShare}
      />

      {/* App View/Download Action Box (Directly below banner image when related app exists) */}
      <NewsRelatedAppBox 
        downloadTarget={downloadTarget}
        relatedApp={relatedApp}
        newsItem={newsItem}
        className="my-5 sm:my-6"
      />

      {bodyContent ? (
        <div 
          onClick={handleHtmlClick}
          className="rich-html-content prose dark:prose-invert max-w-none text-zinc-800 dark:text-zinc-200 leading-relaxed text-sm sm:text-base space-y-4 font-normal mt-6"
          dangerouslySetInnerHTML={{ __html: safeHtml(bodyContent) }}
        />
      ) : (
        <div className="mt-6 space-y-4 animate-pulse">
          <div className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded w-3/4"></div>
          <div className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded w-full"></div>
          <div className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded w-5/6"></div>
          <div className="h-24 bg-zinc-100 dark:bg-zinc-900 rounded-xl w-full"></div>
        </div>
      )}

      {Array.isArray(newsItem.tags) && newsItem.tags.filter(Boolean).length > 0 && (
        <div className="mt-6 pt-4 border-t border-zinc-200/60 dark:border-zinc-800/60 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mr-1">
            Topics:
          </span>
          {newsItem.tags.filter(Boolean).map((tag: string, idx: number) => {
            const cleanTag = String(tag).trim();
            if (!cleanTag) return null;
            return (
              <Link
                key={`${cleanTag}-${idx}`}
                to={`/news?q=${encodeURIComponent(cleanTag)}`}
                className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 text-xs font-medium transition-colors no-underline"
              >
                #{cleanTag}
              </Link>
            );
          })}
        </div>
      )}

      {/* Latest News & Updates Internal Linking ("Next, Next, Next" Daisy-Chain Engine) */}
      {(() => {
        const recentNews = getNextNewsChain(newsItem, mockNews, 8);
        if (recentNews.length === 0) return null;

        return (
          <section aria-labelledby="recent-news-heading" className="mt-10 pt-6 border-t border-zinc-200/80 dark:border-zinc-800/80 text-left">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 id="recent-news-heading" className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
                Latest News &amp; Updates
              </h2>
              <Link to="/news" className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline no-underline">
                View all news →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {recentNews.map((rn: any) => {
                const rnSlug = String(rn.slug || rn.id || '').trim();
                const rnTitle = rn.title || 'News Article';
                const rnCat = rn.category || 'Update';
                const rnDate = formatNewsDate(rn.date, rn.published_at, rn.created_at);
                return (
                  <Link
                    key={rn.id || rnSlug}
                    to={`/news/${encodeURIComponent(rnSlug)}`}
                    className="p-3.5 rounded-xl border border-zinc-200/70 dark:border-zinc-800/80 bg-zinc-50/50 dark:bg-zinc-900/50 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80 transition-colors flex flex-col justify-between gap-1.5 no-underline"
                  >
                    <h3 className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                      {rnTitle}
                    </h3>
                    <div className="flex items-center gap-2 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                      <span className="text-blue-600 dark:text-blue-400 font-semibold">{rnCat}</span>
                      {rnDate && (
                        <>
                          <span>•</span>
                          <span>{rnDate}</span>
                        </>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
            <nav aria-label="Related Directory Links" className="mt-5 pt-4 border-t border-zinc-200/50 dark:border-zinc-800/50 flex flex-wrap items-center gap-2 text-xs">
              <Link to="/news" className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-zinc-700 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium no-underline transition-colors">
                All News &amp; Updates
              </Link>
              <Link to="/" className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-zinc-700 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium no-underline transition-colors">
                App Store Catalog
              </Link>
              <Link to="/new-apps" className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-zinc-700 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium no-underline transition-colors">
                New Additions
              </Link>
              <Link to="/categories" className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-zinc-700 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium no-underline transition-colors">
                Browse Categories
              </Link>
            </nav>
          </section>
        );
      })()}
    </article>
  );
}
