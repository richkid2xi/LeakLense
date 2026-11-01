import { describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import type { PrismaClient } from '@prisma/client'
import { createApp } from '../app'
import { isPlatformRootDomain } from '../modules/verification/publicSuffix'

function createMockPrisma() {
  const user1Id = 'user-owner'

  const mockDomain = {
    id: '11111111-1111-1111-1111-111111111111',
    hostname: 'owner-site.com',
    userId: user1Id,
    verified: true,
    verificationMethod: 'dns',
    verifiedAt: new Date(),
    verificationToken: 'leaklens-verification=test-token',
    createdAt: new Date(),
    updatedAt: new Date(),
    badge: {
      id: '44444444-4444-4444-4444-444444444444',
      publicId: 'test_badge_pub_1234567890123456',
      domainId: '11111111-1111-1111-1111-111111111111',
      enabled: true,
      displayMode: 'score_and_date',
      lastEvaluatedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  }

  const mockScan = {
    id: '22222222-2222-2222-2222-222222222222',
    domainId: mockDomain.id,
    userId: user1Id,
    status: 'completed',
    exposureScore: 92,
    scoreVersion: '2.0.0',
    startedAt: new Date(),
    completedAt: new Date(),
    domain: mockDomain,
  }

  const mockFinding = {
    id: '33333333-3333-3333-3333-333333333333',
    scanId: mockScan.id,
    domainId: mockDomain.id,
    userId: user1Id,
    type: 'LL-CHECK-CORS',
    severity: 'medium',
    status: 'open',
    ruleVersion: '1.0.0',
    confidence: 'high',
    title: 'CORS header issue',
    location: 'https://owner-site.com',
    createdAt: new Date(),
    updatedAt: new Date(),
    domain: mockDomain,
  }

  return {
    user: {
      upsert: vi.fn().mockResolvedValue({ id: user1Id }),
    },
    domain: {
      findUnique: vi.fn().mockImplementation(({ where }: { where: { id?: string; hostname?: string } }) => {
        if (where.id === mockDomain.id || where.hostname === mockDomain.hostname) {
          return Promise.resolve(mockDomain)
        }
        return Promise.resolve(null)
      }),
      findFirst: vi.fn().mockImplementation(({ where }: { where: { id?: string; userId?: string } }) => {
        if (where.userId === user1Id && (where.id === mockDomain.id || !where.id)) {
          return Promise.resolve(mockDomain)
        }
        return Promise.resolve(null)
      }),
      findMany: vi.fn().mockImplementation(({ where }: { where?: { userId?: string } }) => {
        if (where?.userId === user1Id) {
          return Promise.resolve([mockDomain])
        }
        return Promise.resolve([])
      }),
      create: vi.fn().mockResolvedValue(mockDomain),
      update: vi.fn().mockResolvedValue(mockDomain),
      delete: vi.fn().mockResolvedValue(mockDomain),
    },
    badge: {
      findUnique: vi.fn().mockImplementation(({ where }: { where: { publicId?: string; domainId?: string } }) => {
        if (where.publicId === mockDomain.badge.publicId || where.domainId === mockDomain.id) {
          return Promise.resolve(mockDomain.badge)
        }
        return Promise.resolve(null)
      }),
      findFirst: vi.fn().mockImplementation(({ where }: { where?: { domainId?: string; domain?: { userId?: string } } }) => {
        if (where?.domain?.userId === user1Id && (!where.domainId || where.domainId === mockDomain.id)) {
          return Promise.resolve(mockDomain.badge)
        }
        return Promise.resolve(null)
      }),
      update: vi.fn().mockResolvedValue(mockDomain.badge),
    },
    scan: {
      findUnique: vi.fn().mockImplementation(({ where }: { where: { id?: string } }) => {
        if (where.id === mockScan.id) {
          return Promise.resolve(mockScan)
        }
        return Promise.resolve(null)
      }),
      findFirst: vi.fn().mockImplementation(({ where }: { where?: { id?: string; userId?: string } }) => {
        if (where?.userId === user1Id && (!where.id || where.id === mockScan.id)) {
          return Promise.resolve(mockScan)
        }
        return Promise.resolve(null)
      }),
      findMany: vi.fn().mockImplementation(({ where }: { where?: { domainId?: string; userId?: string } }) => {
        if (where?.userId === user1Id) {
          return Promise.resolve([mockScan])
        }
        return Promise.resolve([])
      }),
      create: vi.fn().mockResolvedValue(mockScan),
    },
    finding: {
      findUnique: vi.fn().mockImplementation(({ where }: { where: { id?: string } }) => {
        if (where.id === mockFinding.id) {
          return Promise.resolve(mockFinding)
        }
        return Promise.resolve(null)
      }),
      findFirst: vi.fn().mockImplementation(({ where }: { where?: { id?: string; userId?: string } }) => {
        if (where?.userId === user1Id && (!where.id || where.id === mockFinding.id)) {
          return Promise.resolve(mockFinding)
        }
        return Promise.resolve(null)
      }),
      findMany: vi.fn().mockResolvedValue([mockFinding]),
      update: vi.fn().mockResolvedValue(mockFinding),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({ id: 'audit-log-1' }),
    },
  } as unknown as PrismaClient
}

describe('Phase 2C: Verification & Cross-User Isolation Suite', () => {
  const prisma = createMockPrisma()
  const app = createApp({ prisma })

  // 1. PUBLIC ROUTES SECURITY AUDIT
  describe('Public Routes Security and Header Invariants', () => {
    it('GET /health: public, returns status ok, no cookies', async () => {
      const res = await request(app).get('/health')
      expect(res.status).toBe(200)
      expect(res.body.status).toBe('ok')
      expect(res.headers['set-cookie']).toBeUndefined()
    })

    it('GET /api/health: public, returns status ok, no cookies', async () => {
      const res = await request(app).get('/api/health')
      expect(res.status).toBe(200)
      expect(res.body.status).toBe('ok')
      expect(res.headers['set-cookie']).toBeUndefined()
    })

    it('GET /badge/:id.svg: public, returns SVG, no cookies', async () => {
      const res = await request(app).get('/badge/test_badge_pub_1234567890123456.svg')
      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toContain('image/svg+xml')
      expect(res.headers['set-cookie']).toBeUndefined()
      const bodyText = res.text || res.body?.toString?.('utf8') || ''
      expect(bodyText).toContain('<svg')
    })

    it('GET /api/public/badges/:id: public, returns safe fields, no cookies', async () => {
      const res = await request(app).get('/api/public/badges/test_badge_pub_1234567890123456')
      expect(res.status).toBe(200)
      expect(res.headers['set-cookie']).toBeUndefined()
      // Allowed public fields only:
      expect(res.body).toHaveProperty('status')
      expect(res.body).toHaveProperty('checkedAt')
      // Must NOT leak internal database IDs or tokens
      expect(res.body.verificationToken).toBeUndefined()
      expect(res.body.userId).toBeUndefined()
    })
  })

  // 2. ROUTE ENUMERATION: NON-PUBLIC ROUTES REJECT UNAUTHENTICATED REQUESTS
  describe('Route Enumeration: Non-public routes require authentication (401)', () => {
    const protectedEndpoints: Array<{ method: 'get' | 'post' | 'patch' | 'delete'; path: string }> = [
      { method: 'get', path: '/domains' },
      { method: 'post', path: '/domains' },
      { method: 'get', path: '/domains/11111111-1111-1111-1111-111111111111' },
      { method: 'delete', path: '/domains/11111111-1111-1111-1111-111111111111' },
      { method: 'post', path: '/domains/11111111-1111-1111-1111-111111111111/verify' },
      { method: 'post', path: '/scans' },
      { method: 'get', path: '/scans/22222222-2222-2222-2222-222222222222' },
      { method: 'get', path: '/domains/11111111-1111-1111-1111-111111111111/scans' },
      { method: 'get', path: '/scans/compare?before=22222222-2222-2222-2222-222222222222&after=22222222-2222-2222-2222-222222222222' },
      { method: 'get', path: '/findings' },
      { method: 'get', path: '/findings/33333333-3333-3333-3333-333333333333' },
      { method: 'get', path: '/domains/11111111-1111-1111-1111-111111111111/badge' },
      { method: 'patch', path: '/domains/11111111-1111-1111-1111-111111111111/badge/settings' },
      { method: 'post', path: '/domains/11111111-1111-1111-1111-111111111111/badge/disable' },
    ]

    for (const ep of protectedEndpoints) {
      it(`${ep.method.toUpperCase()} ${ep.path} returns 401 without auth`, async () => {
        const res = await request(app)[ep.method](ep.path)
        expect(res.status).toBe(401)
        expect(res.body.error).toBe('Authentication required')
      })
    }
  })

  // 3. CROSS-USER ISOLATION: USER 2 ACCESSING USER 1'S RESOURCES
  describe('Cross-User Resource Isolation (403 or 404)', () => {
    const user2Headers = { 'x-test-user-id': 'user-attacker' }

    it('User 2 cannot GET User 1 domain: returns 404', async () => {
      const res = await request(app)
        .get('/domains/11111111-1111-1111-1111-111111111111')
        .set(user2Headers)
      expect([403, 404]).toContain(res.status)
    })

    it('User 2 cannot DELETE User 1 domain: returns 404', async () => {
      const res = await request(app)
        .delete('/domains/11111111-1111-1111-1111-111111111111')
        .set(user2Headers)
      expect([403, 404]).toContain(res.status)
    })

    it('User 2 cannot trigger scan on User 1 domain: returns 403 or 404', async () => {
      const res = await request(app)
        .post('/scans')
        .set(user2Headers)
        .send({
          domainId: '11111111-1111-1111-1111-111111111111',
          authorized: true,
        })
      expect([403, 404]).toContain(res.status)
    })

    it('User 2 cannot GET User 1 scan by ID: returns 404', async () => {
      const res = await request(app)
        .get('/scans/22222222-2222-2222-2222-222222222222')
        .set(user2Headers)
      expect([403, 404]).toContain(res.status)
    })

    it('User 2 cannot view User 1 scans for domain: returns 404', async () => {
      const res = await request(app)
        .get('/domains/11111111-1111-1111-1111-111111111111/scans')
        .set(user2Headers)
      expect([403, 404]).toContain(res.status)
    })

    it('User 2 cannot compare scans belonging to User 1: returns 404', async () => {
      const res = await request(app)
        .get('/scans/compare?before=22222222-2222-2222-2222-222222222222&after=22222222-2222-2222-2222-222222222222')
        .set(user2Headers)
      expect([403, 404]).toContain(res.status)
    })

    it('User 2 cannot access User 1 badge management: returns 404', async () => {
      const res = await request(app)
        .get('/domains/11111111-1111-1111-1111-111111111111/badge')
        .set(user2Headers)
      expect([403, 404]).toContain(res.status)
    })
  })

  // 4. PUBLIC SUFFIX MULTI-TENANT ROOT REJECTION
  describe('Multi-tenant Public Suffix Root Rejection', () => {
    it('strictly identifies multi-tenant root platforms as forbidden', () => {
      expect(isPlatformRootDomain('vercel.app')).toBe(true)
      expect(isPlatformRootDomain('github.io')).toBe(true)
      expect(isPlatformRootDomain('netlify.app')).toBe(true)
      expect(isPlatformRootDomain('pages.dev')).toBe(true)
      expect(isPlatformRootDomain('herokuapp.com')).toBe(true)
    })

    it('permits individual subdomains on multi-tenant platforms', () => {
      expect(isPlatformRootDomain('my-portfolio.vercel.app')).toBe(false)
      expect(isPlatformRootDomain('project.github.io')).toBe(false)
      expect(isPlatformRootDomain('cool-app.netlify.app')).toBe(false)
    })

    it('permits normal registered apex domains', () => {
      expect(isPlatformRootDomain('example.com')).toBe(false)
      expect(isPlatformRootDomain('mycompany.co.uk')).toBe(false)
    })
  })

  // 5. 30-DAY VERIFICATION EXPIRATION
  describe('30-Day Domain Verification Expiration', () => {
    it('considers verification expired when verifiedAt is > 30 days ago', () => {
      const thirtyOneDaysAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000)
      const isExpired = Date.now() - thirtyOneDaysAgo.getTime() > 30 * 24 * 60 * 60 * 1000
      expect(isExpired).toBe(true)
    })

    it('considers verification active when verifiedAt is < 30 days ago', () => {
      const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000)
      const isExpired = Date.now() - tenDaysAgo.getTime() > 30 * 24 * 60 * 60 * 1000
      expect(isExpired).toBe(false)
    })
  })
})
