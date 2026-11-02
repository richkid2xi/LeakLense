import { parseFeed, type ParsedFeed } from "./feedParser";
import { assertAllowedUrl, SCANNER_USER_AGENT, normaliseTarget } from "@leaklens/security";

export interface FeedFetchResult {
  notModified?: boolean;
  feed?: ParsedFeed;
  etag?: string | null;
  lastModified?: string | null;
  statusCode: number;
}

const hostLastRequestMap = new Map<string, number>();
const HOST_THROTTLE_MS = 1000; // strictly 1 request per second per host

async function throttleHost(hostname: string): Promise<void> {
  const now = Date.now();
  const last = hostLastRequestMap.get(hostname) || 0;
  const elapsed = now - last;
  if (elapsed < HOST_THROTTLE_MS) {
    const delay = HOST_THROTTLE_MS - elapsed;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  hostLastRequestMap.set(hostname, Date.now());
}

export async function fetchFeed(
  feedUrl: string,
  options: {
    etag?: string | null;
    lastModified?: string | null;
    timeoutMs?: number;
    mockFetch?: typeof fetch;
  } = {}
): Promise<FeedFetchResult> {
  const normalized = normaliseTarget(feedUrl);
  const hostname = normalized.hostname;

  // SSRF guard: ensure host resolves to safe non-private IPs (unless test harness)
  if (process.env.NODE_ENV !== "test" || process.env.LEAKLENS_TEST_ALLOW_LOCAL_HARNESS !== "true") {
    await assertAllowedUrl(feedUrl, hostname);
  }

  // Rate limiter: 1 req/sec per host
  await throttleHost(hostname);

  const headers: Record<string, string> = {
    "User-Agent": SCANNER_USER_AGENT,
    Accept: "application/rss+xml, application/atom+xml, application/json, text/xml;q=0.9, */*;q=0.5",
  };

  if (options.etag) {
    headers["If-None-Match"] = options.etag;
  }
  if (options.lastModified) {
    headers["If-Modified-Since"] = options.lastModified;
  }

  const fetchImpl = options.mockFetch || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 10000);

  try {
    const res = await fetchImpl(feedUrl, {
      method: "GET",
      headers,
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (res.status === 304) {
      return {
        notModified: true,
        statusCode: 304,
        etag: options.etag,
        lastModified: options.lastModified,
      };
    }

    if (res.status === 429) {
      const retryAfter = res.headers.get("retry-after");
      throw new Error(`Rate limited (429) by ${hostname}. Retry-After: ${retryAfter || "unknown"}`);
    }

    if (!res.ok) {
      throw new Error(`HTTP error ${res.status} ${res.statusText} fetching feed from ${feedUrl}`);
    }

    const text = await res.text();
    const parsed = parseFeed(text);

    return {
      feed: parsed,
      statusCode: res.status,
      etag: res.headers.get("etag"),
      lastModified: res.headers.get("last-modified"),
    };
  } finally {
    clearTimeout(timer);
  }
}

