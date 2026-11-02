import { describe, expect, it } from 'vitest'
import request from 'supertest'
import express, { Request, Response } from 'express'
import { rateLimit } from './rateLimit'

describe('Proxy Trust & X-Forwarded-For Anti-Spoofing', () => {
  function createTestProxyApp() {
    const app = express()
    // Railway edge proxy: trust 1 hop
    app.set('trust proxy', 1)

    // Rate limiter: 2 requests per window per IP
    app.use(rateLimit({ maxRequests: 2, windowMs: 60 * 1000 }))

    app.get('/test-ip', (req: Request, res: Response) => {
      res.json({ ip: req.ip })
    })

    return app
  }

  it('correctly uses the trusted reverse proxy IP and ignores spoofed client X-Forwarded-For entries', async () => {
    const app = createTestProxyApp()

    // Attacker sends spoofed IP in front: "203.0.113.195, 198.51.100.1"
    // With trust proxy: 1, Express treats the rightmost (198.51.100.1) as client IP from the single proxy
    const res = await request(app)
      .get('/test-ip')
      .set('X-Forwarded-For', '203.0.113.195, 198.51.100.1')

    expect(res.status).toBe(200)
    expect(res.body.ip).toBe('198.51.100.1')
  })

  it('prevents rate limit bypass via spoofed X-Forwarded-For rotation when behind trusted proxy', async () => {
    const app = createTestProxyApp()

    // Request 1 from client behind proxy 198.51.100.5
    const r1 = await request(app)
      .get('/test-ip')
      .set('X-Forwarded-For', '10.0.0.1, 198.51.100.5')
    expect(r1.status).toBe(200)

    // Request 2: Attacker changes left spoofed IP to 10.0.0.2, but real proxy IP is still 198.51.100.5
    const r2 = await request(app)
      .get('/test-ip')
      .set('X-Forwarded-For', '10.0.0.2, 198.51.100.5')
    expect(r2.status).toBe(200)

    // Request 3: Attacker changes left spoofed IP to 10.0.0.3, but rate limiter detects 198.51.100.5 and blocks with 429
    const r3 = await request(app)
      .get('/test-ip')
      .set('X-Forwarded-For', '10.0.0.3, 198.51.100.5')
    expect(r3.status).toBe(429)
    expect(r3.body.error).toBe('Too Many Requests')
  })
})
