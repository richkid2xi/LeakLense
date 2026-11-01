import { Arrow } from "../components/common/MaterialIcon";
import { MicroLabel } from "../components/common/MicroLabel";

interface AboutScannerViewProps {
  onGoHome: () => void;
  onScanApp: () => void;
  onViewCoverage: () => void;
}

export function AboutScannerView({
  onGoHome,
  onScanApp,
  onViewCoverage,
}: AboutScannerViewProps) {
  return (
    <div className="verify-page-shell">
      <header className="verify-header">
        <div className="verify-header-inner">
          <button className="verify-logo-btn" onClick={onGoHome} aria-label="LeakLens home">
            <span className="verify-logo-text">LEAKLENS</span>
            <span className="verify-logo-pill">TRANSPARENCY</span>
          </button>
          <button className="button small primary" onClick={onScanApp}>
            Scan your own app <Arrow />
          </button>
        </div>
      </header>

      <main className="verify-container">
        <div className="verify-search-section">
          <MicroLabel>SCANNER TRANSPARENCY & BOUNDARIES</MicroLabel>
          <h1 className="verify-main-title">About the LeakLens Scanner.</h1>
          <p className="verify-main-subtitle">
            If you see requests from our scanner in your server or proxy logs, here is exactly what our engine does and why.
          </p>
        </div>

        <div className="legal-copy-card">
          <section className="legal-section">
            <MicroLabel>01 / USER AGENT IDENTIFICATION</MicroLabel>
            <h2>User-Agent Header</h2>
            <p>
              Every HTTP request made by the scanner identifies itself with the following user-agent header:
            </p>
            <pre className="badge-embed-code" style={{ marginTop: "12px" }}>
              <code>LeakLens-Scanner/1.0 (+https://leaklens.com/about-scanner)</code>
            </pre>
            <p>
              Scans are only initiated after the domain owner proves ownership via DNS TXT records, a hosted file, or an HTML meta tag.
            </p>
          </section>

          <section className="legal-section">
            <MicroLabel>02 / STRICT READ-ONLY GUARANTEE</MicroLabel>
            <h2>Non-Destructive Observations</h2>
            <p>
              LeakLens performs passive, read-only exposure checks. Probes strictly use HTTP <code>GET</code>, <code>HEAD</code>, and <code>OPTIONS</code> requests.
              The engine never issues <code>POST</code> (except standard cloud storage XML listing queries), <code>PUT</code>, or <code>DELETE</code> operations, never attempts SQL injection, never modifies records, and never downloads private user data.
            </p>
          </section>

          <section className="legal-section">
            <MicroLabel>03 / DERIVED BACKEND TARGETS</MicroLabel>
            <h2>Requests to Discovered Backend Hosts</h2>
            <p>
              When a verified site includes client-side frontend code referencing backend services—such as Supabase project endpoints, Firebase Realtime Databases/Firestore, or S3/GCS storage buckets—the scanner inspects those specific endpoints from the perspective of an anonymous visitor.
              This confirms whether anonymous visitors can list buckets or read database tables because row-level security or storage rules are missing.
            </p>
          </section>

          <section className="legal-section">
            <MicroLabel>04 / RATE LIMITS & TIMEOUTS</MicroLabel>
            <h2>Polite Scanning Limits</h2>
            <p>
              The scanner enforces strict guardrails to prevent load or disruption:
            </p>
            <ul style={{ margin: "10px 0 0 20px", color: "#334155", fontSize: "14px", lineHeight: "1.6" }}>
              <li>Maximum concurrency: 4 concurrent HTTP requests.</li>
              <li>Derived-target rate limit: Capped at 6 requests per second per host.</li>
              <li>Size limits: Maximum 5 MB per asset and 25 MB total scan size.</li>
              <li>Timeouts: 8 seconds per request; 60 seconds maximum scan duration.</li>
              <li>Network security: Private, loopback, link-local, and cloud metadata addresses (SSRF) are strictly blocked.</li>
            </ul>
          </section>

          <section className="legal-section">
            <MicroLabel>05 / OPT-OUT & ABUSE REPORTING</MicroLabel>
            <h2>Opting Out & Contacting Us</h2>
            <p>
              If you wish to block our scanner or report unexpected traffic:
            </p>
            <p style={{ marginTop: "8px" }}>
              <strong>Block via User-Agent:</strong> You can block <code>LeakLens-Scanner</code> in your WAF, reverse proxy, or firewall configuration.
            </p>
            <p style={{ marginTop: "8px" }}>
              <strong>Contact Us:</strong> If you believe a scan was requested without authorization, please contact our abuse and security teams immediately at{" "}
              <a href="mailto:abuse@leaklens.com" style={{ color: "#2563eb" }}>abuse@leaklens.com</a> or{" "}
              <a href="mailto:security@leaklens.com" style={{ color: "#2563eb" }}>security@leaklens.com</a>.
            </p>
          </section>

          <div className="verify-cta-row" style={{ marginTop: "32px", gap: "16px" }}>
            <button type="button" className="button primary" onClick={onViewCoverage}>
              View checks we run
            </button>
            <button type="button" className="button outline" onClick={onGoHome}>
              Back to home
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

