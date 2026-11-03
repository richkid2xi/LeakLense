import { Suspense, lazy, useEffect, useState } from "react";
import { companionEvents } from "./lib/companion/events";
import { companionController } from "./lib/companion/controller";
import { Companion } from "./components/common/Companion";
import { NodeNetwork } from "./components/common/NodeNetwork";
import { MarketingView } from "./views/MarketingView";
import type { AuthMode } from "./views/AuthScreen";
import { supabase } from "./lib/supabase";

const LoggedInApp = lazy(() => import("./views/LoggedInApp").then((m) => ({ default: m.LoggedInApp })));
const BlogView = lazy(() => import("./views/BlogView").then((m) => ({ default: m.BlogView })));

const AuthScreen = lazy(() => import("./views/AuthScreen").then((m) => ({ default: m.AuthScreen })));

export { VerificationModal } from "./components/modals/VerificationModal";

export type AppView =
  "marketing" | "auth" | "app" | "verify" | "badge_terms" | "about_scanner" | "terms" | "privacy" | "security" | "blog" | "404";

export default function App() {
  const [view, setView] = useState<AppView>(() => {
    if (typeof window !== "undefined") {
      const path = window.location.pathname;
      if (path === "/404") return "404";
      if (path.startsWith("/verify")) return "verify";
      if (path === "/terms/badge" || path === "/badge/terms" || path === "/badge-terms") return "badge_terms";
      if (path === "/about-scanner" || path === "/about_scanner") return "about_scanner";
      if (path === "/terms") return "terms";
      if (path === "/privacy") return "privacy";
      if (path === "/security") return "security";
      if (path === "/blog" || path.startsWith("/blog/")) return "blog";
    }
    return "marketing";
  });
  const [blogSlug, setBlogSlug] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const match = window.location.pathname.match(/^\/blog\/([^/]+)/);
      if (match && match[1] && match[1] !== "rss.xml") return match[1];
    }
    return "";
  });
  const [verifyId, setVerifyId] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const match = window.location.pathname.match(/^\/verify\/([^/]+)/);
      return match ? match[1]! : "";
    }
    return "";
  });
  const [authMode, setAuthMode] = useState<AuthMode>("signup");
  const [initialUrl, setInitialUrl] = useState("");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState<{ email: string; name: string } | null>(null);

  const extractUser = (session: any) => {
    if (!session?.user) return null;
    const u = session.user;
    const name = u.user_metadata?.full_name || u.user_metadata?.name || (u.email ? u.email.split("@")[0] : "User");
    return { email: u.email || "", name };
  };

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (path.startsWith("/verify")) {
        const match = path.match(/^\/verify\/([^/]+)/);
        setVerifyId(match ? match[1]! : "");
        setView("verify");
      } else if (path === "/terms/badge" || path === "/badge/terms" || path === "/badge-terms") {
        setView("badge_terms");
      } else if (path === "/about-scanner" || path === "/about_scanner") {
        setView("about_scanner");
      } else if (path === "/terms") {
        setView("terms");
      } else if (path === "/privacy") {
        setView("privacy");
      } else if (path === "/security") {
        setView("security");
      } else if (path === "/blog" || path.startsWith("/blog/")) {
        const match = path.match(/^\/blog\/([^/]+)/);
        setBlogSlug(match && match[1] && match[1] !== "rss.xml" ? match[1] : "");
        setView("blog");
      } else if (path === "/404") {
        setView("404");
      } else if (!isLoggedIn) {
        setView("marketing");
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [isLoggedIn]);

  useEffect(() => {
    if (view === "verify") {
      let metaRobots = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
      if (!metaRobots) {
        metaRobots = document.createElement("meta");
        metaRobots.name = "robots";
        document.head.appendChild(metaRobots);
      }
      metaRobots.content = "noindex";

      let metaReferrer = document.querySelector('meta[name="referrer"]') as HTMLMetaElement | null;
      if (!metaReferrer) {
        metaReferrer = document.createElement("meta");
        metaReferrer.name = "referrer";
        document.head.appendChild(metaReferrer);
      }
      metaReferrer.content = "no-referrer";
    }
  }, [view]);

  useEffect(() => {
    // Check initial active session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setIsLoggedIn(true);
        setUser(extractUser(session));
        // Don't override special pages if user directly navigated to them
        const path = window.location.pathname;
        const isSpecialPage =
          path.startsWith("/verify") ||
          path.includes("/terms") ||
          path.includes("/privacy") ||
          path.includes("/security") ||
          path.includes("/about-scanner") ||
          path.includes("/badge-terms") ||
          path.includes("/blog");
        if (!isSpecialPage) {
          setView("app");
        }
      } else {
        setIsLoggedIn(false);
        setUser(null);
      }
    });

    // Listen to auth state transitions
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        setIsLoggedIn(true);
        setUser(extractUser(session));
        if (event === "SIGNED_IN") {
          setView("app");
        }
      } else {
        setIsLoggedIn(false);
        setUser(null);
        if (event === "SIGNED_OUT") {
          setView("marketing");
        }
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const companionRoute =
      view === "terms" || view === "privacy" || view === "security" || view === "404" ? "marketing" : view;
    companionEvents.emit("route_changed", { route: companionRoute });
  }, [view]);

  // Global action handlers for navigation requested via Companion
  useEffect(() => {
    const unsubs = [
      companionController.registerActionHandler("scan_my_app", () => {
        if (view !== "marketing") {
          setView("marketing");
          window.history.pushState({}, "", "/");
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(() => {
          document.querySelector<HTMLInputElement>("input[type='url'], input[name='url']")?.focus();
        }, 150);
      }),
      companionController.registerActionHandler("see_coverage", () => {
        if (view !== "marketing") {
          setView("marketing");
          window.history.pushState({}, "", "/");
        }
        window.location.hash = "#coverage";
        setTimeout(() => {
          document.getElementById("coverage")?.scrollIntoView({ behavior: "smooth" });
        }, 120);
      }),
      companionController.registerActionHandler("what_do_you_check", () => {
        if (view !== "marketing") {
          setView("marketing");
          window.history.pushState({}, "", "/");
        }
        window.location.hash = "#coverage";
        setTimeout(() => {
          document.getElementById("coverage")?.scrollIntoView({ behavior: "smooth" });
        }, 120);
      }),
      companionController.registerActionHandler("how_verification_works", () => {
        if (view !== "marketing") {
          setView("marketing");
          window.history.pushState({}, "", "/");
        }
        window.location.hash = "#how-it-works";
        setTimeout(() => {
          (document.getElementById("verification") || document.getElementById("how-it-works"))?.scrollIntoView({
            behavior: "smooth",
          });
        }, 120);
      }),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [view]);

  const activeLegalDoc =
    view === "badge_terms"
      ? "badge_terms"
      : view === "about_scanner"
        ? "scanner_info"
        : view === "terms"
          ? "terms"
          : view === "privacy"
            ? "privacy"
            : view === "security"
              ? "disclosure"
              : null;

  return (
    <>
      <NodeNetwork />
      {view !== "app" && view !== "auth" && view !== "blog" && view !== "404" && (
        <MarketingView
          isLoggedIn={isLoggedIn}
          user={user}
          initialVerifyOpen={view === "verify" || Boolean(verifyId)}
          initialVerifyQuery={verifyId}
          initialLegalDoc={activeLegalDoc}
          onGoToApp={() => {
            setView("app");
            window.scrollTo(0, 0);
          }}
          onLogin={() => {
            setAuthMode("login");
            setView("auth");
            window.scrollTo(0, 0);
          }}
          onEnter={(url) => {
            setInitialUrl(url);
            if (isLoggedIn) {
              setView("app");
            } else {
              setAuthMode("signup");
              setView("auth");
            }
            window.scrollTo(0, 0);
          }}
          onVerifyBadge={(idOrDomain) => {
            setVerifyId(idOrDomain || "");
            setView("verify");
          }}
          onViewBadgeTerms={() => {
            setView("badge_terms");
          }}
          onNavigateBlog={() => {
            setView("blog");
            window.history.pushState({}, "", "/blog");
            window.scrollTo(0, 0);
          }}
          onViewAboutScanner={() => {
            setView("about_scanner");
          }}
        />
      )}
      {view === "404" && (
        <div className="verify-page-shell" style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
          <header className="verify-header">
            <div className="verify-header-inner">
              <button
                className="verify-logo-btn"
                onClick={() => {
                  setView("marketing");
                  window.history.pushState({}, "", "/");
                }}
                aria-label="LeakLens home"
              >
                <span className="verify-logo-text">LEAKLENS</span>
                <span className="verify-logo-pill">404</span>
              </button>
            </div>
          </header>
          <main className="verify-container" style={{ textAlign: "center", margin: "auto" }}>
            <div className="legal-copy-card" style={{ maxWidth: "540px", margin: "0 auto", padding: "48px 32px" }}>
              <h1 style={{ fontFamily: "Instrument Serif", fontSize: "clamp(36px, 6vw, 56px)", margin: "16px 0 12px", lineHeight: 1.05 }}>
                404.
              </h1>
              <p style={{ color: "var(--muted)", fontSize: "15px", lineHeight: 1.6, marginBottom: "28px" }}>
                The page you requested could not be found or has moved.
              </p>
              <button
                type="button"
                className="button primary"
                style={{ minHeight: "44px" }}
                onClick={() => {
                  setView("marketing");
                  window.history.pushState({}, "", "/");
                }}
              >
                Return to homepage
              </button>
            </div>
          </main>
        </div>
      )}
      {view === "app" && (
        <Suspense fallback={<div className="min-h-screen bg-[#07090E]" />}>
          <LoggedInApp
            initialUrl={initialUrl}
            onLogout={async () => {
              await supabase.auth.signOut().catch(() => {});
              setIsLoggedIn(false);
              setView("marketing");
            }}
            onViewHome={() => {
              setView("marketing");
              window.scrollTo(0, 0);
            }}
          />
        </Suspense>
      )}
      {view === "blog" && (
        <Suspense fallback={<div className="min-h-screen bg-[var(--paper)]" />}>
          <BlogView
            initialSlug={blogSlug}
            isLoggedIn={isLoggedIn}
            user={user}
            onGoToApp={() => {
              setView("app");
              window.scrollTo(0, 0);
            }}
            onLogin={() => {
              setAuthMode("login");
              setView("auth");
              window.scrollTo(0, 0);
            }}
            onNavigateHome={() => {
              setView("marketing");
              window.history.pushState({}, "", "/");
              window.scrollTo(0, 0);
            }}
            onNavigateCoverage={() => {
              setView("marketing");
              window.history.pushState({}, "", "/");
              window.location.hash = "#coverage";
              window.scrollTo(0, 0);
            }}
          />
        </Suspense>
      )}
      {view === "auth" && (
        <Suspense fallback={<div className="min-h-screen bg-[#07090E]" />}>
          <AuthScreen
            mode={authMode}
            onMode={setAuthMode}
            onSuccess={() => {
              setIsLoggedIn(true);
              setView("app");
            }}
            onBack={() => setView("marketing")}
          />
        </Suspense>
      )}

      {/* Global Companion V2 */}
      <Companion
        onNavigateCoverage={() => {
          if (view !== "marketing") {
            setView("marketing");
            window.history.pushState({}, "", "/");
          }
          window.location.hash = "#coverage";
          setTimeout(() => {
            document.getElementById("coverage")?.scrollIntoView({ behavior: "smooth" });
          }, 120);
        }}
      />
    </>
  );
}
