import { useState, useEffect } from "react";
import { Arrow, MaterialIcon } from "../common/MaterialIcon";
import { MicroLabel } from "../common/MicroLabel";
import { CustomDropdown } from "../common/CustomDropdown";
import { Tooltip } from "../common/Tooltip";
import { generateBadgeSvg } from "@leaklens/shared";
import * as api from "../../lib/api";
import type { UiBadgeDetail } from "../../lib/api";

export function BadgePanel({
  domainId,
  hostname,
  badgeDetail,
  onUpdateBadgeDetail,
  onRenewBadge,
  isScanRunning,
  rateLimitError,
  onClose,
}: {
  domainId: string;
  hostname: string;
  badgeDetail: UiBadgeDetail | null;
  onUpdateBadgeDetail: (updated: UiBadgeDetail) => void;
  onRenewBadge: () => void;
  isScanRunning: boolean;
  rateLimitError?: string;
  onClose: () => void;
}) {
  const [style, setStyle] = useState<"light" | "dark" | "compact">(badgeDetail?.badge?.style || "light");
  const [displayMode, setDisplayMode] = useState<"neutral" | "clean_when_true">(badgeDetail?.badge?.displayMode || "neutral");

  useEffect(() => {
    if (badgeDetail) {
      setStyle(badgeDetail.badge.style);
      setDisplayMode(badgeDetail.badge.displayMode);
    }
  }, [badgeDetail]);
  const [loadTimedOut, setLoadTimedOut] = useState(false);

  useEffect(() => {
    if (!badgeDetail) {
      const timer = setTimeout(() => setLoadTimedOut(true), 3000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [badgeDetail]);

  const [showConfirmEnable, setShowConfirmEnable] = useState(false);
  const [showConfirmRotate, setShowConfirmRotate] = useState(false);
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const copyToClipboard = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // fallback
    }
  };

  const handleToggleEnable = async () => {
    if (!badgeDetail || !badgeDetail.hasCompletedScan) return;

    if (!badgeDetail.badge.enabled) {
      setShowConfirmEnable(true);
      return;
    }

    // Disable badge
    setLoading(true);
    setActionMessage(null);
    try {
      const res = await api.disableBadge(domainId);
      onUpdateBadgeDetail({
        ...badgeDetail,
        badge: {
          ...badgeDetail.badge,
          enabled: res.badge.enabled,
        },
      });
      setActionMessage("Badge disabled. Embedded badges will now display 'Badge not valid'.");
    } catch (err: any) {
      setActionMessage(err.message || "Failed to disable badge.");
    } finally {
      setLoading(false);
    }
  };

  const confirmEnable = async () => {
    if (!badgeDetail) return;
    setShowConfirmEnable(false);
    setLoading(true);
    setActionMessage(null);
    try {
      const res = await api.enableBadge(domainId);
      onUpdateBadgeDetail({
        ...badgeDetail,
        badge: {
          ...badgeDetail.badge,
          enabled: res.badge.enabled,
        },
      });
      setActionMessage("Badge enabled successfully.");
    } catch (err: any) {
      setActionMessage(err.message || "Failed to enable badge.");
    } finally {
      setLoading(false);
    }
  };

  const handleStyleChange = async (newStyle: "light" | "dark" | "compact") => {
    if (!badgeDetail) return;
    setStyle(newStyle);
    try {
      await api.updateBadge(domainId, { style: newStyle });
      onUpdateBadgeDetail({
        ...badgeDetail,
        badge: { ...badgeDetail.badge, style: newStyle },
      });
    } catch {
      // rollback
      setStyle(badgeDetail.badge.style);
    }
  };

  const handleDisplayModeChange = async (newMode: "neutral" | "clean_when_true") => {
    if (!badgeDetail) return;
    setDisplayMode(newMode);
    try {
      await api.updateBadge(domainId, { displayMode: newMode });
      onUpdateBadgeDetail({
        ...badgeDetail,
        badge: { ...badgeDetail.badge, displayMode: newMode },
      });
    } catch {
      setDisplayMode(badgeDetail.badge.displayMode);
    }
  };

  const handleRotate = async () => {
    if (!badgeDetail) return;
    setShowConfirmRotate(false);
    setLoading(true);
    setActionMessage(null);
    try {
      const res = await api.rotateBadge(domainId);
      onUpdateBadgeDetail({
        ...badgeDetail,
        badge: {
          ...badgeDetail.badge,
          publicId: res.badge.publicId,
        },
      });
      setActionMessage("Badge link regenerated. Prior embeds are now invalid.");
    } catch (err: any) {
      setActionMessage(err.message || "Failed to regenerate badge link.");
    } finally {
      setLoading(false);
    }
  };

  if (!badgeDetail) {
    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" onMouseDown={onClose}>
        <div className="modal badge-modal" onMouseDown={(e) => e.stopPropagation()}>
          <div className="modal-top">
            <MicroLabel>VERIFIED APPS / {hostname.toUpperCase()} / BADGE</MicroLabel>
            <Tooltip tooltipId="badge_panel_close" side="left">
              <button className="icon-button" onClick={onClose} aria-label="Close badge panel">
                <MaterialIcon>close</MaterialIcon>
              </button>
            </Tooltip>
          </div>
          <div style={{ padding: "48px 24px", textAlign: "center" }}>
            {loadTimedOut ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
                <p style={{ color: "var(--foreground)", font: "600 14px 'JetBrains Mono', monospace" }}>
                  Unable to reach badge service
                </p>
                <p style={{ color: "var(--muted)", font: "400 13px 'JetBrains Mono', monospace", maxWidth: "360px" }}>
                  The embed snippet for {hostname} was already copied to your clipboard.
                </p>
                <button type="button" className="button secondary small" onClick={onClose} style={{ marginTop: "8px" }}>
                  Close panel
                </button>
              </div>
            ) : (
              <p style={{ color: "var(--muted)", font: "500 13px 'JetBrains Mono', monospace" }}>
                Loading badge configuration...
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "https://leaklens.com";
  const badgeUrl = `${baseUrl}/badge/${badgeDetail.badge.publicId}.svg`;
  const verifyUrl = `${baseUrl}/verify/${badgeDetail.badge.publicId}`;

  const styleDimensions = {
    light: { width: 320, height: 32 },
    dark: { width: 320, height: 32 },
    compact: { width: 180, height: 24 },
  };

  const currentDims = styleDimensions[style];
  const htmlSnippet = `<a href="${verifyUrl}" target="_blank" rel="noopener noreferrer"><img src="${badgeUrl}?style=${style}" alt="Scanned by LeakLens" width="${currentDims.width}" height="${currentDims.height}"></a>`;
  const markdownSnippet = `[![Scanned by LeakLens](${badgeUrl}?style=${style})](${verifyUrl})`;

  const formattedExpiry = badgeDetail.expiryDate
    ? new Date(badgeDetail.expiryDate).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })
    : null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="badge-panel-title" onMouseDown={onClose}>
      <div className="modal badge-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <MicroLabel>VERIFIED APPS / {hostname.toUpperCase()} / BADGE</MicroLabel>
          <Tooltip tooltipId="badge_panel_close" side="left">
            <button className="icon-button" onClick={onClose} aria-label="Close badge panel">
              <MaterialIcon>close</MaterialIcon>
            </button>
          </Tooltip>
        </div>

        <div className="badge-panel-header">
          <h2 id="badge-panel-title">Scanned by LeakLens Badge</h2>
          <p className="badge-panel-subtitle">
            A live image badge linking to your site's public verification page.
          </p>
        </div>

        {actionMessage && <div className="badge-alert-banner">{actionMessage}</div>}

        {/* Enable / Disable Toggle Section */}
        <div className="badge-control-row">
          <div className="badge-control-text">
            <span className="badge-control-title">Badge status</span>
            <span className="badge-control-desc">
              {badgeDetail.badge.enabled
                ? "Active — public requests will display your badge status."
                : "Disabled — public requests render 'Badge not valid'."}
            </span>
            {!badgeDetail.hasCompletedScan && (
              <span className="badge-warning-text">
                A badge cannot be enabled until the domain has at least one completed scan.
              </span>
            )}
          </div>
          <button
            type="button"
            className={`button small ${badgeDetail.badge.enabled ? "secondary" : "primary"}`}
            disabled={loading || !badgeDetail.hasCompletedScan}
            onClick={handleToggleEnable}
          >
            {badgeDetail.badge.enabled ? "Disable badge" : "Enable badge"}
          </button>
        </div>

        {/* Live Preview Section */}
        <div className="badge-preview-section">
          <div className="badge-preview-top">
            <MicroLabel>LIVE PREVIEW ({style.toUpperCase()})</MicroLabel>
            <span className="badge-status-pill">{badgeDetail.currentState.state}</span>
          </div>
          <div
            className={`badge-preview-canvas canvas-${style}`}
            dangerouslySetInnerHTML={{
              __html: generateBadgeSvg(
                !badgeDetail.badge.enabled
                  ? "invalid"
                  : displayMode === "neutral"
                    ? "neutral"
                    : badgeDetail.currentState.state,
                style,
                badgeDetail.currentState.lastScanDate
              ),
            }}
          />
        </div>

        {/* Configuration Controls */}
        <div className="badge-settings-grid">
          <div className="badge-field">
            <label className="badge-field-label">Style</label>
            <CustomDropdown
              options={[
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
                { value: "compact", label: "Compact" },
              ]}
              value={style}
              onChange={(val) => handleStyleChange(val as any)}
            />
          </div>

          <div className="badge-field">
            <label className="badge-field-label">Display wording</label>
            <CustomDropdown
              options={[
                { value: "neutral", label: "Always show Scanned by LeakLens" },
                { value: "clean_when_true", label: "Show No issues found when true" },
              ]}
              value={displayMode}
              onChange={(val) => handleDisplayModeChange(val as any)}
            />
          </div>
        </div>

        {/* Renewal & Expiry Section */}
        <div className="badge-renewal-box">
          <div className="badge-renewal-info">
            <span className="badge-expiry-label">
              {formattedExpiry ? `Valid until ${formattedExpiry}` : "No completed scan recorded"}
            </span>
            <p className="badge-expiry-note">
              The badge shows Scan expired 30 days after your last scan. Run a new scan to renew it.
            </p>
            {badgeDetail.isExpiringSoon && (
              <span className="badge-warning-text">Fewer than 7 days remain before badge expiration.</span>
            )}
            {rateLimitError && <span className="badge-error-text">{rateLimitError}</span>}
          </div>
          <button
            type="button"
            className="button primary"
            disabled={isScanRunning}
            onClick={onRenewBadge}
          >
            {isScanRunning ? "Scanning..." : "Renew badge"}
          </button>
        </div>

        {/* Embed Snippets */}
        <div className="badge-embed-section">
          <MicroLabel>EMBED SNIPPETS</MicroLabel>
          <div className="badge-panel-snippet-box">
            <div className="badge-panel-snippet-header">
              <span>HTML</span>
              <button
                type="button"
                className="button-link-copy"
                onClick={() => copyToClipboard(htmlSnippet, "html")}
              >
                {copiedKey === "html" ? "Copied" : "Copy HTML"}
              </button>
            </div>
            <pre className="badge-panel-code-preview"><code>{htmlSnippet}</code></pre>
          </div>

          <div className="badge-panel-snippet-box">
            <div className="badge-panel-snippet-header">
              <span>Markdown</span>
              <button
                type="button"
                className="button-link-copy"
                onClick={() => copyToClipboard(markdownSnippet, "md")}
              >
                {copiedKey === "md" ? "Copied" : "Copy Markdown"}
              </button>
            </div>
            <pre className="badge-panel-code-preview"><code>{markdownSnippet}</code></pre>
          </div>
        </div>

        {/* Link Actions & Regeneration */}
        <div className="badge-actions-footer">
          <div className="badge-direct-links">
            <button
              type="button"
              className="button secondary small"
              onClick={() => copyToClipboard(badgeUrl, "badgeUrl")}
            >
              {copiedKey === "badgeUrl" ? "Copied" : "Copy badge link"}
            </button>
            <button
              type="button"
              className="button secondary small"
              onClick={() => copyToClipboard(verifyUrl, "verifyUrl")}
            >
              {copiedKey === "verifyUrl" ? "Copied" : "Copy verification link"}
            </button>
          </div>

          <button
            type="button"
            className="button text danger-text small"
            onClick={() => setShowConfirmRotate(true)}
          >
            Regenerate link
          </button>
        </div>

        {/* Confirm Enable Modal Dialog */}
        {showConfirmEnable && (
          <div className="modal-backdrop sub-dialog" onClick={() => setShowConfirmEnable(false)}>
            <div className="modal confirm-modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-top">
                <MicroLabel>CONFIRM ENABLE BADGE</MicroLabel>
              </div>
              <h3>What becomes public:</h3>
              <ul className="badge-public-list">
                <li><b>Hostname:</b> {hostname}</li>
                <li><b>Last scan date:</b> formatted in UTC</li>
                <li>
                  <b>Status:</b> &ldquo;No issues found in the checks we ran&rdquo; (only if display mode is clean and no issues were found) or &ldquo;Scanned by LeakLens&rdquo;
                </li>
              </ul>
              <p className="badge-confirm-sub">
                LeakLens never reveals vulnerability scores, severity bands, open findings, or technical details on the public badge.
              </p>
              <div className="confirm-buttons-row">
                <button type="button" className="button secondary" onClick={() => setShowConfirmEnable(false)}>
                  Cancel
                </button>
                <button type="button" className="button primary" onClick={confirmEnable}>
                  I understand, enable badge <Arrow />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Confirm Rotate Modal Dialog */}
        {showConfirmRotate && (
          <div className="modal-backdrop sub-dialog" onClick={() => setShowConfirmRotate(false)}>
            <div className="modal confirm-modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-top">
                <MicroLabel>REGENERATE BADGE LINK</MicroLabel>
              </div>
              <h3>Regenerate badge link?</h3>
              <p className="badge-confirm-sub">
                The current public ID will become invalid immediately. All existing HTML and Markdown embeds across your websites will break until updated with the new link.
              </p>
              <div className="confirm-buttons-row">
                <button type="button" className="button secondary" onClick={() => setShowConfirmRotate(false)}>
                  Cancel
                </button>
                <button type="button" className="button primary danger-bg" onClick={handleRotate}>
                  Regenerate link
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

