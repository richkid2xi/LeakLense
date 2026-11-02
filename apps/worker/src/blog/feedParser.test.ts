import { describe, it, expect } from "vitest";
import { parseRssFeed, parseAtomFeed, parseCisaKevJson, parseFeed, sanitizeText } from "./feedParser";

describe("Feed Parser (Zero-dependency, Secure)", () => {
  it("sanitizes HTML tags, script injections, and unwraps CDATA", () => {
    const dirty = '<![CDATA[<h3>Critical <script>alert("xss")</script> Exposure</h3>]]> &amp; More';
    const clean = sanitizeText(dirty);
    expect(clean).toBe('Critical alert("xss") Exposure & More');
    expect(clean).not.toContain("<script>");
    expect(clean).not.toContain("<h3>");
  });

  it("parses RSS 2.0 XML feed correctly", () => {
    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>GitGuardian Blog</title>
    <link>https://blog.gitguardian.com</link>
    <item>
      <title><![CDATA[Leaked API Keys in LLMs: How AI Agents Expose Secrets]]></title>
      <link>https://blog.gitguardian.com/leaked-api-keys-in-llms/</link>
      <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate>
      <description><![CDATA[Comprehensive research on hardcoded API tokens in prompt workflows.]]></description>
      <category>Secrets</category>
      <category>AI Security</category>
    </item>
  </channel>
</rss>`;

    const parsed = parseRssFeed(rssXml);
    expect(parsed.title).toBe("GitGuardian Blog");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]!.title).toBe("Leaked API Keys in LLMs: How AI Agents Expose Secrets");
    expect(parsed.items[0]!.canonicalUrl).toBe("https://blog.gitguardian.com/leaked-api-keys-in-llms/");
    expect(parsed.items[0]!.categories).toEqual(["Secrets", "AI Security"]);
    expect(parsed.items[0]!.summary).toBe("Comprehensive research on hardcoded API tokens in prompt workflows.");
  });

  it("parses Atom 1.0 XML feed correctly", () => {
    const atomXml = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Vercel Changelog</title>
  <entry>
    <title>Security Update: Sandboxed Server Actions</title>
    <link href="https://vercel.com/changelog/security-update-sandboxed-actions" rel="alternate" />
    <published>2026-11-01T15:30:00Z</published>
    <summary>Enhanced boundary isolation for server actions in Next.js applications.</summary>
    <category term="security" />
  </entry>
</feed>`;

    const parsed = parseAtomFeed(atomXml);
    expect(parsed.title).toBe("Vercel Changelog");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]!.title).toBe("Security Update: Sandboxed Server Actions");
    expect(parsed.items[0]!.canonicalUrl).toBe("https://vercel.com/changelog/security-update-sandboxed-actions");
    expect(parsed.items[0]!.summary).toBe("Enhanced boundary isolation for server actions in Next.js applications.");
  });

  it("parses CISA KEV JSON feed correctly", () => {
    const cisaJson = JSON.stringify({
      title: "CISA Catalog",
      vulnerabilities: [
        {
          cveID: "CVE-2026-1234",
          vendorProject: "ExampleCorp",
          product: "CloudConnector",
          vulnerabilityName: "Authentication Bypass in Admin API",
          dateAdded: "2026-11-02",
          shortDescription: "Unauthenticated attacker can bypass API token verification.",
          requiredAction: "Upgrade to version 3.2.1 immediately.",
        },
      ],
    });

    const parsed = parseCisaKevJson(cisaJson);
    expect(parsed.title).toBe("CISA Known Exploited Vulnerabilities Catalog");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]!.title).toContain("CVE-2026-1234: ExampleCorp CloudConnector");
    expect(parsed.items[0]!.canonicalUrl).toBe("https://nvd.nist.gov/vuln/detail/CVE-2026-1234");
    expect(parsed.items[0]!.summary).toContain("Unauthenticated attacker can bypass API token verification.");
  });

  it("autodetects format cleanly via parseFeed", () => {
    const jsonFeed = '{"vulnerabilities": []}';
    expect(parseFeed(jsonFeed).title).toBe("CISA Known Exploited Vulnerabilities Catalog");

    const rssFeed = '<rss><channel><title>RSS</title></channel></rss>';
    expect(parseFeed(rssFeed).title).toBe("RSS");

    const atomFeed = '<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title></feed>';
    expect(parseFeed(atomFeed).title).toBe("Atom");
  });
});
