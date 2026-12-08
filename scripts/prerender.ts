// prerender.ts
process.env.NODE_ENV = 'production';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { injectSeoTags, fetchStoreData, cleanRootContainer } from '../src/seoHelper';
import { generateAllSitemaps, generateRobotsTxt, generateWebManifestJson, extractCanonicalCategories, buildEdgeRouteManifest } from '../src/lib/sitemapGenerator';
import { formatPageTitle } from '../src/lib/seoUtils';
import { compileCanonicalApp, compileCanonicalNews, generateStaticDataFileCode, sanitizePublicSettings } from '../src/lib/canonicalCompiler';
import { optimizeCompiledCss, clearCriticalCssCache, getCriticalCss } from '../src/seo/criticalCss';

function sanitizePublicApp(app: any): any {
  if (!app || typeof app !== 'object') return app;
  return compileCanonicalApp(app, { stripDownloadLinks: true });
}

function sanitizePublicNews(newsItem: any): any {
  if (!newsItem || typeof newsItem !== 'object') return newsItem;
  return compileCanonicalNews(newsItem);
}

async function syncStaticDataAndSitemaps() {
  const host = 'https://www.rummydex.com';
  const publicPath = path.resolve(process.cwd(), 'public');
  const staticJsonPath = path.join(process.cwd(), 'src/lib/staticData.json');
  const staticTsPath = path.join(process.cwd(), 'src/lib/staticData.ts');

  let data = await fetchStoreData() || { apps: [], news: [], blogs: [], videos: [], settings: {} };
  if (!data.apps || data.apps.length === 0) {
    try {
      if (fs.existsSync(staticJsonPath)) {
        const rawStatic = JSON.parse(fs.readFileSync(staticJsonPath, 'utf8'));
        data = {
          apps: rawStatic.apps || rawStatic.mockApps || [],
          news: rawStatic.news || rawStatic.mockNews || [],
          videos: rawStatic.videos || rawStatic.mockVideos || [],
          settings: rawStatic.settings || rawStatic.mockSettings || {}
        };
      }
    } catch (e) {
      console.warn('Fallback staticData load error:', e);
    }
  }

  const publicApps = (data.apps || [])
    .filter((a: any) => a && a.sync_to_public !== false)
    .map((a: any) => sanitizePublicApp(a));
  const publicNews = (data.news || [])
    .filter((n: any) => n && n.sync_to_public !== false)
    .map((n: any) => sanitizePublicNews(n));

  const publicSettings = sanitizePublicSettings(data.settings || {});

  if (publicApps.length > 0) {
    const publicPayload = {
      apps: publicApps,
      settings: publicSettings,
      news: publicNews,
      videos: data.videos || [],
      reviews: data.reviews || []
    };
    try {
      fs.writeFileSync(staticJsonPath, JSON.stringify(publicPayload), 'utf8');
      const staticTsCode = generateStaticDataFileCode(publicApps, publicSettings, publicNews, data.videos || []);
      fs.writeFileSync(staticTsPath, staticTsCode, 'utf8');
      console.log(`Synced live Firestore data into src/lib/staticData.json & staticData.ts (${publicApps.length} apps, ${publicNews.length} news items).`);
    } catch (e) {
      console.warn('Failed writing staticData.json / staticData.ts:', e);
    }
  }

  if (fs.existsSync(publicPath)) {
    const sitemaps = generateAllSitemaps({ ...data, apps: publicApps, news: publicNews }, host);
    for (const [filename, xmlContent] of Object.entries(sitemaps)) {
      const xmlStr = xmlContent as string;
      const gzBuffer = zlib.gzipSync(Buffer.from(xmlStr, 'utf-8'), { level: 9 });
      try {
        fs.writeFileSync(path.join(publicPath, filename), xmlStr, 'utf-8');
        fs.writeFileSync(path.join(publicPath, `${filename}.gz`), gzBuffer);
      } catch (e) {}
    }
    try {
      fs.writeFileSync(path.join(publicPath, 'robots.txt'), generateRobotsTxt(host), 'utf-8');
      fs.writeFileSync(path.join(publicPath, 'site.webmanifest'), generateWebManifestJson(publicSettings, host), 'utf-8');
    } catch (e) {}
  }

  // Generate ultra-lightweight edge route manifest (~8KB) for Cloudflare Pages functions/_middleware.js
  // Enables canonical 301 resolution on 404 misses without bundling the 1.5MB staticData.json into edge middleware
  try {
    const edgeManifest = buildEdgeRouteManifest({
      apps: publicApps,
      news: publicNews,
      videos: data.videos || [],
      settings: publicSettings
    });
    const manifestPath = path.join(process.cwd(), 'src/lib/edgeRouteManifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(edgeManifest), 'utf8');
  } catch (e) {
    console.warn('Failed writing edgeRouteManifest.json:', e);
  }

  return { ...data, apps: publicApps, news: publicNews };
}

async function prerender() {
  if (process.argv.includes('--sync-only')) {
    console.log('Running pre-build Firestore staticData & sitemap sync...');
    await syncStaticDataAndSitemaps();
    return;
  }

  console.log('Static Prerendering started...');
  clearCriticalCssCache();
  const distPath = path.resolve(process.cwd(), 'dist');
  const indexHtmlPath = path.join(distPath, 'index.html');
  
  if (!fs.existsSync(indexHtmlPath)) {
    console.warn('dist/index.html not found, skipping prerender.');
    return;
  }
  
  try {
    const HOST = process.env.PUBLIC_DOMAIN || process.env.VITE_PUBLIC_DOMAIN || 'https://www.rummydex.com';
    const rawBuiltTemplate = cleanRootContainer(fs.readFileSync(indexHtmlPath, 'utf-8'));

    // Helper to move module scripts / modulepreload to the end of <head> so critical CSS & preloads parse first
    const moveModuleTagsToHeadEnd = (html: string): string => {
      const tags: string[] = [];
      const stripped = html.replace(
        /\s*(?:<script\s+type=["']module["'][^>]*src=["']\/?assets\/[^"']+["'][^>]*><\/script>|<link\s+rel=["']modulepreload["'][^>]*href=["']\/?assets\/[^"']+["'][^>]*\/?>)/gi,
        (match) => {
          tags.push(match.trim());
          return '';
        }
      );
      if (tags.length > 0 && stripped.includes('</head>')) {
        return stripped.replace('</head>', () => `    ${tags.join('\n    ')}\n  </head>`);
      }
      return stripped;
    };

    // Build ultra-lean ~4 KB SPA shell (dist/index.spa.html) for dynamic no-store routes (/moreinfo/*, /safety*)
    // Preserves Vite's browser-cached immutable <link rel="stylesheet" href="/assets/index-*.css"> + 1.2 KB critical shell CSS
    // instead of re-sending ~220 KB of uncacheable inline CSS on every /moreinfo load/reload over slow mobile networks.
    // Injects Turnstile preconnect/dns-prefetch and GatewayPage chunk modulepreload EXCLUSIVELY into index.spa.html
    // (NEVER into index.html, template.html, or any indexable SEO page) to collapse cold-load waterfalls on /moreinfo/*.
    let gatewayPreloadHint = '';
    try {
      const assetsDir = path.join(distPath, 'assets');
      if (fs.existsSync(assetsDir)) {
        const gatewayChunk = fs
          .readdirSync(assetsDir)
          .find((file) => /^GatewayPage-[^.]+\.js$/i.test(file));
        if (gatewayChunk) {
          gatewayPreloadHint = `\n    <link rel="modulepreload" crossorigin href="/assets/${gatewayChunk}" />`;
        }
      }
    } catch (_) {}

    const gatewayEarlyHints = [
      '<link id="cf-turnstile-preconnect" rel="preconnect" href="https://challenges.cloudflare.com" crossorigin />',
      '<link id="cf-turnstile-dns-prefetch" rel="dns-prefetch" href="https://challenges.cloudflare.com" />',
      getCriticalCss(),
    ].join('\n    ') + gatewayPreloadHint;

    let leanSpaTemplate = moveModuleTagsToHeadEnd(rawBuiltTemplate)
      .replace('<!--__SEO_HEAD__-->', gatewayEarlyHints)
      .replace(/<title[\s\S]*?<\/title>/gi, '<title></title>')
      .replace(/<meta\s+[^>]*property=["']og:title["'][^>]*\/?>/gi, '');

    // Inline optimized compiled Vite CSS directly into <head> for prerendered SEO routes & SSR template.html (A1, A2, A10)
    let originalTemplate = rawBuiltTemplate.replace(
      /<link\s+rel=["']stylesheet["'][^>]*href=["']\/?assets\/([^"']+\.css)["'][^>]*\/?>/gi,
      (fullMatch, cssFileName) => {
        try {
          const cssFilePath = path.join(distPath, 'assets', cssFileName);
          if (fs.existsSync(cssFilePath)) {
            const cssContent = optimizeCompiledCss(fs.readFileSync(cssFilePath, 'utf-8'));
            fs.writeFileSync(cssFilePath, cssContent, 'utf-8');
            return `<style id="vite-inline-css">${cssContent}</style>`;
          }
        } catch (_) {}
        return fullMatch;
      }
    );

    originalTemplate = moveModuleTagsToHeadEnd(originalTemplate);

    // Persist pristine SSR template (with inline CSS for Express dynamic SSR) and ultra-lean SPA shell (for Cloudflare /moreinfo/*)
    const neutralSpaTemplate = originalTemplate
      .replace('<!--__SEO_HEAD__-->', '')
      .replace(/<title[\s\S]*?<\/title>/gi, '<title></title>')
      .replace(/<meta\s+[^>]*property=["']og:title["'][^>]*\/?>/gi, '');
    fs.writeFileSync(path.join(distPath, 'template.html'), neutralSpaTemplate, 'utf-8');
    fs.writeFileSync(path.join(distPath, 'index.spa.html'), leanSpaTemplate, 'utf-8');

    const data = await syncStaticDataAndSitemaps();
    
    // Helper to generate both directory index.html and direct .html file for any route
    const generateRoute = async (routePath: string) => {
      console.log(`Prerendering route: ${routePath}`);
      // Prerender static HTML with clean #root for instantaneous React mount and rich noscript semantic crawler fallback
      const seoRes = await injectSeoTags(originalTemplate, routePath, HOST, '');
      const template = typeof seoRes === 'string' ? seoRes : seoRes.html;
      
      const cleanRoute = (routePath.startsWith('/') ? routePath.substring(1) : routePath).trim().replace(/\/+$/, '');
      const targetDir = path.join(distPath, cleanRoute);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      // 1. Directory index.html (for directory URLs & trailing slashes: /app/example/index.html)
      fs.writeFileSync(path.join(targetDir, 'index.html'), template, 'utf-8');

      // 2. Direct clean .html file (for clean URLs on Vercel Edge CDN: /app/example.html)
      const directHtmlPath = path.join(distPath, `${cleanRoute}.html`);
      const directHtmlDir = path.dirname(directHtmlPath);
      if (!fs.existsSync(directHtmlDir)) {
        fs.mkdirSync(directHtmlDir, { recursive: true });
      }
      fs.writeFileSync(directHtmlPath, template, 'utf-8');
    };

    // 1. Generate Home Route
    const homeRes = await injectSeoTags(originalTemplate, '/', HOST, '');
    let homeTemplate = typeof homeRes === 'string' ? homeRes : homeRes.html;
    fs.writeFileSync(indexHtmlPath, homeTemplate, 'utf-8');

    // 2. Generate Application Routes & Per-App Review Slices (Only for public synced apps; /moreinfo gateway routes are excluded from static pre-rendering)
    const appsToPrerender = (data.apps || []).filter((a: any) => a && a.slug && a.sync_to_public !== false);
    
    // Generate per-app static review JSON slices
    let staticReviewsMap: Record<string, any> = {};
    const staticRevsPath = path.join(process.cwd(), 'src/lib/communityStaticReviews.json');
    if (fs.existsSync(staticRevsPath)) {
      try {
        staticReviewsMap = JSON.parse(fs.readFileSync(staticRevsPath, 'utf8'));
      } catch (_) {}
    }

    const publicDataReviewsDir = path.join(process.cwd(), 'public/data/reviews');
    const distDataReviewsDir = path.join(distPath, 'data/reviews');
    if (!fs.existsSync(publicDataReviewsDir)) fs.mkdirSync(publicDataReviewsDir, { recursive: true });
    if (!fs.existsSync(distDataReviewsDir)) fs.mkdirSync(distDataReviewsDir, { recursive: true });

    appsToPrerender.forEach((app: any) => {
      const cleanSlug = String(app.slug).trim().toLowerCase();
      const cleanId = String(app.id || '').trim().toLowerCase();
      const appRevs = staticReviewsMap[cleanSlug] || staticReviewsMap[cleanId] || [];
      const jsonContent = JSON.stringify(appRevs);
      try {
        fs.writeFileSync(path.join(publicDataReviewsDir, `${cleanSlug}.json`), jsonContent, 'utf8');
        fs.writeFileSync(path.join(distDataReviewsDir, `${cleanSlug}.json`), jsonContent, 'utf8');
      } catch (_) {}
    });

    const BATCH_SIZE = 25;
    for (let i = 0; i < appsToPrerender.length; i += BATCH_SIZE) {
      const batch = appsToPrerender.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map((app: any) => {
          const cleanSlug = String(app.slug).trim();
          return generateRoute(`/app/${cleanSlug}`);
        })
      );
    }

    // 3. Generate Category Routes & Catalogs
    await generateRoute('/categories');
    await generateRoute('/new-apps');

    const canonicalCategories = extractCanonicalCategories(data.apps || [], data.settings?.categories);
    for (const cat of canonicalCategories) {
      await generateRoute(`/category/${cat.slug}`);
    }

    // 4. Generate News Routes (Only for public synced news)
    for (const newsItem of data.news || []) {
      const cleanNewsSlug = String(newsItem.slug || newsItem.id || '').trim();
      if (cleanNewsSlug && newsItem.sync_to_public !== false) {
        await generateRoute(`/news/${cleanNewsSlug}`);
      }
    }

    // 5. Generate Video Routes
    for (const videoItem of data.videos || []) {
      const cleanVideoSlug = String(videoItem.slug || '').trim();
      if (cleanVideoSlug) {
        await generateRoute(`/videos/${cleanVideoSlug}`);
      }
    }

    // 6. Generate Core Static Pages (Exclude 301 redirect aliases /developer & /faqs and noindex routes /safety & /safety-status so Cloudflare Pages _redirects & _headers work cleanly)
    await generateRoute('/news');
    await generateRoute('/videos');
    await generateRoute('/about');
    await generateRoute('/developers');
    await generateRoute('/contact');
    await generateRoute('/privacy');
    await generateRoute('/report-removal');
    await generateRoute('/terms');
    await generateRoute('/responsibility');
    await generateRoute('/notice');
    await generateRoute('/ethics');
    await generateRoute('/disclaimer');
    await generateRoute('/faq');

    // 6. Generate Master Sitemap Index (sitemap.xml), Sub-Sitemaps, and GZip (.xml.gz) companions
    const host = 'https://www.rummydex.com';

    // Remove unwanted duplicate/legacy sitemap files if present in dist
    const unwantedFiles = [
      'sitemap_index.xml', 'sitemap-index.xml', 'sitemapindex.xml',
      'sitemap_apps.xml', 'sitemap-app.xml', 'sitemap_app.xml',
      'sitemap-categories.xml', 'sitemap_categories.xml', 'sitemap-category.xml', 'sitemap_category.xml',
      'sitemap_static.xml', 'sitemap-pages.xml', 'sitemap_pages.xml',
      'sitemap_news.xml', 'sitemap-posts.xml', 'sitemap_posts.xml',
      'sitemap_videos.xml', 'sitemap-video.xml', 'sitemap_video.xml',
      'sitemap_developers.xml', 'sitemap-blogs.xml', 'sitemap_blogs.xml'
    ];
    for (const u of unwantedFiles) {
      const uPath = path.join(distPath, u);
      if (fs.existsSync(uPath)) {
        try { fs.unlinkSync(uPath); } catch (e) {}
      }
      const gzPath = path.join(distPath, `${u}.gz`);
      if (fs.existsSync(gzPath)) {
        try { fs.unlinkSync(gzPath); } catch (e) {}
      }
      const brPath = path.join(distPath, `${u}.br`);
      if (fs.existsSync(brPath)) {
        try { fs.unlinkSync(brPath); } catch (e) {}
      }
    }

    const publicPath = path.resolve(process.cwd(), 'public');
    const sitemaps = generateAllSitemaps(data, host);

    for (const [filename, xmlContent] of Object.entries(sitemaps)) {
      const xmlStr = xmlContent as string;
      const gzBuffer = zlib.gzipSync(Buffer.from(xmlStr, 'utf-8'), { level: 9 });

      fs.writeFileSync(path.join(distPath, filename), xmlStr, 'utf-8');
      fs.writeFileSync(path.join(distPath, `${filename}.gz`), gzBuffer);

      if (fs.existsSync(publicPath)) {
        try {
          fs.writeFileSync(path.join(publicPath, filename), xmlStr, 'utf-8');
          fs.writeFileSync(path.join(publicPath, `${filename}.gz`), gzBuffer);
        } catch (e) {}
      }
    }

    // 3. Write authoritative RFC 9309 robots.txt and logo-synced site.webmanifest to public and dist
    const robotsTxt = generateRobotsTxt(host);
    const webManifestJson = generateWebManifestJson(data.settings, host);
    fs.writeFileSync(path.join(distPath, 'robots.txt'), robotsTxt, 'utf-8');
    fs.writeFileSync(path.join(distPath, 'site.webmanifest'), webManifestJson, 'utf-8');
    if (fs.existsSync(publicPath)) {
      try {
        fs.writeFileSync(path.join(publicPath, 'robots.txt'), robotsTxt, 'utf-8');
        fs.writeFileSync(path.join(publicPath, 'site.webmanifest'), webManifestJson, 'utf-8');
      } catch (e) {}
    }
    console.log('Generated sitemaps and synced authoritative robots.txt & site.webmanifest to public and dist');

    // 4. Ensure Cloudflare Pages SPA redirects and headers exist in dist
    const redirectsSrc = path.join(publicPath, '_redirects');
    const headersSrc = path.join(publicPath, '_headers');
    if (fs.existsSync(redirectsSrc)) {
      fs.copyFileSync(redirectsSrc, path.join(distPath, '_redirects'));
    } else {
      fs.writeFileSync(path.join(distPath, '_redirects'), '/developer /developers 301\n/developer/* /developers/:splat 301\n/faqs /faq 301\n/apps/* /app/:splat 301\n/game/* /app/:splat 301\n/apk/* /app/:splat 301\n/blogs/* / 301\n/blog/* / 301\n/blogs / 301\n/blog / 301\n', 'utf-8');
    }
    if (fs.existsSync(headersSrc)) {
      fs.copyFileSync(headersSrc, path.join(distPath, '_headers'));
    }

    // 5. Generate static dist/404.html for Cloudflare Pages (eliminates Soft-404 HTTP 200 homepage fallbacks on unknown URLs;
    //    /moreinfo/* and /safety* are explicitly served via functions/_middleware.js using /index.spa.html; Masterworld Admin skips prerender.ts)
    const static404Html = `<!doctype html>
<html lang="en-IN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>404 - Page Not Found</title>
    <meta name="robots" content="noindex, nofollow, noarchive, nosnippet" />
    <meta name="description" content="The requested page could not be found." />
    <style>
      body{margin:0;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#090d16;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;box-sizing:border-box}
      .card{max-width:480px;width:100%;text-align:center;padding:40px 24px;border-radius:24px;background:#111726;border:1px solid rgba(255,255,255,0.08);box-shadow:0 20px 40px rgba(0,0,0,0.4)}
      h1{margin:0 0 12px;font-size:3.5rem;font-weight:900;background:linear-gradient(135deg,#38bdf8,#818cf8);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
      p{margin:0 0 24px;color:#94a3b8;font-size:1rem;line-height:1.6}
      a{display:inline-block;padding:12px 24px;background:#2563eb;color:#fff;border-radius:12px;text-decoration:none;font-weight:700;font-size:0.95rem;transition:background 0.2s}
      a:hover{background:#1d4ed8}
    </style>
  </head>
  <body>
    <div class="card">
      <h1>404</h1>
      <p>The application or article you requested does not exist or may have been moved.</p>
      <a href="/">Return to Home</a>
    </div>
  </body>
</html>`;
    fs.writeFileSync(path.join(distPath, '404.html'), static404Html, 'utf-8');

    // 6. Never ship internal AI Studio workspace attachment artifacts inside production dist/
    const leakedWorkspaceAssets = path.join(distPath, 'assets', 'aistudio');
    if (fs.existsSync(leakedWorkspaceAssets)) {
      try {
        fs.rmSync(leakedWorkspaceAssets, { recursive: true, force: true });
      } catch (_) {}
    }

    console.log('Successfully injected static HTML, 404.html, metadata, and Cloudflare routing into dist.');
  } catch (err) {
    console.error('Error during prerender:', err);
  }
}

prerender().then(() => {
  process.exit(0);
}).catch((err) => {
  console.error('Prerender error:', err);
  process.exit(0);
});
