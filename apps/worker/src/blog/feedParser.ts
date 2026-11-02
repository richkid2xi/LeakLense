/**
 * Zero-dependency, secure RSS 2.0, Atom, and JSON Feed Parser.
 *
 * Implements strict XML entity handling without DTD expansion (immune to XXE & XML bombs),
 * strips all dangerous HTML tags, and extracts normalized candidate records.
 */

export interface ParsedFeedItem {
  title: string;
  canonicalUrl: string;
  publishedAt: Date;
  summary: string;
  content: string;
  guid?: string;
  categories: string[];
}

export interface ParsedFeed {
  title: string;
  homepage?: string;
  items: ParsedFeedItem[];
}

/**
 * Decodes standard XML and HTML entities and strips CDATA wrappers.
 */
export function sanitizeText(text: string): string {
  if (!text || typeof text !== "string") return "";

  // Unwrap CDATA blocks
  let unescaped = text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1");

  // Strip all HTML/XML tags
  unescaped = unescaped.replace(/<[^>]+>/g, " ");

  // Decode entities
  unescaped = unescaped
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCharCode(parseInt(dec, 10));
      } catch {
        return "";
      }
    });

  // Consolidate whitespace
  return unescaped.replace(/\s+/g, " ").trim();
}

/**
 * Extracts inner content of an XML tag, ignoring attributes.
 */
function extractTagContent(xml: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = xml.match(regex);
  return match ? match[1]?.trim() || "" : "";
}

/**
 * Extracts all matching tag contents (e.g. all <category> tags).
 */
function extractAllTags(xml: string, tagName: string): string[] {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "gi");
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    if (match[1]) results.push(sanitizeText(match[1]));
  }
  return results;
}

/**
 * Extracts Atom href attribute: <link href="..." rel="alternate"/>
 */
function extractAtomLink(entryXml: string): string {
  // Look for alternate link or link without rel
  const altMatch = entryXml.match(/<link\s+[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i);
  if (altMatch?.[1]) return altMatch[1].trim();

  const hrefMatch = entryXml.match(/<link\s+[^>]*href=["']([^"']+)["']/i);
  if (hrefMatch?.[1]) return hrefMatch[1].trim();

  // Fallback to text link if <link>http...</link>
  const textLink = extractTagContent(entryXml, "link");
  if (textLink.startsWith("http")) return textLink.trim();

  return "";
}

/**
 * Parses RSS 2.0 XML.
 */
export function parseRssFeed(xml: string): ParsedFeed {
  const feedTitle = sanitizeText(extractTagContent(xml, "title"));
  const homepage = extractTagContent(xml, "link");

  const items: ParsedFeedItem[] = [];
  const itemMatches = xml.match(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi) || [];

  for (const itemXml of itemMatches) {
    const rawTitle = extractTagContent(itemXml, "title");
    const rawLink = extractTagContent(itemXml, "link");
    const rawPubDate = extractTagContent(itemXml, "pubDate") || extractTagContent(itemXml, "dc:date");
    const rawDesc = extractTagContent(itemXml, "description");
    const rawContent = extractTagContent(itemXml, "content:encoded") || rawDesc;
    const guid = extractTagContent(itemXml, "guid");
    const categories = extractAllTags(itemXml, "category");

    const title = sanitizeText(rawTitle);
    const canonicalUrl = rawLink.trim();
    if (!title || !canonicalUrl) continue;

    // Strict publication date: must be present and parseable, otherwise drop item
    if (!rawPubDate) continue;
    const publishedAt = new Date(rawPubDate);
    if (isNaN(publishedAt.getTime())) continue;

    items.push({
      title,
      canonicalUrl,
      publishedAt,
      summary: sanitizeText(rawDesc),
      content: sanitizeText(rawContent),
      guid: guid ? sanitizeText(guid) : undefined,
      categories,
    });
  }

  return {
    title: feedTitle,
    homepage: homepage.startsWith("http") ? homepage.trim() : undefined,
    items,
  };
}

/**
 * Parses Atom 1.0 XML.
 */
export function parseAtomFeed(xml: string): ParsedFeed {
  const feedTitle = sanitizeText(extractTagContent(xml, "title"));
  const items: ParsedFeedItem[] = [];
  const entryMatches = xml.match(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi) || [];

  for (const entryXml of entryMatches) {
    const rawTitle = extractTagContent(entryXml, "title");
    const canonicalUrl = extractAtomLink(entryXml);
    const rawPublished =
      extractTagContent(entryXml, "published") ||
      extractTagContent(entryXml, "updated");
    const rawSummary = extractTagContent(entryXml, "summary");
    const rawContent = extractTagContent(entryXml, "content") || rawSummary;
    const id = extractTagContent(entryXml, "id");
    const categories = extractAllTags(entryXml, "category");

    const title = sanitizeText(rawTitle);
    if (!title || !canonicalUrl) continue;

    // Strict publication date: must be present and parseable, otherwise drop item
    if (!rawPublished) continue;
    const publishedAt = new Date(rawPublished);
    if (isNaN(publishedAt.getTime())) continue;

    items.push({
      title,
      canonicalUrl,
      publishedAt,
      summary: sanitizeText(rawSummary),
      content: sanitizeText(rawContent),
      guid: id ? sanitizeText(id) : undefined,
      categories,
    });
  }

  return {
    title: feedTitle,
    items,
  };
}

/**
 * Parses CISA Known Exploited Vulnerabilities (KEV) JSON feed.
 */
export function parseCisaKevJson(jsonText: string): ParsedFeed {
  try {
    const data = JSON.parse(jsonText);
    const vulnerabilities = Array.isArray(data?.vulnerabilities) ? data.vulnerabilities : [];

    const items: ParsedFeedItem[] = [];
    for (const v of vulnerabilities) {
      if (!v?.dateAdded) continue;
      const dateAdded = new Date(v.dateAdded);
      if (isNaN(dateAdded.getTime())) continue;

      const cveID = String(v.cveID || "CVE-UNKNOWN");
      const vendorProject = String(v.vendorProject || "");
      const product = String(v.product || "");
      const vulnName = String(v.vulnerabilityName || "");
      const shortDesc = String(v.shortDescription || "");

      items.push({
        title: `${cveID}: ${vendorProject} ${product} - ${vulnName}`,
        canonicalUrl: `https://nvd.nist.gov/vuln/detail/${cveID}`,
        publishedAt: dateAdded,
        summary: shortDesc,
        content: `CISA Known Exploited Vulnerability. Vendor: ${vendorProject}, Product: ${product}. Description: ${shortDesc}. Required Action: ${v.requiredAction || "Apply vendor updates"}`,
        guid: cveID,
        categories: [vendorProject, product, "cve", "known-exploited"].filter(Boolean),
      });
    }

    return {
      title: "CISA Known Exploited Vulnerabilities Catalog",
      homepage: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
      items,
    };
  } catch (err: any) {
    throw new Error(`Failed to parse CISA KEV JSON feed: ${err.message}`);
  }
}

/**
 * Autodetects format (RSS, Atom, JSON) and parses feed string.
 */
export function parseFeed(content: string): ParsedFeed {
  const trimmed = content.trim();
  if (trimmed.startsWith("{")) {
    return parseCisaKevJson(trimmed);
  }
  if (trimmed.includes("<feed") || trimmed.includes("http://www.w3.org/2005/Atom")) {
    return parseAtomFeed(trimmed);
  }
  return parseRssFeed(trimmed);
}
