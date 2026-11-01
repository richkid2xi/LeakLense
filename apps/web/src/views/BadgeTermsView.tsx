import { Arrow } from "../components/common/MaterialIcon";
import { MicroLabel } from "../components/common/MicroLabel";

export function BadgeTermsView({
  onGoHome,
  onScanApp,
}: {
  onGoHome: () => void;
  onScanApp: () => void;
}) {
  return (
    <div className="verify-page-shell">
      <header className="verify-header">
        <div className="verify-header-inner">
          <button className="verify-logo-btn" onClick={onGoHome} aria-label="LeakLens home">
            <span className="verify-logo-text">LEAKLENS</span>
            <span className="verify-logo-pill">TERMS</span>
          </button>
          <button className="button small primary" onClick={onScanApp}>
            Scan your own app <Arrow />
          </button>
        </div>
      </header>

      <main className="verify-container">
        <div className="verify-search-section">
          <MicroLabel>LEGAL &amp; COMPLIANCE</MicroLabel>
          <h1 className="verify-main-title">Badge Terms of Use</h1>
          <p className="verify-main-subtitle">
            Rules and guidelines for embedding and displaying a LeakLens badge.
          </p>
        </div>

        <div className="legal-copy-card">
          <section className="legal-section">
            <h2>1. What the badge indicates</h2>
            <p>
              A LeakLens badge communicates only that a site was scanned for a specific set of public exposures on the date
              indicated. It is not an audit, continuous endorsement, or guarantee of complete coverage. It reflects only the
              checks listed in our public documentation.
            </p>
          </section>

          <section className="legal-section">
            <h2>2. No implying endorsement or certification</h2>
            <p>
              Displaying a badge must not be paired with misleading language, including claims that an application is
              unhackable, immune to threats, or endorsed by LeakLens. Badges must link directly to the public verification page
              provided.
            </p>
          </section>

          <section className="legal-section">
            <h2>3. Revocation and expiration</h2>
            <p>
              Badges automatically transition to expired after 30 days without a rescan, or when domain ownership verification
              lapses. LeakLens reserves the right to revoke any badge immediately if it is used deceptively or placed on
              unauthorized domains.
            </p>
          </section>

          <section className="legal-section">
            <h2>4. Owner responsibility</h2>
            <p>
              The website owner is solely responsible for where the badge image is embedded and for all underlying site
              behavior. Embedding the badge requests an image from LeakLens servers, revealing the visitor's IP address solely
              to transmit the SVG image; this IP address is not logged or stored.
            </p>
          </section>

          <div className="verify-cta-row" style={{ marginTop: "2rem" }}>
            <button className="button primary" onClick={onGoHome}>
              Return to LeakLens
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

