import { MaterialIcon } from "../common/MaterialIcon";
import { MicroLabel } from "../common/MicroLabel";

export type LegalDocument = "terms" | "privacy" | "badge_terms";

export function LegalModal({ document, onClose }: { document: LegalDocument; onClose: () => void }) {
  const isTerms = document === "terms";
  const isBadgeTerms = document === "badge_terms";

  const getTitle = () => {
    if (isBadgeTerms) return "Badge Terms of Use";
    if (isTerms) return "Terms of Service";
    return "Privacy Policy";
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="legal-title" onMouseDown={onClose}>
      <div className="modal legal-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-top">
          <MicroLabel>LEAKLENS / LEGAL</MicroLabel>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <MaterialIcon>close</MaterialIcon>
          </button>
        </div>
        <h2 id="legal-title">{getTitle()}</h2>
        <p className="legal-updated">PROTOTYPE COPY / LAST UPDATED 2026</p>
        <div className="legal-copy">
          {isBadgeTerms ? (
            <>
              <section>
                <h3>1. What the badge indicates</h3>
                <p>
                  A LeakLens badge communicates only that a site was scanned for a specific set of public exposures on the date
                  indicated. It is not an audit, continuous endorsement, or guarantee of complete coverage.
                </p>
              </section>
              <section>
                <h3>2. No implying endorsement or certification</h3>
                <p>
                  Displaying a badge must not be paired with misleading language, including claims that an application is
                  unhackable, immune to threats, or endorsed by LeakLens.
                </p>
              </section>
              <section>
                <h3>3. Revocation and expiration</h3>
                <p>
                  Badges automatically transition to expired after 30 days without a rescan, or when domain ownership verification
                  lapses. LeakLens reserves the right to revoke any badge immediately if it is used deceptively.
                </p>
              </section>
              <section>
                <h3>4. Owner responsibility</h3>
                <p>
                  The website owner is solely responsible for where the badge image is embedded and for all underlying site
                  behavior.
                </p>
              </section>
            </>
          ) : isTerms ? (
            <>
              <section>
                <h3>Authorised use only</h3>
                <p>
                  You may scan only websites you own or have explicit permission to test. Each domain and subdomain must
                  pass ownership verification before a scan starts.
                </p>
              </section>
              <section>
                <h3>What the service does</h3>
                <p>
                  LeakLens performs read-only checks against publicly reachable parts of a website. It is not a
                  penetration test, full security audit or guarantee of security.
                </p>
              </section>
              <section>
                <h3>Acceptable use</h3>
                <p>
                  Do not use LeakLens to inspect third-party sites, evade verification, disrupt services, access private
                  data or attempt unauthorised testing.
                </p>
              </section>
              <section>
                <h3>Results and remediation</h3>
                <p>
                  Findings and fix prompts should be reviewed before use. You remain responsible for changes made to
                  your website, infrastructure and connected services.
                </p>
              </section>
              <section>
                <h3>Prototype status</h3>
                <p>
                  This prototype uses sample data and simulated scans. It does not create an account, contact a live
                  target or provide production security services.
                </p>
              </section>
            </>
          ) : (
            <>
              <section>
                <h3>Prototype data</h3>
                <p>
                  This prototype keeps form values only in the current browser session. It does not send credentials,
                  website URLs or scan data to a backend.
                </p>
              </section>
              <section>
                <h3>Badge visitor privacy</h3>
                <p>
                  Badge image requests reveal the visitor's IP address to LeakLens servers to deliver the badge SVG, but
                  IP addresses and user agents are not stored or logged per visitor.
                </p>
              </section>
              <section>
                <h3>Ownership verification</h3>
                <p>
                  DNS records, meta tags and verification files shown here are simulated examples and are not checked
                  against a live domain.
                </p>
              </section>
              <section>
                <h3>Sample reports</h3>
                <p>
                  Apps, findings, scores, evidence and account information displayed in this prototype are clearly
                  labelled sample data.
                </p>
              </section>
              <section>
                <h3>A production service</h3>
                <p>
                  A live version would document the data it collects, retention periods, processors, security controls
                  and deletion options before accepting real scans.
                </p>
              </section>
            </>
          )}
        </div>
        <button className="button primary wide" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
