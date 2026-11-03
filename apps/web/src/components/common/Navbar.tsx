import { useState, useEffect } from "react";
import { MaterialIcon } from "./MaterialIcon";
import { Tooltip } from "./Tooltip";

export interface NavbarProps {
  activeRoute?: "home" | "blog" | "coverage";
  isLoggedIn?: boolean;
  user?: { name?: string; email?: string } | null;
  onNavigateHome?: () => void;
  onNavigateBlog?: () => void;
  onGoToApp?: () => void;
  onLogin?: () => void;
  onScanClick?: () => void;
  showBadgeSection?: boolean;
}

export const NAVBAR_SCROLL_THRESHOLD_PX = 8;

export function isNavbarScrolled(scrollY: number): boolean {
  return scrollY > NAVBAR_SCROLL_THRESHOLD_PX;
}

const BRAND = "LEAKLENS";

export function Navbar({
  activeRoute = "home",
  isLoggedIn = false,
  user,
  onNavigateHome,
  onNavigateBlog,
  onGoToApp,
  onLogin,
  onScanClick,
  showBadgeSection = false,
}: NavbarProps) {
  const [navScrolled, setNavScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setNavScrolled(isNavbarScrolled(window.scrollY));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const closeMenu = () => setMenuOpen(false);

  const handleWordmarkClick = (e: React.MouseEvent) => {
    closeMenu();
    if (activeRoute !== "home") {
      if (onNavigateHome) {
        e.preventDefault();
        onNavigateHome();
      }
    }
  };

  const handleSectionLinkClick = (anchor: string) => (e: React.MouseEvent) => {
    closeMenu();
    if (activeRoute !== "home") {
      if (onNavigateHome) {
        e.preventDefault();
        onNavigateHome();
        window.setTimeout(() => {
          window.location.hash = anchor;
        }, 50);
      }
    }
  };

  const handleBlogClick = (e: React.MouseEvent) => {
    closeMenu();
    if (activeRoute !== "blog") {
      if (onNavigateBlog) {
        e.preventDefault();
        onNavigateBlog();
      }
    }
  };

  const handleCtaClick = (e: React.MouseEvent) => {
    closeMenu();
    if (isLoggedIn) {
      if (onGoToApp) {
        e.preventDefault();
        onGoToApp();
      }
    } else {
      if (onScanClick) {
        e.preventDefault();
        onScanClick();
      } else if (activeRoute !== "home" && onNavigateHome) {
        e.preventDefault();
        onNavigateHome();
        window.setTimeout(() => {
          window.location.hash = "#scan";
        }, 50);
      }
    }
  };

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

  return (
    <header
      className={`topbar ${navScrolled ? "scrolled" : ""}`}
      data-testid="navbar"
      data-scrolled={navScrolled}
    >
      <a
        className="wordmark"
        href={activeRoute === "home" ? "#top" : "/"}
        onClick={handleWordmarkClick}
      >
        {BRAND}
        <sup>®</sup>
      </a>

      <button
        type="button"
        className="menu-toggle"
        aria-expanded={menuOpen}
        aria-label="Toggle navigation"
        onClick={() => setMenuOpen(!menuOpen)}
      >
        <MaterialIcon>{menuOpen ? "close" : "menu"}</MaterialIcon>
      </button>

      <nav className={menuOpen ? "open" : ""}>
        <a
          href={activeRoute === "home" ? "#findings" : "/#findings"}
          onClick={handleSectionLinkClick("#findings")}
        >
          What we find
        </a>
        <a
          href={activeRoute === "home" ? "#coverage" : "/#coverage"}
          onClick={handleSectionLinkClick("#coverage")}
        >
          Coverage
        </a>
        <a
          href={activeRoute === "home" ? "#how" : "/#how"}
          onClick={handleSectionLinkClick("#how")}
        >
          How it works
        </a>
        <a
          href={activeRoute === "home" ? "#safety" : "/#safety"}
          onClick={handleSectionLinkClick("#safety")}
        >
          Safety
        </a>
        <a
          href="/blog"
          className={activeRoute === "blog" ? "active" : ""}
          aria-current={activeRoute === "blog" ? "page" : undefined}
          onClick={handleBlogClick}
        >
          Blog
        </a>
        {showBadgeSection && (
          <a
            href={activeRoute === "home" ? "#badge" : "/#badge"}
            onClick={handleSectionLinkClick("#badge")}
          >
            Badges
          </a>
        )}
        <a
          href={activeRoute === "home" ? "#faq" : "/#faq"}
          onClick={handleSectionLinkClick("#faq")}
        >
          FAQ
        </a>

        {isLoggedIn ? (
          <Tooltip tooltipId="nav_account" side="bottom">
            <button
              type="button"
              className="nav-avatar-btn"
              onClick={() => {
                closeMenu();
                onGoToApp?.();
              }}
              aria-label={`Signed in as ${user?.name || user?.email || "User"} — Go to Dashboard`}
            >
              <span className="nav-avatar-circle">{userInitials}</span>
              <span className="nav-avatar-name">{user?.name || "Dashboard"}</span>
            </button>
          </Tooltip>
        ) : (
          <button
            type="button"
            className="nav-login"
            onClick={() => {
              closeMenu();
              onLogin?.();
            }}
          >
            Log in
          </button>
        )}

        <a
          className="button primary nav-cta"
          href={isLoggedIn ? (activeRoute === "home" ? "#top" : "/") : (activeRoute === "home" ? "#scan" : "/#scan")}
          onClick={handleCtaClick}
        >
          {isLoggedIn ? "Open scanner" : "Scan my app"}
        </a>
      </nav>
    </header>
  );
}
