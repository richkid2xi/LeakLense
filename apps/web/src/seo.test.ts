import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROUTE_SEO, NOT_FOUND_META, getPageHeadTags } from './constants/seo';
import {
  SITE_URL,
  PUBLIC_STATIC_ROUTES,
  CLIENT_APP_ROUTES,
} from './constants/seoRoutes';
import {
  getOrganizationSchema,
  getWebSiteSchema,
  getSoftwareApplicationSchema,
  getFAQPageSchema,
  getBreadcrumbSchema,
  getBlogPostingSchema,
} from './constants/structuredData';
import { faqs } from './constants/faqs';

const FORBIDDEN_WORDS = [
  'guarantee',
  'guaranteed',
  'bulletproof',
  '100%',
  'unhackable',
  'fully secure',
  'completely safe',
  'invulnerable',
  'certified safe',
];

function readPngDimensions(buffer: Buffer): { width: number; height: number } {
  // PNG signature: 8 bytes, followed by IHDR chunk: 4 bytes length, 4 bytes 'IHDR', 4 bytes width, 4 bytes height
  if (buffer.length < 24 || buffer.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('Invalid PNG buffer');
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  return { width, height };
}

describe('SEO & Meta Rules Verification', () => {
  it('enforces unique titles of 60 characters or fewer for all public routes', () => {
    const titles = new Set<string>();

    for (const route of PUBLIC_STATIC_ROUTES) {
      const meta = ROUTE_SEO[route];
      expect(meta, `Missing SEO config for route ${route}`).toBeDefined();
      expect(meta.title.length, `Title too long for ${route} (${meta.title})`).toBeLessThanOrEqual(60);
      expect(titles.has(meta.title), `Duplicate title found: ${meta.title}`).toBe(false);
      titles.add(meta.title);
    }
  });

  it('enforces unique descriptions between 140 and 160 characters for all public routes', () => {
    const descriptions = new Set<string>();

    for (const route of PUBLIC_STATIC_ROUTES) {
      const meta = ROUTE_SEO[route];
      expect(meta, `Missing SEO config for route ${route}`).toBeDefined();
      expect(
        meta.description.length,
        `Description out of range for ${route}: ${meta.description.length} chars (must be 140-160)\n"${meta.description}"`
      ).toBeGreaterThanOrEqual(140);
      expect(
        meta.description.length,
        `Description too long for ${route}: ${meta.description.length} chars\n"${meta.description}"`
      ).toBeLessThanOrEqual(160);
      expect(descriptions.has(meta.description), `Duplicate description found: ${meta.description}`).toBe(false);
      descriptions.add(meta.description);
    }
  });

  it('prohibits hype and certainty words across all titles and descriptions', () => {
    for (const route of PUBLIC_STATIC_ROUTES) {
      const meta = ROUTE_SEO[route];
      const combined = `${meta.title} ${meta.description}`.toLowerCase();

      for (const word of FORBIDDEN_WORDS) {
        expect(
          combined.includes(word.toLowerCase()),
          `Route ${route} contains forbidden certainty/hype word: "${word}"`
        ).toBe(false);
      }
    }
  });

  it('resolves canonical URLs and OG images as absolute URLs from SITE_URL', () => {
    const base = SITE_URL.replace(/\/$/, '');

    for (const route of PUBLIC_STATIC_ROUTES) {
      const tags = getPageHeadTags(route, SITE_URL);
      expect(tags.canonicalUrl.startsWith(base), `Canonical not absolute for ${route}`).toBe(true);
      expect(tags.og.image.startsWith('http'), `OG Image not absolute for ${route}`).toBe(true);
      expect(tags.twitter.image.startsWith('http'), `Twitter image not absolute for ${route}`).toBe(true);
      expect(tags.og.imageWidth).toBe(1200);
      expect(tags.og.imageHeight).toBe(630);
      expect(tags.og.imageType).toBe('image/png');
      expect(tags.og.siteName).toBe('LeakLens');
      expect(tags.og.locale).toBe('en_US');
      expect(tags.twitter.card).toBe('summary_large_image');
    }
  });
});

describe('Static OG Images & Favicons Integrity', () => {
  const publicDir = path.resolve(__dirname, '../public');
  const ogDir = path.join(publicDir, 'og');

  it('verifies all 4 static OG PNG images exist, have dimensions 1200x630, and are under 300 KB', () => {
    const images = ['landing.png', 'coverage.png', 'blog.png', 'default.png'];

    for (const imgName of images) {
      const imgPath = path.join(ogDir, imgName);
      expect(fs.existsSync(imgPath), `OG Image missing: ${imgPath}`).toBe(true);

      const buffer = fs.readFileSync(imgPath);
      const sizeKb = buffer.length / 1024;
      expect(sizeKb, `OG Image ${imgName} exceeded 300 KB (${sizeKb.toFixed(1)} KB)`).toBeLessThan(300);

      const { width, height } = readPngDimensions(buffer);
      expect(width, `OG Image ${imgName} width must be 1200`).toBe(1200);
      expect(height, `OG Image ${imgName} height must be 630`).toBe(630);
    }
  });

  it('verifies favicon, apple-touch-icon, and webmanifest icons exist with correct sizes', () => {
    const icons = [
      { file: 'favicon.svg', type: 'svg' },
      { file: 'favicon-32x32.png', width: 32, height: 32 },
      { file: 'apple-touch-icon.png', width: 180, height: 180 },
      { file: 'icon-192.png', width: 192, height: 192 },
      { file: 'icon-512.png', width: 512, height: 512 },
    ];

    for (const icon of icons) {
      const iconPath = path.join(publicDir, icon.file);
      expect(fs.existsSync(iconPath), `Icon missing: ${icon.file}`).toBe(true);

      if (icon.width && icon.height) {
        const buf = fs.readFileSync(iconPath);
        const { width, height } = readPngDimensions(buf);
        expect(width).toBe(icon.width);
        expect(height).toBe(icon.height);
      }
    }

    const manifestPath = path.join(publicDir, 'site.webmanifest');
    expect(fs.existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest.name).toBe('LeakLens');
    expect(manifest.short_name).toBe('LeakLens');
    expect(manifest.background_color).toBe('#F3F3F0');
    expect(manifest.theme_color).toBe('#F3F3F0');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(4);
  });
});

describe('Sitemap & Robots.txt Verification', () => {
  const publicDir = path.resolve(__dirname, '../public');

  it('verifies sitemap.xml includes all public static routes and excludes noindex routes', () => {
    const sitemapPath = path.join(publicDir, 'sitemap.xml');
    expect(fs.existsSync(sitemapPath)).toBe(true);
    const content = fs.readFileSync(sitemapPath, 'utf8');

    for (const route of PUBLIC_STATIC_ROUTES) {
      const expectedUrl = `${SITE_URL.replace(/\/$/, '')}${route === '/' ? '/' : route}`;
      expect(content, `Sitemap missing public route: ${expectedUrl}`).toContain(`<loc>${expectedUrl}</loc>`);
    }

    // Exclude noindex routes
    expect(content).not.toContain('/dashboard');
    expect(content).not.toContain('/scans');
    expect(content).not.toContain('/apps');
    expect(content).not.toContain('/settings');
    expect(content).not.toContain('/auth');
    expect(content).not.toContain('/verify');
  });

  it('verifies robots.txt disallows private app routes, allows search/social crawlers, and links sitemap', () => {
    const robotsPath = path.join(publicDir, 'robots.txt');
    expect(fs.existsSync(robotsPath)).toBe(true);
    const content = fs.readFileSync(robotsPath, 'utf8');

    expect(content).toContain('Disallow: /dashboard');
    expect(content).toContain('Disallow: /scans');
    expect(content).toContain('Disallow: /verify');
    expect(content).toContain(`Sitemap: ${SITE_URL.replace(/\/$/, '')}/sitemap.xml`);

    // Verify allowed bots
    const allowedBots = [
      'Googlebot',
      'bingbot',
      'facebookexternalhit',
      'Twitterbot',
      'LinkedInBot',
      'WhatsApp',
      'Slackbot',
      'Discordbot',
    ];

    for (const bot of allowedBots) {
      expect(content).toContain(`User-agent: ${bot}`);
    }
  });
});

describe('JSON-LD Structured Data Schemas', () => {
  it('validates Organization and WebSite schema structure', () => {
    const org = getOrganizationSchema(SITE_URL);
    expect(org['@type']).toBe('Organization');
    expect(org.name).toBe('LeakLens');
    expect(org.url).toBe(SITE_URL.replace(/\/$/, ''));

    const website = getWebSiteSchema(SITE_URL);
    expect(website['@type']).toBe('WebSite');
    expect(website.name).toBe('LeakLens');
  });

  it('validates SoftwareApplication schema has required fields, free offer, and NO ratings', () => {
    const app = getSoftwareApplicationSchema(SITE_URL);
    expect(app['@type']).toBe('SoftwareApplication');
    expect(app.applicationCategory).toBe('SecurityApplication');
    expect(app.operatingSystem).toBe('Web');
    expect(app.offers.price).toBe('0');
    // Enforce NO ratings or reviews per prompt rules
    expect((app as any).aggregateRating).toBeUndefined();
    expect((app as any).review).toBeUndefined();
  });

  it('validates FAQPage schema matches visible FAQs exactly', () => {
    const faqSchema = getFAQPageSchema();
    expect(faqSchema['@type']).toBe('FAQPage');
    expect(faqSchema.mainEntity.length).toBe(faqs.length);

    faqs.forEach(([q, a], idx) => {
      expect(faqSchema.mainEntity[idx]!.name).toBe(q);
      expect(faqSchema.mainEntity[idx]!.acceptedAnswer.text).toBe(a);
    });
  });

  it('validates BreadcrumbList and BlogPosting schema', () => {
    const breadcrumb = getBreadcrumbSchema(
      [
        { name: 'Home', path: '/' },
        { name: 'Coverage', path: '/coverage' },
      ],
      SITE_URL
    );
    expect(breadcrumb['@type']).toBe('BreadcrumbList');
    expect(breadcrumb.itemListElement.length).toBe(2);
    expect(breadcrumb.itemListElement[0]!.position).toBe(1);
    expect(breadcrumb.itemListElement[1]!.item).toBe(`${SITE_URL.replace(/\/$/, '')}/coverage`);

    const post = getBlogPostingSchema(
      {
        headline: 'Test Advisory Headline',
        slug: 'test-advisory-headline',
        datePublished: '2026-11-02T08:00:00Z',
        description: 'Test advisory summary.',
        sourceName: 'GitHub Advisory Database',
        sourceUrl: 'https://github.com/advisories/GHSA-1234',
      },
      SITE_URL
    );
    expect(post['@type']).toBe('BlogPosting');
    expect(post.headline).toBe('Test Advisory Headline');
    expect(post.isBasedOn.name).toBe('GitHub Advisory Database');
    expect(post.isBasedOn.url).toBe('https://github.com/advisories/GHSA-1234');
    expect(post.publisher.name).toBe('LeakLens');
  });
});

describe('Vercel Rewrites & Router Table Synchronisation', () => {
  it('asserts that every client-side app route has a corresponding rewrite in vercel.json', () => {
    const vercelConfigPath = path.resolve(__dirname, '../vercel.json');
    expect(fs.existsSync(vercelConfigPath)).toBe(true);
    const vercelConfig = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8'));
    const rewrites: { source: string; destination: string }[] = vercelConfig.rewrites || [];

    for (const appRoute of CLIENT_APP_ROUTES) {
      // Convert e.g. /scans/:id to regex pattern or direct check
      const cleanSource = appRoute.replace(/:[a-zA-Z]+/g, ':[^/]+');
      const hasMatch = rewrites.some(
        (r) => r.source === appRoute || new RegExp(`^${cleanSource}$`).test(r.source)
      );
      expect(hasMatch, `vercel.json missing rewrite rule for app route: ${appRoute}`).toBe(true);
    }
  });
});

describe('Pre-rendered Raw HTML Verification (No JavaScript Required)', () => {
  const distDir = path.resolve(__dirname, '../dist');

  it('confirms dist/ contains static HTML with unique head tags for every public route', () => {
    expect(fs.existsSync(distDir), 'dist directory must exist after build').toBe(true);

    const routesToCheck = [
      { route: '/', filePath: path.join(distDir, 'index.html') },
      { route: '/coverage', filePath: path.join(distDir, 'coverage', 'index.html') },
      { route: '/blog', filePath: path.join(distDir, 'blog', 'index.html') },
      { route: '/about-scanner', filePath: path.join(distDir, 'about-scanner', 'index.html') },
      { route: '/terms', filePath: path.join(distDir, 'terms', 'index.html') },
      { route: '/privacy', filePath: path.join(distDir, 'privacy', 'index.html') },
      { route: '/security', filePath: path.join(distDir, 'security', 'index.html') },
      { route: '/terms/badge', filePath: path.join(distDir, 'terms', 'badge', 'index.html') },
    ];

    const seenTitles = new Set<string>();

    for (const { route, filePath } of routesToCheck) {
      expect(fs.existsSync(filePath), `Static HTML missing for route ${route} at ${filePath}`).toBe(true);
      const html = fs.readFileSync(filePath, 'utf8');

      // 1. Raw title tag
      const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
      expect(titleMatch, `Missing <title> in raw HTML for ${route}`).toBeTruthy();
      const title = titleMatch![1]!;
      expect(seenTitles.has(title), `Duplicate title across pages: ${title}`).toBe(false);
      seenTitles.add(title);

      // 2. Raw meta description
      expect(html, `Missing meta description in raw HTML for ${route}`).toContain('<meta name="description"');

      // 3. Raw canonical link
      expect(html, `Missing canonical link in raw HTML for ${route}`).toContain('<link rel="canonical"');

      // 4. Raw Open Graph and Twitter tags
      expect(html).toContain('property="og:title"');
      expect(html).toContain('property="og:description"');
      expect(html).toContain('property="og:image"');
      expect(html).toContain('name="twitter:card" content="summary_large_image"');
    }
  });

  it('confirms dist/404.html contains noindex tag', () => {
    const notFoundPath = path.join(distDir, '404.html');
    expect(fs.existsSync(notFoundPath)).toBe(true);
    const html = fs.readFileSync(notFoundPath, 'utf8');
    expect(html).toContain('<title>Page Not Found — LeakLens</title>');
    expect(html).toContain('content="noindex, nofollow"');
  });
});
