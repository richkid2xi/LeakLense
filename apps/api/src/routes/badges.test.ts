import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import type { PrismaClient } from '@prisma/client'
import { createApp } from '../app'
import { clearBadgeCache } from '../modules/badges/cache'

function createMockPrisma() {
  return {
    domain: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    verification: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    scan: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    finding: {
      count: vi.fn(),
    },
    badge: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({ id: 'audit-1' }),
    },
  } as unknown as PrismaClient
}

describe('Badges Endpoints (Public and Owner Management)', () => {
  const originalEnv = process.env.BADGES_ENABLED

  beforeEach(() => {
    process.env.BADGES_ENABLED = 'true'
    clearBadgeCache()
  })

  afterEach(() => {
    process.env.BADGES_ENABLED = originalEnv
    clearBadgeCache()
  })

  describe('1. GET /badge/:publicId.svg (Public SVG Endpoint)', () => {
    it('returns fixed-size SVG with exact security and cache headers, without Set-Cookie', async () => {
      const prisma = createMockPrisma()
      const now = new Date()
      vi.mocked(prisma.badge.findUnique).mockResolvedValue({
        id: 'badge-1',
        domainId: 'domain-1',
        publicId: 'test-public-id-12345',
        enabled: true,
        displayMode: 'neutral',
        style: 'light',
        createdAt: now,
        updatedAt: now,
        rotatedAt: null,
        revokedAt: null,
        domain: {
          id: 'domain-1',
          hostname: 'myapp.com',
          status: 'verified',
          expiresAt: new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000),
        },
      } as any)

      vi.mocked(prisma.scan.findFirst).mockResolvedValue({
        id: 'scan-1',
        domainId: 'domain-1',
        status: 'completed',
        createdAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
        finishedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      } as any)

      vi.mocked(prisma.finding.count).mockResolvedValue(0)

      const app = createApp({ prisma })
      const res = await request(app).get('/badge/test-public-id-12345.svg')

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toContain('image/svg+xml')
      expect(res.headers['x-content-type-options']).toBe('nosniff')
      expect(res.headers['content-security-policy']).toBe("default-src 'none'; style-src 'unsafe-inline'")
      expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin')
      expect(res.headers['x-robots-tag']).toBe('noindex')
      expect(res.headers['cache-control']).toBe('public, max-age=300')
      expect(res.headers['etag']).toBeDefined()
      expect(res.headers['set-cookie']).toBeUndefined()
      const svgText = res.text || res.body.toString()
      expect(svgText).toContain('width="320"')
      expect(svgText).toContain('height="32"')
      expect(svgText).toContain('Scanned by LeakLens')

      // ETag conditional request
      const etag = res.headers['etag']
      const res304 = await request(app)
        .get('/badge/test-public-id-12345.svg')
        .set('if-none-match', String(etag || ''))
      expect(res304.status).toBe(304)
    })

    it('renders grey Scan expired image with HTTP 200 and short caching for expired badge', async () => {
      const prisma = createMockPrisma()
      const now = new Date()
      vi.mocked(prisma.badge.findUnique).mockResolvedValue({
        id: 'badge-1',
        domainId: 'domain-1',
        publicId: 'test-expired-id',
        enabled: true,
        displayMode: 'clean_when_true',
        style: 'light',
        createdAt: now,
        updatedAt: now,
        rotatedAt: null,
        revokedAt: null,
        domain: {
          id: 'domain-1',
          hostname: 'myapp.com',
          status: 'verified',
          expiresAt: new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000),
        },
      } as any)

      // Latest scan is 35 days old!
      vi.mocked(prisma.scan.findFirst).mockResolvedValue({
        id: 'scan-old',
        domainId: 'domain-1',
        status: 'completed',
        createdAt: new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000),
        finishedAt: new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000),
      } as any)

      const app = createApp({ prisma })
      const res = await request(app).get('/badge/test-expired-id.svg')

      expect(res.status).toBe(200)
      expect(res.headers['cache-control']).toBe('public, max-age=60')
      expect(res.headers['set-cookie']).toBeUndefined()
      const svgText = res.text || res.body.toString()
      expect(svgText).toContain('Scan expired')
      expect(svgText).toContain('#94A3B8') // Grey dot
    })

    it('renders grey Badge not valid image with HTTP 200 for unknown publicId', async () => {
      const prisma = createMockPrisma()
      vi.mocked(prisma.badge.findUnique).mockResolvedValue(null)

      const app = createApp({ prisma })
      const res = await request(app).get('/badge/unknown-id-123456.svg')

      expect(res.status).toBe(200)
      expect(res.headers['cache-control']).toBe('public, max-age=60')
      expect(res.headers['set-cookie']).toBeUndefined()
      const svgText = res.text || res.body.toString()
      expect(svgText).toContain('Badge not valid')
    })
  });

  describe('2. GET /api/public/badges/:publicId (Public JSON Endpoint)', () => {
    it('returns exact JSON key set for active_clean badges without Set-Cookie', async () => {
      const prisma = createMockPrisma()
      const now = new Date()
      vi.mocked(prisma.badge.findUnique).mockResolvedValue({
        id: 'badge-1',
        domainId: 'domain-1',
        publicId: 'clean-badge-id',
        enabled: true,
        displayMode: 'clean_when_true',
        style: 'dark',
        createdAt: now,
        updatedAt: now,
        rotatedAt: null,
        revokedAt: null,
        domain: {
          id: 'domain-1',
          hostname: 'clean.app',
          status: 'verified',
          expiresAt: new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000),
        },
      } as any)

      vi.mocked(prisma.scan.findFirst).mockResolvedValue({
        id: 'scan-1',
        domainId: 'domain-1',
        status: 'completed',
        createdAt: new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000),
        finishedAt: new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000),
      } as any)

      vi.mocked(prisma.finding.count).mockResolvedValue(0)

      const app = createApp({ prisma })
      const res = await request(app).get('/api/public/badges/clean-badge-id')

      expect(res.status).toBe(200)
      expect(res.headers['set-cookie']).toBeUndefined()

      // Exact key set assertion
      expect(Object.keys(res.body).sort()).toEqual([
        'checkedAt',
        'hostname',
        'lastScanDate',
        'status',
      ])
      expect(res.body.status).toBe('active_clean')
      expect(res.body.hostname).toBe('clean.app')
    })

    it('returns exact JSON key set for invalid badges without leaking hostname', async () => {
      const prisma = createMockPrisma()
      vi.mocked(prisma.badge.findUnique).mockResolvedValue(null)

      const app = createApp({ prisma })
      const res = await request(app).get('/api/public/badges/non-existent-id')

      expect(res.status).toBe(200)
      expect(res.headers['set-cookie']).toBeUndefined()

      // Exact key set for invalid
      expect(Object.keys(res.body).sort()).toEqual(['checkedAt', 'status'])
      expect(res.body.status).toBe('invalid')
      expect(res.body.hostname).toBeUndefined()
    })
  });

  describe('3. GET /api/public/badges/lookup (Lookup Endpoint)', () => {
    it('returns result for active opt-in domain hostname lookup', async () => {
      const prisma = createMockPrisma()
      const now = new Date()
      vi.mocked(prisma.domain.findUnique).mockResolvedValue({
        id: 'domain-1',
        hostname: 'optin.com',
        status: 'verified',
        expiresAt: new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000),
        badge: {
          id: 'b-1',
          publicId: 'optin-badge-id',
          enabled: true,
          displayMode: 'neutral',
          style: 'light',
          revokedAt: null,
        },
      } as any)

      vi.mocked(prisma.badge.findUnique).mockResolvedValue({
        id: 'b-1',
        domainId: 'domain-1',
        publicId: 'optin-badge-id',
        enabled: true,
        displayMode: 'neutral',
        style: 'light',
        revokedAt: null,
        domain: {
          id: 'domain-1',
          hostname: 'optin.com',
          status: 'verified',
          expiresAt: new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000),
        },
      } as any)

      vi.mocked(prisma.scan.findFirst).mockResolvedValue({
        id: 's-1',
        status: 'completed',
        createdAt: now,
        finishedAt: now,
      } as any)
      vi.mocked(prisma.finding.count).mockResolvedValue(0)

      const app = createApp({ prisma })
      const res = await request(app).get('/api/public/badges/lookup?q=https://optin.com')

      expect(res.status).toBe(200)
      expect(res.body.status).toBe('active_neutral')
      expect(res.body.hostname).toBe('optin.com')
    })

    it('returns invalid for domain without active opt-in badge without leaking existence', async () => {
      const prisma = createMockPrisma()
      vi.mocked(prisma.domain.findUnique).mockResolvedValue({
        id: 'domain-secret',
        hostname: 'secret.com',
        status: 'verified',
        expiresAt: new Date(),
        badge: {
          id: 'b-secret',
          publicId: 'secret-id',
          enabled: false, // NOT opt-in!
          revokedAt: null,
        },
      } as any)

      const app = createApp({ prisma })
      const res = await request(app).get('/api/public/badges/lookup?q=secret.com')

      expect(res.status).toBe(200)
      expect(res.body.status).toBe('invalid')
      expect(res.body.hostname).toBeUndefined()
    })
  });

  describe('4. Owner Badge Management Routes', () => {
    it('blocks enable when domain has no completed scans', async () => {
      const prisma = createMockPrisma()
      vi.mocked(prisma.domain.findFirst).mockResolvedValue({
        id: 'domain-1',
        userId: 'user-1',
        hostname: 'newapp.com',
        badge: null,
      } as any)

      vi.mocked(prisma.scan.findFirst).mockResolvedValue(null) // No completed scan!

      const app = createApp({ prisma })
      const res = await request(app)
        .post('/api/domains/domain-1/badge/enable')
        .set('x-test-user-id', 'user-1')

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('SCAN_REQUIRED')
      expect(res.body.message).toContain('at least one completed scan')
    })

    it('enables badge and writes audit log when scan is completed', async () => {
      const prisma = createMockPrisma()
      vi.mocked(prisma.domain.findFirst).mockResolvedValue({
        id: 'domain-1',
        userId: 'user-1',
        hostname: 'ready.com',
        badge: null,
      } as any)

      vi.mocked(prisma.scan.findFirst).mockResolvedValue({
        id: 'scan-1',
        status: 'completed',
      } as any)

      vi.mocked(prisma.badge.create).mockResolvedValue({
        id: 'badge-new',
        domainId: 'domain-1',
        publicId: 'new-public-id',
        enabled: true,
        displayMode: 'neutral',
        style: 'light',
      } as any)

      const app = createApp({ prisma })
      const res = await request(app)
        .post('/api/domains/domain-1/badge/enable')
        .set('x-test-user-id', 'user-1')

      expect(res.status).toBe(200)
      expect(res.body.badge.enabled).toBe(true)
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'badge.enable',
            hostname: 'ready.com',
          }),
        }),
      )
    })

    it('rotates publicId immediately invalidating old embeds and writes audit log', async () => {
      const prisma = createMockPrisma()
      vi.mocked(prisma.domain.findFirst).mockResolvedValue({
        id: 'domain-1',
        userId: 'user-1',
        hostname: 'ready.com',
        badge: {
          id: 'badge-1',
          domainId: 'domain-1',
          publicId: 'old-public-id-12345',
          enabled: true,
        },
      } as any)

      vi.mocked(prisma.badge.update as any).mockImplementation(({ data }: any) => {
        return Promise.resolve({
          id: 'badge-1',
          domainId: 'domain-1',
          publicId: data.publicId,
          enabled: true,
          rotatedAt: data.rotatedAt,
        } as any)
      })

      const app = createApp({ prisma })
      const res = await request(app)
        .post('/api/domains/domain-1/badge/rotate')
        .set('x-test-user-id', 'user-1')

      expect(res.status).toBe(200)
      expect(res.body.badge.publicId).not.toBe('old-public-id-12345')
      expect(res.body.badge.publicId.length).toBe(22) // 16 random bytes base64url

      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'badge.rotate',
            hostname: 'ready.com',
            metadata: expect.objectContaining({
              oldPublicId: 'old-public-id-12345',
            }),
          }),
        }),
      )
    })

    it('disables badge and records audit log', async () => {
      const prisma = createMockPrisma()
      vi.mocked(prisma.domain.findFirst).mockResolvedValue({
        id: 'domain-1',
        userId: 'user-1',
        hostname: 'ready.com',
        badge: {
          id: 'badge-1',
          publicId: 'pub-id-1',
          enabled: true,
        },
      } as any)

      vi.mocked(prisma.badge.update).mockResolvedValue({
        id: 'badge-1',
        publicId: 'pub-id-1',
        enabled: false,
      } as any)

      const app = createApp({ prisma })
      const res = await request(app)
        .post('/api/domains/domain-1/badge/disable')
        .set('x-test-user-id', 'user-1')

      expect(res.status).toBe(200)
      expect(res.body.badge.enabled).toBe(false)
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'badge.disable',
            hostname: 'ready.com',
          }),
        }),
      )
    })
  });
});
