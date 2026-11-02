import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');
const port = parseInt(process.env.PORT || '8443', 10);

if (!fs.existsSync(distDir)) {
  console.error('dist directory not found. Please build the web application first.');
  process.exit(1);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

// Patterns matching rewrites in vercel.json
const REWRITE_PATTERNS = [
  /^\/dashboard(\/.*)?$/,
  /^\/scans(\/.*)?$/,
  /^\/apps(\/.*)?$/,
  /^\/settings(\/.*)?$/,
  /^\/auth(\/.*)?$/,
  /^\/verify(\/.*)?$/,
  /^\/blog\/[^/]+$/,
];

const NOINDEX_PATTERNS = [
  /^\/badge\/.*\.svg$/,
  /^\/dashboard(\/.*)?$/,
  /^\/scans(\/.*)?$/,
  /^\/apps(\/.*)?$/,
  /^\/settings(\/.*)?$/,
  /^\/auth(\/.*)?$/,
  /^\/verify(\/.*)?$/,
];

function sendFile(res, filePath, statusCode = 200, extraHeaders = {}) {
  try {
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = fs.readFileSync(filePath);

    res.writeHead(statusCode, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      ...extraHeaders,
    });
    res.end(content);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal Server Error');
  }
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let pathname = decodeURIComponent(parsedUrl.pathname);

  // Security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');

  // Check noindex patterns
  if (NOINDEX_PATTERNS.some((p) => p.test(pathname))) {
    res.setHeader('X-Robots-Tag', 'noindex');
  }

  // 1. Direct file resolution (e.g. /favicon.svg, /assets/..., /robots.txt)
  let directFilePath = path.join(distDir, pathname);
  if (fs.existsSync(directFilePath) && fs.statSync(directFilePath).isFile()) {
    return sendFile(res, directFilePath, 200);
  }

  // 2. Clean URLs resolution (e.g. /coverage -> dist/coverage/index.html or dist/coverage.html)
  let cleanHtmlPath = path.join(distDir, `${pathname}.html`);
  if (fs.existsSync(cleanHtmlPath) && fs.statSync(cleanHtmlPath).isFile()) {
    return sendFile(res, cleanHtmlPath, 200);
  }

  let cleanDirPath = path.join(distDir, pathname, 'index.html');
  if (fs.existsSync(cleanDirPath) && fs.statSync(cleanDirPath).isFile()) {
    return sendFile(res, cleanDirPath, 200);
  }

  // 3. Known SPA Client Rewrites (from vercel.json)
  if (REWRITE_PATTERNS.some((p) => p.test(pathname))) {
    const spaIndex = path.join(distDir, 'index.html');
    return sendFile(res, spaIndex, 200);
  }

  // 4. Unknown routes -> 404 Not Found with real HTTP status 404
  const notFoundPath = path.join(distDir, '404.html');
  if (fs.existsSync(notFoundPath)) {
    return sendFile(res, notFoundPath, 404, { 'X-Robots-Tag': 'noindex' });
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('404 Not Found');
});

server.listen(port, '0.0.0.0', () => {
  console.log(`LeakLens SEO & SPA Preview Server listening on http://localhost:${port}`);
  console.log(`Applying cleanUrls, exact vercel.json rewrites, and genuine HTTP 404 responses.`);
});

