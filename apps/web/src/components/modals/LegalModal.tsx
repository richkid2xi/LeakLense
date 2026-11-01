import { MaterialIcon } from "../common/MaterialIcon";
import { MicroLabel } from "../common/MicroLabel";

export type LegalDocument =
  | "terms"
  | "privacy"
  | "badge_terms"
  | "disclosure"
  | "scanner_info";

export function LegalModal({
  document,
  onClose,
}: {
  document: LegalDocument;
  onClose: () => void;
}) {
  const isTerms = document === "terms";
  const isBadgeTerms = document === "badge_terms";
  const isDisclosure = document === "disclosure";
  const isScannerInfo = document === "scanner_info";

  const getTitle = () => {
    if (isBadgeTerms) return "Badge Terms of Use";
    if (isTerms) return "Terms of Service";
    if (isDisclosure) return "Vulnerability Disclosure & Security Policy";
    if (isScannerInfo) return "Scanner Information & User-Agent";
    return "Privacy Policy";
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-title"
      onMouseDown={onClose}
    >
      <div
        className="modal legal-modal"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-top">
          <MicroLabel>LEAKLENS / LEGAL</MicroLabel>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <MaterialIcon>close</MaterialIcon>
          </button>
        </div>
        <h2 id="legal-title">{getTitle()}</h2>
        <p className="legal-updated">LAST UPDATED NOVEMBER 2026</p>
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
                  unhackable, immune to threats, certified, or guaranteed by LeakLens.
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
          ) : isDisclosure ? (
            <>
              <section>
                <h3>Responsible disclosure</h3>
                <p>
                  If you discover a vulnerability or security flaw in the LeakLens platform or our scanning infrastructure,
                  we appreciate your assistance in disclosing it to us responsibly.
                </p>
              </section>
              <section>
                <h3>Security contact</h3>
                <p>
                  Please submit vulnerability reports to{" "}
                  <a href="mailto:security@leaklens.com" style={{ color: "#2563eb" }}>security@leaklens.com</a>.
                  Provide detailed replication steps, proof-of-concept requests, and impact assessments.
                </p>
              </section>
              <section>
                <h3>Scope & safe harbor</h3>
                <p>
                  We commit to not pursuing legal action against security researchers who conduct testing in good faith,
                  avoid disruption of service, do not access other users&apos; accounts or private data, and give us reasonable
                  time to remediate before public disclosure.
                </p>
              </section>
            </>
          ) : isScannerInfo ? (
            <>
              <section>
                <h3>User-Agent identification</h3>
                <p>
                  All automated requests made by the LeakLens scanning engine use the following User-Agent:
                </p>
                <code className="find-card-code" style={{ display: "block", margin: "10px 0" }}>
                  LeakLens-Scanner/1.0 (+https://leaklens.com/about-scanner)
                </code>
              </section>
              <section>
                <h3>Strict read-only policy</h3>
                <p>
                  The scanner sends strictly non-destructive GET and HEAD requests. It never writes to databases, never
                  alters remote resources, and caps scans at 4 concurrent requests and 5 MB per asset.
                </p>
              </section>
              <section>
                <h3>Opt-out & abuse contact</h3>
                <p>
                  To opt out or report unexpected traffic, block <code>LeakLens-Scanner</code> in your firewall or email{" "}
                  <a href="mailto:abuse@leaklens.com" style={{ color: "#2563eb" }}>abuse@leaklens.com</a>.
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
                  penetration test, full security audit or guarantee of complete protection.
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
            </>
          ) : (
            <>
              <section>
                <h3>Data collection & handling</h3>
                <p>
                  LeakLens stores account credentials, verified hostnames, and scan metadata needed to report findings.
                  We do not retain raw database row contents, user files, or secret values (which are masked).
                </p>
              </section>
              <section>
                <h3>Badge visitor privacy</h3>
                <p>
                  Badge image requests reveal the visitor&apos;s IP address to LeakLens servers to deliver the badge SVG, but
                  IP addresses and user agents are not stored or logged per visitor.
                </p>
              </section>
              <section>
                <h3>Ownership verification</h3>
                <p>
                  DNS records, meta tags and verification files are checked via read-only requests. Ownership proofs expire
                  after 30 days unless renewed by a subsequent scan.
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
