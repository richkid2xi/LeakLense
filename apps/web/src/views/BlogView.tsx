import { useState, useEffect, useRef, useCallback } from "react";
import type { BlogPost } from "@leaklens/shared";
import { fetchBlogWeeks, fetchBlogWeek, fetchBlogPost } from "../lib/blogApi";
import { MaterialIcon } from "../components/common/MaterialIcon";

interface BlogViewProps {
  initialSlug?: string;
  isLoggedIn?: boolean;
  user?: { name?: string; email?: string } | null;
  onNavigateHome?: () => void;
  onNavigateCoverage?: () => void;
  onGoToApp?: () => void;
  onLogin?: () => void;
}

export function BlogView({
  initialSlug,
  isLoggedIn,
  user,
  onNavigateHome,
  onNavigateCoverage,
  onGoToApp,
  onLogin,
}: BlogViewProps) {
  const [weeks, setWeeks] = useState<{ weekStart: string; formattedWeek: string; postCount: number }[]>([]);
  const [selectedWeek, setSelectedWeek] = useState<string>("");
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active expanded post
  const [expandedSlug, setExpandedSlug] = useState<string>(initialSlug || "");
  const [expandedPostDetail, setExpandedPostDetail] = useState<BlogPost | null>(null);

  // Share popover state
  const [sharePost, setSharePost] = useState<BlogPost | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Dropdown open state
  const [archiveDropdownOpen, setArchiveDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const userInitials = user?.name
    ? user.name
        .split(" ")
        .map((p) => p[0] || "")
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : user?.email && user.email.length > 0
    ? user.email.charAt(0).toUpperCase()
    : "U";

  // Toast helper
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // 1. Initial Load of weeks
  useEffect(() => {
    let mounted = true;
    setLoading(true);
    fetchBlogWeeks()
      .then((res) => {
        if (!mounted) return;
        setWeeks(res.weeks);
        if (res.weeks.length > 0) {
          setSelectedWeek(res.weeks[0]!.weekStart);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err.message || "Failed to load blog weeks.");
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  // 2. Fetch posts when selectedWeek changes
  useEffect(() => {
    if (!selectedWeek) return;
    let mounted = true;
    setLoading(true);
    setError(null);

    fetchBlogWeek(selectedWeek)
      .then((res) => {
        if (!mounted) return;
        setPosts(res.posts);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err.message || "Failed to load posts for this week.");
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [selectedWeek]);

  // 3. Handle initial direct deep-link or slug changes
  useEffect(() => {
    if (initialSlug) {
      setExpandedSlug(initialSlug);
      fetchBlogPost(initialSlug)
        .then((res) => setExpandedPostDetail(res.post))
        .catch(() => {});
    }
  }, [initialSlug]);

  // 4. Manage browser history and URL updates for /blog/<slug>
  const openPost = useCallback((post: BlogPost) => {
    setExpandedSlug(post.slug);
    setExpandedPostDetail(post);
    if (typeof window !== "undefined") {
      window.history.pushState({ slug: post.slug }, "", `/blog/${post.slug}`);
    }
  }, []);

  const closePost = useCallback(() => {
    setExpandedSlug("");
    setExpandedPostDetail(null);
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/blog");
    }
  }, []);

  // 5. Handle Back button (popstate)
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      const match = path.match(/^\/blog\/([^/]+)/);
      if (match && match[1] && match[1] !== "rss.xml") {
        setExpandedSlug(match[1]);
        fetchBlogPost(match[1])
          .then((res) => setExpandedPostDetail(res.post))
          .catch(() => {});
      } else {
        setExpandedSlug("");
        setExpandedPostDetail(null);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // 6. Handle Escape key to close expanded post or share modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (sharePost) {
          setSharePost(null);
        } else if (expandedSlug) {
          closePost();
        } else if (archiveDropdownOpen) {
          setArchiveDropdownOpen(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [expandedSlug, sharePost, archiveDropdownOpen, closePost]);

  // Click outside dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setArchiveDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Sharing mechanics
  const handleShare = async (post: BlogPost) => {
    const siteUrl = (typeof window !== "undefined" ? window.location.origin : "https://leaklens.com").replace(/\/+$/, "");
    const postUrl = `${siteUrl}/blog/${post.slug}`;

    if (typeof navigator !== "undefined" && navigator.share && window.innerWidth <= 768) {
      try {
        await navigator.share({
          title: post.title,
          text: `Read about ${post.title} on LeakLens:`,
          url: postUrl,
        });
        return;
      } catch {
        // Fallback to modal menu if user dismissed native sheet
      }
    }
    setSharePost(post);
  };

  const copyToClipboard = (text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      showToast("Link copied to clipboard");
      setSharePost(null);
    }
  };

  const currentWeekMeta = weeks.find((w) => w.weekStart === selectedWeek);

  return (
    <div className="blog-page-container">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="blog-toast" role="status" aria-live="polite">
          <MaterialIcon className="blog-toast-icon">check_circle</MaterialIcon>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Bar Navigation */}
      <header className="blog-top-nav">
        <a
          className="wordmark"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            if (onNavigateHome) onNavigateHome();
            else window.location.href = "/";
          }}
        >
          LEAKLENS<sup>®</sup>
        </a>

        <div className="blog-top-nav-right">
          <a
            href="/blog/rss.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="blog-rss-badge"
            title="Subscribe via RSS 2.0 Feed"
          >
            <MaterialIcon className="blog-icon-sm">rss_feed</MaterialIcon>
            <span>RSS Feed</span>
          </a>

          {isLoggedIn ? (
            <button
              type="button"
              className="nav-avatar-btn"
              onClick={onGoToApp}
              title={`Signed in as ${user?.name || user?.email || "User"} — Go to Dashboard`}
            >
              <span className="nav-avatar-circle">{userInitials}</span>
              <span className="nav-avatar-name">{user?.name || "Dashboard"}</span>
            </button>
          ) : (
            <button type="button" className="nav-login" onClick={onLogin}>
              Log in
            </button>
          )}
        </div>
      </header>

      {/* Blog Page Header */}
      <div className="blog-header">
        <div className="blog-breadcrumb">
          <button
            type="button"
            className="blog-back-btn"
            onClick={onNavigateHome || (() => { window.location.href = "/"; })}
            aria-label="Return to LeakLens Home"
          >
            <MaterialIcon className="blog-icon-sm">arrow_back</MaterialIcon>
            <span>Back to LeakLens</span>
          </button>
          <span className="blog-crumb-sep">/</span>
          <span className="blog-crumb-current">Weekly Blog</span>
        </div>

        <div className="blog-title-block">
          <h1 className="blog-main-title">Blog.</h1>
          <p className="blog-intro-text">
            Weekly verified security research and advisories on AI-assisted and vibe-coded applications. Curated every Monday.
          </p>
        </div>

        {/* Week Selector Archive Header */}
        <div className="blog-week-header">
          <div className="blog-week-title">
            <span>{currentWeekMeta?.formattedWeek || "Current Issue"}</span>
            <span className="blog-week-dot">·</span>
            <span className="blog-week-count">
              {loading ? "Loading picks..." : `${posts.length} verified ${posts.length === 1 ? "pick" : "picks"}`}
            </span>
          </div>

          {/* Week Archive Dropdown */}
          {weeks.length > 1 && (
            <div className="blog-archive-dropdown-wrap" ref={dropdownRef}>
              <button
                type="button"
                className="blog-dropdown-trigger"
                onClick={() => setArchiveDropdownOpen(!archiveDropdownOpen)}
                aria-expanded={archiveDropdownOpen}
                aria-haspopup="listbox"
              >
                <span>Browse Archive</span>
                <MaterialIcon className="blog-icon-sm">
                  {archiveDropdownOpen ? "expand_less" : "expand_more"}
                </MaterialIcon>
              </button>

              {archiveDropdownOpen && (
                <ul className="blog-dropdown-menu" role="listbox">
                  {weeks.map((w) => (
                    <li
                      key={w.weekStart}
                      role="option"
                      aria-selected={w.weekStart === selectedWeek}
                      className={`blog-dropdown-item ${w.weekStart === selectedWeek ? "selected" : ""}`}
                      onClick={() => {
                        setSelectedWeek(w.weekStart);
                        setArchiveDropdownOpen(false);
                      }}
                    >
                      <span className="blog-dropdown-date">{w.formattedWeek}</span>
                      <span className="blog-dropdown-count">{w.postCount} picks</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <main className="blog-content-grid-wrap">
        {loading ? (
          <div className="blog-grid blog-skeleton-grid" aria-busy="true">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="blog-card blog-card-skeleton">
                <div className="skeleton-bar skeleton-badge" />
                <div className="skeleton-bar skeleton-title" />
                <div className="skeleton-bar skeleton-text" />
                <div className="skeleton-bar skeleton-text short" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="blog-error-state" role="alert">
            <p className="blog-error-title">Unable to load blog picks</p>
            <p className="blog-error-detail">{error}</p>
            <button type="button" className="blog-retry-btn" onClick={() => setSelectedWeek(selectedWeek)}>
              Retry
            </button>
          </div>
        ) : posts.length === 0 ? (
          <div className="blog-empty-state">
            <p className="blog-empty-title">No picks published for this week yet.</p>
            <p className="blog-empty-detail">
              The next verified batch of six security disclosures will be curated Monday at 06:00 UTC.
            </p>
          </div>
        ) : (
          <div className="blog-grid" role="region" aria-label="Weekly Security Picks">
            {(expandedPostDetail && !posts.some((p) => p.slug === expandedPostDetail.slug)
              ? [expandedPostDetail, ...posts]
              : posts
            ).map((post) => {
              const isExpanded = expandedSlug === post.slug;
              const sourceDomain = getDomainFromUrl(post.canonicalUrl);
              const formattedDate = new Date(post.publishedAtSource).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              });

              return (
                <article
                  key={post.id}
                  className={`blog-card ${isExpanded ? "expanded" : ""}`}
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={(e) => {
                    // Click on the card itself opens the breakdown (unless clicking an interactive child)
                    const target = e.target as HTMLElement;
                    if (
                      target.closest("a") ||
                      target.closest("button") ||
                      target.closest("input") ||
                      target.closest(".blog-expanded-body")
                    ) {
                      return;
                    }
                    if (!isExpanded) {
                      openPost(post);
                    }
                  }}
                >
                  {/* Card Header */}
                  <div className="blog-card-meta">
                    <span className={`blog-tier-badge tier-${post.tier}`}>
                      {post.tier === 1 ? "Primary source" : "Research"}
                    </span>
                    <span className="blog-source-name">{post.source?.name || sourceDomain}</span>
                    <span className="blog-meta-dot">·</span>
                    <time className="blog-source-date" dateTime={new Date(post.publishedAtSource).toISOString()}>
                      {formattedDate}
                    </time>
                  </div>

                  {/* Card Title */}
                  <h2 className="blog-card-title">
                    <button
                      type="button"
                      className="blog-card-title-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        isExpanded ? closePost() : openPost(post);
                      }}
                    >
                      {post.title}
                    </button>
                  </h2>

                  {/* Card Teaser (Collapsed View) */}
                  {!isExpanded && (
                    <p className="blog-card-teaser">
                      {post.summary.slice(0, 160)}...
                    </p>
                  )}

                  {/* Check Chips */}
                  <div className="blog-card-chips">
                    {Array.isArray(post.relatedChecks) &&
                      post.relatedChecks.map((check) => (
                        <a
                          key={check}
                          href="#coverage"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateCoverage?.();
                          }}
                          className="blog-chip"
                          title="View detection coverage for this check"
                        >
                          {getCheckFriendlyLabel(check)}
                        </a>
                      ))}
                  </div>

                  {/* Card Footer Actions (Collapsed View) */}
                  {!isExpanded && (
                    <div className="blog-card-actions">
                      <button
                        type="button"
                        className="blog-action-read"
                        onClick={(e) => {
                          e.stopPropagation();
                          openPost(post);
                        }}
                      >
                        Read breakdown
                      </button>
                      <button
                        type="button"
                        className="blog-action-share"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleShare(post);
                        }}
                        aria-label={`Share ${post.title}`}
                        title="Share pick"
                      >
                        <MaterialIcon className="blog-icon-sm">share</MaterialIcon>
                        <span>Share</span>
                      </button>
                    </div>
                  )}

                  {/* Expanded Content (Desktop In-Place / Mobile Sheet) */}
                  {isExpanded && (
                    <div className="blog-expanded-body">
                      <div className="blog-expanded-section">
                        <h3 className="blog-section-heading">Summary</h3>
                        <p className="blog-summary-text">{post.summary}</p>
                      </div>

                      {Array.isArray(post.takeaways) && post.takeaways.length === 3 && (
                        <div className="blog-expanded-section">
                          <h3 className="blog-section-heading">Key Takeaways</h3>
                          <ul className="blog-takeaways-list">
                            {post.takeaways.map((point, idx) => (
                              <li key={idx} className="blog-takeaway-item">
                                <MaterialIcon className="blog-takeaway-icon">check</MaterialIcon>
                                <span>{point}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {post.whyItMatters && (
                        <div className="blog-expanded-section why-it-matters">
                          <h3 className="blog-section-heading">Why this matters for AI-built apps</h3>
                          <p className="blog-why-text">{post.whyItMatters}</p>
                        </div>
                      )}

                      <div className="blog-attribution-block">
                        <p className="blog-attr-text">
                          Originally published by <strong>{post.source?.name}</strong> on {formattedDate}.
                        </p>
                        <p className="blog-auto-note">
                          Summary written automatically from the source; read the original for full detail.
                        </p>
                      </div>

                      <div className="blog-expanded-footer">
                        <a
                          href={post.canonicalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="button primary blog-external-btn"
                        >
                          <span>Read the original at {sourceDomain}</span>
                          <MaterialIcon className="blog-icon-sm">open_in_new</MaterialIcon>
                        </a>

                        <button
                          type="button"
                          className="button secondary blog-expanded-share-btn"
                          onClick={() => handleShare(post)}
                        >
                          <MaterialIcon className="blog-icon-sm">share</MaterialIcon>
                          <span>Share this pick</span>
                        </button>

                        <button
                          type="button"
                          className="blog-collapse-btn"
                          onClick={closePost}
                        >
                          <MaterialIcon className="blog-icon-sm">close</MaterialIcon>
                          <span>Close breakdown</span>
                        </button>
                      </div>

                      <div className="blog-report-issue">
                        <a
                          href={`mailto:security@leaklens.com?subject=Report%20Blog%20Summary%20Issue%3A%20${encodeURIComponent(post.title)}`}
                          className="blog-report-link"
                        >
                          Report an issue with this summary
                        </a>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Share Modal Dialog */}
      {sharePost && (
        <div className="blog-modal-backdrop" onClick={() => setSharePost(null)}>
          <div
            className="blog-share-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="blog-share-header">
              <h3 id="share-modal-title" className="blog-share-title">
                Share this pick
              </h3>
              <button
                type="button"
                className="blog-modal-close-btn"
                onClick={() => setSharePost(null)}
                aria-label="Close share dialog"
              >
                <MaterialIcon>close</MaterialIcon>
              </button>
            </div>

            <p className="blog-share-desc">{sharePost.title}</p>

            <div className="blog-share-link-box">
              <input
                type="text"
                readOnly
                value={`${(typeof window !== "undefined" ? window.location.origin : "https://leaklens.com").replace(/\/+$/, "")}/blog/${sharePost.slug}`}
                className="blog-share-input"
              />
              <button
                type="button"
                className="button primary blog-share-copy-btn"
                onClick={() =>
                  copyToClipboard(
                    `${(typeof window !== "undefined" ? window.location.origin : "https://leaklens.com").replace(/\/+$/, "")}/blog/${sharePost.slug}`
                  )
                }
              >
                <MaterialIcon className="blog-icon-sm">content_copy</MaterialIcon>
                <span>Copy link</span>
              </button>
            </div>

            <div className="blog-share-networks">
              <a
                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                  `${sharePost.title} - ${(typeof window !== "undefined" ? window.location.origin : "https://leaklens.com").replace(/\/+$/, "")}/blog/${sharePost.slug}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="blog-share-network-btn whatsapp"
              >
                WhatsApp
              </a>

              <a
                href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(
                  `${(typeof window !== "undefined" ? window.location.origin : "https://leaklens.com").replace(/\/+$/, "")}/blog/${sharePost.slug}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="blog-share-network-btn linkedin"
              >
                LinkedIn
              </a>

              <a
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(sharePost.title)}&url=${encodeURIComponent(
                  `${(typeof window !== "undefined" ? window.location.origin : "https://leaklens.com").replace(/\/+$/, "")}/blog/${sharePost.slug}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="blog-share-network-btn twitter"
              >
                X (Twitter)
              </a>

              <a
                href={`mailto:?subject=${encodeURIComponent(sharePost.title)}&body=${encodeURIComponent(
                  `Check out this security disclosure breakdown on LeakLens: ${(typeof window !== "undefined" ? window.location.origin : "https://leaklens.com").replace(/\/+$/, "")}/blog/${sharePost.slug}`
                )}`}
                className="blog-share-network-btn email"
              >
                Email
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Blog Footer */}
      <footer className="blog-footer">
        <div className="blog-footer-inner">
          <div className="blog-footer-brand">
            <span className="blog-footer-wordmark">LEAKLENS<sup>®</sup></span>
            <span className="blog-footer-copy">
              © {new Date().getFullYear()} LeakLens Security. Automated research & exposure intelligence.
            </span>
          </div>
          <div className="blog-footer-links">
            <button
              type="button"
              onClick={onNavigateHome || (() => { window.location.href = "/"; })}
              className="blog-footer-link"
            >
              Home
            </button>
            <button
              type="button"
              onClick={onNavigateCoverage || (() => { window.location.href = "/#coverage"; })}
              className="blog-footer-link"
            >
              Coverage
            </button>
            <a href="/blog/rss.xml" target="_blank" rel="noopener noreferrer" className="blog-footer-link">
              RSS Feed
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

function getDomainFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return "source";
  }
}

function getCheckFriendlyLabel(checkId: string): string {
  switch (checkId) {
    case "LL-CHECK-KEYS":
      return "Exposed Secrets";
    case "LL-CHECK-SUPA-RLS":
      return "Supabase RLS";
    case "LL-CHECK-SUPA-ANON":
      return "PostgREST Endpoints";
    case "LL-CHECK-FIREBASE":
      return "Firebase Rules";
    case "LL-CHECK-STORAGE":
      return "Public Buckets";
    case "LL-CHECK-SOURCEMAPS":
      return "Source Maps";
    case "LL-CHECK-ENV":
      return ".env Leakage";
    case "LL-CHECK-GIT":
      return "Git Metadata";
    case "LL-CHECK-CORS":
      return "CORS Policy";
    default:
      return checkId.replace(/^LL-CHECK-/, "").toLowerCase();
  }
}
