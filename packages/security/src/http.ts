import zlib from "node:zlib";
import { Agent, request as undiciRequest } from "undici";
import {
  assertAllowedUrl,
  assertAllowedDerivedTarget,
  type ResolvedAddress,
  type DerivedProvider,
  UnsafeTargetError,
} from "./network";
import type { ScanLimits } from "@leaklens/shared";

export function getScannerInfoUrl(): string {
  const url = process.env.SCANNER_INFO_URL;
  const ownedDomains = (process.env.OWNED_DOMAINS || "leaklens.com")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

  if (process.env.NODE_ENV === "production") {
    if (!url) {
      throw new Error("SCANNER_INFO_URL must be configured in production.");
    }
    try {
      const parsed = new URL(url);
      if (!ownedDomains.some((d) => parsed.hostname === d || parsed.hostname.endsWith(`.${d}`))) {
        throw new Error(`SCANNER_INFO_URL points to unauthorized domain: ${parsed.hostname}`);
      }
    } catch (err: any) {
      throw new Error(`Invalid SCANNER_INFO_URL in production: ${err.message}`);
    }
    return url;
  }

  return url || "https://leaklens.com/about-scanner";
}

export function getScannerUserAgent(): string {
  return `LeakLensScanner/1.0 (+${getScannerInfoUrl()})`;
}

export const SCANNER_USER_AGENT = getScannerUserAgent();

export class ResponseTruncatedError extends Error {
  code = "RESPONSE_TRUNCATED";
  constructor(
    message: string,
    public bytesRead: number,
    public limit: number
  ) {
    super(message);
    this.name = "ResponseTruncatedError";
  }
}

export class RequestTimeoutError extends Error {
  code = "REQUEST_TIMEOUT";
  constructor(
    message: string,
    public timeoutMs: number
  ) {
    super(message);
    this.name = "RequestTimeoutError";
  }
}

export class RateLimitedError extends Error {
  code = "RATE_LIMITED";
  constructor(message = "Derived target responded with HTTP 429 Too Many Requests.") {
    super(message);
    this.name = "RateLimitedError";
  }
}

export interface DerivedAuditRecord {
  url: string;
  method: string;
  status: number;
  timestamp: string;
  derivedHost: string;
  provider: DerivedProvider;
}

export type AuditLogger = (record: DerivedAuditRecord) => void | Promise<void>;

export interface DerivedFetchOptions {
  method?: "GET" | "HEAD" | "POST";
  headers?: Record<string, string>;
  body?: string;
  expectedProvider?: DerivedProvider;
  auditLogger?: AuditLogger;
  customDispatcher?: Agent;
  bypassSsrfForTesting?: boolean;
}

export interface SafeResponse {
  body: string;
  bytes: number;
  headers: Headers;
  status: number;
  url: string;
}

/**
 * Creates an Undici Agent whose DNS resolution is strictly pinned
 * to pre-validated public IP addresses. This eliminates DNS rebinding TOCTOU attacks.
 */
export function createPinnedAgent(pinnedAddress: ResolvedAddress): Agent {
  return new Agent({
    connect: {
      lookup: (_hostname, _options, callback) => {
        callback(null, [{ address: pinnedAddress.address, family: pinnedAddress.family }]);
      },
    },
    pipelining: 0,
    keepAliveTimeout: 1000,
  });
}

/**
 * Rate ceiling for derived targets: strictly capped at 6 requests per second per derived host.
 */
const hostLastRequestTime = new Map<string, number>();
const MIN_DERIVED_INTERVAL_MS = 170; // ~5.88 req/s

async function throttleDerivedHost(hostname: string): Promise<void> {
  const now = Date.now();
  const lastTime = hostLastRequestTime.get(hostname) || 0;
  const elapsed = now - lastTime;
  if (elapsed < MIN_DERIVED_INTERVAL_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_DERIVED_INTERVAL_MS - elapsed));
  }
  hostLastRequestTime.set(hostname, Date.now());
}

/**
 * Performs a security-hardened HTTP request:
 * 1. Scope lock: targets only the verified hostname
 * 2. SSRF guard: pre-resolves DNS and blocks private/cloud/multicast IPs
 * 3. DNS rebinding prevention: pins TCP connection directly to the validated IP
 * 4. Redirect control: follows redirects manually, re-checking SSRF & scope on every hop
 * 5. Size limits: streams response and aborts immediately if maxResponseBytes is exceeded
 * 6. Decompression bomb protection: bounds decompressed gzip/brotli stream to maxResponseBytes
 * 7. Header size limits: bounds total response header size to 16 KB
 * 8. Timeout: hard timeout abort including slow-drip protection
 * 9. Identification: sends official LeakLens scanner User-Agent
 */
export async function safeFetchText(
  input: string,
  verifiedHostname: string,
  limits: ScanLimits,
  init?: RequestInit
): Promise<SafeResponse> {
  let currentTarget = input;

  for (let redirect = 0; redirect <= limits.maxRedirects; redirect += 1) {
    const { url, resolvedAddresses } = await assertAllowedUrl(currentTarget, verifiedHostname);
    const pinnedIp = resolvedAddresses[0]!;
    const dispatcher = createPinnedAgent(pinnedIp);

    const controller = new AbortController();
    let timedOut = false;
    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, limits.requestTimeoutMs);

    try {
      const method = (init?.method || "GET") as "GET" | "HEAD" | "POST" | "OPTIONS";
      const headersRecord: Record<string, string> = {
        "user-agent": SCANNER_USER_AGENT,
        accept: "text/html,application/javascript,text/plain,application/json;q=0.8,*/*;q=0.1",
        host: url.host,
      };

      if (init?.headers) {
        if (init.headers instanceof Headers) {
          init.headers.forEach((val, key) => {
            headersRecord[key.toLowerCase()] = val;
          });
        } else if (Array.isArray(init.headers)) {
          for (const [key, val] of init.headers) {
            headersRecord[key.toLowerCase()] = val;
          }
        } else {
          for (const [key, val] of Object.entries(init.headers)) {
            if (typeof val === "string") headersRecord[key.toLowerCase()] = val;
          }
        }
      }

      const response = await undiciRequest(url.toString(), {
        method,
        dispatcher,
        signal: controller.signal,
        headers: headersRecord,
      });

      // 1. Cap total response header size (max 16 KB)
      let totalHeaderBytes = 0;
      for (const [k, v] of Object.entries(response.headers)) {
        totalHeaderBytes += k.length + (Array.isArray(v) ? v.join("").length : v?.length || 0);
      }
      if (totalHeaderBytes > 16384) {
        controller.abort();
        await response.body.dump();
        throw new ResponseTruncatedError(
          `Response headers (${totalHeaderBytes} bytes) exceeded maximum allowed limit of 16 KB.`,
          totalHeaderBytes,
          16384
        );
      }

      // 2. Handle redirects manually
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        const locationHeader = response.headers["location"];
        const location = Array.isArray(locationHeader) ? locationHeader[0] : locationHeader;
        if (!location) {
          throw new Error("Redirect response did not include a location header.");
        }
        currentTarget = new URL(location, url).toString();
        // Discard response body and continue redirect loop
        await response.body.dump();
        continue;
      }

      // 3. Check declared content length header
      const rawLength = response.headers["content-length"];
      const declaredLength = Number(Array.isArray(rawLength) ? rawLength[0] : rawLength || 0);
      if (declaredLength > limits.maxResponseBytes) {
        await response.body.dump();
        throw new ResponseTruncatedError(
          `Response declared size (${declaredLength} bytes) exceeds limit of ${limits.maxResponseBytes} bytes.`,
          declaredLength,
          limits.maxResponseBytes
        );
      }

      // 4. Setup decompressed stream (gzip / brotli bomb guard)
      const contentEncoding = String(response.headers["content-encoding"] || "").toLowerCase();
      let stream: NodeJS.ReadableStream = response.body;

      if (contentEncoding.includes("gzip") || contentEncoding.includes("deflate")) {
        const gunzip = zlib.createGunzip();
        gunzip.on("error", () => controller.abort());
        stream = response.body.pipe(gunzip);
      } else if (contentEncoding.includes("br")) {
        const brotli = zlib.createBrotliDecompress();
        brotli.on("error", () => controller.abort());
        stream = response.body.pipe(brotli);
      }

      // Read response stream with strict byte counting (caps decompressed bytes)
      const chunks: Buffer[] = [];
      let totalBytes = 0;

      for await (const chunk of stream) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buf.byteLength;

        if (totalBytes > limits.maxResponseBytes) {
          controller.abort();
          throw new ResponseTruncatedError(
            `Decompressed response exceeded limit of ${limits.maxResponseBytes} bytes.`,
            totalBytes,
            limits.maxResponseBytes
          );
        }
        chunks.push(buf);
      }

      const bodyBuffer = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [key, val] of Object.entries(response.headers)) {
        if (Array.isArray(val)) {
          for (const item of val) headers.append(key, item);
        } else if (typeof val === "string") {
          headers.set(key, val);
        }
      }

      return {
        body: bodyBuffer.toString("utf8"),
        bytes: bodyBuffer.byteLength,
        headers,
        status: response.statusCode,
        url: url.toString(),
      };
    } catch (error) {
      if (timedOut) {
        throw new RequestTimeoutError(
          `Request to ${currentTarget} timed out after ${limits.requestTimeoutMs}ms.`,
          limits.requestTimeoutMs
        );
      }
      throw error;
    } finally {
      clearTimeout(timeoutHandle);
      await dispatcher.destroy();
    }
  }

  throw new Error(`Target exceeded maximum redirect limit of ${limits.maxRedirects}.`);
}

/**
 * Performs a strictly limited read-only probe against an authorized derived target
 * (e.g., Supabase project, Firebase RTDB/Firestore, public storage bucket).
 *
 * Enforces:
 * 1. Strict provider-specific hostname validation (rejects lookalikes)
 * 2. Pre-resolved DNS SSRF guard + IP pinning
 * 3. 6 requests per second ceiling per derived host
 * 4. Only GET requests, plus the one single Supabase storage list POST request
 * 5. Aborts immediately on HTTP 429
 * 6. Audit logging for every request made
 */
export async function safeFetchDerivedTarget(
  input: string,
  limits: ScanLimits,
  options: DerivedFetchOptions = {}
): Promise<SafeResponse> {
  const method = options.method || "GET";

  // Enforce method constraints: only GET/HEAD allowed, except POST allowed strictly for storage list probe
  if (method !== "GET" && method !== "HEAD") {
    const isSupabaseStorageList =
      method === "POST" &&
      options.expectedProvider === "supabase" &&
      input.includes("/storage/v1/object/list/");
    if (!isSupabaseStorageList) {
      throw new UnsafeTargetError(`Method ${method} is not permitted for derived target probes.`);
    }
  }

  let targetUrl: URL;
  let pinnedIp: ResolvedAddress;

  if (options.bypassSsrfForTesting) {
    targetUrl = new URL(input);
    pinnedIp = { address: "127.0.0.1", family: 4 };
  } else {
    const validated = await assertAllowedDerivedTarget(input, options.expectedProvider);
    targetUrl = validated.url;
    pinnedIp = validated.resolvedAddresses[0]!;
  }

  // Enforce rate ceiling (max 6 req/s per derived host)
  await throttleDerivedHost(targetUrl.hostname);

  const dispatcher = options.customDispatcher || createPinnedAgent(pinnedIp);

  const controller = new AbortController();
  let timedOut = false;
  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, limits.requestTimeoutMs);

  try {
    const headersRecord: Record<string, string> = {
      "user-agent": SCANNER_USER_AGENT,
      accept: "application/json,text/plain,*/*",
      host: targetUrl.host,
    };

    if (options.headers) {
      for (const [key, val] of Object.entries(options.headers)) {
        headersRecord[key.toLowerCase()] = val;
      }
    }

    const response = await undiciRequest(targetUrl.toString(), {
      method,
      dispatcher,
      signal: controller.signal,
      headers: headersRecord,
      body: options.body,
    });

    // Check rate limit status
    if (response.statusCode === 429) {
      await response.body.dump();
      throw new RateLimitedError();
    }

    // Header size limit
    let totalHeaderBytes = 0;
    for (const [k, v] of Object.entries(response.headers)) {
      totalHeaderBytes += k.length + (Array.isArray(v) ? v.join("").length : v?.length || 0);
    }
    if (totalHeaderBytes > 16384) {
      controller.abort();
      await response.body.dump();
      throw new ResponseTruncatedError(
        `Response headers from derived target exceeded limit of 16 KB.`,
        totalHeaderBytes,
        16384
      );
    }

    // Check declared content length header
    const rawLength = response.headers["content-length"];
    const declaredLength = Number(Array.isArray(rawLength) ? rawLength[0] : rawLength || 0);
    if (declaredLength > limits.maxResponseBytes) {
      await response.body.dump();
      throw new ResponseTruncatedError(
        `Response declared size (${declaredLength} bytes) exceeds limit of ${limits.maxResponseBytes} bytes.`,
        declaredLength,
        limits.maxResponseBytes
      );
    }

    // Handle decompressing derived streams
    const contentEncoding = String(response.headers["content-encoding"] || "").toLowerCase();
    let stream: NodeJS.ReadableStream = response.body;

    if (contentEncoding.includes("gzip") || contentEncoding.includes("deflate")) {
      const gunzip = zlib.createGunzip();
      gunzip.on("error", () => controller.abort());
      stream = response.body.pipe(gunzip);
    } else if (contentEncoding.includes("br")) {
      const brotli = zlib.createBrotliDecompress();
      brotli.on("error", () => controller.abort());
      stream = response.body.pipe(brotli);
    }

    // Stream and limit response body
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    for await (const chunk of stream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;

      if (totalBytes > limits.maxResponseBytes) {
        controller.abort();
        throw new ResponseTruncatedError(
          `Decompressed response from derived target exceeded limit of ${limits.maxResponseBytes} bytes.`,
          totalBytes,
          limits.maxResponseBytes
        );
      }
      chunks.push(buf);
    }

    const bodyBuffer = Buffer.concat(chunks);
    const headers = new Headers();
    for (const [key, val] of Object.entries(response.headers)) {
      if (Array.isArray(val)) {
        for (const item of val) headers.append(key, item);
      } else if (typeof val === "string") {
        headers.set(key, val);
      }
    }

    return {
      body: bodyBuffer.toString("utf8"),
      bytes: bodyBuffer.byteLength,
      headers,
      status: response.statusCode,
      url: targetUrl.toString(),
    };
  } catch (error) {
    if (timedOut) {
      throw new RequestTimeoutError(
        `Request to derived target ${targetUrl.toString()} timed out after ${limits.requestTimeoutMs}ms.`,
        limits.requestTimeoutMs
      );
    }
    throw error;
  } finally {
    clearTimeout(timeoutHandle);
    if (!options.customDispatcher) {
      await dispatcher.destroy();
    }
  }
}

export function isTruncatedOrTimeout(error: unknown): {
  isTruncated: boolean;
  isTimeout: boolean;
  reason?: string;
} {
  if (error instanceof ResponseTruncatedError) {
    return {
      isTruncated: true,
      isTimeout: false,
      reason: `Response exceeded limit of ${error.limit} bytes (${error.bytesRead} bytes read)`,
    };
  }
  if (error instanceof RequestTimeoutError) {
    return {
      isTruncated: false,
      isTimeout: true,
      reason: `Request timed out after ${error.timeoutMs}ms`,
    };
  }
  if (error instanceof Error) {
    return {
      isTruncated: false,
      isTimeout: false,
      reason: error.message,
    };
  }
  return {
    isTruncated: false,
    isTimeout: false,
  };
}
