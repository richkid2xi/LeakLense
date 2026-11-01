import { useEffect, useState } from "react";
import { Arrow, MaterialIcon } from "../components/common/MaterialIcon";
import { MicroLabel } from "../components/common/MicroLabel";
import * as api from "../lib/api";
import type { PublicBadgeData } from "../lib/api";

export function VerifyView({
  initialId,
  onGoHome,
  onScanApp,
  onViewTerms,
  onViewCoverage,
}: {
  initialId?: string;
  onGoHome: () => void;
  onScanApp: () => void;
  onViewTerms: () => void;
  onViewCoverage: () => void;
}) {
  const [query, setQuery] = useState(initialId || "");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<PublicBadgeData | null>(null);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDemo, setIsDemo] = useState(initialId?.toLowerCase() === "demo");

  // Set noindex and no-referrer meta tags on mount
  useEffect(() => {
    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    let referrerMeta = document.querySelector('meta[name="referrer"]') as HTMLMetaElement | null;

    let createdRobots = false;
    let createdReferrer = false;

    if (!robotsMeta) {
      robotsMeta = document.createElement("meta");
      robotsMeta.name = "robots";
      robotsMeta.content = "noindex";
      document.head.appendChild(robotsMeta);
      createdRobots = true;
    } else {
      robotsMeta.content = "noindex";
    }

    if (!referrerMeta) {
      referrerMeta = document.createElement("meta");
      referrerMeta.name = "referrer";
      referrerMeta.content = "no-referrer";
      document.head.appendChild(referrerMeta);
      createdReferrer = true;
    } else {
      referrerMeta.content = "no-referrer";
    }

    return () => {
      if (createdRobots && robotsMeta?.parentNode) {
        robotsMeta.parentNode.removeChild(robotsMeta);
      }
      if (createdReferrer && referrerMeta?.parentNode) {
        referrerMeta.parentNode.removeChild(referrerMeta);
      }
    };
  }, []);

  const runLookup = async (target: string) => {
    const trimmed = target.trim();
    if (!trimmed) return;

    // Static Demo verification handler (no DB, no network, clearly labelled Sample)
    if (trimmed.toLowerCase() === "demo") {
      setIsDemo(true);
      setData({
        status: "active_clean",
        hostname: "demo.example.com",
        lastScanDate: "Oct 25, 2026",
        checkedAt: new Date().toISOString(),
      });
      setSearched(true);
      setError(null);
      setLoading(false);
      return;
    }

    setIsDemo(false);
    setLoading(true);
    setError(null);
    try {
      const res = await api.lookupPublicBadge(trimmed);
      setData(res);
      setSearched(true);
    } catch {
      setError("Unable to complete verification check right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialId) {
      runLookup(initialId);
    }
  }, [initialId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      runLookup(query.trim());
    }
  };

  const getStatusDisplay = (status: PublicBadgeData["status"]) => {
    switch (status) {
      case "active_clean":
        return {
          title: "No issues found in the checks we ran",
          dotClass: "verified",
          description: "All checks completed with zero open findings at the time of the scan.",
        };
      case "active_neutral":
        return {
          title: "Scanned by LeakLens",
          dotClass: "verified",
          description: "The site was scanned by LeakLens. Finding details remain private to the owner.",
        };
      case "expired":
        return {
          title: "Scan expired",
          dotClass: "expired",
          description: "The latest scan was completed more than 30 days ago, or domain verification has lapsed.",
        };
      case "invalid":
      default:
        return {
          title: "Badge not valid",
          dotClass: "pending",
          description: "This badge ID or hostname is not recognized, has been revoked, or is not opt-in.",
        };
    }
  };

  const statusInfo = data ? getStatusDisplay(data.status) : null;

  return (
    <div className="verify-page-shell">
      <header className="verify-header">
        <div className="verify-header-inner">
          <button className="verify-logo-btn" onClick={onGoHome} aria-label="LeakLens home">
            <span className="verify-logo-text">LEAKLENS</span>
            <span className="verify-logo-pill">VERIFICATION</span>
          </button>
          <button className="button small primary" onClick={onScanApp}>
            Scan your own app <Arrow />
          </button>
        </div>
      </header>

      <main className="verify-container">
        <div className="verify-search-section">
          <MicroLabel>PUBLIC BADGE VERIFIER</MicroLabel>
          <h1 className="verify-main-title">Verify a badge.</h1>
          <p className="verify-main-subtitle">
            Paste a badge image URL, embed link, badge ID, or domain to confirm its status.
          </p>

          <form className="verify-search-form" onSubmit={handleSubmit}>
            <div className="verify-input-wrap">
              <MaterialIcon>search</MaterialIcon>
              <input
                type="text"
                className="verify-input"
                placeholder="https://leaklens.com/verify/... or example.com"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                maxLength={255}
                autoFocus
              />
            </div>
            <button type="submit" className="button primary verify-submit-btn" disabled={loading || !query.trim()}>
              {loading ? "Checking..." : "Verify"}
            </button>
          </form>

          {error && <div className="verify-error-banner">{error}</div>}
        </div>

        {searched && data && (
          <div className="verify-result-card">
            <div className="verify-card-top">
              <div className="verify-status-badge">
                <i className={`status-dot ${statusInfo?.dotClass}`} />
                <span className="verify-status-title">{statusInfo?.title}</span>
                {isDemo && <span className="find-card-chip" style={{ marginLeft: "8px" }}>Sample</span>}
              </div>
              <span className="verify-checked-time">
                Checked {new Date(data.checkedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
              </span>
            </div>

            {data.hostname ? (
              <div className="verify-host-block">
                <div className="verify-hostname font-mono">{data.hostname}</div>
                <p className="verify-host-hint">
                  {isDemo ? "Sample demonstration hostname" : "Check that this matches the site you are on"}
                </p>
              </div>
            ) : (
              <div className="verify-host-block">
                <div className="verify-hostname font-mono">—</div>
                <p className="verify-host-hint">No active badge found for this identifier or host</p>
              </div>
            )}

            <div className="verify-meta-grid">
              <div className="verify-meta-item">
                <span className="verify-meta-label">LAST SCAN COMPLETED</span>
                <span className="verify-meta-value">{data.lastScanDate || "None recorded"}</span>
              </div>
              <div className="verify-meta-item">
                <span className="verify-meta-label">STATUS SUMMARY</span>
                <span className="verify-meta-value">{statusInfo?.description}</span>
              </div>
            </div>

            <div className="verify-disclaimer-box">
              <div className="verify-disclaimer-title">
                <MaterialIcon>info</MaterialIcon>
                <span>What this badge means</span>
              </div>
              <p className="verify-disclaimer-text">
                LeakLens is not a security audit or certification; a badge means the site was scanned and, where stated,
                no issues were found in the listed checks.
              </p>
              <div className="verify-disclaimer-links">
                <button type="button" className="link-button" onClick={onViewCoverage}>
                  View checks we run
                </button>
                <span className="bullet-sep">·</span>
                <button type="button" className="link-button" onClick={onViewTerms}>
                  Badge terms
                </button>
              </div>
            </div>

            <div className="verify-cta-row">
              <button className="button primary wide" onClick={onScanApp}>
                Scan your own app <Arrow />
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
