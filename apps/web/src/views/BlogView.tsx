import { useState, useEffect, useRef, useCallback } from "react";
import type { BlogPost } from "@leaklens/shared";
import { companionEvents } from "../lib/companion/events";
import { fetchBlogWeeks, fetchBlogWeek, fetchBlogPost, formatSourceDate } from "../lib/blogApi";
import { MaterialIcon } from "../components/common/MaterialIcon";
import { Navbar } from "../components/common/Navbar";
import { BlogSummaryModal } from "../components/blog/BlogSummaryModal";
import { SharePopover } from "../components/blog/SharePopover";
import { BuildNoteCard } from "../components/blog/BuildNoteCard";
import { Tooltip } from "../components/common/Tooltip";

interface BlogViewProps {
  initialSlug?: string;
  isLoggedIn?: boolean;
  user?: { name?: string; email?: string } | null;
  buildNoteDate?: Date;
  onNavigateHome?: () => void;
  onNavigateCoverage?: (checkId?: string) => void;
  onGoToApp?: () => void;
  onLogin?: () => void;
}

export function BlogView({
  initialSlug,
  isLoggedIn,
  user,
  buildNoteDate,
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

  // Active modal post (clean canvas modal)
  const [modalPost, setModalPost] = useState<BlogPost | null>(null);

  // Share popover state
  const [shareConfig, setShareConfig] = useState<{
    post: BlogPost;
    anchorRect: DOMRect | null;
    anchorEl: HTMLElement | null;
  } | null>(null);

  // Archive week dropdown
  const [archiveDropdownOpen, setArchiveDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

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

        // If initialSlug matches one of these posts, open modal
        if (initialSlug) {
          const match = res.posts.find((p) => p.slug === initialSlug);
          if (match) {
            setModalPost(match);
          }
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err.message || "Failed to load posts for this week.");
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [selectedWeek, initialSlug]);

  // 3. Handle initial direct deep-link if not in selected week
  useEffect(() => {
    if (initialSlug && !modalPost) {
      fetchBlogPost(initialSlug)
        .then((res) => setModalPost(res.post))
        .catch(() => {});
    }
  }, [initialSlug, modalPost]);

  // 4. Manage browser history and URL updates for /blog/:slug
  const openModalForPost = useCallback((post: BlogPost) => {
    setModalPost(post);
    if (typeof window !== "undefined") {
      window.history.pushState({ slug: post.slug }, "", `/blog/${post.slug}`);
    }
  }, []);

  const closeModal = useCallback(() => {
    setModalPost(null);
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
        const found = posts.find((p) => p.slug === match[1]);
        if (found) {
          setModalPost(found);
        } else {
          fetchBlogPost(match[1])
            .then((res) => setModalPost(res.post))
            .catch(() => {});
        }
      } else {
        setModalPost(null);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [posts]);

  // 6. Click outside dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setArchiveDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleOpenShare = (post: BlogPost, rect: DOMRect, el: HTMLElement) => {
    setShareConfig({
      post,
      anchorRect: rect,
      anchorEl: el,
    });
  };

  // Sync companion with active blog post data
  useEffect(() => {
    const target = modalPost || posts[0];
    if (target) {
      companionEvents.emit("blog_post_viewed", {
        slug: target.slug,
        title: target.title,
        summary: target.summary || "",
      });
    }
  }, [modalPost, posts]);

  const currentWeekMeta = weeks.find((w) => w.weekStart === selectedWeek);

  return (
    <div className="blog-page-wrap">
      {/* Shared Minimal Paper Navbar */}
      <Navbar
        activeRoute="blog"
        isLoggedIn={isLoggedIn}
        user={user}
        onNavigateHome={onNavigateHome}
        onNavigateBlog={() => {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onGoToApp={onGoToApp}
        onLogin={onLogin}
        onScanClick={onGoToApp || onLogin}
        showBadgeSection={true}
      />

      <div className="blog-page-container">
        {/* Blog Page Header */}
        <header className="blog-header-section">
          <div className="blog-title-row">
            <h1 className="blog-main-title">Blog.</h1>
          </div>

          <p className="blog-intro-text">
            Weekly security research and advisories on AI-built apps, from verified sources.
          </p>

          {/* Daily Engineering Build Note */}
          <BuildNoteCard date={buildNoteDate} />

          <div className="blog-header-meta-row">
            <div className="blog-meta-left">
              {/* Count Pill */}
              <span className="blog-count-pill">
                {loading
                  ? "Loading picks..."
                  : `${posts.length} ${posts.length === 1 ? "pick" : "picks"} from verified sources`}
              </span>

              {/* RSS Feed link with real rss_feed icon */}
              <Tooltip tooltipId="blog_rss" side="top">
                <a
                  href="/blog/rss.xml"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="blog-rss-badge"
                  aria-label="Subscribe via RSS 2.0 Feed"
                >
                  <MaterialIcon className="blog-icon-sm">rss_feed</MaterialIcon>
                  <span>RSS Feed</span>
                </a>
              </Tooltip>
            </div>

            {/* Archive Week Selector Dropdown */}
            {weeks.length > 1 && (
              <div className="blog-archive-dropdown-wrap" ref={dropdownRef}>
                <button
                  type="button"
                  className="blog-dropdown-trigger"
                  onClick={() => setArchiveDropdownOpen(!archiveDropdownOpen)}
                  aria-expanded={archiveDropdownOpen}
                  aria-label="Select week issue"
                >
                  <span className="dropdown-label">{currentWeekMeta?.formattedWeek || "Current Issue"}</span>
                  <MaterialIcon className="blog-icon-sm">
                    {archiveDropdownOpen ? "expand_less" : "expand_more"}
                  </MaterialIcon>
                </button>

                {archiveDropdownOpen && (
                  <div className="blog-dropdown-menu" role="listbox">
                    {weeks.map((w) => (
                      <button
                        key={w.weekStart}
                        type="button"
                        className={`blog-dropdown-item ${selectedWeek === w.weekStart ? "selected" : ""}`}
                        role="option"
                        aria-selected={selectedWeek === w.weekStart}
                        onClick={() => {
                          setSelectedWeek(w.weekStart);
                          setArchiveDropdownOpen(false);
                        }}
                      >
                        <span className="blog-dropdown-text">{w.formattedWeek}</span>
                        <span className="blog-dropdown-count">{w.postCount} picks</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Loading Skeletons */}
        {loading && (
          <div className="blog-grid" aria-busy="true">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="blog-card blog-card-skeleton">
                <div className="skeleton-line skeleton-meta" />
                <div className="skeleton-line skeleton-title" />
                <div className="skeleton-line skeleton-title-sub" />
                <div className="skeleton-line skeleton-desc" />
                <div className="skeleton-line skeleton-desc-short" />
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="blog-error-state" role="alert">
            <MaterialIcon className="blog-error-icon">warning</MaterialIcon>
            <h3 className="blog-error-title">Could not load this week's picks</h3>
            <p className="blog-error-detail">{error}</p>
            <button
              type="button"
              className="blog-retry-btn"
              onClick={() => {
                setLoading(true);
                setError(null);
                fetchBlogWeek(selectedWeek || "latest")
                  .then((res) => {
                    setPosts(res.posts);
                    setLoading(false);
                  })
                  .catch((err) => {
                    setError(err.message || "Retry failed.");
                    setLoading(false);
                  });
              }}
            >
              Retry
            </button>
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && posts.length === 0 && (
          <div className="blog-empty-state">
            <MaterialIcon className="blog-empty-icon">radar</MaterialIcon>
            <h3 className="blog-empty-title">No picks published for this week</h3>
            <p className="blog-empty-detail">
              Our automated weekly pipeline verifies high-signal disclosures every Monday at 06:00 UTC. Check back soon.
            </p>
          </div>
        )}

        {/* Six Cards Grid */}
        {!loading && !error && posts.length > 0 && (
          <div className="blog-grid" role="feed" aria-label="Weekly Security Research and Advisories">
            {posts.map((post) => {
              const pubDateStr = formatSourceDate(post.publishedAtSource);
              const firstSentenceMatch = post.summary ? post.summary.match(/^.+?\.(?=\s|$)/) : null;
              const teaser = firstSentenceMatch ? firstSentenceMatch[0] : post.summary || "";

              return (
                <article
                  key={post.id}
                  className="blog-card"
                  tabIndex={0}
                  onClick={() => openModalForPost(post)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openModalForPost(post);
                    }
                  }}
                  aria-label={`Open summary for ${post.title}`}
                >
                  {/* Meta row: Tier, Source, Date */}
                  <div className="blog-card-meta">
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

                  {/* Title: Inter 600, 19-20px desktop, 18px mobile, max 3 lines */}
                  <h2 className="blog-card-title">{post.title}</h2>

                  {/* Teaser: Inter 15px, line-height 1.55, muted ink with >= 4.5:1 contrast, max 3 lines */}
                  <p className="blog-card-teaser">{teaser}</p>

                  {/* Tags row: mono 11-12px muted pills */}
                  {post.tags && post.tags.length > 0 && (
                    <div className="blog-card-chips">
                      {post.tags.slice(0, 3).map((tag) => (
                        <span key={tag} className="blog-chip">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Card Actions: Read summary CTA & Share button */}
                  <div className="blog-card-actions" onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="blog-action-read" onClick={() => openModalForPost(post)}>
                      <span>Read summary</span>
                      <MaterialIcon className="blog-icon-sm">arrow_forward</MaterialIcon>
                    </button>

                    <button
                      type="button"
                      className="blog-action-share"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        handleOpenShare(post, rect, e.currentTarget);
                      }}
                      aria-label={`Share ${post.title}`}
                    >
                      <MaterialIcon className="blog-icon-sm">share</MaterialIcon>
                      <span>Share</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Clean Canvas Modal */}
        {modalPost && (
          <BlogSummaryModal
            post={modalPost}
            allPosts={posts}
            onSelectPost={(nextPost) => openModalForPost(nextPost)}
            onClose={closeModal}
            onShareClick={(p, rect, el) => handleOpenShare(p, rect, el)}
            onNavigateCoverage={onNavigateCoverage}
          />
        )}

        {/* Anchored Share Popover */}
        {shareConfig && (
          <SharePopover
            post={shareConfig.post}
            anchorRect={shareConfig.anchorRect}
            anchorElement={shareConfig.anchorEl}
            onClose={() => setShareConfig(null)}
          />
        )}
      </div>

      {/* Clean Light-Theme Footer */}
      <footer className="blog-footer">
        <div className="blog-footer-inner">
          <div className="blog-footer-brand">
            <span className="blog-footer-wordmark">
              LEAKLENS<sup>®</sup>
            </span>
            <span className="blog-footer-copy">
              © {new Date().getFullYear()} LeakLens. Automated external exposure intelligence.
            </span>
          </div>

          <div className="blog-footer-links">
            <a href="/#findings" className="blog-footer-link" onClick={onNavigateHome}>
              What we find
            </a>
            <a href="/#coverage" className="blog-footer-link" onClick={onNavigateHome}>
              Coverage
            </a>
            <a href="/#safety" className="blog-footer-link" onClick={onNavigateHome}>
              Safety
            </a>
            <a href="/blog/rss.xml" target="_blank" rel="noopener noreferrer" className="blog-footer-link">
              RSS Feed
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
