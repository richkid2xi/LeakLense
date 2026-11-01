import { useEffect, useState } from "react";
import { companionEvents } from "./lib/companion/events";
import { NodeNetwork } from "./components/common/NodeNetwork";
import { MarketingView } from "./views/MarketingView";
import { AuthMode, AuthScreen } from "./views/AuthScreen";
import { LoggedInApp } from "./views/LoggedInApp";
import { VerifyView } from "./views/VerifyView";
import { BadgeTermsView } from "./views/BadgeTermsView";
import { AboutScannerView } from "./views/AboutScannerView";
import { supabase } from "./lib/supabase";

export { VerificationModal } from "./components/modals/VerificationModal";

export type AppView =
  | "marketing"
  | "auth"
  | "app"
  | "verify"
  | "badge_terms"
  | "about_scanner";

export default function App() {
  const [view, setView] = useState<AppView>(() => {
    if (typeof window !== "undefined") {
      const path = window.location.pathname;
      if (path.startsWith("/verify")) return "verify";
      if (path === "/terms/badge" || path === "/badge/terms") return "badge_terms";
      if (path === "/about-scanner" || path === "/about_scanner") return "about_scanner";
    }
    return "marketing";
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
    const name =
      u.user_metadata?.full_name ||
      u.user_metadata?.name ||
      (u.email ? u.email.split("@")[0] : "User");
    return { email: u.email || "", name };
  };

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (path.startsWith("/verify")) {
        const match = path.match(/^\/verify\/([^/]+)/);
        setVerifyId(match ? match[1]! : "");
        setView("verify");
      } else if (path === "/terms/badge" || path === "/badge/terms") {
        setView("badge_terms");
      } else if (path === "/about-scanner" || path === "/about_scanner") {
        setView("about_scanner");
      } else if (!isLoggedIn) {
        setView("marketing");
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [isLoggedIn]);

  useEffect(() => {
    // Check initial active session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setIsLoggedIn(true);
        setUser(extractUser(session));
        // Don't override special pages if user directly navigated to them
        const path = window.location.pathname;
        if (
          !path.startsWith("/verify") &&
          !path.includes("/terms/badge") &&
          !path.includes("/about-scanner")
        ) {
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
    companionEvents.emit("route_changed", { route: view });
  }, [view]);

  return (
    <>
      <NodeNetwork />
      {view === "verify" && (
        <VerifyView
          initialId={verifyId}
          onGoHome={() => {
            window.history.pushState({}, "", "/");
            setView(isLoggedIn ? "app" : "marketing");
          }}
          onScanApp={() => {
            window.history.pushState({}, "", "/");
            setView(isLoggedIn ? "app" : "marketing");
            window.scrollTo(0, 0);
          }}
          onViewTerms={() => {
            window.history.pushState({}, "", "/terms/badge");
            setView("badge_terms");
          }}
          onViewCoverage={() => {
            window.history.pushState({}, "", "/#coverage");
            setView("marketing");
          }}
        />
      )}
      {view === "badge_terms" && (
        <BadgeTermsView
          onGoHome={() => {
            window.history.pushState({}, "", "/");
            setView(isLoggedIn ? "app" : "marketing");
          }}
          onScanApp={() => {
            window.history.pushState({}, "", "/");
            setView(isLoggedIn ? "app" : "marketing");
            window.scrollTo(0, 0);
          }}
        />
      )}
      {view === "about_scanner" && (
        <AboutScannerView
          onGoHome={() => {
            window.history.pushState({}, "", "/");
            setView(isLoggedIn ? "app" : "marketing");
          }}
          onScanApp={() => {
            window.history.pushState({}, "", "/");
            setView(isLoggedIn ? "app" : "marketing");
            window.scrollTo(0, 0);
          }}
          onViewCoverage={() => {
            window.history.pushState({}, "", "/#coverage");
            setView("marketing");
          }}
        />
      )}
      {view === "app" && (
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
      )}
      {view === "auth" && (
        <AuthScreen
          mode={authMode}
          onMode={setAuthMode}
          onSuccess={() => {
            setIsLoggedIn(true);
            setView("app");
          }}
          onBack={() => setView("marketing")}
        />
      )}
      {view === "marketing" && (
        <MarketingView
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
            const targetUrl = idOrDomain ? `/verify/${encodeURIComponent(idOrDomain)}` : "/verify";
            window.history.pushState({}, "", targetUrl);
            setVerifyId(idOrDomain || "");
            setView("verify");
            window.scrollTo(0, 0);
          }}
          onViewBadgeTerms={() => {
            window.history.pushState({}, "", "/terms/badge");
            setView("badge_terms");
            window.scrollTo(0, 0);
          }}
          onViewAboutScanner={() => {
            window.history.pushState({}, "", "/about-scanner");
            setView("about_scanner");
            window.scrollTo(0, 0);
          }}
        />
      )}
    </>
  );
}
