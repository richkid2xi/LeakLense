import { describe, expect, it } from 'vitest'
import {
  discoverSupabase,
  discoverFirebase,
  discoverStorageBuckets,
  discoverBaas,
  DISCOVERY_LIMITS,
} from './discovery'

describe('BaaS Discovery Module', () => {
  describe('discoverSupabase', () => {
    it('discovers project URLs, anon JWTs, modern publishable keys, tables, RPCs, and buckets', () => {
      const anonPayload = Buffer.from(JSON.stringify({ role: 'anon', iss: 'supabase' })).toString(
        'base64url',
      )
      const anonJwt = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${anonPayload}.anonSig12345`

      const serviceRolePayload = Buffer.from(
        JSON.stringify({ role: 'service_role', iss: 'supabase' }),
      ).toString('base64url')
      const serviceRoleJwt = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${serviceRolePayload}.serviceSig12345`

      const code = `
        const supabaseUrl = "https://refawcgbpqfbeabvynzc.supabase.co";
        const anonKey = "${anonJwt}";
        const modernKey = "sbp_live_abcdef1234567890abcdef";
        const adminKey = "${serviceRoleJwt}";

        const { data: profiles } = await supabase.from("profiles").select("*");
        const { data: orders } = await client.from("orders").select("id");
        await supabase.rpc("get_user_metrics", { id: 1 });
        const { data: file } = await supabase.storage.from("avatars").list();
        const { data: doc } = await storage.from("invoices").download("1.pdf");
      `

      const result = discoverSupabase(code)
      expect(result.detected).toBe(true)
      expect(result.projectUrls).toEqual(['https://refawcgbpqfbeabvynzc.supabase.co'])
      expect(result.anonKeys).toContain(anonJwt)
      expect(result.anonKeys).toContain('sbp_live_abcdef1234567890abcdef')
      expect(result.anonKeys).not.toContain(serviceRoleJwt) // service_role is excluded from anonKeys
      expect(result.tableNames).toContain('profiles')
      expect(result.tableNames).toContain('orders')
      expect(result.rpcFunctions).toContain('get_user_metrics')
      expect(result.bucketNames).toContain('avatars')
      expect(result.bucketNames).toContain('invoices')
    })

    it('caps tables at DISCOVERY_LIMITS.maxTables', () => {
      const tablesCode = Array.from({ length: 60 }, (_, i) => `supabase.from("table_${i}")`).join(
        '\n',
      )
      const result = discoverSupabase(tablesCode)
      expect(result.tableNames.length).toBeLessThanOrEqual(DISCOVERY_LIMITS.maxTables)
    })
  })

  describe('discoverFirebase', () => {
    it('discovers RTDB URL, projectId, storageBucket, and collections', () => {
      const code = `
        const firebaseConfig = {
          apiKey: "AIzaSyD-1234567890abcdefghijklmnopqr",
          authDomain: "my-app.firebaseapp.com",
          databaseURL: "https://my-app-default-rtdb.firebaseio.com",
          projectId: "my-app",
          storageBucket: "my-app.appspot.com",
        };
        const usersRef = collection(db, "users");
        const ordersRef = collection("orders");
      `

      const result = discoverFirebase(code)
      expect(result.detected).toBe(true)
      expect(result.databaseUrls).toContain('https://my-app-default-rtdb.firebaseio.com')
      expect(result.projectIds).toContain('my-app')
      expect(result.storageBuckets).toContain('my-app.appspot.com')
      expect(result.collectionNames).toContain('users')
      expect(result.collectionNames).toContain('orders')
    })
  })

  describe('discoverStorageBuckets', () => {
    it('discovers S3 and GCS bucket URLs', () => {
      const code = `
        const s3Virtual = "https://my-assets-bucket.s3.us-east-1.amazonaws.com/logo.png";
        const s3Path = "https://s3.amazonaws.com/company-backups/archive.zip";
        const gcsPath = "https://storage.googleapis.com/public-media-store/image.webp";
        const gcsVirtual = "https://cdn-vault.storage.googleapis.com/bundle.js";
      `

      const result = discoverStorageBuckets(code)
      expect(result.s3Buckets.some(b => b.bucketName === 'my-assets-bucket')).toBe(true)
      expect(result.s3Buckets.some(b => b.bucketName === 'company-backups')).toBe(true)
      expect(result.gcsBuckets.some(b => b.bucketName === 'public-media-store')).toBe(true)
      expect(result.gcsBuckets.some(b => b.bucketName === 'cdn-vault')).toBe(true)
    })
  })

  describe('discoverBaas', () => {
    it('returns empty collections when no BaaS signatures are present', () => {
      const result = discoverBaas('<html><body><h1>Hello World</h1></body></html>', [
        'console.log("no baas here");',
      ])
      expect(result.supabase.detected).toBe(false)
      expect(result.firebase.detected).toBe(false)
      expect(result.storage.s3Buckets).toHaveLength(0)
    })
  })
})

