import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { BlogPost } from "@leaklens/shared";
import { MaterialIcon } from "../common/MaterialIcon";
import { MicroLabel } from "../common/MicroLabel";
import { formatSourceDate } from "../../lib/blogApi";

export interface BlogSummaryModalProps {
  post: BlogPost;
  allPosts?: BlogPost[];
  onSelectPost: (post: BlogPost) => void;
  onClose: () => void;
  onShareClick: (post: BlogPost, rect: DOMRect, el: HTMLElement) => void;
  onNavigateCoverage?: (checkId?: string) => void;
}

export function BlogSummaryModal({
  post,
  allPosts = [],
  onSelectPost,
  onClose,
  onShareClick,
  onNavigateCoverage,
}: BlogSummaryModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const shareBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  // Determine current index and prev/next posts
  const currentIndex = allPosts.findIndex((p) => p.id === post.id || p.slug === post.slug);
  const prevPost = currentIndex > 0 ? allPosts[currentIndex - 1] : null;
  const nextPost = currentIndex >= 0 && currentIndex < allPosts.length - 1 ? allPosts[currentIndex + 1] : null;

  // 1. Lock document.body scroll while modal is open
  useEffect(() => {
    if (typeof document === "undefined") return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  // 2. Focus close button on mount
  useEffect(() => {
    closeBtnRef.current?.focus();
  }, [post.slug]);

  // 3. Keyboard navigation: Escape to close, ArrowLeft / ArrowRight for prev/next
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft" && prevPost) {
        e.preventDefault();
        onSelectPost(prevPost);
      } else if (e.key === "ArrowRight" && nextPost) {
        e.preventDefault();
        onSelectPost(nextPost);
      } else if (e.key === "Tab" && modalRef.current) {
        // Focus trap
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first && last) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last && first) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, onSelectPost, prevPost, nextPost]);

  // Extract source domain
  let sourceDomain = "";
  try {
    sourceDomain = new URL(post.canonicalUrl).hostname.replace(/^www\./, "");
  } catch {
    sourceDomain = post.source?.name || "source";
  }

  // Publication date string
  const pubDateStr = formatSourceDate(post.publishedAtSource);

  const handleShareButton = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onShareClick(post, rect, e.currentTarget);
  };

  const handleChipClick = (checkId: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (onNavigateCoverage) {
      onNavigateCoverage(checkId);
    } else {
      window.open(`/coverage#${checkId}`, "_blank", "noopener,noreferrer");
    }
  };

  const modalElement = (
    <div
      className="blog-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-post-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div ref={modalRef} className="blog-summary-modal-panel">
        {/* Sticky Header */}
        <header className="blog-modal-header">
          <div className="blog-modal-header-left">
            <span className={`blog-tier-badge tier-${post.tier}`}>
              {post.tier === 1 ? "Official" : "Research"}
            </span>
            <span className="blog-source-name">{post.source?.name || "Verified Source"}</span>
            {pubDateStr && (
              <>
                <span className="blog-meta-dot">·</span>
                <time className="blog-source-date" dateTime={String(post.publishedAtSource)}>
                  {pubDateStr}
                </time>
              </>
            )}
          </div>

          <div className="blog-modal-header-right">
            <button
              ref={shareBtnRef}
              type="button"
              className="blog-modal-action-btn share"
              onClick={handleShareButton}
              aria-label="Share this pick"
            >
              <MaterialIcon className="blog-icon-sm">share</MaterialIcon>
              <span className="btn-label">Share</span>
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              className="blog-modal-close-btn"
              onClick={onClose}
              aria-label="Close summary modal"
            >
              <MaterialIcon>close</MaterialIcon>
            </button>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="blog-modal-body">
          <div className="blog-modal-article">
            <h1 id="modal-post-title" className="blog-modal-title">
              {post.title}
            </h1>

            {/* Section: Summary */}
            <section className="blog-modal-section">
              <MicroLabel>SUMMARY</MicroLabel>
              <p className="blog-modal-summary-text">
                {post.summary}
              </p>
            </section>

            {/* Section: Key Takeaways */}
            {post.takeaways && post.takeaways.length > 0 && (
              <section className="blog-modal-section">
                <MicroLabel>KEY TAKEAWAYS</MicroLabel>
                <ul className="blog-modal-takeaways-list">
                  {post.takeaways.map((item, idx) => (
                    <li key={idx} className="blog-modal-takeaway-item">
                      <span className="takeaway-bullet-idx">{idx + 1}</span>
                      <span className="takeaway-text">{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Section: Why This Matters */}
            {post.whyItMatters && (
              <section className="blog-modal-section">
                <MicroLabel>WHY THIS MATTERS FOR AI-BUILT APPS</MicroLabel>
                <p className="blog-modal-why-text">{post.whyItMatters}</p>
              </section>
            )}

            {/* Section: Related LeakLens Checks */}
            {post.relatedChecks && post.relatedChecks.length > 0 && (
              <section className="blog-modal-section">
                <MicroLabel>RELATED LEAKLENS CHECKS</MicroLabel>
                <div className="blog-modal-chips-row">
                  {post.relatedChecks.map((checkId) => (
                    <a
                      key={checkId}
                      href={`/coverage#${checkId}`}
                      className="blog-modal-chip"
                      onClick={handleChipClick(checkId)}
                    >
                      <MaterialIcon className="chip-icon">verified_user</MaterialIcon>
                      <span>{checkId}</span>
                    </a>
                  ))}
                </div>
              </section>
            )}

            {/* Attribution Block */}
            <div className="blog-modal-attribution-block">
              <p className="attr-text">
                Source: <strong>{post.source?.name || sourceDomain}</strong>. Summary prepared automatically from public disclosures.
              </p>
              <p className="report-text">
                <a
                  href={`mailto:security@leaklens.com?subject=Report issue with summary: ${encodeURIComponent(post.slug)}`}
                  className="report-link"
                >
                  Report an issue with this summary
                </a>
              </p>
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <footer className="blog-modal-footer">
          <div className="blog-modal-footer-nav">
            <button
              type="button"
              className="blog-nav-pick-btn"
              disabled={!prevPost}
              onClick={() => prevPost && onSelectPost(prevPost)}
              aria-label="Previous pick"
            >
              <MaterialIcon className="blog-icon-sm">arrow_back</MaterialIcon>
              <span>Previous pick</span>
            </button>
            <button
              type="button"
              className="blog-nav-pick-btn"
              disabled={!nextPost}
              onClick={() => nextPost && onSelectPost(nextPost)}
              aria-label="Next pick"
            >
              <span>Next pick</span>
              <MaterialIcon className="blog-icon-sm">arrow_forward</MaterialIcon>
            </button>
          </div>

          <a
            href={post.canonicalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="button primary blog-modal-primary-btn"
          >
            <span>{`Read original at ${sourceDomain}`}</span>
            <MaterialIcon className="blog-icon-sm">open_in_new</MaterialIcon>
          </a>
        </footer>
      </div>
    </div>
  );

  if (typeof document === "undefined") {
    return modalElement;
  }

  return createPortal(modalElement, document.body);
}
