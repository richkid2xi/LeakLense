import { useState } from "react";
import {
  generateBadgeSvg,
  type BadgeStyle,
  BADGE_DIMENSIONS,
} from "@leaklens/shared";
import { Arrow, MaterialIcon } from "../common/MaterialIcon";
import { MicroLabel } from "../common/MicroLabel";

interface BadgeShowcaseProps {
  onVerifyBadge?: (badgeIdOrDomain?: string) => void;
  onViewBadgeTerms?: () => void;
  onGoToApp?: () => void;
  isLoggedIn?: boolean;
}

const STYLES: { id: BadgeStyle; name: string }[] = [
  { id: "dark", name: "Dark" },
  { id: "light", name: "Light" },
  { id: "compact", name: "Compact" },
];

export function BadgeShowcase({
  onVerifyBadge,
  onViewBadgeTerms,
  onGoToApp,
  isLoggedIn = false,
}: BadgeShowcaseProps) {
  const [selectedStyle, setSelectedStyle] = useState<BadgeStyle>("dark");
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const embedSnippet = `<a href="https://leaklens.com/verify/your-app.com" target="_blank" rel="noopener noreferrer">\n  <img src="https://leaklens.com/badge/your-app.com.svg?style=${selectedStyle}" alt="Scanned by LeakLens" />\n</a>`;

  const copyEmbedSnippet = async () => {
    try {
      await navigator.clipboard.writeText(embedSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      // Fallback
    }
  };

  const dimensions = BADGE_DIMENSIONS[selectedStyle];
  const liveSvg = generateBadgeSvg("clean", selectedStyle);

  return (
    <section className="badge-showcase grid-section reveal-target" id="badge">
      <div className="badge-showcase-grid">
        {/* Left Column: Context, Rules, and Verifier Action */}
        <div className="badge-showcase-info">
          <div className="section-title">
            <MicroLabel>OPT-IN BADGE</MicroLabel>
            <h2>Show your scan.</h2>
            <p className="badge-showcase-summary">
              Site owners can display an opt-in live badge that links to their scan verification.
            </p>
          </div>

          <div className="badge-rules-list">
            <div className="badge-rule-card">
              <span className="badge-rule-pill">01</span>
              <div className="badge-rule-content">
                <strong>30-day dynamic window</strong>
                <p>Expires 30 days after your latest completed scan without a rescan.</p>
              </div>
            </div>
            <div className="badge-rule-card">
              <span className="badge-rule-pill">02</span>
              <div className="badge-rule-content">
                <strong>Accurate status</strong>
                <p>Displays &ldquo;No issues found&rdquo; only while true for the checks run.</p>
              </div>
            </div>
            <div className="badge-rule-card">
              <span className="badge-rule-pill">03</span>
              <div className="badge-rule-content">
                <strong>Zero false claims</strong>
                <p>Never a security certification, warranty, or marketing seal.</p>
              </div>
            </div>
          </div>

          <div className="badge-showcase-actions">
            <button
              type="button"
              className="button primary small"
              onClick={() => onVerifyBadge?.()}
            >
              Verify a badge <Arrow />
            </button>
            {onViewBadgeTerms && (
              <button
                type="button"
                className="link-button badge-terms-link"
                onClick={onViewBadgeTerms}
              >
                Badge terms
              </button>
            )}
            {isLoggedIn && onGoToApp && (
              <button
                type="button"
                className="button outline small"
                onClick={onGoToApp}
              >
                Get badge for your app
              </button>
            )}
          </div>
        </div>

        {/* Right Column: Style Switcher, Live SVG Preview, Embed Snippet */}
        <div className="badge-showcase-preview">
          <div className="badge-preview-card">
            <div className="badge-preview-top">
              <span className="badge-preview-label">LIVE BADGE PREVIEW</span>
              <div className="badge-style-segmented" role="radiogroup" aria-label="Badge style">
                {STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    role="radio"
                    aria-checked={selectedStyle === st.id}
                    className={`badge-segment-btn ${selectedStyle === st.id ? "is-active" : ""}`}
                    onClick={() => setSelectedStyle(st.id)}
                  >
                    {st.name}
                  </button>
                ))}
              </div>
            </div>

            <div
              className={`badge-live-canvas ${selectedStyle === "light" ? "is-light-bg" : "is-dark-bg"}`}
            >
              <div
                className="badge-svg-wrap"
                style={{ width: dimensions.width, height: dimensions.height }}
                dangerouslySetInnerHTML={{ __html: liveSvg }}
                role="img"
                aria-label={`Live LeakLens badge in ${selectedStyle} style`}
              />
            </div>

            <div className="badge-snippet-block">
              <div className="badge-snippet-bar">
                <span className="badge-snippet-title">HTML EMBED SNIPPET</span>
                <button
                  type="button"
                  className="badge-snippet-copy-btn"
                  onClick={copyEmbedSnippet}
                  aria-label="Copy embed snippet"
                >
                  <MaterialIcon>{copiedSnippet ? "check" : "terminal"}</MaterialIcon>
                  <span>{copiedSnippet ? "Copied" : "Copy"}</span>
                </button>
              </div>
              <pre className="badge-snippet-code">
                <code>{embedSnippet}</code>
              </pre>
            </div>
            <p className="badge-snippet-footnote">
              Embeds dynamically update with your most recent scan. Findings remain private to you.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
