import { useState } from "react";
import {
  generateBadgeSvg,
  type BadgeStyle,
  type BadgeState,
  BADGE_DIMENSIONS,
} from "@leaklens/shared";
import { Arrow, MaterialIcon } from "../common/MaterialIcon";
import { MicroLabel } from "../common/MicroLabel";

interface BadgeShowcaseProps {
  onVerifyBadge?: (badgeIdOrDomain: string) => void;
  onViewDemo?: () => void;
  onGoToApp?: () => void;
  isLoggedIn?: boolean;
}

const SAMPLE_DATE = "Oct 25, 2026";

const STYLES: { id: BadgeStyle; name: string }[] = [
  { id: "dark", name: "Dark" },
  { id: "light", name: "Light" },
  { id: "compact", name: "Compact" },
];

const STATES: { id: BadgeState; label: string; desc: string }[] = [
  {
    id: "neutral",
    label: "Neutral",
    desc: "States the site was scanned and the date. Keeps findings private.",
  },
  {
    id: "clean",
    label: "Clean when true",
    desc: "States no issues were found in the checks run, only while true.",
  },
  {
    id: "expired",
    label: "Expired",
    desc: "Displays scan expired after 30 days without a rescan.",
  },
];

export function BadgeShowcase({
  onVerifyBadge,
  onViewDemo,
  onGoToApp,
  isLoggedIn = false,
}: BadgeShowcaseProps) {
  const [selectedStyle, setSelectedStyle] = useState<BadgeStyle>("dark");
  const [verifyInput, setVerifyInput] = useState("");
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const embedSnippet = `<a href="https://leaklens.com/verify/your-badge-id" target="_blank" rel="noopener noreferrer">\n  <img src="https://leaklens.com/badge/your-badge-id.svg" alt="Scanned by LeakLens" />\n</a>`;

  const copyEmbedSnippet = async () => {
    try {
      await navigator.clipboard.writeText(embedSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyInput.trim() && onVerifyBadge) {
      onVerifyBadge(verifyInput.trim());
    }
  };

  return (
    <section className="badge-showcase grid-section reveal-target" id="badge">
      <div className="section-intro">
        <MicroLabel>04.5 / OPT-IN BADGE</MicroLabel>
        <h2>Show your scan.</h2>
        <p className="badge-showcase-summary">
          Site owners can embed a live badge that links to a public verification page.
        </p>

        <div className="badge-rules-row">
          <div className="badge-rule">
            <span className="badge-rule-num">1</span>
            <p>Expires 30 days after your latest completed scan.</p>
          </div>
          <div className="badge-rule">
            <span className="badge-rule-num">2</span>
            <p>Displays &ldquo;No issues found&rdquo; only when true for the checks run.</p>
          </div>
          <div className="badge-rule">
            <span className="badge-rule-num">3</span>
            <p>Never a security certification, warranty, or seal.</p>
          </div>
        </div>
      </div>

      {/* Style Switcher */}
      <div className="badge-style-bar" role="radiogroup" aria-label="Badge visual style preview">
        <span className="badge-style-label">STYLE:</span>
        <div className="badge-style-buttons">
          {STYLES.map((st) => (
            <button
              key={st.id}
              type="button"
              role="radio"
              aria-checked={selectedStyle === st.id}
              className={`badge-style-btn ${selectedStyle === st.id ? "is-active" : ""}`}
              onClick={() => setSelectedStyle(st.id)}
            >
              {st.name}
            </button>
          ))}
        </div>
      </div>

      {/* Badge Samples Grid: 3 states rendered with real generateBadgeSvg */}
      <div className="badge-grid" role="region" aria-label="Badge visual states in selected style">
        {STATES.map((stateItem) => {
          const svgContent = generateBadgeSvg(
            stateItem.id,
            selectedStyle,
            stateItem.id === "neutral" ? SAMPLE_DATE : undefined
          );
          const dimensions = BADGE_DIMENSIONS[selectedStyle];

          return (
            <article key={stateItem.id} className="badge-card">
              <div className="badge-card-header">
                <span className="badge-card-state-title">{stateItem.label}</span>
                <span className="find-card-chip">Sample</span>
              </div>
              <p className="badge-card-state-desc">{stateItem.desc}</p>
              <div
                className={`badge-svg-container ${selectedStyle === "light" ? "bg-light-preview" : "bg-dark-preview"}`}
              >
                <div
                  className="badge-svg-wrap"
                  style={{ width: dimensions.width, height: dimensions.height }}
                  dangerouslySetInnerHTML={{ __html: svgContent }}
                  role="img"
                  aria-label={`Sample LeakLens badge in ${selectedStyle} style: ${stateItem.label}`}
                />
              </div>
            </article>
          );
        })}
      </div>

      {/* Mock Browser Footer Strip */}
      <div className="mock-browser-wrap" role="region" aria-label="Mock website footer demonstration">
        <div className="mock-browser-bar">
          <div className="mock-browser-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <span className="mock-browser-address">https://example-saas.com (Mock site footer)</span>
        </div>
        <div className="mock-site-footer">
          <div className="mock-footer-left">
            <strong>Acme Cloud</strong>
            <span>&copy; 2026 Acme Corp &middot; Privacy &middot; Terms</span>
          </div>
          <div className="mock-footer-right">
            <div
              className="badge-svg-wrap"
              style={{
                width: BADGE_DIMENSIONS.compact.width,
                height: BADGE_DIMENSIONS.compact.height,
              }}
              dangerouslySetInnerHTML={{
                __html: generateBadgeSvg("clean", "compact"),
              }}
              role="img"
              aria-label="Sample clean badge rendered in mock footer"
            />
          </div>
        </div>
      </div>

      {/* Embed Code Snippet Block & Actions */}
      <div className="badge-actions-grid">
        <div className="badge-embed-box">
          <div className="badge-embed-header">
            <span className="badge-embed-title">HTML EMBED SNIPPET</span>
            <button
              type="button"
              className="button small"
              onClick={copyEmbedSnippet}
              aria-label="Copy HTML embed snippet"
            >
              {copiedSnippet ? "Copied" : "Copy snippet"}
            </button>
          </div>
          <pre className="badge-embed-code">
            <code>{embedSnippet}</code>
          </pre>
          <p className="badge-embed-hint">
            Placeholders like <code>your-badge-id</code> are replaced with your verified domain public ID.
          </p>
        </div>

        <div className="badge-verify-box">
          <span className="badge-verify-title">PUBLIC VERIFIER</span>
          <p className="badge-verify-copy">
            Anyone can look up a badge ID or domain to view its current scan date and status.
          </p>

          <form className="badge-verify-form" onSubmit={handleVerifySubmit}>
            <input
              type="text"
              className="badge-verify-input"
              placeholder="Paste badge ID or domain..."
              value={verifyInput}
              onChange={(e) => setVerifyInput(e.target.value)}
              aria-label="Badge ID or domain to verify"
            />
            <button
              type="submit"
              className="button primary"
              disabled={!verifyInput.trim()}
            >
              Verify <Arrow />
            </button>
          </form>

          <div className="badge-demo-links">
            <button
              type="button"
              className="link-button badge-demo-btn"
              onClick={onViewDemo}
            >
              <MaterialIcon>visibility</MaterialIcon>
              <span>See what a visitor sees (/verify/demo)</span>
            </button>

            {isLoggedIn && onGoToApp && (
              <button
                type="button"
                className="button outline small"
                onClick={onGoToApp}
              >
                Show this on your site
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

