import { useEffect, useRef, useState } from "react";
import { MaterialIcon } from "./MaterialIcon";
import { companionController, type ContextualAction, type ExplanationResult } from "../../lib/companion/controller";
import { Tooltip } from "./Tooltip";

export interface CompanionPanelProps {
  contextMessage: string;
  actions: ContextualAction[];
  isMuted: boolean;
  onToggleMute: () => void;
  onClose: () => void;
  onNavigateCoverage?: () => void;
}

export function CompanionPanel({
  contextMessage,
  actions,
  isMuted,
  onToggleMute,
  onClose,
  onNavigateCoverage,
}: CompanionPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [activeExplanation, setActiveExplanation] = useState<ExplanationResult | null>(null);

  // 1. Move focus into panel on mount
  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  // 2. Keyboard handling: Escape closes panel; Tab traps focus within panel
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "Tab" && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;

        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;

        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // Handle action click
  const handleAction = async (act: ContextualAction) => {
    if (
      act.id === "what_does_score_mean" ||
      act.id === "why_verify" ||
      act.id === "how_verification_works" ||
      act.id === "explain_finding_simply" ||
      act.id === "explain_blog_pick"
    ) {
      const activeFinding = companionController.getContext().activeFinding;
      const explanation = companionController.getExplanation(
        act.id,
        activeFinding?.checkId || (activeFinding?.id ? String(activeFinding.id) : undefined)
      );
      setActiveExplanation(explanation);
    } else {
      await act.perform();
      // If it's a navigation or copy action, close panel unless user is reading explanation
      if (act.id === "scan_my_app" || act.id === "show_worst_finding" || act.id === "see_coverage") {
        onClose();
      }
    }
  };

  const handleCoverageClick = () => {
    if (onNavigateCoverage) {
      onNavigateCoverage();
    } else {
      window.location.hash = "#coverage";
      document.getElementById("coverage")?.scrollIntoView({ behavior: "smooth" });
    }
    onClose();
  };

  return (
    <div
      id="companion-panel"
      ref={panelRef}
      className="companion-panel"
      role="dialog"
      aria-modal="true"
      aria-label="Companion assistant"
    >
      <div className="companion-panel-header">
        <div className="companion-panel-title-wrap">
          <span className="micro companion-panel-label">COMPANION</span>
        </div>
        <div className="companion-panel-header-actions">
          <button
            type="button"
            className="companion-icon-btn companion-hush-btn"
            onClick={onToggleMute}
            aria-label={isMuted ? "Unmute companion" : "Hush companion"}
          >
            <MaterialIcon>{isMuted ? "volume_off" : "volume_up"}</MaterialIcon>
            <span className="companion-hush-text">{isMuted ? "Hushed" : "Hush"}</span>
          </button>
          <Tooltip tooltipId="companion_close" side="top">
            <button
              type="button"
              ref={closeBtnRef}
              className="companion-icon-btn companion-close-btn"
              onClick={onClose}
              aria-label="Close companion panel"
            >
              <MaterialIcon>close</MaterialIcon>
            </button>
          </Tooltip>
        </div>
      </div>

      {activeExplanation ? (
        <div className="companion-explanation-view">
          <div className="companion-explanation-header">
            <button
              type="button"
              className="companion-back-btn"
              onClick={() => setActiveExplanation(null)}
              aria-label="Back to actions"
            >
              <MaterialIcon className="companion-back-arrow">arrow_back</MaterialIcon>
              <span>Back</span>
            </button>
            <span className="companion-explanation-title">{activeExplanation.title}</span>
          </div>
          <p className="companion-explanation-text">{activeExplanation.text}</p>
          {!activeExplanation.isKnown && (
            <button type="button" className="companion-coverage-link-btn" onClick={handleCoverageClick}>
              <span>View Coverage Page</span>
              <MaterialIcon>arrow_forward</MaterialIcon>
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="companion-context-row">
            <p className="companion-context-msg">{contextMessage}</p>
          </div>

          <div className="companion-actions-list" role="menu">
            {actions.map((act) => (
              <button
                key={act.id}
                type="button"
                className="companion-action-pill"
                role="menuitem"
                onClick={() => handleAction(act)}
              >
                <span className="companion-pill-label">{act.label}</span>
                <MaterialIcon className="companion-pill-arrow">arrow_forward</MaterialIcon>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
