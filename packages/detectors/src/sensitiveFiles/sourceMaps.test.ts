import { describe, expect, it } from 'vitest'
import {
  scanSourceForSensitiveEnvVars,
  sourceMapsDetector,
} from './sourceMaps'
import type { SafeResponse } from '@leaklens/security'

describe('Source Map Contents & Environment Variable Scanner', () => {
  it('identifies secret-looking environment variable names in source code showing name only', () => {
    const code = `
      const serviceKey = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
      const adminSecret = process.env.NEXT_PUBLIC_ADMIN_SECRET;
      const dbPassword = process.env.VITE_DATABASE_PASSWORD;
      const normalConfig = process.env.NEXT_PUBLIC_APP_NAME;
    `

    const findings = scanSourceForSensitiveEnvVars(code, 'src/config.ts')
    expect(findings).toHaveLength(3)

    const names = findings.map(f => (f.metadata as { variableName: string }).variableName)
    expect(names).toContain('VITE_SUPABASE_SERVICE_ROLE_KEY')
    expect(names).toContain('NEXT_PUBLIC_ADMIN_SECRET')
    expect(names).toContain('VITE_DATABASE_PASSWORD')
    expect(names).not.toContain('NEXT_PUBLIC_APP_NAME')

    for (const f of findings) {
      expect(f.type).toBe('LL-ENV-NAME-001')
      expect(f.severity).toBe('high')
      expect(f.title).toContain(f.metadata.variableName)
    }
  })

  it('scans sourcesContent for secrets and flags both the map and the exposed secret', async () => {
    const sourceMapJson = JSON.stringify({
      version: 3,
      file: 'bundle.js',
      sources: ['src/index.ts', 'src/lib/ai.ts'],
      sourcesContent: [
        'console.log("hello world");',
        'export const key = "sk-proj-abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUV";',
      ],
      mappings: 'AAAA;',
    })

    const mockContext = {
      target: 'https://example.com',
      verifiedHostname: 'example.com',
      discoveredAssets: ['https://example.com/assets/bundle.js'],
      discoveredSourceMaps: [
        {
          sourceMapUrl: 'https://example.com/assets/bundle.js.map',
          assetUrl: 'https://example.com/assets/bundle.js',
        },
      ],
      detectedTechnologies: [],
      fetchText: async (url: string): Promise<SafeResponse> => ({
        status: 200,
        headers: new Headers(),
        body: sourceMapJson,
        bytes: Buffer.byteLength(sourceMapJson),
        url,
      }),
    }

    const result = await sourceMapsDetector.run(mockContext)
    expect(result.status).toBe('issue_found')

    // Expect: primary source map finding + nested secret finding from sourcesContent
    expect(result.findings).toHaveLength(2)

    const mapFinding = result.findings.find(f => f.type === 'LL-FILE-SOURCEMAP')!
    expect(mapFinding).toBeDefined()
    expect(mapFinding.title).toBe('Source map exposes your original source code')
    // Severity elevated to critical because it contains a critical OpenAI secret
    expect(mapFinding.severity).toBe('critical')

    const secretFinding = result.findings.find(f => f.type === 'LL-SECRET-OPENAI')!
    expect(secretFinding).toBeDefined()
    expect(secretFinding.location).toBe('https://example.com/assets/bundle.js.map -> src/lib/ai.ts')
    expect(secretFinding.maskedEvidence.maskedValue).not.toContain('abcdefghijklmnopqrstuvwxyz')
  })

  it('flags secret-looking environment variables in sourcesContent and elevates map severity to High', async () => {
    const sourceMapJson = JSON.stringify({
      version: 3,
      file: 'bundle.js',
      sources: ['src/env.ts'],
      sourcesContent: [
        'export const adminKey = process.env.NEXT_PUBLIC_ADMIN_SECRET;',
      ],
      mappings: 'AAAA;',
    })

    const mockContext = {
      target: 'https://example.com',
      verifiedHostname: 'example.com',
      discoveredAssets: ['https://example.com/assets/bundle.js'],
      discoveredSourceMaps: [
        {
          sourceMapUrl: 'https://example.com/assets/bundle.js.map',
          assetUrl: 'https://example.com/assets/bundle.js',
        },
      ],
      detectedTechnologies: [],
      fetchText: async (url: string): Promise<SafeResponse> => ({
        status: 200,
        headers: new Headers(),
        body: sourceMapJson,
        bytes: Buffer.byteLength(sourceMapJson),
        url,
      }),
    }

    const result = await sourceMapsDetector.run(mockContext)
    expect(result.status).toBe('issue_found')

    const mapFinding = result.findings.find(f => f.type === 'LL-FILE-SOURCEMAP')!
    expect(mapFinding.severity).toBe('high')

    const envFinding = result.findings.find(f => f.type === 'LL-ENV-NAME-001')!
    expect(envFinding).toBeDefined()
    expect(envFinding.location).toBe('https://example.com/assets/bundle.js.map -> src/env.ts')
    expect(envFinding.title).toContain('NEXT_PUBLIC_ADMIN_SECRET')
  })

  it('reports medium severity when source map exposes clean source code without secrets', async () => {
    const sourceMapJson = JSON.stringify({
      version: 3,
      file: 'bundle.js',
      sources: ['src/clean.ts'],
      sourcesContent: [
        'export function add(a: number, b: number) { return a + b; }',
      ],
      mappings: 'AAAA;',
    })

    const mockContext = {
      target: 'https://example.com',
      verifiedHostname: 'example.com',
      discoveredAssets: ['https://example.com/assets/bundle.js'],
      discoveredSourceMaps: [
        {
          sourceMapUrl: 'https://example.com/assets/bundle.js.map',
          assetUrl: 'https://example.com/assets/bundle.js',
        },
      ],
      detectedTechnologies: [],
      fetchText: async (url: string): Promise<SafeResponse> => ({
        status: 200,
        headers: new Headers(),
        body: sourceMapJson,
        bytes: Buffer.byteLength(sourceMapJson),
        url,
      }),
    }

    const result = await sourceMapsDetector.run(mockContext)
    expect(result.status).toBe('issue_found')
    expect(result.findings).toHaveLength(1)
    expect(result.findings[0]?.severity).toBe('medium')
  })
})
