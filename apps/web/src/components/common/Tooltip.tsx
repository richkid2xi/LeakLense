import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  useId,
  cloneElement,
  isValidElement,
} from "react";
import { createPortal } from "react-dom";
import { TOOLTIP_CONTENT, type TooltipKey } from "../../constants/tooltips";

export type TooltipSide = "top" | "bottom" | "left" | "right";
export type TooltipAlign = "center" | "start" | "end";

export interface TooltipPosition {
  top: number;
  left: number;
  actualSide: TooltipSide;
  arrowLeft?: number;
  arrowTop?: number;
}

export interface Rect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

const VIEWPORT_PADDING = 8;
const DEFAULT_OFFSET = 7;
const HOVER_DELAY_MS = 400;
const WARM_RESET_DELAY_MS = 300;
const DISMISS_GRACE_MS = 120;
const LONG_PRESS_DELAY_MS = 500;

/**
 * Global warmup manager across all tooltip instances.
 * Once a tooltip has been shown, neighbouring tooltips open with 0ms delay.
 * Resets after 300ms idle.
 */
class TooltipWarmupManager {
  private isWarm = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  public getIsWarm(): boolean {
    return this.isWarm;
  }

  public setOpen(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.isWarm = true;
  }

  public setClosed(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.isWarm = false;
      this.timer = null;
    }, WARM_RESET_DELAY_MS);
  }

  public resetForTesting(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.isWarm = false;
  }
}

export const tooltipWarmup = new TooltipWarmupManager();

/**
 * Pure positioning and collision calculation function.
 * Positions above by default, flips to bottom/top when colliding with viewport edges,
 * shifts horizontally/vertically to stay inside padding, and aligns arrow.
 */
export function computeTooltipPosition(
  triggerRect: Rect,
  tooltipRect: { width: number; height: number },
  viewport: { width: number; height: number },
  preferredSide: TooltipSide = "top",
  offset: number = DEFAULT_OFFSET,
  padding: number = VIEWPORT_PADDING
): TooltipPosition {
  let actualSide = preferredSide;
  let top = 0;
  let left = 0;

  // 1. Vertical axis determination (top vs bottom)
  if (preferredSide === "top" || preferredSide === "bottom") {
    const spaceAbove = triggerRect.top;
    const spaceBelow = viewport.height - triggerRect.bottom;
    const needed = tooltipRect.height + offset + padding;

    if (preferredSide === "top") {
      if (spaceAbove < needed && spaceBelow >= spaceAbove) {
        actualSide = "bottom";
      } else {
        actualSide = "top";
      }
    } else {
      if (spaceBelow < needed && spaceAbove >= spaceBelow) {
        actualSide = "top";
      } else {
        actualSide = "bottom";
      }
    }

    if (actualSide === "top") {
      top = triggerRect.top - tooltipRect.height - offset;
    } else {
      top = triggerRect.bottom + offset;
    }

    // Center horizontally on trigger
    const triggerCenter = triggerRect.left + triggerRect.width / 2;
    left = triggerCenter - tooltipRect.width / 2;

    // Shift horizontally to stay within viewport
    const minLeft = padding;
    const maxLeft = Math.max(minLeft, viewport.width - tooltipRect.width - padding);
    left = Math.min(Math.max(left, minLeft), maxLeft);

    // Compute arrow position relative to tooltip box
    let arrowLeft = triggerCenter - left;
    const arrowMargin = 12;
    arrowLeft = Math.min(Math.max(arrowLeft, arrowMargin), Math.max(arrowMargin, tooltipRect.width - arrowMargin));

    return { top, left, actualSide, arrowLeft };
  }

  // 2. Horizontal axis determination (left vs right)
  const spaceLeft = triggerRect.left;
  const spaceRight = viewport.width - triggerRect.right;
  const neededHorizontal = tooltipRect.width + offset + padding;

  if (preferredSide === "left") {
    if (spaceLeft < neededHorizontal && spaceRight >= spaceLeft) {
      actualSide = "right";
    } else {
      actualSide = "left";
    }
  } else {
    if (spaceRight < neededHorizontal && spaceLeft >= spaceRight) {
      actualSide = "left";
    } else {
      actualSide = "right";
    }
  }

  if (actualSide === "left") {
    left = triggerRect.left - tooltipRect.width - offset;
  } else {
    left = triggerRect.right + offset;
  }

  const triggerCenterY = triggerRect.top + triggerRect.height / 2;
  top = triggerCenterY - tooltipRect.height / 2;

  const minTop = padding;
  const maxTop = Math.max(minTop, viewport.height - tooltipRect.height - padding);
  top = Math.min(Math.max(top, minTop), maxTop);

  let arrowTop = triggerCenterY - top;
  const arrowMargin = 10;
  arrowTop = Math.min(Math.max(arrowTop, arrowMargin), Math.max(arrowMargin, tooltipRect.height - arrowMargin));

  return { top, left, actualSide, arrowTop };
}

export interface UseTooltipOptions {
  id?: string;
  side?: TooltipSide;
  offset?: number;
  disabled?: boolean;
}

export function useTooltip({
  id: customId,
  side = "top",
  offset = DEFAULT_OFFSET,
  disabled = false,
}: UseTooltipOptions = {}) {
  const generatedId = useId();
  const tooltipId = customId || `ll-tooltip-${generatedId.replace(/:/g, "")}`;

  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<TooltipPosition>({
    top: 0,
    left: 0,
    actualSide: side,
  });

  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    if (touchTimerRef.current) {
      clearTimeout(touchTimerRef.current);
      touchTimerRef.current = null;
    }
  }, []);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;

    const triggerRect = triggerRef.current.getBoundingClientRect();
    const tooltipEl = tooltipRef.current;
    const tooltipWidth = tooltipEl ? tooltipEl.offsetWidth : 160;
    const tooltipHeight = tooltipEl ? tooltipEl.offsetHeight : 34;

    const pos = computeTooltipPosition(
      triggerRect,
      { width: tooltipWidth, height: tooltipHeight },
      { width: window.innerWidth, height: window.innerHeight },
      side,
      offset
    );

    setPosition(pos);
  }, [side, offset]);

  const showImmediately = useCallback(() => {
    if (disabled) return;
    clearTimers();
    tooltipWarmup.setOpen();
    setIsOpen(true);
  }, [disabled, clearTimers]);

  const showWithDelay = useCallback(() => {
    if (disabled) return;
    clearTimers();

    if (tooltipWarmup.getIsWarm()) {
      showImmediately();
      return;
    }

    openTimerRef.current = setTimeout(() => {
      showImmediately();
    }, HOVER_DELAY_MS);
  }, [disabled, clearTimers, showImmediately]);

  const hideImmediately = useCallback(() => {
    clearTimers();
    setIsOpen(false);
    tooltipWarmup.setClosed();
  }, [clearTimers]);

  const hideWithGrace = useCallback(() => {
    clearTimers();
    dismissTimerRef.current = setTimeout(() => {
      hideImmediately();
    }, DISMISS_GRACE_MS);
  }, [clearTimers, hideImmediately]);

  // Recalculate position when open
  useEffect(() => {
    if (!isOpen) return;

    updatePosition();

    const handleScrollOrResize = () => {
      hideImmediately();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        hideImmediately();
      }
    };

    window.addEventListener("scroll", handleScrollOrResize, { capture: true, passive: true });
    window.addEventListener("resize", handleScrollOrResize, { passive: true });
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("scroll", handleScrollOrResize, { capture: true });
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, updatePosition, hideImmediately]);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  // Event handlers to attach to the trigger element
  const triggerHandlers = {
    onMouseEnter: () => {
      showWithDelay();
    },
    onMouseLeave: () => {
      hideWithGrace();
    },
    onFocus: () => {
      showImmediately();
    },
    onBlur: () => {
      hideImmediately();
    },
    onTouchStart: () => {
      clearTimers();
      touchTimerRef.current = setTimeout(() => {
        showImmediately();
      }, LONG_PRESS_DELAY_MS);
    },
    onTouchEnd: () => {
      if (touchTimerRef.current) {
        clearTimeout(touchTimerRef.current);
        touchTimerRef.current = null;
      }
    },
    onTouchMove: () => {
      if (touchTimerRef.current) {
        clearTimeout(touchTimerRef.current);
        touchTimerRef.current = null;
      }
      hideImmediately();
    },
  };

  // Event handlers to attach to the tooltip portal container (WCAG 1.4.13 hoverable)
  const tooltipHandlers = {
    onMouseEnter: () => {
      if (dismissTimerRef.current) {
        clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
    },
    onMouseLeave: () => {
      hideWithGrace();
    },
  };

  return {
    isOpen,
    tooltipId,
    position,
    triggerRef,
    tooltipRef,
    triggerHandlers,
    tooltipHandlers,
    showImmediately,
    hideImmediately,
  };
}

export interface TooltipProps {
  /** Key from central TOOLTIP_CONTENT dictionary */
  tooltipId?: TooltipKey;
  /** Explicit text or React node (fallback if tooltipId not specified) */
  content?: React.ReactNode;
  /** Optional keyboard shortcut string (e.g. "Esc", "⌘C") */
  shortcut?: string;
  /** Preferred side */
  side?: TooltipSide;
  /** Offset distance from trigger in pixels */
  offset?: number;
  /** Whether the tooltip is disabled */
  disabled?: boolean;
  /** Custom id attribute */
  id?: string;
  /** Custom class name on the tooltip box */
  className?: string;
  /** Children element acting as trigger */
  children: React.ReactElement;
}

export function Tooltip({
  tooltipId: key,
  content: customContent,
  shortcut: customShortcut,
  side = "top",
  offset = DEFAULT_OFFSET,
  disabled = false,
  id: explicitId,
  className = "",
  children,
}: TooltipProps) {
  const item = key ? TOOLTIP_CONTENT[key] : undefined;
  const content = customContent ?? item?.text;
  const shortcut = customShortcut ?? (item && "shortcut" in item ? (item as { shortcut?: string }).shortcut : undefined);

  const isActuallyDisabled = disabled || !content;

  const {
    isOpen,
    tooltipId,
    position,
    triggerRef,
    tooltipRef,
    triggerHandlers,
    tooltipHandlers,
  } = useTooltip({
    id: explicitId || (key ? `ll-tt-${key}` : undefined),
    side,
    offset,
    disabled: isActuallyDisabled,
  });

  if (!isValidElement(children)) {
    return <>{children}</>;
  }

  const childProps = children.props as Record<string, any>;
  const isChildDisabled = Boolean(childProps.disabled || childProps["aria-disabled"] === true);

  // Combine event handlers with child's existing handlers
  const mergedHandlers = {
    onMouseEnter: (e: React.MouseEvent) => {
      childProps.onMouseEnter?.(e);
      triggerHandlers.onMouseEnter();
    },
    onMouseLeave: (e: React.MouseEvent) => {
      childProps.onMouseLeave?.(e);
      triggerHandlers.onMouseLeave();
    },
    onFocus: (e: React.FocusEvent) => {
      childProps.onFocus?.(e);
      triggerHandlers.onFocus();
    },
    onBlur: (e: React.FocusEvent) => {
      childProps.onBlur?.(e);
      triggerHandlers.onBlur();
    },
    onTouchStart: (e: React.TouchEvent) => {
      childProps.onTouchStart?.(e);
      triggerHandlers.onTouchStart();
    },
    onTouchEnd: (e: React.TouchEvent) => {
      childProps.onTouchEnd?.(e);
      triggerHandlers.onTouchEnd();
    },
    onTouchMove: (e: React.TouchEvent) => {
      childProps.onTouchMove?.(e);
      triggerHandlers.onTouchMove();
    },
  };

  // If child is disabled, wrap in a container span to catch pointer and focus events
  const triggerElement = isChildDisabled ? (
    <span
      ref={triggerRef as React.RefObject<HTMLSpanElement>}
      className="tooltip-disabled-trigger-wrap"
      tabIndex={0}
      aria-describedby={isOpen ? tooltipId : undefined}
      style={{ display: "inline-flex", cursor: "not-allowed" }}
      {...mergedHandlers}
    >
      {cloneElement(children as React.ReactElement<any>, {
        tabIndex: -1,
        style: { ...childProps.style, pointerEvents: "none" },
      })}
    </span>
  ) : (
    cloneElement(children as React.ReactElement<any>, {
      ref: (node: HTMLElement | null) => {
        (triggerRef as React.MutableRefObject<HTMLElement | null>).current = node;
        const origRef = (children as any).ref;
        if (typeof origRef === "function") origRef(node);
        else if (origRef && typeof origRef === "object") origRef.current = node;
      },
      "aria-describedby": isOpen ? tooltipId : childProps["aria-describedby"],
      ...mergedHandlers,
    })
  );

  const canUseDOM = typeof window !== "undefined" && typeof document !== "undefined" && Boolean(document.body);

  const tooltipElement =
    isOpen && canUseDOM ? (
      <div
        id={tooltipId}
        ref={tooltipRef}
        role="tooltip"
        className={`leaklens-tooltip leaklens-tooltip--${position.actualSide} ${className}`}
        style={{
          position: "fixed",
          top: `${Math.round(position.top)}px`,
          left: `${Math.round(position.left)}px`,
          zIndex: 10050,
        }}
        {...tooltipHandlers}
      >
        <span className="leaklens-tooltip-text">{content}</span>
        {shortcut && <kbd className="leaklens-tooltip-kbd">{shortcut}</kbd>}
        <div
          className="leaklens-tooltip-arrow"
          style={
            position.arrowLeft != null
              ? { left: `${Math.round(position.arrowLeft)}px` }
              : position.arrowTop != null
                ? { top: `${Math.round(position.arrowTop)}px` }
                : undefined
          }
          aria-hidden="true"
        />
      </div>
    ) : null;

  return (
    <>
      {triggerElement}
      {canUseDOM && tooltipElement ? createPortal(tooltipElement, document.body) : null}
    </>
  );
}
