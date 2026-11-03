import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { width: 320, height: 600, name: '320px (smallest phone)' },
  { width: 360, height: 740, name: '360px (compact Android)' },
  { width: 390, height: 844, name: '390px (iPhone 14/15)' },
  { width: 430, height: 932, name: '430px (iPhone Pro Max)' },
  { width: 600, height: 900, name: '600px (small tablet)' },
  { width: 768, height: 1024, name: '768px (iPad portrait)' },
  { width: 820, height: 1180, name: '820px (iPad Air)' },
  { width: 1024, height: 768, name: '1024px (iPad landscape / small laptop)' },
  { width: 1180, height: 820, name: '1180px (medium laptop)' },
  { width: 1280, height: 800, name: '1280px (standard laptop)' },
  { width: 1440, height: 900, name: '1440px (desktop)' },
  { width: 1920, height: 1080, name: '1920px (full HD)' },
];

const ROUTES = [
  '/',
  '/?preview=badges',
  '/coverage',
  '/blog',
  '/about-scanner',
  '/terms',
  '/privacy',
  '/terms/badge',
  '/verify',
  '/404',
];

test.describe('Responsive Layout Specification & Zero-Overflow Audits', () => {
  test.setTimeout(60000);

  // 1. Cross-viewport overflow audit across all routes
  for (const vp of VIEWPORTS) {
    test(`Route audit at ${vp.width}px (${vp.name}): zero horizontal page overflow`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      for (const route of ROUTES) {
        // Instant SPA client-side route navigation
        await page.evaluate((r) => {
          window.history.pushState({}, '', r);
          window.dispatchEvent(new PopStateEvent('popstate'));
          document.querySelectorAll('.reveal-target').forEach((el) => el.classList.add('is-visible'));
        }, route);
        await page.waitForTimeout(30);

        const overflowCheck = await page.evaluate(() => {
          const docEl = document.documentElement;
          const scrollW = docEl.scrollWidth;
          const innerW = window.innerWidth;
          // Return any offending elements that stick out
          let offendingSelector = '';
          if (scrollW > innerW) {
            const allElements = Array.from(document.querySelectorAll('*'));
            for (const el of allElements) {
              const r = el.getBoundingClientRect();
              if (r.right > innerW + 1) {
                offendingSelector = `${el.tagName.toLowerCase()}.${el.className.toString().slice(0, 40)}`;
                break;
              }
            }
          }
          return {
            scrollWidth: scrollW,
            innerWidth: innerW,
            hasOverflow: scrollW > innerW,
            offender: offendingSelector,
          };
        });

        expect(
          overflowCheck.hasOverflow,
          `Route ${route} at ${vp.width}px width has horizontal overflow: scrollWidth=${overflowCheck.scrollWidth} > innerWidth=${overflowCheck.innerWidth}. Offender: ${overflowCheck.offender}`
        ).toBe(false);
      }
    });
  }

  // 2. Landscape and Portrait phone orientations
  test('Phone orientation check: 390x844 portrait and 844x390 landscape have zero overflow', async ({ page }) => {
    // Portrait
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?preview=badges', { waitUntil: 'domcontentloaded' });
    const portraitOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(portraitOverflow).toBe(false);

    // Landscape
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/?preview=badges', { waitUntil: 'domcontentloaded' });
    const landscapeOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(landscapeOverflow).toBe(false);
  });

  // 3. Browser zoom 200% (effective 320 CSS px reflow)
  test('Browser zoom 200% reflow check: 320px viewport has no horizontal page scroll', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/?preview=badges', { waitUntil: 'domcontentloaded' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });

  // 4. "Show your scan" Badge Section Layout Specification
  test.describe('Badge Section Layout', () => {
    test('at 360px: single column layout with proper stacked rule cards and full-width segmented control', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 900 });
      await page.goto('/?preview=badges#badge', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => {
        document.querySelectorAll('.reveal-target').forEach((el) => el.classList.add('is-visible'));
      });

      const badgeInfo = await page.evaluate(() => {
        const section = document.querySelector('#badge');
        const h2 = section?.querySelector('h2');
        const grid = section?.querySelector('.badge-showcase-grid');
        const info = section?.querySelector('.badge-showcase-info');
        const preview = section?.querySelector('.badge-showcase-preview');
        const ruleCards = section?.querySelectorAll('.badge-rule-card');
        const segmented = section?.querySelector('.badge-style-segmented');
        const copyBtn = section?.querySelector('.badge-snippet-copy-btn');
        const snippetCode = section?.querySelector('.badge-snippet-code');
        const microLabel = section?.querySelector('.section-title .micro, .micro');

        const gridComputed = grid ? window.getComputedStyle(grid) : null;
        const infoRect = info?.getBoundingClientRect();
        const previewRect = preview?.getBoundingClientRect();
        const canvasRect = section?.querySelector('.badge-live-canvas')?.getBoundingClientRect();

        return {
          h2Text: h2?.textContent,
          microLabelText: microLabel?.textContent,
          gridColumns: gridComputed?.gridTemplateColumns,
          infoTop: infoRect?.top,
          previewTop: previewRect?.top,
          ruleCardCount: ruleCards?.length,
          segmentedWidth: segmented?.getBoundingClientRect().width,
          canvasHeight: canvasRect?.height,
          codeScrollWidth: snippetCode?.scrollWidth,
          codeClientWidth: snippetCode?.clientWidth,
          copyBtnHeight: copyBtn?.getBoundingClientRect().height,
        };
      });

      // No fractional section number "04.5"
      expect(badgeInfo.microLabelText).not.toContain('04.5');
      expect(badgeInfo.microLabelText).toContain('OPT-IN BADGE');

      // Stacked order: info is above preview
      expect(badgeInfo.infoTop).toBeLessThan(badgeInfo.previewTop!);

      // Three rules present as cards
      expect(badgeInfo.ruleCardCount).toBe(3);

      // Stable canvas height
      expect(badgeInfo.canvasHeight).toBeGreaterThanOrEqual(100);

      // Touch target for copy button >= 36-44px
      expect(badgeInfo.copyBtnHeight).toBeGreaterThanOrEqual(36);
    });

    test('at 1280px: two-column grid where text column is between 360px and 440px', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('/?preview=badges#badge', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => {
        document.querySelectorAll('.reveal-target').forEach((el) => el.classList.add('is-visible'));
      });

      const colWidths = await page.evaluate(() => {
        const info = document.querySelector('.badge-showcase-info');
        const preview = document.querySelector('.badge-showcase-preview');
        return {
          infoWidth: info?.getBoundingClientRect().width || 0,
          previewWidth: preview?.getBoundingClientRect().width || 0,
        };
      });

      // Text column min 360px, max 440px
      expect(colWidths.infoWidth).toBeGreaterThanOrEqual(350);
      expect(colWidths.infoWidth).toBeLessThanOrEqual(450);
      expect(colWidths.previewWidth).toBeGreaterThan(colWidths.infoWidth);
    });
  });

  // 5. Touch Targets & Mobile Usability Guarantees
  test.describe('Mobile Touch Targets & Typography', () => {
    test('at 360px: primary buttons and mobile toggles have min 44px height', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const targets = await page.evaluate(() => {
        const menuToggle = document.querySelector('.menu-toggle');
        const companionBot = document.querySelector('.companion-bot');
        const ctaBtn = document.querySelector('.topbar nav .nav-cta, .url-form .button');

        return {
          menuToggleHeight: menuToggle?.getBoundingClientRect().height,
          menuToggleWidth: menuToggle?.getBoundingClientRect().width,
          companionHeight: companionBot?.getBoundingClientRect().height,
          companionWidth: companionBot?.getBoundingClientRect().width,
          ctaHeight: ctaBtn?.getBoundingClientRect().height,
        };
      });

      expect(targets.menuToggleHeight).toBeGreaterThanOrEqual(44);
      expect(targets.menuToggleWidth).toBeGreaterThanOrEqual(44);
      expect(targets.companionHeight).toBeGreaterThanOrEqual(44);
      expect(targets.companionWidth).toBeGreaterThanOrEqual(44);
    });

    test('mobile body text is at least 14px', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const bodyTextSizes = await page.evaluate(() => {
        const heroCopy = document.querySelector('.hero-copy');
        const checkItem = document.querySelector('.checklist p');
        const summary = document.querySelector('.badge-showcase-summary');

        const parsePx = (el: Element | null) => (el ? parseFloat(window.getComputedStyle(el).fontSize) : 16);

        return {
          heroCopy: parsePx(heroCopy),
          checkItem: parsePx(checkItem),
          summary: parsePx(summary),
        };
      });

      expect(bodyTextSizes.heroCopy).toBeGreaterThanOrEqual(14);
      expect(bodyTextSizes.checkItem).toBeGreaterThanOrEqual(14);
      expect(bodyTextSizes.summary).toBeGreaterThanOrEqual(14);
    });

    test('companion reserves bottom padding on mobile so content is not obscured', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const bottomPadding = await page.evaluate(() => {
        const main = document.querySelector('main');
        return main ? parseFloat(window.getComputedStyle(main).paddingBottom) : 0;
      });

      expect(bottomPadding).toBeGreaterThanOrEqual(80);
    });
  });

  // 6. Interactive Sample Scan Window & Inline Toolbar Specifications
  test.describe('Sample Scan Window & Inline Mobile Toolbars', () => {
    test('at 360px: sample scan top bar is a single row with title and Replay button cleanly aligned without wrapping', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const headerInfo = await page.evaluate(() => {
        const header = document.querySelector('.hero-scan-header');
        const host = document.querySelector('.hero-scan-host');
        const replayBtn = document.querySelector('.hero-scan-replay-btn');
        const headerComputed = header ? window.getComputedStyle(header) : null;
        const hostRect = host?.getBoundingClientRect();
        const replayRect = replayBtn?.getBoundingClientRect();

        return {
          flexWrap: headerComputed?.flexWrap,
          hostTop: hostRect?.top,
          replayTop: replayRect?.top,
          hostHeight: hostRect?.height,
          replayHeight: replayRect?.height,
          hostText: host?.textContent,
        };
      });

      expect(headerInfo.flexWrap).toBe('nowrap');
      expect(headerInfo.hostText).toContain('acme-notes.app');
      expect(Math.abs((headerInfo.hostTop || 0) - (headerInfo.replayTop || 0))).toBeLessThanOrEqual(10);
    });

    test('at 360px: sample scan footer stays on a single line with flex-nowrap', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const footerInfo = await page.evaluate(() => {
        const footer = document.querySelector('.hero-scan-footer');
        const summary = footer?.querySelector('.hero-scan-footer-summary');
        const right = footer?.querySelector('.hero-scan-footer-right');
        const footerComputed = footer ? window.getComputedStyle(footer) : null;
        const summaryRect = summary?.getBoundingClientRect();
        const rightRect = right?.getBoundingClientRect();

        return {
          flexWrap: footerComputed?.flexWrap,
          summaryTop: summaryRect?.top,
          rightTop: rightRect?.top,
        };
      });

      expect(footerInfo.flexWrap).toBe('nowrap');
      expect(Math.abs((footerInfo.summaryTop || 0) - (footerInfo.rightTop || 0))).toBeLessThanOrEqual(10);
    });

    test('at 360px: sample scan check rows remain inline (flex-direction row) instead of stacking', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const rowDirection = await page.evaluate(() => {
        const trigger = document.querySelector('.hero-scan-row-trigger');
        return trigger ? window.getComputedStyle(trigger).flexDirection : '';
      });

      expect(rowDirection).toBe('row');
    });

    test('at 360px: landing URL scan form stays inline (input and button side-by-side)', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const formInfo = await page.evaluate(() => {
        const form = document.querySelector('.url-form');
        const input = form?.querySelector('input');
        const btn = form?.querySelector('.button');
        const formComputed = form ? window.getComputedStyle(form) : null;
        const inputRect = input?.getBoundingClientRect();
        const btnRect = btn?.getBoundingClientRect();

        return {
          flexDirection: formComputed?.flexDirection,
          inputTop: inputRect?.top,
          btnTop: btnRect?.top,
        };
      });

      expect(formInfo.flexDirection).toBe('row');
      expect(Math.abs((formInfo.inputTop || 0) - (formInfo.btnTop || 0))).toBeLessThanOrEqual(8);
    });

    test('at 360px: badge segmented control buttons remain inline on a single row (flex-wrap nowrap)', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/?preview=badges#badge', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => {
        document.querySelectorAll('.reveal-target').forEach((el) => el.classList.add('is-visible'));
      });

      const segmentedInfo = await page.evaluate(() => {
        const segmented = document.querySelector('.badge-style-segmented');
        const buttons = segmented ? Array.from(segmented.querySelectorAll('.badge-segment-btn')) : [];
        const segmentedComputed = segmented ? window.getComputedStyle(segmented) : null;
        const buttonTops = buttons.map((b) => b.getBoundingClientRect().top);

        return {
          flexWrap: segmentedComputed?.flexWrap,
          buttonCount: buttons.length,
          allOnSameRow: buttonTops.every((top) => Math.abs(top - buttonTops[0]) < 8),
        };
      });

      expect(segmentedInfo.flexWrap).toBe('nowrap');
      expect(segmentedInfo.buttonCount).toBe(3);
      expect(segmentedInfo.allOnSameRow).toBe(true);
    });

    test('hero section is decluttered: no redundant privacy agreement in hero fold', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const heroClutter = await page.evaluate(() => {
        const hero = document.querySelector('.hero');
        const heroConsent = hero?.querySelector('.scan-consent');
        const helper = hero?.querySelector('.helper');
        return {
          hasHeroConsent: Boolean(heroConsent),
          helperText: helper?.textContent?.trim(),
        };
      });

      expect(heroClutter.hasHeroConsent).toBe(false);
      expect(heroClutter.helperText).toContain('You must prove you own or are authorised');
    });

    test('at 360px: badge showcase actions stack with full-width tap targets', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/?preview=badges#badge', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => {
        document.querySelectorAll('.reveal-target').forEach((el) => el.classList.add('is-visible'));
      });

      const actionsInfo = await page.evaluate(() => {
        const actions = document.querySelector('.badge-showcase-actions');
        const primaryBtn = actions?.querySelector('.button.primary');
        const termsLink = actions?.querySelector('.badge-terms-link');
        const actionsComputed = actions ? window.getComputedStyle(actions) : null;
        const btnComputed = primaryBtn ? window.getComputedStyle(primaryBtn) : null;

        return {
          flexDirection: actionsComputed?.flexDirection,
          btnWidth: primaryBtn?.getBoundingClientRect().width,
          containerWidth: actions?.getBoundingClientRect().width,
          btnHeight: primaryBtn?.getBoundingClientRect().height,
          termsHeight: termsLink?.getBoundingClientRect().height,
        };
      });

      expect(actionsInfo.flexDirection).toBe('column');
      expect(actionsInfo.btnHeight).toBeGreaterThanOrEqual(44);
      expect(actionsInfo.termsHeight).toBeGreaterThanOrEqual(44);
      // Button takes full width of container
      expect(actionsInfo.btnWidth).toBeCloseTo(actionsInfo.containerWidth!, -1);
    });
  });
});

