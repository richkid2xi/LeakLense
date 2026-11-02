import { describe, expect, it } from "vitest";
import {
  VERIFICATION_DNS_SUBDOMAIN,
  VERIFICATION_DNS_PREFIX,
  VERIFICATION_META_NAME,
  VERIFICATION_FILE_PATH,
  VERIFICATION_FILE_PREFIX,
  VERIFICATION_EXPIRY_DAYS,
  VERIFICATION_CHALLENGE_HOURS,
  normalizeVerificationMethod,
} from "./verification";
import * as fs from "node:fs";
import * as path from "node:path";

describe("Verification Canonical Constants", () => {
  it("defines immutable canonical literals for verification methods", () => {
    expect(VERIFICATION_DNS_SUBDOMAIN).toBe("_leaklens");
    expect(VERIFICATION_DNS_PREFIX).toBe("leaklens-verification=");
    expect(VERIFICATION_META_NAME).toBe("leaklens-verification");
    expect(VERIFICATION_FILE_PATH).toBe("/.well-known/leaklens.txt");
    expect(VERIFICATION_FILE_PREFIX).toBe("leaklens-verification=");
    expect(VERIFICATION_EXPIRY_DAYS).toBe(30);
    expect(VERIFICATION_CHALLENGE_HOURS).toBe(24);
  });

  it("normalizes method aliases to canonical types", () => {
    expect(normalizeVerificationMethod("dns")).toBe("dns_txt");
    expect(normalizeVerificationMethod("dns_txt")).toBe("dns_txt");
    expect(normalizeVerificationMethod("meta")).toBe("meta_tag");
    expect(normalizeVerificationMethod("meta_tag")).toBe("meta_tag");
    expect(normalizeVerificationMethod("file")).toBe("file");
    expect(() => normalizeVerificationMethod("unknown")).toThrow();
  });

  it("fails if UI component literals or manual diverge from shared constants", () => {
    const modalPath = path.resolve(__dirname, "../../../apps/web/src/components/modals/VerificationModal.tsx");
    if (fs.existsSync(modalPath)) {
      const modalContent = fs.readFileSync(modalPath, "utf8");
      expect(modalContent).toContain(VERIFICATION_DNS_SUBDOMAIN);
      expect(modalContent).toContain(VERIFICATION_FILE_PATH);
    }

    const manualPath = path.resolve(__dirname, "../../../docs/manual.md");
    if (fs.existsSync(manualPath)) {
      const manualContent = fs.readFileSync(manualPath, "utf8");
      expect(manualContent).toContain(VERIFICATION_DNS_SUBDOMAIN);
      expect(manualContent).toContain(VERIFICATION_DNS_PREFIX);
      expect(manualContent).toContain(VERIFICATION_META_NAME);
      expect(manualContent).toContain(VERIFICATION_FILE_PATH);
    }
  });
});

