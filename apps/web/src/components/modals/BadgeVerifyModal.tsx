import { useState, useEffect, useRef } from "react";
import { MaterialIcon, Arrow } from "../common/MaterialIcon";
import { MicroLabel } from "../common/MicroLabel";
import { generateBadgeSvg, BADGE_DIMENSIONS } from "@leaklens/shared";
import * as api from "../../lib/api";
import type { PublicBadgeData } from "../../lib/api";

interface BadgeVerifyModalProps {
  isOpen: boolean;
  initialQuery?: string;
  onClose: () => void;
  onStartScan?: () => void;
  onViewBadgeTerms?: () => void;
}

export function BadgeVerifyModal({
  isOpen,
  initialQuery = "",
  onClose,
  onStartScan,
  onViewBadgeTerms,
}: BadgeVerifyModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [data, setData] = useState<PublicBadgeData | null>(null);
  const [loading, setLoading] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery(initialQuery);
      setTimeout(() => inputRef.current?.focus(), 80);
    } else {
      setData(null);
      setLoading(false);
      setIsDemo(false);
    }
  }, [isOpen, initialQuery]);

  // Real-time lookup with debounce
  useEffect(() => {
    if (!isOpen) return;

    const trimmed = query.trim();
    if (!trimmed) {
      setData(null);
      setLoading(false);
      setIsDemo(false);
      return;
    }

    if (trimmed.toLowerCase() === "demo") {
      setIsDemo(true);
      setData({
        status: "active_clean",
        hostname: "demo.example.com",
        lastScanDate: "Oct 25, 2026",
        checkedAt: new Date().toISOString(),
      });
      setLoading(false);
      return;
    }

    setIsDemo(false);
    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        const res = await api.lookupPublicBadge(trimmed);
        setData(res);
      } catch {
        setData({
          status: "invalid",
          checkedAt: new Date().toISOString(),
        });
      } finally {
        setLoading(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  // Escape key listener
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const renderBadgeStatus = () => {
    if (loading) {
      return (
        <div className="verify-modal-loading">
          <span className="verify-modal-spinner" aria-hidden="true" />
          <span>Checking badge status in real time...</span>
        </div>
      );
    }

    if (!data) {
      return (
        <div className="verify-modal-empty">
          <p>Paste any website URL, domain, or badge link above to check its status.</p>
          <button
            type="button"
            className="verify-modal-demo-link"
            onClick={() => setQuery("demo")}
          >
            <span>Or test with a sample verification (demo)</span> &rarr;
          </button>
        </div>
      );
    }

    const { status, hostname, lastScanDate } = data;
    const isClean = status === "active_clean";
    const isNeutral = status === "active_neutral";
    const isExpired = status === "expired";
    const isInvalid = status === "invalid";

    const badgeSvg = isClean
      ? generateBadgeSvg("clean", "dark")
      : isNeutral
        ? generateBadgeSvg("neutral", "dark", lastScanDate)
        : isExpired
          ? generateBadgeSvg("expired", "dark")
          : generateBadgeSvg("expired", "dark");

    return (
      <div className="verify-modal-result">
        {/* Top Result Banner */}
        <div className={`verify-result-card ${status}`}>
          <div className="verify-result-header">
            <div>
              <span className={`verify-status-pill ${status}`}>
                {isClean && "No issues found in checks run"}
                {isNeutral && "Scanned by LeakLens"}
                {isExpired && "Scan expired"}
                {isInvalid && "Badge not valid"}
              </span>
              {isDemo && <span className="find-card-chip" style={{ marginLeft: "8px" }}>Sample</span>}
            </div>
            {hostname && <span className="verify-hostname">{hostname}</span>}
          </div>

          {!isInvalid && (
            <div className="verify-badge-preview-box">
              <div
                className="badge-svg-wrap"
                style={{
                  width: BADGE_DIMENSIONS.dark.width,
                  height: BADGE_DIMENSIONS.dark.height,
                }}
                dangerouslySetInnerHTML={{ __html: badgeSvg }}
                role="img"
                aria-label={`Live badge for ${hostname || "domain"}`}
              />
            </div>
          )}

          <div className="verify-result-details">
            {lastScanDate && (
              <div className="verify-detail-row">
                <span className="verify-detail-label">LATEST SCAN:</span>
                <span className="verify-detail-val">{lastScanDate}</span>
              </div>
            )}
            <div className="verify-detail-row">
              <span className="verify-detail-label">VERIFICATION TYPE:</span>
              <span className="verify-detail-val">
                Passive external exposure inspection &middot; Read-only
              </span>
            </div>
          </div>

          <p className="verify-result-note">
            {isClean &&
              "A passive read-only scan found no issues for the checks run on this date. Findings are private to the site owner."}
            {isNeutral &&
              "The site was scanned on the date shown. Findings are kept private to the site owner."}
            {isExpired &&
              "This scan is older than 30 days. Badges automatically expire unless a rescan is completed within 30 days."}
            {isInvalid &&
              "No active badge exists for this domain or ID. Either the owner has not enabled a badge, or the domain has not been verified."}
          </p>
        </div>
      </div>
    );
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-modal-title"
      onMouseDown={onClose}
    >
      <div
        className="modal verify-badge-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-top">
          <MicroLabel>LEAKLENS / VERIFICATION</MicroLabel>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <MaterialIcon>close</MaterialIcon>
          </button>
        </div>

        <h2 id="verify-modal-title">Verify a badge.</h2>
        <p className="verify-modal-subtitle">
          Real-time verification for sites embedding the Scanned by LeakLens badge.
        </p>

        <div className="verify-modal-search-box">
          <MaterialIcon className="verify-search-icon">language</MaterialIcon>
          <input
            ref={inputRef}
            type="text"
            className="verify-modal-input"
            placeholder="Paste site domain, URL, or badge ID..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Domain, URL or badge ID to verify"
          />
          {query && (
            <button
              type="button"
              className="verify-modal-clear-btn"
              onClick={() => setQuery("")}
              aria-label="Clear input"
            >
              <MaterialIcon>close</MaterialIcon>
            </button>
          )}
        </div>

        <div className="verify-modal-body">
          {renderBadgeStatus()}
        </div>

        <div className="verify-modal-footer">
          <div className="verify-modal-footer-left">
            {onViewBadgeTerms && (
              <button
                type="button"
                className="link-button verify-footer-link"
                onClick={onViewBadgeTerms}
              >
                Badge terms of use
              </button>
            )}
          </div>
          <div className="verify-modal-footer-right">
            <button
              type="button"
              className="button secondary small"
              onClick={onClose}
            >
              Close
            </button>
            {onStartScan && (
              <button
                type="button"
                className="button primary small"
                onClick={() => {
                  onClose();
                  onStartScan();
                }}
              >
                Scan your app <Arrow />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

