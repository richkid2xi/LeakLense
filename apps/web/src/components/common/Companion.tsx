import { useEffect, useState, useRef } from "react";
import { MaterialIcon } from "./MaterialIcon";
import { companionController, type ControllerSnapshot } from "../../lib/companion/controller";
import { CompanionPanel } from "./CompanionPanel";
import { Tooltip } from "./Tooltip";

export interface CompanionProps {
  message?: string;
  onNavigateCoverage?: () => void;
}

export function Companion({ message, onNavigateCoverage }: CompanionProps) {
  const [snapshot, setSnapshot] = useState<ControllerSnapshot>(() => companionController.getSnapshot());
  const containerRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const prevIsPanelOpenRef = useRef(snapshot.isPanelOpen);

  useEffect(() => {
    return companionController.subscribe(setSnapshot);
  }, []);

  // Restore focus to launcher when panel closes
  useEffect(() => {
    if (prevIsPanelOpenRef.current && !snapshot.isPanelOpen) {
      launcherRef.current?.focus();
    }
    prevIsPanelOpenRef.current = snapshot.isPanelOpen;
  }, [snapshot.isPanelOpen]);

  // Click outside listener: close panel if clicked outside container
  useEffect(() => {
    if (!snapshot.isPanelOpen) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        companionController.closePanel();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [snapshot.isPanelOpen]);

  // Listen for Escape key to dismiss bubble or close panel
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (snapshot.isPanelOpen) {
          companionController.closePanel();
        } else if (snapshot.isOpen) {
          companionController.dismissSpeech();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [snapshot.isOpen, snapshot.isPanelOpen]);

  const activeText = snapshot.speech?.text || message;
  // Speech bubble is only visible if panel is NOT open
  const isBubbleVisible = !snapshot.isPanelOpen && snapshot.isOpen && Boolean(activeText) && !snapshot.isMuted;

  // Icon mapping according to companion state — NEVER use shield!
  const getIconForState = () => {
    switch (snapshot.state) {
      case "curious":
        return "search";
      case "watching":
        return "visibility";
      case "working":
        return "sync";
      case "relieved":
        return "check";
      case "concerned":
        return "priority_high";
      case "serious":
        // In serious state, use the robot mark — no shield icons allowed!
        return "smart_toy";
      case "sleeping":
        return "bedtime";
      case "celebrating":
        return "auto_awesome";
      case "idle":
      default:
        return "smart_toy";
    }
  };

  const handleBotClick = () => {
    if (snapshot.isSleeping) {
      companionController.poke();
    } else {
      companionController.togglePanel();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleBotClick();
    }
  };

  return (
    <div
      ref={containerRef}
      className={`companion companion--${snapshot.state} ${
        isBubbleVisible ? "open" : ""
      } ${snapshot.isDocked ? "companion--docked" : ""} ${snapshot.isPanelOpen ? "companion--panel-open" : ""}`}
    >
      {/* Interactive Contextual Panel */}
      {snapshot.isPanelOpen && (
        <CompanionPanel
          contextMessage={snapshot.contextMessage}
          actions={snapshot.actions}
          isMuted={snapshot.isMuted}
          onToggleMute={() => companionController.toggleMute()}
          onClose={() => companionController.closePanel()}
          onNavigateCoverage={onNavigateCoverage}
        />
      )}

      {/* Proactive Speech Bubble */}
      {isBubbleVisible && (
        <div
          className="companion-note"
          role="region"
          aria-label="LeakLens companion dialogue"
          aria-live={snapshot.speech?.priority === "priority" ? "polite" : "off"}
          aria-atomic="true"
        >
          <div className="companion-note-header">
            <Tooltip tooltipId={snapshot.isMuted ? "companion_unmute" : "companion_hush"} side="top">
              <button
                type="button"
                className="companion-icon-btn"
                onClick={() => companionController.toggleMute()}
                aria-label={snapshot.isMuted ? "Unmute companion" : "Hush companion"}
              >
                <MaterialIcon>{snapshot.isMuted ? "volume_off" : "volume_up"}</MaterialIcon>
              </button>
            </Tooltip>
            <Tooltip tooltipId="companion_dismiss" side="top">
              <button
                type="button"
                className="companion-icon-btn"
                onClick={() => companionController.dismissSpeech()}
                aria-label="Dismiss message"
              >
                <MaterialIcon>close</MaterialIcon>
              </button>
            </Tooltip>
          </div>

          <p>{activeText}</p>

          {snapshot.speech?.actions && snapshot.speech.actions.length > 0 && (
            <div className="companion-actions">
              {snapshot.speech.actions.map((act, index) => (
                <button
                  key={`${act.action}-${index}`}
                  type="button"
                  className="companion-action-btn"
                  onClick={() => companionController.triggerAction(act.action, act.payload)}
                >
                  {act.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Floating Launcher Button */}
      <Tooltip tooltipId={snapshot.isPanelOpen ? "companion_close" : "companion_launcher"} side="left">
        <button
          ref={launcherRef}
          type="button"
          className={`companion-bot companion-bot--${snapshot.state}`}
          onClick={handleBotClick}
          onKeyDown={handleKeyDown}
          aria-expanded={snapshot.isPanelOpen}
          aria-controls="companion-panel"
          aria-label={`LeakLens companion (${snapshot.state}). Click to toggle assistant panel.`}
        >
          <MaterialIcon className="companion-launcher-icon">{getIconForState()}</MaterialIcon>
          {snapshot.hasUnreadTip && <i className="companion-dot-active" aria-hidden="true" />}
        </button>
      </Tooltip>
    </div>
  );
}
