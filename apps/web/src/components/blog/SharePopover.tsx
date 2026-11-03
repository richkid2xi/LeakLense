import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { BlogPost } from "@leaklens/shared";
import { MaterialIcon, WhatsAppIcon, LinkedInIcon, XIcon } from "../common/MaterialIcon";

export interface SharePopoverProps {
  post: BlogPost;
  anchorRect: DOMRect | null;
  anchorElement?: HTMLElement | null;
  onClose: () => void;
}

export function SharePopover({
  post,
  anchorRect,
  anchorElement,
  onClose,
}: SharePopoverProps) {
  const [copied, setCopied] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const popoverRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<(HTMLButtonElement | HTMLAnchorElement | null)[]>([]);

  const siteUrl = (typeof window !== "undefined" ? window.location.origin : "https://leaklens.com").replace(/\/+$/, "");
  const canonicalUrl = `${siteUrl}/blog/${post.slug}`;
  const shareTitle = post.title;
  const shareText = `Read "${post.title}" on LeakLens:`;

  const hasNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(typeof window !== "undefined" && window.innerWidth <= 640);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // Return focus to anchor element on close
  useEffect(() => {
    return () => {
      if (anchorElement && typeof anchorElement.focus === "function") {
        anchorElement.focus();
      }
    };
  }, [anchorElement]);

  // Initial focus
  useEffect(() => {
    const firstItem = itemsRef.current[0];
    if (firstItem) {
      firstItem.focus();
    }
  }, []);

  // Close on outside click or scroll
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleScroll = () => {
      // Close desktop popovers on page scroll so anchor doesn't drift
      if (!isMobile) {
        onClose();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside, { passive: true });
    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      window.removeEventListener("scroll", handleScroll);
    };
  }, [onClose, isMobile]);

  // Keyboard navigation: Escape, ArrowDown, ArrowUp
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }

    const validItems = itemsRef.current.filter(Boolean) as (HTMLButtonElement | HTMLAnchorElement)[];
    if (validItems.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      const nextIndex = (focusedIndex + 1) % validItems.length;
      setFocusedIndex(nextIndex);
      validItems[nextIndex]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prevIndex = (focusedIndex - 1 + validItems.length) % validItems.length;
      setFocusedIndex(prevIndex);
      validItems[prevIndex]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      setFocusedIndex(0);
      validItems[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      setFocusedIndex(validItems.length - 1);
      validItems[validItems.length - 1]?.focus();
    }
  };

  const handleCopyLink = async () => {
    let success = false;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(canonicalUrl);
        success = true;
      } catch {
        success = false;
      }
    }

    // Fallback if clipboard API fails
    if (!success && typeof document !== "undefined") {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = canonicalUrl;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        success = true;
      } catch {
        success = false;
      }
    }

    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      onClose();
    }, 1500);
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: canonicalUrl,
        });
        onClose();
      } catch {
        // User cancelled or share failed
      }
    }
  };

  // Compute position for desktop popover
  const getPopoverStyle = (): React.CSSProperties => {
    if (isMobile) {
      return {};
    }

    if (!anchorRect) {
      return {
        position: "fixed",
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        zIndex: 1000,
      };
    }

    const popoverWidth = 240;
    const popoverHeight = hasNativeShare ? 280 : 240;
    const margin = 8;
    const winHeight = typeof window !== "undefined" ? window.innerHeight : 800;
    const winWidth = typeof window !== "undefined" ? window.innerWidth : 1200;

    // Check if it fits below
    const fitsBelow = anchorRect.bottom + popoverHeight + margin <= winHeight;
    const top = fitsBelow
      ? anchorRect.bottom + margin
      : Math.max(margin, anchorRect.top - popoverHeight - margin);

    // Align with right edge of anchor by default, but clamp within window bounds
    let left = anchorRect.right - popoverWidth;
    if (left + popoverWidth > winWidth - margin) {
      left = winWidth - popoverWidth - margin;
    }
    if (left < margin) {
      left = margin;
    }

    return {
      position: "fixed",
      top: `${top}px`,
      left: `${left}px`,
      width: `${popoverWidth}px`,
      zIndex: 1000,
    };
  };

  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText} ${canonicalUrl}`)}`;
  const linkedinUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(canonicalUrl)}`;
  const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(canonicalUrl)}`;
  const emailUrl = `mailto:?subject=${encodeURIComponent(shareTitle)}&body=${encodeURIComponent(`${shareText}\n\n${canonicalUrl}`)}`;

  const content = (
    <div
      className={`share-popover-portal ${isMobile ? "mobile-sheet" : "desktop-popover"}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${post.title}`}
      onKeyDown={handleKeyDown}
    >
      {isMobile && (
        <div
          className="share-sheet-backdrop"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <div
        ref={popoverRef}
        className={`share-menu-panel ${isMobile ? "sheet-panel" : "popover-panel"}`}
        style={getPopoverStyle()}
      >
        {isMobile && (
          <div className="share-sheet-header">
            <div className="sheet-handle" />
            <div className="sheet-title-row">
              <span className="sheet-title">Share this pick</span>
              <button
                type="button"
                className="sheet-close-btn"
                onClick={onClose}
                aria-label="Close share menu"
              >
                <MaterialIcon>close</MaterialIcon>
              </button>
            </div>
          </div>
        )}

        {/* Live region for copy notification */}
        <div className="sr-only" role="status" aria-live="polite">
          {copied ? "Link copied to clipboard" : ""}
        </div>

        <div className="share-menu-items" role="menu">
          <button
            ref={(el) => { itemsRef.current[0] = el; }}
            type="button"
            className="share-menu-item copy-item"
            role="menuitem"
            onClick={handleCopyLink}
            tabIndex={0}
          >
            {copied ? (
              <>
                <MaterialIcon className="share-menu-icon success">check</MaterialIcon>
                <span className="success-text">Link copied</span>
              </>
            ) : (
              <>
                <MaterialIcon className="share-menu-icon">content_copy</MaterialIcon>
                <span>Copy link</span>
              </>
            )}
          </button>

          <a
            ref={(el) => { itemsRef.current[1] = el; }}
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="share-menu-item"
            role="menuitem"
            onClick={onClose}
            tabIndex={0}
          >
            <WhatsAppIcon className="share-menu-icon" />
            <span>WhatsApp</span>
          </a>

          <a
            ref={(el) => { itemsRef.current[2] = el; }}
            href={linkedinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="share-menu-item"
            role="menuitem"
            onClick={onClose}
            tabIndex={0}
          >
            <LinkedInIcon className="share-menu-icon" />
            <span>LinkedIn</span>
          </a>

          <a
            ref={(el) => { itemsRef.current[3] = el; }}
            href={xUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="share-menu-item"
            role="menuitem"
            onClick={onClose}
            tabIndex={0}
          >
            <XIcon className="share-menu-icon" />
            <span>X</span>
          </a>

          <a
            ref={(el) => { itemsRef.current[4] = el; }}
            href={emailUrl}
            className="share-menu-item"
            role="menuitem"
            onClick={onClose}
            tabIndex={0}
          >
            <MaterialIcon className="share-menu-icon">mail</MaterialIcon>
            <span>Email</span>
          </a>

          {hasNativeShare && (
            <button
              ref={(el) => { itemsRef.current[5] = el; }}
              type="button"
              className="share-menu-item"
              role="menuitem"
              onClick={handleNativeShare}
              tabIndex={0}
            >
              <MaterialIcon className="share-menu-icon">share</MaterialIcon>
              <span>More...</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") {
    return content;
  }

  return createPortal(content, document.body);
}
