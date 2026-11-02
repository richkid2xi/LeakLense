import { SITE_URL } from './seoRoutes.ts';
import { faqs } from './faqs.ts';

export function getOrganizationSchema(siteUrl: string = SITE_URL) {
  const base = siteUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'LeakLens',
    url: base,
    logo: `${base}/favicon.svg`,
    description: 'Passive security exposure scanner for AI-built apps and verified websites.',
  };
}

export function getWebSiteSchema(siteUrl: string = SITE_URL) {
  const base = siteUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'LeakLens',
    url: base,
    description: 'Inspect websites you own for exposed API keys, open databases, and public storage.',
  };
}

export function getSoftwareApplicationSchema(siteUrl: string = SITE_URL) {
  const base = siteUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'LeakLens',
    applicationCategory: 'SecurityApplication',
    operatingSystem: 'Web',
    url: base,
    description:
      'A read-only website exposure scanner for AI-built apps and any other website you own. Checks for exposed API keys, open databases, public storage buckets, reachable sensitive files, and missing row-level security.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  };
}

export function getFAQPageSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(([question, answer]) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: answer,
      },
    })),
  };
}

export function getBreadcrumbSchema(
  items: { name: string; path: string }[],
  siteUrl: string = SITE_URL,
) {
  const base = siteUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${base}${item.path.startsWith('/') ? item.path : `/${item.path}`}`,
    })),
  };
}

export function getBlogPostingSchema(post: {
  headline: string;
  slug: string;
  datePublished: string;
  dateModified?: string;
  description: string;
  sourceName: string;
  sourceUrl: string;
  imageUrl?: string;
}, siteUrl: string = SITE_URL) {
  const base = siteUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.headline,
    description: post.description,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `${base}/blog/${post.slug}`,
    },
    datePublished: post.datePublished,
    dateModified: post.dateModified || post.datePublished,
    image: post.imageUrl ? (post.imageUrl.startsWith('http') ? post.imageUrl : `${base}${post.imageUrl}`) : `${base}/og/blog.png`,
    publisher: {
      '@type': 'Organization',
      name: 'LeakLens',
      url: base,
      logo: {
        '@type': 'ImageObject',
        url: `${base}/favicon.svg`,
      },
    },
    isBasedOn: {
      '@type': 'CreativeWork',
      name: post.sourceName,
      url: post.sourceUrl,
    },
  };
}
