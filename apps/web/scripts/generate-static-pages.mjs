import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');
const siteUrl = (process.env.SITE_URL || 'http://localhost:8443').replace(/\/$/, '');

// Import SEO constants
import { ROUTE_SEO, NOT_FOUND_META } from '../src/constants/seo.ts';
import {
  PUBLIC_STATIC_ROUTES,
  PUBLIC_ROUTE_ALIASES,
  NOINDEX_ROUTES,
} from '../src/constants/seoRoutes.ts';
import {
  getOrganizationSchema,
  getWebSiteSchema,
  getSoftwareApplicationSchema,
  getFAQPageSchema,
  getBreadcrumbSchema,
  getBlogPostingSchema,
} from '../src/constants/structuredData.ts';

if (!fs.existsSync(distDir)) {
  console.error('dist directory does not exist! Please run vite build first.');
  process.exit(1);
}

const templatePath = path.join(distDir, 'index.html');
const templateHtml = fs.readFileSync(templatePath, 'utf8');

function escapeAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Replace or inject meta tags and structured data into HTML <head>
 */
function buildHtmlForRoute(route, meta, schemas = []) {
  let html = templateHtml;
  const canonicalUrl = `${siteUrl}${route === '/' ? '/' : route}`;
  const absoluteOgImage = meta.ogImage.startsWith('http')
    ? meta.ogImage
    : `${siteUrl}${meta.ogImage}`;

  // 1. Title
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(meta.title)}</title>`);

  // 2. Head tag payload
  const headTags = [
    `<meta name="description" content="${escapeAttr(meta.description)}" />`,
    `<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`,
    `<meta name="robots" content="${meta.noindex ? 'noindex, nofollow' : 'index, follow'}" />`,
    `<meta name="theme-color" content="#F3F3F0" />`,
    // Open Graph
    `<meta property="og:type" content="${escapeAttr(meta.ogType)}" />`,
    `<meta property="og:site_name" content="LeakLens" />`,
    `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeAttr(meta.title)}" />`,
    `<meta property="og:description" content="${escapeAttr(meta.description)}" />`,
    `<meta property="og:image" content="${escapeAttr(absoluteOgImage)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeAttr(meta.ogImageAlt)}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:locale" content="en_US" />`,
    // Twitter Card
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeAttr(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeAttr(absoluteOgImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeAttr(meta.ogImageAlt)}" />`,
  ];

  // Remove old meta tags that might conflict
  html = html.replace(/<meta\s+name="description"[\s\S]*?>/gi, '');
  html = html.replace(/<link\s+rel="canonical"[\s\S]*?>/gi, '');
  html = html.replace(/<meta\s+name="robots"[\s\S]*?>/gi, '');
  html = html.replace(/<meta\s+property="og:[\s\S]*?>/gi, '');
  html = html.replace(/<meta\s+name="twitter:[\s\S]*?>/gi, '');
  html = html.replace(/<script\s+type="application\/ld\+json"[\s\S]*?<\/script>/gi, '');

  // Add JSON-LD schemas
  const schemaTags = schemas.map(
    (schema) => `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n</script>`
  );

  const injectedPayload = `\n    ${headTags.join('\n    ')}\n    ${schemaTags.join('\n    ')}\n  `;
  html = html.replace('</head>', `${injectedPayload}</head>`);

  return html;
}

console.log(`Pre-rendering static pages using SITE_URL: ${siteUrl}`);

// 1. Generate Static Public Routes
for (const route of PUBLIC_STATIC_ROUTES) {
  const meta = ROUTE_SEO[route];
  if (!meta) continue;

  const schemas = [];
  if (route === '/') {
    schemas.push(
      getOrganizationSchema(siteUrl),
      getWebSiteSchema(siteUrl),
      getSoftwareApplicationSchema(siteUrl),
      getFAQPageSchema()
    );
  } else if (route === '/coverage') {
    schemas.push(
      getSoftwareApplicationSchema(siteUrl),
      getBreadcrumbSchema(
        [
          { name: 'Home', path: '/' },
          { name: 'Coverage', path: '/coverage' },
        ],
        siteUrl
      )
    );
  } else if (route === '/blog') {
    schemas.push(
      getBreadcrumbSchema(
        [
          { name: 'Home', path: '/' },
          { name: 'Blog', path: '/blog' },
        ],
        siteUrl
      )
    );
  }

  const pageHtml = buildHtmlForRoute(route, meta, schemas);
  if (route === '/') {
    fs.writeFileSync(path.join(distDir, 'index.html'), pageHtml);
    console.log(`Generated dist/index.html (/)`);
  } else {
    const routeDir = path.join(distDir, route.replace(/^\//, ''));
    if (!fs.existsSync(routeDir)) {
      fs.mkdirSync(routeDir, { recursive: true });
    }
    fs.writeFileSync(path.join(routeDir, 'index.html'), pageHtml);
    console.log(`Generated dist/${route.replace(/^\//, '')}/index.html`);
  }
}

// 2. Generate Route Aliases
for (const [alias, targetRoute] of Object.entries(PUBLIC_ROUTE_ALIASES)) {
  const meta = ROUTE_SEO[targetRoute];
  if (meta) {
    const aliasDir = path.join(distDir, alias.replace(/^\//, ''));
    if (!fs.existsSync(aliasDir)) {
      fs.mkdirSync(aliasDir, { recursive: true });
    }
    const aliasHtml = buildHtmlForRoute(alias, meta);
    fs.writeFileSync(path.join(aliasDir, 'index.html'), aliasHtml);
    console.log(`Generated alias dist/${alias.replace(/^\//, '')}/index.html -> ${targetRoute}`);
  }
}

// 3. Generate 404 Page (real 404 status with noindex)
const notFoundHtml = buildHtmlForRoute('/404', NOT_FOUND_META);
fs.writeFileSync(path.join(distDir, '404.html'), notFoundHtml);
console.log('Generated dist/404.html with noindex');

// 4. Try fetching published blog posts from API (skip gracefully on error per condition 5a)
const blogPostsForSitemap = [];
try {
  const apiUrl = process.env.VITE_API_URL || 'http://localhost:3001';
  console.log(`Attempting to fetch published blog posts from API (${apiUrl})...`);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2000);

  const res = await fetch(`${apiUrl}/api/blog/posts`, { signal: controller.signal }).catch(() => null);
  clearTimeout(timeoutId);

  if (res && res.ok) {
    const posts = await res.json();
    if (Array.isArray(posts)) {
      for (const post of posts) {
        if (!post.slug) continue;
        blogPostsForSitemap.push({
          slug: post.slug,
          lastmod: post.updatedAt || post.publishedAt || new Date().toISOString(),
        });
        const postMeta = {
          title: `${post.title.slice(0, 50)} — LeakLens`,
          description: post.summary || post.excerpt || 'Security advisory summary and vulnerability breakdown.',
          ogType: 'article',
          ogImage: '/og/blog.png',
          ogImageAlt: post.title,
        };
        const postSchemas = [
          getBlogPostingSchema(
            {
              headline: post.title,
              slug: post.slug,
              datePublished: post.publishedAt || new Date().toISOString(),
              dateModified: post.updatedAt,
              description: postMeta.description,
              sourceName: post.source?.name || 'Verified Advisory',
              sourceUrl: post.canonicalUrl || post.sourceUrl || siteUrl,
            },
            siteUrl
          ),
          getBreadcrumbSchema(
            [
              { name: 'Home', path: '/' },
              { name: 'Blog', path: '/blog' },
              { name: post.title, path: `/blog/${post.slug}` },
            ],
            siteUrl
          ),
        ];

        const postHtml = buildHtmlForRoute(`/blog/${post.slug}`, postMeta, postSchemas);
        const postDir = path.join(distDir, 'blog', post.slug);
        if (!fs.existsSync(postDir)) {
          fs.mkdirSync(postDir, { recursive: true });
        }
        fs.writeFileSync(path.join(postDir, 'index.html'), postHtml);
        console.log(`Pre-rendered blog post: dist/blog/${post.slug}/index.html`);
      }
    }
  } else {
    console.log('API unreachable or no published posts found during build; skipping per condition 5a.');
  }
} catch (err) {
  console.log(`Skipping blog pre-render (API unavailable during build): ${err.message}`);
}

// 5. Generate sitemap.xml
console.log('Generating sitemap.xml...');
const now = new Date().toISOString().split('T')[0];
const sitemapUrls = [
  ...PUBLIC_STATIC_ROUTES.map((route) => ({
    loc: `${siteUrl}${route === '/' ? '/' : route}`,
    lastmod: now,
    changefreq: route === '/' || route === '/blog' ? 'daily' : 'weekly',
    priority: route === '/' ? '1.0' : route === '/coverage' ? '0.9' : '0.8',
  })),
  ...blogPostsForSitemap.map((post) => ({
    loc: `${siteUrl}/blog/${post.slug}`,
    lastmod: post.lastmod.split('T')[0],
    changefreq: 'monthly',
    priority: '0.7',
  })),
];

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml);
fs.writeFileSync(path.resolve(__dirname, '../public/sitemap.xml'), sitemapXml);
console.log(`Generated sitemap.xml with ${sitemapUrls.length} public indexed URLs`);

// 6. Generate robots.txt
console.log('Generating robots.txt...');
const robotsTxt = `# LeakLens robots.txt
# Strict index rules: public marketing and security disclosure indexed.
# Private user apps, scan dashboards, and raw verification endpoints excluded.

User-agent: *
Allow: /
Allow: /coverage
Allow: /blog
Allow: /about-scanner
Allow: /terms
Allow: /privacy
Allow: /security
Allow: /terms/badge
Disallow: /dashboard
Disallow: /scans
Disallow: /scans/
Disallow: /apps
Disallow: /apps/
Disallow: /settings
Disallow: /auth
Disallow: /auth/
Disallow: /verify
Disallow: /verify/

# Search and Social Media Crawlers explicitly permitted on public pages
User-agent: Googlebot
Allow: /

User-agent: bingbot
Allow: /

User-agent: facebookexternalhit
Allow: /

User-agent: Twitterbot
Allow: /

User-agent: LinkedInBot
Allow: /

User-agent: WhatsApp
Allow: /

User-agent: Slackbot
Allow: /

User-agent: Discordbot
Allow: /

Sitemap: ${siteUrl}/sitemap.xml
`;
fs.writeFileSync(path.join(distDir, 'robots.txt'), robotsTxt);
fs.writeFileSync(path.resolve(__dirname, '../public/robots.txt'), robotsTxt);
console.log('Generated robots.txt with allowed crawlers and sitemap reference');


// 7. Generate static RSS feed at dist/blog/rss.xml and public/blog/rss.xml
const blogDistDir = path.join(distDir, 'blog');
if (!fs.existsSync(blogDistDir)) fs.mkdirSync(blogDistDir, { recursive: true });
const publicBlogDir = path.resolve(__dirname, '../public/blog');
if (!fs.existsSync(publicBlogDir)) fs.mkdirSync(publicBlogDir, { recursive: true });

const staticRssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>LeakLens Weekly Security Blog</title>
    <link>${siteUrl}/blog</link>
    <description>Weekly verified security research and advisories on AI-assisted and vibe-coded applications.</description>
    <language>en-us</language>
    <atom:link href="${siteUrl}/blog/rss.xml" rel="self" type="application/rss+xml" />
${blogPostsForSitemap
  .map(
    (p) => `    <item>
      <title>${escapeAttr(p.title)}</title>
      <link>${siteUrl}/blog/${p.slug}</link>
      <guid isPermaLink="true">${siteUrl}/blog/${p.slug}</guid>
      <pubDate>${new Date(p.lastmod).toUTCString()}</pubDate>
      <description><![CDATA[${p.description || ''}]]></description>
    </item>`
  )
  .join('\n')}
  </channel>
</rss>`;

fs.writeFileSync(path.join(blogDistDir, 'rss.xml'), staticRssXml);
fs.writeFileSync(path.join(publicBlogDir, 'rss.xml'), staticRssXml);
console.log('Generated static RSS 2.0 feed at /blog/rss.xml');
