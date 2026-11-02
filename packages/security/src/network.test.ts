import { describe, expect, it, afterEach } from "vitest";
import {
  isBlockedAddress,
  normaliseTarget,
  UnsafeTargetError,
  classifyDerivedHost,
  assertAllowedDerivedTarget,
  isTestHarnessOverrideActive,
  assertPublicHostname,
} from "./network";

describe("normaliseTarget", () => {
  it("normalises standard public URLs", () => {
    expect(normaliseTarget("https://Example.com/test").toString()).toBe("https://example.com/test");
    expect(normaliseTarget("example.com").toString()).toBe("https://example.com/");
  });

  it("rejects non-standard ports", () => {
    expect(() => normaliseTarget("https://example.com:8443")).toThrow(UnsafeTargetError);
    expect(() => normaliseTarget("http://example.com:8080")).toThrow(UnsafeTargetError);
  });

  it("rejects userinfo / credential tricks", () => {
    expect(() => normaliseTarget("https://user:pass@example.com")).toThrow(UnsafeTargetError);
    expect(() => normaliseTarget("http://good@evil.com")).toThrow(UnsafeTargetError);
  });

  it("rejects integer, decimal, octal and hex IP hostnames", () => {
    // 2130706433 is decimal for 127.0.0.1
    expect(() => normaliseTarget("http://2130706433")).toThrow(UnsafeTargetError);
    expect(() => normaliseTarget("http://0x7f000001")).toThrow(UnsafeTargetError);
    expect(() => normaliseTarget("http://0177.0.0.1")).toThrow(UnsafeTargetError);
  });

  it("rejects non-public single-word hostnames", () => {
    expect(() => normaliseTarget("http://localhost")).toThrow(UnsafeTargetError);
    expect(() => normaliseTarget("http://intranet")).toThrow(UnsafeTargetError);
  });
});

describe("isBlockedAddress", () => {
  it("blocks private IPv4 ranges", () => {
    expect(isBlockedAddress("127.0.0.1")).toBe(true);
    expect(isBlockedAddress("10.0.0.1")).toBe(true);
    expect(isBlockedAddress("172.16.0.1")).toBe(true);
    expect(isBlockedAddress("172.31.255.255")).toBe(true);
    expect(isBlockedAddress("192.168.1.1")).toBe(true);
    expect(isBlockedAddress("169.254.169.254")).toBe(true); // Cloud metadata
    expect(isBlockedAddress("100.64.0.1")).toBe(true); // CGNAT
    expect(isBlockedAddress("0.0.0.0")).toBe(true);
    expect(isBlockedAddress("224.0.0.1")).toBe(true); // Multicast
  });

  it("allows routable public IPv4 addresses", () => {
    expect(isBlockedAddress("93.184.216.34")).toBe(false); // example.com
    expect(isBlockedAddress("1.1.1.1")).toBe(false);
    expect(isBlockedAddress("8.8.8.8")).toBe(false);
  });

  it("blocks private IPv6 ranges", () => {
    expect(isBlockedAddress("::1")).toBe(true);
    expect(isBlockedAddress("::")).toBe(true);
    expect(isBlockedAddress("fc00::1")).toBe(true);
    expect(isBlockedAddress("fd12:3456:789a::1")).toBe(true);
    expect(isBlockedAddress("fe80::1")).toBe(true);
    expect(isBlockedAddress("ff02::1")).toBe(true); // IPv6 Multicast
    expect(isBlockedAddress("64:ff9b::192.0.2.1")).toBe(true); // NAT64 prefix
    expect(isBlockedAddress("2002:c000:0201::")).toBe(true); // 6to4 relay
    expect(isBlockedAddress("2001:0000:4136:e378:8000:63bf:3fff:fdd2")).toBe(true); // Teredo tunneling
    expect(isBlockedAddress("2001:0:4136:e378:8000:63bf:3fff:fdd2")).toBe(true);
    expect(isBlockedAddress("2001:db8::1")).toBe(true); // Documentation
    expect(isBlockedAddress("2001:2::1")).toBe(true); // Benchmarking
    expect(isBlockedAddress("100::1")).toBe(true); // Discard prefix
    expect(isBlockedAddress("::10.0.0.1")).toBe(true); // IPv4-compatible (deprecated)
  });

  it("strictly enforces that test harness override cannot be active in production", () => {
    const origEnv = process.env.NODE_ENV;
    const origFlag = process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS;
    try {
      process.env.NODE_ENV = "production";
      process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS = "true";
      expect(isTestHarnessOverrideActive()).toBe(false);
      expect(isBlockedAddress("127.0.0.1")).toBe(true);
      expect(isBlockedAddress("::1")).toBe(true);
    } finally {
      process.env.NODE_ENV = origEnv;
      process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS = origFlag;
    }
  });

  it("blocks IPv4-mapped IPv6 addresses targeting private networks", () => {
    expect(isBlockedAddress("::ffff:127.0.0.1")).toBe(true);
    expect(isBlockedAddress("::ffff:10.0.0.1")).toBe(true);
    expect(isBlockedAddress("::ffff:169.254.169.254")).toBe(true);
    expect(isBlockedAddress("0:0:0:0:0:ffff:192.168.1.1")).toBe(true);
  });
});

describe("classifyDerivedHost (SSRF Guard & Pattern Enforcement)", () => {
  it("authorizes valid Supabase project hosts", () => {
    expect(classifyDerivedHost("refawcgbpqfbeabvynzc.supabase.co")).toEqual({
      allowed: true,
      provider: "supabase",
    });
    expect(classifyDerivedHost("my-project-123.supabase.co")).toEqual({
      allowed: true,
      provider: "supabase",
    });
  });

  it("strictly rejects Supabase lookalike hosts and subdomains", () => {
    expect(classifyDerivedHost("supabase.co.evil.test").allowed).toBe(false);
    expect(classifyDerivedHost("evil.supabase.co.attacker.com").allowed).toBe(false);
    expect(classifyDerivedHost("supabase.co").allowed).toBe(false); // Root host not permitted
    expect(classifyDerivedHost("my-project.supabase.in").allowed).toBe(false);
    expect(classifyDerivedHost("not-supabase.co").allowed).toBe(false);
  });

  it("authorizes valid Firebase derived targets", () => {
    expect(classifyDerivedHost("my-app-default-rtdb.firebaseio.com")).toEqual({
      allowed: true,
      provider: "firebase",
    });
    expect(classifyDerivedHost("my-app.firebasedatabase.app")).toEqual({
      allowed: true,
      provider: "firebase",
    });
    expect(classifyDerivedHost("firestore.googleapis.com")).toEqual({
      allowed: true,
      provider: "firebase",
    });
    expect(classifyDerivedHost("firebasestorage.googleapis.com")).toEqual({
      allowed: true,
      provider: "firebase",
    });
  });

  it("strictly rejects Firebase lookalike hosts", () => {
    expect(classifyDerivedHost("firebaseio.com.evil.test").allowed).toBe(false);
    expect(classifyDerivedHost("firebasedatabase.app.attacker.com").allowed).toBe(false);
    expect(classifyDerivedHost("firestore.googleapis.com.evil.com").allowed).toBe(false);
    expect(classifyDerivedHost("evil-firebaseio.com").allowed).toBe(false);
  });

  it("authorizes valid S3 and Google Cloud Storage bucket hosts", () => {
    expect(classifyDerivedHost("mybucket.s3.amazonaws.com")).toEqual({
      allowed: true,
      provider: "storage",
    });
    expect(classifyDerivedHost("mybucket.s3.us-east-1.amazonaws.com")).toEqual({
      allowed: true,
      provider: "storage",
    });
    expect(classifyDerivedHost("s3.amazonaws.com")).toEqual({
      allowed: true,
      provider: "storage",
    });
    expect(classifyDerivedHost("storage.googleapis.com")).toEqual({
      allowed: true,
      provider: "storage",
    });
    expect(classifyDerivedHost("mybucket.storage.googleapis.com")).toEqual({
      allowed: true,
      provider: "storage",
    });
  });

  it("strictly rejects S3 and GCS lookalike hosts", () => {
    expect(classifyDerivedHost("s3.amazonaws.com.evil.test").allowed).toBe(false);
    expect(classifyDerivedHost("mybucket.s3.amazonaws.com.attacker.com").allowed).toBe(false);
    expect(classifyDerivedHost("storage.googleapis.com.evil.com").allowed).toBe(false);
    expect(classifyDerivedHost("evil-s3.amazonaws.com").allowed).toBe(false);
  });
});

describe("assertAllowedDerivedTarget", () => {
  it("rejects unauthorized hostnames before network lookup", async () => {
    await expect(assertAllowedDerivedTarget("https://supabase.co.evil.test/rest/v1")).rejects.toThrow(
      UnsafeTargetError
    );
    await expect(assertAllowedDerivedTarget("https://evil.firebaseio.com.attacker.com")).rejects.toThrow(
      UnsafeTargetError
    );
    await expect(assertAllowedDerivedTarget("http://169.254.169.254/latest/meta-data")).rejects.toThrow(
      UnsafeTargetError
    );
  });

  it("rejects mismatched provider expectations", async () => {
    await expect(
      assertAllowedDerivedTarget("https://refawcgbpqfbeabvynzc.supabase.co", "firebase")
    ).rejects.toThrow(UnsafeTargetError);
  });
});

describe("Test-only Harness Override Invariance & Safety", () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origHarnessFlag = process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS;

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv;
    if (origHarnessFlag !== undefined) {
      process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS = origHarnessFlag;
    } else {
      delete process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS;
    }
  });

  it("proves override is strictly INERT in production even if test flag is set", async () => {
    process.env.NODE_ENV = "production";
    process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS = "true";

    expect(isTestHarnessOverrideActive()).toBe(false);
    expect(() => normaliseTarget("http://localhost:3000")).toThrow(UnsafeTargetError);
    expect(() => normaliseTarget("http://127.0.0.1:8080")).toThrow(UnsafeTargetError);
    expect(isBlockedAddress("127.0.0.1")).toBe(true);
    await expect(assertPublicHostname("localhost")).rejects.toThrow(UnsafeTargetError);
  });

  it("proves override is INERT when NODE_ENV is test but explicit flag is omitted", async () => {
    process.env.NODE_ENV = "test";
    delete process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS;

    expect(isTestHarnessOverrideActive()).toBe(false);
    expect(() => normaliseTarget("http://localhost:3000")).toThrow(UnsafeTargetError);
    expect(isBlockedAddress("127.0.0.1")).toBe(true);
    await expect(assertPublicHostname("localhost")).rejects.toThrow(UnsafeTargetError);
  });

  it("permits local harness resolution only when BOTH NODE_ENV=test and explicit flag are set", async () => {
    process.env.NODE_ENV = "test";
    process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS = "true";

    expect(isTestHarnessOverrideActive()).toBe(true);
    expect(normaliseTarget("http://localhost:3000").toString()).toBe("http://localhost:3000/");
    expect(isBlockedAddress("127.0.0.1")).toBe(false);
    const resolved = await assertPublicHostname("localhost");
    expect(resolved).toEqual([{ address: "127.0.0.1", family: 4 }]);
  });
});
