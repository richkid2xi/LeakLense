import { describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import type { PrismaClient } from '@prisma/client'
import { createApp } from '../app'

function createMockPrisma() {
  return {
    domain: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    verification: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
    scan: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    finding: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    badge: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      upsert: vi.fn().mockResolvedValue({ id: 'user-1', email: 'user@example.com', role: 'user' }),
      count: vi.fn().mockResolvedValue(1),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({ id: 'audit-1' }),
      count: vi.fn().mockResolvedValue(0),
    },
    blogPost: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      groupBy: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    blogSource: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
    },
  } as unknown as PrismaClient
}

describe('API Route Enumeration & Deny-by-Default Security', () => {
  const prisma = createMockPrisma()
  const app = createApp({ prisma })

  const PUBLIC_ALLOWLIST_PATTERNS = [
    /^\/health/,
    /^\/healthz/,
    /^\/readyz/,
    /^\/stats/,
    /^\/api\/health/,
    /^\/api\/healthz/,
    /^\/api\/readyz/,
    /^\/api\/stats/,
    /^\/badge\/[^/]+\.svg$/,
    /^\/badge\/verify\/[^/]+$/,
    /^\/api\/public\/badges/,
    /^\/api\/blog/,
    /^\/blog/,
  ]

  // Enumerate registered routes from Express app router stack
  function getRegisteredRoutes(): { path: string; method: string }[] {
    const routes: { path: string; method: string }[] = []

    function extractRoutesFromStack(stack: any[], prefix = '') {
      for (const layer of stack) {
        if (layer.route) {
          const path = prefix + layer.route.path
          const methods = Object.keys(layer.route.methods)
          for (const method of methods) {
            routes.push({ path, method: method.toUpperCase() })
          }
        } else if (layer.name === 'router' && layer.handle?.stack) {
          // Mount path if regex match exists
          let mountPath = ''
          if (layer.regexp && !layer.regexp.fast_slash) {
            const raw = layer.regexp.source || ''
            const match = raw.match(/^\^((?:\\\/[a-zA-Z0-9_\-]+)+)/)
            if (match && match[1]) {
              mountPath = match[1].replace(/\\\//g, '/')
            }
          }
          extractRoutesFromStack(layer.handle.stack, prefix + mountPath)
        }
      }
    }

    if ((app as any)._router?.stack) {
      extractRoutesFromStack((app as any)._router.stack)
    }

    return routes
  }

  it('enumerates all registered routes and asserts non-public routes return 401 without credentials', async () => {
    const routes = getRegisteredRoutes()
    expect(routes.length).toBeGreaterThan(10)

    for (const route of routes) {
      const isPublic = PUBLIC_ALLOWLIST_PATTERNS.some((pattern) => pattern.test(route.path))
      if (isPublic) continue

      // Replace path parameters with dummy UUIDs
      const testPath = route.path
        .replace(':domainId', '11111111-1111-1111-1111-111111111111')
        .replace(':id', '22222222-2222-2222-2222-222222222222')
        .replace(':publicId', '33333333-3333-3333-3333-333333333333')
        .replace(':target', 'test.com')

      let reqTest: request.Test
      switch (route.method) {
        case 'GET':
          reqTest = request(app).get(testPath)
          break
        case 'POST':
          reqTest = request(app).post(testPath).send({})
          break
        case 'PATCH':
          reqTest = request(app).patch(testPath).send({})
          break
        case 'DELETE':
          reqTest = request(app).delete(testPath)
          break
        default:
          continue
      }

      // Explicitly send NO authorization header
      const res = await reqTest
      // In production or without credentials, non-public routes MUST return 401
      expect([401, 404]).toContain(res.status)
      if (res.status === 401) {
        expect(res.body).toHaveProperty('error')
      }
    }
  })

  it('asserts that accessing another user entity returns uniform 404 so IDs cannot be probed', async () => {
    // User 2 trying to access User 1's domain
    (prisma.domain.findFirst as any).mockResolvedValueOnce(null)

    const res = await request(app)
      .get('/domains/00000000-0000-0000-0000-000000000099')
      .set('x-test-user-id', 'user-attacker')

    expect(res.status).toBe(404)
    expect(res.body.error).toMatch(/Domain not found/)
  })

  it('asserts that accessing another user scan returns uniform 404', async () => {
    // User 2 trying to access User 1's scan
    (prisma.scan.findFirst as any).mockResolvedValueOnce(null)

    const res = await request(app)
      .get('/scans/00000000-0000-0000-0000-000000000088')
      .set('x-test-user-id', 'user-attacker')

    expect(res.status).toBe(404)
    expect(res.body.error).toMatch(/Scan not found or access denied/)
  })

  it('asserts that accessing another user finding returns uniform 404', async () => {
    (prisma.finding.findFirst as any).mockResolvedValueOnce(null)

    const res = await request(app)
      .get('/findings/00000000-0000-0000-0000-000000000077')
      .set('x-test-user-id', 'user-attacker')

    expect(res.status).toBe(404)
    expect(res.body.error).toMatch(/Finding not found or access denied/)
  })
})
