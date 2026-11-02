import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../../..');
const fontsDir = path.resolve(rootDir, 'scripts/fonts');
const publicDir = path.resolve(__dirname, '../public');
const ogDir = path.join(publicDir, 'og');

if (!fs.existsSync(ogDir)) {
  fs.mkdirSync(ogDir, { recursive: true });
}

// Ensure static fonts exist
const fontFiles = [
  path.join(fontsDir, 'InstrumentSerif-Regular.ttf'),
  path.join(fontsDir, 'Inter-Regular.otf'),
  path.join(fontsDir, 'Inter-Medium.otf'),
  path.join(fontsDir, 'JetBrainsMono-Regular.ttf'),
  path.join(fontsDir, 'JetBrainsMono-Medium.ttf'),
];

for (const f of fontFiles) {
  if (!fs.existsSync(f)) {
    throw new Error(`Required font file not found: ${f}. Please run font setup first.`);
  }
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Create SVG template for 1200x630 OG image in LeakLens design system
 */
function createOgSvg({ eyebrow, titleLine1, titleLine2, subtitle, chips }) {
  const chipsSvg = chips
    .map(
      (chip, idx) => `
    <g transform="translate(${80 + idx * 230}, 510)">
      <rect width="210" height="38" rx="2" fill="#FFFFFF" stroke="#D9D9D3" stroke-width="1"/>
      <text x="105" y="24" text-anchor="middle" font-family="JetBrains Mono" font-size="13" font-weight="500" fill="#0E0E0E" letter-spacing="1">${escapeXml(chip)}</text>
    </g>`
    )
    .join('');

  return `
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <pattern id="hairlineGrid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#E6E6DF" stroke-width="0.75"/>
    </pattern>
  </defs>

  <!-- Paper Background -->
  <rect width="1200" height="630" fill="#F3F3F0"/>
  <rect width="1200" height="630" fill="url(#hairlineGrid)"/>

  <!-- Outer Safe Area Border -->
  <rect x="44" y="44" width="1112" height="542" fill="none" stroke="#D9D9D3" stroke-width="1"/>

  <!-- Top Bar: Brand, Glyph & Section Eyebrow -->
  <g transform="translate(80, 85)">
    <!-- Lens Glyph -->
    <rect width="36" height="36" rx="6" fill="#0E0E0E"/>
    <path d="M11 9V24C11 26.5 13 28.5 15.5 28.5H25.5" stroke="#F3F3F0" stroke-width="3" stroke-linecap="square"/>
    <circle cx="22" cy="15" r="5.5" stroke="#8FB4FF" stroke-width="2.5" fill="none"/>
    <path d="M26 19L30 23" stroke="#8FB4FF" stroke-width="2.5" stroke-linecap="square"/>
    <circle cx="22" cy="15" r="1.5" fill="#C62828"/>

    <!-- Wordmark -->
    <text x="48" y="24" font-family="JetBrains Mono" font-size="18" font-weight="600" letter-spacing="3" fill="#0E0E0E">LEAKLENS</text>
    <text x="160" y="24" font-family="JetBrains Mono" font-size="14" fill="#6B6B66" letter-spacing="1.5">// ${escapeXml(eyebrow)}</text>

    <!-- Top Right Meta -->
    <text x="1040" y="24" text-anchor="end" font-family="JetBrains Mono" font-size="13" fill="#6B6B66">VERIFIED SITES ONLY</text>
  </g>

  <!-- Divider Line -->
  <line x1="80" y1="135" x2="1120" y2="135" stroke="#D9D9D3" stroke-width="1"/>

  <!-- Center Title (Instrument Serif) -->
  <g transform="translate(80, 240)">
    <text x="0" y="0" font-family="Instrument Serif" font-size="76" fill="#0E0E0E" letter-spacing="-0.5">${escapeXml(titleLine1)}</text>
    <text x="0" y="82" font-family="Instrument Serif" font-size="76" fill="#0E0E0E" letter-spacing="-0.5">${escapeXml(titleLine2)}</text>
  </g>

  <!-- Subtitle (Inter) -->
  <g transform="translate(80, 395)">
    <text x="0" y="0" font-family="Inter" font-size="24" fill="#484844" font-weight="400">${escapeXml(subtitle)}</text>
  </g>

  <!-- Divider Line Above Footer -->
  <line x1="80" y1="475" x2="1120" y2="475" stroke="#D9D9D3" stroke-width="1"/>

  <!-- Bottom Technical Chips -->
  ${chipsSvg}

  <!-- Domain Stamp -->
  <text x="1120" y="534" text-anchor="end" font-family="JetBrains Mono" font-size="15" font-weight="500" fill="#0E0E0E">leaklens.com</text>
</svg>
`;
}

/**
 * Render SVG to PNG using Resvg with strict font and size limits
 */
function renderPng(svg, width = 1200, height = 630) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: {
      fontFiles,
      loadSystemFonts: false,
      defaultFontFamily: 'Inter',
    },
  });
  const pngData = resvg.render();
  return pngData.asPng();
}

const OG_PAGES = [
  {
    fileName: 'landing.png',
    eyebrow: 'WEBSITE EXPOSURE SCANNER',
    titleLine1: 'Website exposure scanner',
    titleLine2: 'for AI-built apps.',
    subtitle: 'Inspect websites you own for exposed API keys, open databases, and public storage.',
    chips: ['PASSIVE SCANNER', 'OWNER PROOF', 'READ-ONLY'],
  },
  {
    fileName: 'coverage.png',
    eyebrow: 'CHECKS & SCOPE',
    titleLine1: 'Documented checks and',
    titleLine2: 'explicit scope boundaries.',
    subtitle: 'What LeakLens tests on verified domains, and what is strictly excluded.',
    chips: ['CLIENT EXPOSURES', 'DATABASE RULES', 'STORAGE BUCKETS'],
  },
  {
    fileName: 'blog.png',
    eyebrow: 'SECURITY RESEARCH',
    titleLine1: 'Weekly vulnerability picks',
    titleLine2: '& exposure intelligence.',
    subtitle: 'Curated research and verified advisories for apps built with AI assistants.',
    chips: ['PRIMARY SOURCES', 'WEEKLY PICKS', 'NO HYPE'],
  },
  {
    fileName: 'default.png',
    eyebrow: 'PASSIVE SECURITY AUDIT',
    titleLine1: 'Passive website exposure',
    titleLine2: 'scanner for owned apps.',
    subtitle: 'Deterministic, read-only checks for exposed keys, databases, and source maps.',
    chips: ['DETERMINISTIC', 'VERIFIED DOMAINS', 'ZERO INVASIVE'],
  },
];

console.log('Generating 1200x630 Open Graph PNG images...');
for (const page of OG_PAGES) {
  const svg = createOgSvg(page);
  const png = renderPng(svg, 1200, 630);
  const dest = path.join(ogDir, page.fileName);
  fs.writeFileSync(dest, png);

  const sizeKb = png.length / 1024;
  console.log(`Generated ${page.fileName} — ${sizeKb.toFixed(1)} KB (1200x630)`);

  if (sizeKb > 300) {
    throw new Error(`OG Image ${page.fileName} exceeded 300 KB limit: ${sizeKb.toFixed(1)} KB`);
  }
}

// Generate Favicons & Icons from favicon.svg
console.log('Generating favicons and webmanifest icons...');
const faviconSvgPath = path.join(publicDir, 'favicon.svg');
const faviconSvg = fs.readFileSync(faviconSvgPath, 'utf8');

const ICON_SIZES = [
  { file: 'favicon-32x32.png', size: 32 },
  { file: 'apple-touch-icon.png', size: 180 },
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
];

for (const icon of ICON_SIZES) {
  const png = renderPng(faviconSvg, icon.size, icon.size);
  const dest = path.join(publicDir, icon.file);
  fs.writeFileSync(dest, png);
  console.log(`Generated ${icon.file} (${icon.size}x${icon.size}) — ${(png.length / 1024).toFixed(1)} KB`);
}

// Update site.webmanifest
const manifestPath = path.join(publicDir, 'site.webmanifest');
const manifest = {
  name: 'LeakLens',
  short_name: 'LeakLens',
  description: 'Passive website exposure scanner for AI-built apps and owned websites.',
  start_url: '/',
  display: 'standalone',
  background_color: '#F3F3F0',
  theme_color: '#F3F3F0',
  icons: [
    {
      src: '/favicon-32x32.png',
      sizes: '32x32',
      type: 'image/png',
    },
    {
      src: '/apple-touch-icon.png',
      sizes: '180x180',
      type: 'image/png',
    },
    {
      src: '/icon-192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any maskable',
    },
    {
      src: '/icon-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any maskable',
    },
  ],
};
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log('Updated site.webmanifest with all icon sizes and metadata.');
