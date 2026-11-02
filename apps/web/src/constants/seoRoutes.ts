/**
 * LeakLens SEO & Canonical Route Definitions
 * Central registry of all public, app, and legal routes.
 * Used by the SPA router, static page generator, and vercel.json rewrite validator.
 */

export const SITE_URL = process.env.SITE_URL || 'http://localhost:8443';

export const PUBLIC_STATIC_ROUTES = [
  '/',
  '/coverage',
  '/blog',
  '/about-scanner',
  '/terms',
  '/privacy',
  '/security',
  '/terms/badge',
] as const;

export type PublicStaticRoute = typeof PUBLIC_STATIC_ROUTES[number];

export const PUBLIC_ROUTE_ALIASES: Record<string, PublicStaticRoute> = {
  '/about_scanner': '/about-scanner',
  '/badge/terms': '/terms/badge',
  '/badge-terms': '/terms/badge',
};

export const CLIENT_APP_ROUTES = [
  '/dashboard',
  '/scans',
  '/scans/:id',
  '/apps',
  '/apps/:id',
  '/settings',
  '/auth',
  '/auth/callback',
  '/verify',
  '/verify/:id',
] as const;

export type ClientAppRoute = typeof CLIENT_APP_ROUTES[number];

export const NOINDEX_ROUTES = [
  '/dashboard',
  '/scans',
  '/scans/*',
  '/apps',
  '/apps/*',
  '/settings',
  '/auth',
  '/auth/*',
  '/verify',
  '/verify/*',
] as const;

