import { useEffect, useState } from "react";
import { companionEvents } from "../lib/companion/events";
import { BRAND, builderBrands, checks, faqs } from "../constants/marketing";
import { Companion } from "../components/common/Companion";
import { Arrow, MaterialIcon } from "../components/common/MaterialIcon";
import { MicroLabel } from "../components/common/MicroLabel";
import { CoverageContent } from "../components/marketing/CoverageContent";
import { FindingCards } from "../components/marketing/FindingCards";
import { HeroScanCard } from "../components/marketing/HeroScanCard";
import { StepsSection } from "../components/marketing/StepsSection";
import { UrlForm } from "../components/marketing/UrlForm";
import { BadgeShowcase } from "../components/marketing/BadgeShowcase";
import { LegalDocument, LegalModal } from "../components/modals/LegalModal";
import { BadgeVerifyModal } from "../components/modals/BadgeVerifyModal";
import { getPublicStats } from "../lib/api";

export function MarketingView({
  onEnter,
  onLogin,
  isLoggedIn = false,
  user = null,
  onGoToApp,
  onVerifyBadge,
  onViewBadgeTerms,
  onViewAboutScanner,
  onNavigateBlog,
  initialVerifyOpen = false,
  initialVerifyQuery = "",
  initialLegalDoc = null,
}: {
  onEnter: (url: string) => void;
  onLogin: () => void;
  isLoggedIn?: boolean;
  user?: { email?: string; name?: string } | null;
  onGoToApp?: () => void;
  onVerifyBadge?: (idOrDomain?: string) => void;
  onViewBadgeTerms?: () => void;
  onViewAboutScanner?: () => void;
  onNavigateBlog?: () => void;
  initialVerifyOpen?: boolean;
  initialVerifyQuery?: string;
  initialLegalDoc?: LegalDocument | null;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [copied, setCopied] = useState(false);
  const [navScrolled, setNavScrolled] = useState(false);
  const [verifyModalOpen, setVerifyModalOpen] = useState(initialVerifyOpen);
  const [verifyModalQuery, setVerifyModalQuery] = useState(initialVerifyQuery);
  const [legalDocument, setLegalDocument] = useState<LegalDocument | null>(initialLegalDoc);
  const [userCount, setUserCount] = useState<number | null>(null);

  useEffect(() => {
    if (initialVerifyOpen) {
      setVerifyModalOpen(true);
      setVerifyModalQuery(initialVerifyQuery || "");
    }
  }, [initialVerifyOpen, initialVerifyQuery]);

  useEffect(() => {
    if (initialLegalDoc) {
      setLegalDocument(initialLegalDoc);
    }
  }, [initialLegalDoc]);

  const handleOpenVerifyModal = (query?: string) => {
    setVerifyModalQuery(query || "");
    setVerifyModalOpen(true);
    onVerifyBadge?.(query);
  };

  const handleCloseVerifyModal = () => {
    setVerifyModalOpen(false);
    setVerifyModalQuery("");
    if (window.location.pathname.startsWith("/verify")) {
      window.history.pushState({}, "", "/");
    }
  };

  const handleCloseLegalModal = () => {
    setLegalDocument(null);
    if (
      window.location.pathname.includes("/terms/badge") ||
      window.location.pathname.includes("/about-scanner") ||
      window.location.pathname.includes("/disclosure")
    ) {
      window.history.pushState({}, "", "/");
    }
  };

  const ownBadgePublicId = import.meta.env.VITE_OWN_BADGE_PUBLIC_ID;

  const showBadgeSection =
    import.meta.env.VITE_BADGES_ENABLED === "true" ||
    (typeof window !== "undefined" &&
      (new URLSearchParams(window.location.search).get("preview") === "badges" ||
       import.meta.env.DEV));

  const userInitials = user?.name
    ? user.name
        .trim()
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : user?.email
      ? user.email.slice(0, 2).toUpperCase()
      : "U";
  const [botMessage, setBotMessage] = useState(
    "Give me a deployed URL. I’ll look for the things your launch sprint politely ignored."
  );

  useEffect(() => {
    getPublicStats()
      .then((stats) => {
        if (typeof stats.userCount === "number") {
          setUserCount(stats.userCount);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (legalDocument) {
      companionEvents.emit("modal_opened", { modalType: legalDocument });
    } else {
      companionEvents.emit("modal_closed", {});
    }
  }, [legalDocument]);

  const fullHeadline = "Find what your website left open.";
  const [typedHeadline, setTypedHeadline] = useState("");
  const [typingComplete, setTypingComplete] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTypedHeadline(fullHeadline);
      setTypingComplete(true);
      return;
    }

    let interval: ReturnType<typeof setInterval> | null = null;
    let fallbackTimeout: ReturnType<typeof setTimeout> | null = null;
    let index = 0;
    let isStarted = false;

    const startTyping = () => {
      if (isStarted) return;
      isStarted = true;
      if (interval) clearInterval(interval);
      index = 0;
      interval = setInterval(() => {
        index++;
        setTypedHeadline(fullHeadline.slice(0, index));
        if (index >= fullHeadline.length) {
          if (interval) clearInterval(interval);
          setTypingComplete(true);
        }
      }, 40);
    };

    if (document.documentElement.classList.contains("is-ready")) {
      startTyping();
    } else {
      const observer = new MutationObserver(() => {
        if (document.documentElement.classList.contains("is-ready")) {
          observer.disconnect();
          startTyping();
        }
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

      // Fallback timer: start typing within 400ms even if observer hasn't fired yet
      fallbackTimeout = setTimeout(() => {
        observer.disconnect();
        startTyping();
      }, 400);

      return () => {
        observer.disconnect();
        if (fallbackTimeout) clearTimeout(fallbackTimeout);
        if (interval) clearInterval(interval);
      };
    }

    return () => {
      if (fallbackTimeout) clearTimeout(fallbackTimeout);
      if (interval) clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setNavScrolled(window.scrollY > 32);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const targets = document.querySelectorAll(".reveal-target");
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    targets.forEach((target) => observer.observe(target));

    const sectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.target.id) {
            companionEvents.emit("section_in_view", {
              sectionId: entry.target.id,
            });
          }
        }
      },
      { threshold: 0.3 }
    );
    document.querySelectorAll("section[id]").forEach((el) => sectionObserver.observe(el));

    return () => {
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
      sectionObserver.disconnect();
    };
  }, []);

  const beginScan = (url: string) => onEnter(url.replace(/^https?:\/\//, ""));
  const closeMenu = () => setMenuOpen(false);
  const copyPrompt = async () => {
    await navigator.clipboard?.writeText(
      "In Supabase, rotate this exposed key and move it to a server-side environment variable. Remove it from the client bundle, then redeploy."
    );
    setCopied(true);
    companionEvents.emit("fix_prompt_copied", {});
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <main>
      <header className={`topbar ${navScrolled ? "scrolled" : ""}`}>
        <a className="wordmark" href="#top" onClick={closeMenu}>
          {BRAND}
          <sup>®</sup>
        </a>
        <button
          className="menu-toggle"
          aria-expanded={menuOpen}
          aria-label="Toggle navigation"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <MaterialIcon>{menuOpen ? "close" : "menu"}</MaterialIcon>
        </button>
        <nav className={menuOpen ? "open" : ""}>
          <a href="#findings" onClick={closeMenu}>
            What we find
          </a>
          <a href="#coverage" onClick={closeMenu}>
            Coverage
          </a>
          <a href="#how" onClick={closeMenu}>
            How it works
          </a>
          <a href="#safety" onClick={closeMenu}>
            Safety
          </a>
          <a
            href="/blog"
            onClick={(e) => {
              closeMenu();
              if (onNavigateBlog) {
                e.preventDefault();
                onNavigateBlog();
              }
            }}
          >
            Blog
          </a>
          {showBadgeSection && (
            <a href="#badge" onClick={closeMenu}>
              Badges
            </a>
          )}
          <a href="#faq" onClick={closeMenu}>
            FAQ
          </a>
          {isLoggedIn ? (
            <button
              className="nav-avatar-btn"
              onClick={onGoToApp}
              title={`Signed in as ${user?.name || user?.email || "User"} — Go to Dashboard`}
              aria-label="User Account"
            >
              <span className="nav-avatar-circle">{userInitials}</span>
              <span className="nav-avatar-name">{user?.name || "Dashboard"}</span>
            </button>
          ) : (
            <button className="nav-login" onClick={onLogin}>
              Log in
            </button>
          )}
          <a
            className="button primary nav-cta"
            href={isLoggedIn ? "#top" : "#scan"}
            onClick={isLoggedIn ? onGoToApp : closeMenu}
          >
            {isLoggedIn ? "Open scanner" : "Scan my app"}
          </a>
        </nav>
      </header>

      <section className="hero grid-section" id="top">
        <div className="cross cross-tl" />
        <div className="cross cross-tr" />
        <h1>
          <span>{typedHeadline || "\u00A0"}</span>
          <span className={`hero-typewriter-cursor ${typingComplete ? "blink" : ""}`}>|</span>
        </h1>
        <p className="hero-copy">
          {BRAND} checks websites you own for leaked keys, open databases, exposed files, and misconfigurations. Then it gives you the fix in plain English.
        </p>
        <UrlForm onStart={beginScan} onFeedback={setBotMessage} />
        <p className="helper">
          You must prove you own or are authorised to scan the site. LeakLens will not scan unverified domains.
        </p>
        <p className="scan-consent">
          By starting a scan, you confirm you’re authorised and agree to the{" "}
          <button onClick={() => setLegalDocument("terms")}>Terms of Service</button> and acknowledge the{" "}
          <button onClick={() => setLegalDocument("privacy")}>Privacy Policy</button>.
        </p>
        <HeroScanCard />
      </section>

      <section className="stats grid-section">
        <div>
          <strong>3 min</strong>
          <span>Typical scan time</span>
        </div>
        <div>
          <strong>0</strong>
          <span>Changes made to your app</span>
        </div>
        <div>
          <strong>{userCount != null ? userCount : "—"}</strong>
          <span>Registered users</span>
        </div>
      </section>

      <section className="checks grid-section reveal-target" id="findings">
        <div className="section-intro">
          <MicroLabel>01 / WHAT WE CHECK</MicroLabel>
          <h2>
            You shipped fast.
            <br />
            Your keys shipped too.
          </h2>
          <p>
            Modern frameworks and AI builders make it easy to deploy in hours. They can also make it easy to put sensitive secrets in public places.
          </p>
        </div>
        <div className="checklist">
          {checks.map((check, i) => (
            <div key={check}>
              <span>{String(i + 1).padStart(2, "0")}</span>
              <p>{check}</p>
              <b>CHECK</b>
            </div>
          ))}
        </div>
      </section>

      <section className="blue-band reveal-target">
        <div className="blue-inner">
          <div className="blue-heading">
            <MicroLabel>02 / SIGNAL, NOT NOISE</MicroLabel>
            <h2>What we find.</h2>
            <p>Focused checks for the mistakes that matter most in public web applications.</p>
          </div>
          <FindingCards />
          <div className="blue-notes">
            <article>
              <MicroLabel>HOW WE CHECK</MicroLabel>
              <h3>From the outside, like a visitor.</h3>
              <p>
                We inspect only what your deployed app exposes publicly. No admin credentials, no private source code.
              </p>
            </article>
            <article>
              <MicroLabel>WHAT WE NEVER TOUCH</MicroLabel>
              <h3>Your data stays where it is.</h3>
              <p>We don’t write to tables, download user files, exploit vulnerabilities or make changes to your app.</p>
            </article>
          </div>
        </div>
      </section>

      <CoverageContent />

      <StepsSection />

      <section className="sample grid-section reveal-target">
        <div className="frame-label">
          <MicroLabel>SAMPLE FINDING / 01</MicroLabel>
          <span>CLIENT BUNDLE</span>
        </div>
        <article className="finding-card">
          <div className="finding-top">
            <span className="severity">CRITICAL</span>
            <span>LL-KEY-001</span>
          </div>
          <h2>A live API key is visible in your frontend.</h2>
          <p>
            Anyone who opens your app can read this key. If it has write access, they may be able to use the service as
            if they were you.
          </p>
          <div className="masked-key">
            <span>FOUND IN /assets/index-a81c.js</span>
            <code>sk_live_••••••••••••4Kp2</code>
          </div>
          <button className="button primary" onClick={copyPrompt}>
            {copied ? "Copied" : "Copy fix prompt"} <Arrow />
          </button>
        </article>
      </section>

      <section className="safety grid-section reveal-target" id="safety">
        <div className="section-title">
          <MicroLabel>04 / SAFETY BY DESIGN</MicroLabel>
          <h2>
            Clear boundaries.
            <br />
            No surprises.
          </h2>
        </div>
        <div className="safety-cards">
          <article className="reveal-target">
            <span>01</span>
            <div className="line-icon shield" />
            <h3>Only apps you own</h3>
            <p>A scan starts only after you prove ownership with a DNS record, hosted file, or meta tag.</p>
          </article>
          <article className="reveal-target">
            <span>02</span>
            <div className="line-icon eye" />
            <h3>Read-only, never exploits</h3>
            <p>We observe public behavior. We never alter data, escalate access or test destructive paths.</p>
          </article>
        </div>
      </section>

      <section className="builders grid-section reveal-target">
        <MicroLabel>WORKS WITH</MicroLabel>
        <div className="chips">
          {builderBrands.map((brand) => (
            <span key={brand.name}>
              <img src={brand.logo} alt="" />
              {brand.name}
            </span>
          ))}
          <span>
            <MaterialIcon>language</MaterialIcon>Any website you own
          </span>
        </div>
      </section>

      {/* Badge Showcase (appears when enabled or in preview) */}
      {showBadgeSection && (
        <BadgeShowcase
          onVerifyBadge={handleOpenVerifyModal}
          onViewBadgeTerms={() => setLegalDocument("badge_terms")}
          onGoToApp={onGoToApp}
          isLoggedIn={isLoggedIn}
        />
      )}

      <section className="faq grid-section reveal-target" id="faq">
        <div>
          <MicroLabel>05 / FAQ</MicroLabel>
          <h2>The questions worth asking.</h2>
        </div>
        <div className="faq-list">
          {faqs.map(([q, a], i) => (
            <button key={q} onClick={() => setOpenFaq(openFaq === i ? null : i)} aria-expanded={openFaq === i}>
              <span>{q}</span>
              <i>
                <MaterialIcon>{openFaq === i ? "remove" : "add"}</MaterialIcon>
              </i>
              {openFaq === i && <p>{a}</p>}
            </button>
          ))}
        </div>
      </section>

      <section className="closing grid-section reveal-target" id="scan">
        <MicroLabel>YOUR APP / YOUR CALL</MicroLabel>
        <h2>Check your app before someone else does.</h2>
        <UrlForm compact onStart={beginScan} onFeedback={setBotMessage} />
        <p className="helper">Read-only scan. Ownership verification required.</p>
        <p className="scan-consent">
          By starting a scan, you agree to the{" "}
          <button onClick={() => setLegalDocument("terms")}>Terms of Service</button> and acknowledge the{" "}
          <button onClick={() => setLegalDocument("privacy")}>Privacy Policy</button>.
        </p>
      </section>

      <footer>
        <div className="footer-grid">
          <div>
            <a className="wordmark" href="#top">
              {BRAND}
              <sup>®</sup>
            </a>
            <p>Plain-English exposure checks for websites and apps built with AI.</p>
            {ownBadgePublicId && (
              <div className="footer-own-badge" style={{ marginTop: "16px" }}>
                <a
                  href={`/verify/${encodeURIComponent(ownBadgePublicId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="LeakLens verification status"
                >
                  <img
                    src={`/badge/${encodeURIComponent(ownBadgePublicId)}.svg`}
                    alt="Scanned by LeakLens"
                    width={180}
                    height={24}
                  />
                </a>
              </div>
            )}
          </div>
          <div>
            <MicroLabel>EXPLORE</MicroLabel>
            <a href="#how">How it works</a>
            <a href="#findings">What we find</a>
            <a href="#coverage">Coverage</a>
            <a href="#safety">Safety</a>
            <a href="/blog" className="footer-blog-link" onClick={(e) => { if (onNavigateBlog) { e.preventDefault(); onNavigateBlog(); } }}>Blog</a>
            {showBadgeSection && <a href="#badge">Badges</a>}
          </div>
          <div>
            <MicroLabel>VERIFY & TOOLS</MicroLabel>
            <button type="button" className="footer-link-btn" onClick={() => handleOpenVerifyModal()}>
              Verify a badge
            </button>
            <button
              type="button"
              className="footer-link-btn"
              onClick={() => {
                setLegalDocument("badge_terms");
                onViewBadgeTerms?.();
              }}
            >
              Badge terms
            </button>
            <button
              type="button"
              className="footer-link-btn"
              onClick={() => {
                setLegalDocument("scanner_info");
                onViewAboutScanner?.();
              }}
            >
              Scanner info
            </button>
            <button type="button" className="footer-link-btn" onClick={() => setLegalDocument("disclosure")}>
              Security & disclosure
            </button>
            <a href="/blog/rss.xml" target="_blank" rel="noopener noreferrer" className="footer-link-btn" style={{ textDecoration: 'none', display: 'inline-block' }}>
              RSS Feed
            </a>
          </div>
          <div>
            <MicroLabel>SUPPORT</MicroLabel>
            <a href="#faq">FAQ</a>
            <a href="#scan">Start a scan</a>
            <button type="button" className="footer-link-btn" onClick={() => setLegalDocument("privacy")}>
              Privacy Policy
            </button>
            <button type="button" className="footer-link-btn" onClick={() => setLegalDocument("terms")}>
              Terms of Service
            </button>
          </div>
        </div>
        <div className="footer-mark">{BRAND}</div>
        <div className="legal">
          <span>© 2026 {BRAND}</span>
          <span>POWERED BY LEAKLENS ENGINE · READ-ONLY EXPOSURE DETECTION</span>
        </div>
      </footer>
      <Companion message={botMessage} />
      <BadgeVerifyModal
        isOpen={verifyModalOpen}
        initialQuery={verifyModalQuery}
        onClose={handleCloseVerifyModal}
        onStartScan={() => {
          const el = document.getElementById("top");
          el?.scrollIntoView({ behavior: "smooth" });
        }}
        onViewBadgeTerms={() => {
          setVerifyModalOpen(false);
          setLegalDocument("badge_terms");
        }}
      />
      {legalDocument && <LegalModal document={legalDocument} onClose={handleCloseLegalModal} />}
    </main>
  );
}
