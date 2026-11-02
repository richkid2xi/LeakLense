import { SITE_URL } from './seoRoutes.ts';
import type { PublicStaticRoute } from './seoRoutes.ts';

export interface RouteMeta {
  title: string;
  description: string;
  ogType: 'website' | 'article';
  ogImage: string;
  ogImageAlt: string;
  noindex?: boolean;
}

/**
 * Central Content Registry for Page SEO Metadata
 * Every public page has:
 * - Unique title <= 60 characters
 * - Unique description between 140 and 160 characters
 * - Honest, specific copy describing what is checked, for whom, without hype
 */
export const ROUTE_SEO: Record<PublicStaticRoute, RouteMeta> = {
  '/': {
    title: 'LeakLens — Website Exposure Scanner for AI Apps',
    description:
      'Inspect websites you own for exposed API keys, public database tables, open storage buckets, and source maps. Read-only checks with owner verification.',
    ogType: 'website',
    ogImage: '/og/landing.png',
    ogImageAlt: 'LeakLens website exposure scanner overview with paper background and technical inspect metrics.',
  },
  '/coverage': {
    title: 'Checks & Coverage — LeakLens Passive Scanner',
    description:
      'Review the specific public exposures LeakLens checks on verified websites, including client secrets, database rules, open buckets, and explicit exclusions.',
    ogType: 'website',
    ogImage: '/og/coverage.png',
    ogImageAlt: 'LeakLens check coverage matrix outlining checked exposures and explicit exclusions.',
  },
  '/blog': {
    title: 'Security Research & Advisories — LeakLens Blog',
    description:
      'Weekly curated security advisories, vulnerability breakdowns, and misconfiguration findings affecting applications built with modern AI coding assistants.',
    ogType: 'website',
    ogImage: '/og/blog.png',
    ogImageAlt: 'LeakLens blog index featuring weekly curated vulnerability research for vibe-coded applications.',
  },
  '/about-scanner': {
    title: 'Scanner Architecture & Methods — LeakLens',
    description:
      'Learn how the LeakLens passive scanner works. Verified domain ownership, strictly read-only HTTP requests, deterministic checks, and zero intrusive probes.',
    ogType: 'website',
    ogImage: '/og/default.png',
    ogImageAlt: 'LeakLens scanner methodology and architectural guarantees.',
  },
  '/terms': {
    title: 'Terms of Service — LeakLens Exposure Scanner',
    description:
      'Terms of service governing verified domain testing, passive exposure scanning, rate limits, user account obligations, and permitted security assessments.',
    ogType: 'website',
    ogImage: '/og/default.png',
    ogImageAlt: 'LeakLens terms of service and scanning usage conditions.',
  },
  '/privacy': {
    title: 'Privacy Policy — LeakLens Data Protection',
    description:
      'How LeakLens collects, protects, and retains data. Masked scan findings, zero plaintext secret storage, minimal logging, and complete account deletion rights.',
    ogType: 'website',
    ogImage: '/og/default.png',
    ogImageAlt: 'LeakLens privacy policy covering data handling and scan result redaction.',
  },
  '/security': {
    title: 'Security & Disclosure Policy — LeakLens',
    description:
      'Our coordinated vulnerability disclosure policy, security commitments, encryption practices, safe harbor terms, and reporting guidelines for researchers.',
    ogType: 'website',
    ogImage: '/og/default.png',
    ogImageAlt: 'LeakLens security and vulnerability disclosure policy.',
  },
  '/terms/badge': {
    title: 'Badge Terms of Use — LeakLens Verification',
    description:
      'Conditions for displaying the optional LeakLens scan status badge. Display modes, scan recency requirements, automatic revocation rules, and caching terms.',
    ogType: 'website',
    ogImage: '/og/default.png',
    ogImageAlt: 'LeakLens badge terms of use and display criteria.',
  },
};

/**
 * 404 Not Found Page Metadata
 */
export const NOT_FOUND_META: RouteMeta = {
  title: 'Page Not Found — LeakLens',
  description: 'The requested page could not be found on LeakLens. Please check the address or return to the home page to inspect verified websites.',
  ogType: 'website',
  ogImage: '/og/default.png',
  ogImageAlt: 'LeakLens 404 page not found notice.',
  noindex: true,
};

/**
 * Resolved SEO head tag bundle for a given route and base URL
 */
export function getPageHeadTags(route: string, siteUrl: string = SITE_URL) {
  const base = siteUrl.replace(/\/$/, '');
  const cleanRoute = route === '' ? '/' : route.startsWith('/') ? route : `/${route}`;
  const meta = ROUTE_SEO[cleanRoute as PublicStaticRoute] || NOT_FOUND_META;
  const canonicalUrl = `${base}${cleanRoute === '/' ? '/' : cleanRoute}`;
  const absoluteOgImage = meta.ogImage.startsWith('http') ? meta.ogImage : `${base}${meta.ogImage}`;

  return {
    title: meta.title,
    description: meta.description,
    canonicalUrl,
    lang: 'en',
    viewport: 'width=device-width, initial-scale=1.0',
    themeColor: '#F3F3F0',
    noindex: Boolean(meta.noindex),
    og: {
      type: meta.ogType,
      siteName: 'LeakLens',
      url: canonicalUrl,
      title: meta.title,
      description: meta.description,
      image: absoluteOgImage,
      imageWidth: 1200,
      imageHeight: 630,
      imageAlt: meta.ogImageAlt,
      imageType: 'image/png',
      locale: 'en_US',
    },
    twitter: {
      card: 'summary_large_image',
      title: meta.title,
      description: meta.description,
      image: absoluteOgImage,
      imageAlt: meta.ogImageAlt,
    },
  };
}
