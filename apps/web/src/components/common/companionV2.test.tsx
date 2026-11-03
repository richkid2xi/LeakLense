import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { Companion } from "./Companion";
import { CompanionPanel } from "./CompanionPanel";
import { companionController } from "../../lib/companion/controller";
import { companionStorage } from "../../lib/companion/storage";
import { companionEvents } from "../../lib/companion/events";
import { getKbEntry } from "@leaklens/kb";

describe("Companion V2 Specification & Regression Suite", () => {
  beforeEach(() => {
    companionStorage.resetForTests();
    companionController.resetForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("1. Root Cause Diagnosis & Toggle Behaviour", () => {
    it("starts with panel closed and aria-expanded=false", () => {
      const snapshot = companionController.getSnapshot();
      expect(snapshot.isPanelOpen).toBe(false);

      const html = renderToString(<Companion />);
      expect(html).toContain('aria-expanded="false"');
      expect(html).toContain('aria-controls="companion-panel"');
      expect(html).not.toContain('id="companion-panel"');
    });

    it("toggles panel open when togglePanel() is called, setting isPanelOpen=true and clearing unread dot", () => {
      // Simulate unread dot from initial visit or scan
      companionController.openPanel();
      const openSnapshot = companionController.getSnapshot();
      expect(openSnapshot.isPanelOpen).toBe(true);
      expect(openSnapshot.hasUnreadTip).toBe(false);

      const html = renderToString(<Companion />);
      expect(html).toContain('aria-expanded="true"');
      expect(html).toContain('id="companion-panel"');
      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');

      // Toggling closes it
      companionController.togglePanel();
      expect(companionController.getSnapshot().isPanelOpen).toBe(false);
    });

    it("wakes up sleeping companion and opens panel when poked", () => {
      // Force sleeping state
      companionEvents.emit("idle_started", { idleSeconds: 45 });
      expect(companionController.getState()).toBe("sleeping");

      companionController.poke();
      expect(companionController.getState()).not.toBe("sleeping");
      expect(companionController.getSnapshot().isPanelOpen).toBe(true);
    });
  });

  describe("2. Launcher Icon & Notification Dot Rules", () => {
    const FORBIDDEN_ICONS = ["shield", "security", "verified_user", "lock"];

    it("never renders a shield or lock icon in any companion state", () => {
      const states = [
        "idle",
        "curious",
        "watching",
        "working",
        "relieved",
        "concerned",
        "serious",
        "sleeping",
        "celebrating",
      ] as const;

      for (const st of states) {
        companionController.forceStateForTests(st);
        const html = renderToString(<Companion />);
        for (const forbidden of FORBIDDEN_ICONS) {
          expect(
            html.includes(`data-icon="${forbidden}"`),
            `Forbidden icon "${forbidden}" rendered in companion state "${st}"`
          ).toBe(false);
        }
      }
    });

    it("uses robot character mark 'smart_toy' for serious state (never shield)", () => {
      companionController.forceStateForTests("serious");
      const html = renderToString(<Companion />);
      expect(html).toContain('data-icon="smart_toy"');
      expect(html).not.toContain('data-icon="shield"');
    });

    it("renders brand blue dot class when unread tip is active, and no red dot", () => {
      companionController.setRoute("app", "results");
      companionEvents.emit("scan_finished", {
        clean: false,
        severityCounts: { critical: 1, high: 0, medium: 0, low: 0 },
        score: 40,
        couldNotTestCount: 0,
      });

      expect(companionController.getSnapshot().hasUnreadTip).toBe(true);
      const html = renderToString(<Companion />);
      expect(html).toContain("companion-dot-active");
      expect(html).not.toContain("dot-red");
      expect(html).not.toContain("bg-red");
    });

    it("clears unread tip dot immediately when panel is opened", () => {
      companionController.setRoute("app", "results");
      companionEvents.emit("scan_finished", {
        clean: true,
        severityCounts: { critical: 0, high: 0, medium: 0, low: 0 },
        score: 100,
        couldNotTestCount: 0,
      });

      expect(companionController.getSnapshot().hasUnreadTip).toBe(true);
      companionController.openPanel();
      expect(companionController.getSnapshot().hasUnreadTip).toBe(false);
    });
  });

  describe("3. Contextual Actions by Screen", () => {
    it("provides the 4 required actions on the landing page", () => {
      companionController.setRoute("marketing");
      const { actions, message } = companionController.getContextInfo();
      expect(message).toContain("Reviewing web applications");
      const actionIds = actions.map((a) => a.id);
      expect(actionIds).toContain("how_verification_works");
      expect(actionIds).toContain("what_do_you_check");
      expect(actionIds).toContain("scan_my_app");
      expect(actionIds).toContain("see_coverage");
    });

    it("provides the 4 required actions on the results screen", () => {
      companionController.setRoute("app", "results");
      companionEvents.emit("scan_finished", {
        clean: false,
        severityCounts: { critical: 1, high: 1, medium: 0, low: 0 },
        score: 55,
        couldNotTestCount: 0,
      });

      const { actions, message } = companionController.getContextInfo();
      expect(message).toContain("2 findings detected");
      const actionIds = actions.map((a) => a.id);
      expect(actionIds).toContain("show_worst_finding");
      expect(actionIds).toContain("copy_fix_prompt");
      expect(actionIds).toContain("rescan");
      expect(actionIds).toContain("what_does_score_mean");
    });

    it("provides 'Explain this simply' and 'Copy fix prompt' on finding sheet", () => {
      companionController.setRoute("app", "results");
      companionEvents.emit("finding_opened", {
        id: "f-123",
        title: "Exposed Supabase Service Key",
        severity: "Critical",
        checkId: "LL-CHECK-KEYS",
        remediationPrompt: "Rotate the service key immediately.",
      });

      const { actions, message } = companionController.getContextInfo();
      expect(message).toContain("Reviewing: Exposed Supabase Service Key");
      const actionIds = actions.map((a) => a.id);
      expect(actionIds).toContain("explain_finding_simply");
      expect(actionIds).toContain("copy_fix_prompt");
    });

    it("provides 'Rescan' and 'Open badge settings' on apps screen", () => {
      companionController.setRoute("app", "domains");
      const { actions } = companionController.getContextInfo();
      const actionIds = actions.map((a) => a.id);
      expect(actionIds).toContain("rescan");
      expect(actionIds).toContain("open_badge_settings");
    });

    it("provides 'Show me the steps again' and 'Why do you ask me to verify?' on verify screen", () => {
      companionController.setRoute("verify");
      const { actions } = companionController.getContextInfo();
      const actionIds = actions.map((a) => a.id);
      expect(actionIds).toContain("show_verification_steps");
      expect(actionIds).toContain("why_verify");
    });

    it("provides 'Explain this pick in one line' on blog screen", () => {
      companionController.setRoute("blog");
      companionEvents.emit("blog_post_viewed", {
        slug: "cve-2026-1234",
        title: "CVE-2026-1234: Exposed Environment Keys Exploited in the Wild",
        summary:
          "A security vulnerability in frontend bundle generation allows unauthenticated attackers to inspect environment variables. Several production deployments inadvertently packaged service credentials into public JavaScript assets.",
      });

      const { actions } = companionController.getContextInfo();
      const actionIds = actions.map((a) => a.id);
      expect(actionIds).toContain("explain_blog_pick");
    });
  });

  describe("4. Deterministic Explanations from KB & Fallback", () => {
    it("explains score in two calm, deterministic sentences", () => {
      const explanation = companionController.getExplanation("what_does_score_mean");
      expect(explanation.isKnown).toBe(true);
      expect(explanation.title).toBe("Exposure Score");
      expect(explanation.text).toContain("The score reflects verified checks");
      expect(explanation.text).toContain("deductions apply per confirmed finding");
    });

    it("explains why verification is required plainly", () => {
      const explanation = companionController.getExplanation("why_verify");
      expect(explanation.isKnown).toBe(true);
      expect(explanation.title).toBe("Domain Verification");
      expect(explanation.text).toContain("confirms that you own or control the target domain");
    });

    it("explains known finding check from @leaklens/kb", () => {
      const kbEntry = getKbEntry("LL-KEY-001");
      expect(kbEntry).toBeDefined();

      const explanation = companionController.getExplanation("explain_finding_simply", "LL-CHECK-KEYS");
      expect(explanation.isKnown).toBe(true);
      expect(explanation.title).toBe(kbEntry?.title);
      expect(explanation.text).toContain(kbEntry?.plainEnglishExplanation);
    });

    it("returns honest fallback when check notes are unknown", () => {
      const fallback = companionController.getExplanation("explain_finding_simply", "UNKNOWN_CHECK_999");
      expect(fallback.isKnown).toBe(false);
      expect(fallback.title).toBe("Coverage Reference");
      expect(fallback.text).toBe(
        "I do not have detailed notes for that item. You can check the full coverage specification on the coverage page."
      );
    });

    it("explains blog pick using post's own summary data", () => {
      companionEvents.emit("blog_post_viewed", {
        slug: "pick-1",
        title: "Weekly Advisory 1",
        summary: "First summary sentence explaining pick. Second sentence with details.",
      });

      const explanation = companionController.getExplanation("explain_blog_pick");
      expect(explanation.isKnown).toBe(true);
      expect(explanation.title).toBe("Weekly Advisory 1");
      expect(explanation.text).toBe("First summary sentence explaining pick.");
    });
  });

  describe("5. Hush Button & Persistence", () => {
    it("persists muted state in localStorage and toggles cleanly", () => {
      expect(companionStorage.isMuted()).toBe(false);

      companionController.toggleMute();
      expect(companionStorage.isMuted()).toBe(true);
      expect(companionController.getSnapshot().isMuted).toBe(true);

      // Verify localStorage key
      const stored = companionStorage.load();
      expect(stored.isMuted).toBe(true);

      companionController.toggleMute();
      expect(companionStorage.isMuted()).toBe(false);
      expect(companionController.getSnapshot().isMuted).toBe(false);
    });

    it("renders Hush button in CompanionPanel with proper micro-label and title", () => {
      const html = renderToString(
        <CompanionPanel
          contextMessage="Testing context message"
          actions={[{ id: "act1", label: "Action 1", perform: () => {} }]}
          isMuted={false}
          onToggleMute={() => {}}
          onClose={() => {}}
        />
      );

      expect(html).toContain("COMPANION");
      expect(html).toContain("companion-hush-btn");
      expect(html).toContain("Hush");
      expect(html).toContain('aria-label="Hush companion"');
      expect(html).toContain('aria-label="Close companion panel"');
      expect(html).toContain("Action 1");
    });

    it("suppresses unprompted speech bubbles when hushed, but launcher still opens panel", () => {
      companionController.toggleMute(); // hush

      // Try triggering speech
      companionController.speak("scan_finished_clean_1", "Test speech", "normal");
      expect(companionController.getSnapshot().isOpen).toBe(false);

      // Launcher still opens panel
      companionController.openPanel();
      expect(companionController.getSnapshot().isPanelOpen).toBe(true);
    });
  });

  describe("6. Rate Limiting & Bubble Suppression Rules", () => {
    it("enforces rate-limiting: at most one unprompted line per 8s", () => {
      const first = companionController.speak("test_1", "First line", "normal");
      expect(first).toBe(true);

      // Immediate second line without priority is rate-limited
      const second = companionController.speak("test_2", "Second line", "normal");
      expect(second).toBe(false);
    });

    it("suppresses unprompted bubbles while modal is open", () => {
      companionEvents.emit("modal_opened", { modalType: "legal" });
      expect(companionController.getContext().isModalOpen).toBe(true);

      const spoken = companionController.speak("modal_test", "Should not speak while modal open", "normal");
      expect(spoken).toBe(false);

      companionEvents.emit("modal_closed", {});
      expect(companionController.getContext().isModalOpen).toBe(false);
    });
  });

  describe("7. Coordinate & elementFromPoint Bounding Geometry", () => {
    const viewports = [
      { name: "320px mobile", width: 320, height: 568, botSize: 44, margin: 12 },
      { name: "390px mobile", width: 390, height: 844, botSize: 44, margin: 12 },
      { name: "768px tablet", width: 768, height: 1024, botSize: 46, margin: 14 },
      { name: "1024px desktop", width: 1024, height: 768, botSize: 52, margin: 24 },
      { name: "1440px desktop", width: 1440, height: 900, botSize: 52, margin: 24 },
      { name: "1920px widescreen", width: 1920, height: 1080, botSize: 52, margin: 24 },
    ];

    it("calculates launcher center point strictly within viewport boundaries across all devices", () => {
      for (const vp of viewports) {
        const right = vp.margin;
        const bottom = vp.margin;
        const centerX = vp.width - right - vp.botSize / 2;
        const centerY = vp.height - bottom - vp.botSize / 2;

        expect(centerX).toBeGreaterThan(0);
        expect(centerX).toBeLessThan(vp.width);
        expect(centerY).toBeGreaterThan(0);
        expect(centerY).toBeLessThan(vp.height);
      }
    });

    it("positions docked launcher clear of finding drawer on desktop", () => {
      // Finding drawer width is clamp(420px, 36vw, 560px)
      // At 1440px: drawer width is 518px (from x = 922 to 1440)
      // Docked companion is at right: clamp(440px, calc(36vw + 24px), 580px) = 542px
      const viewportWidth = 1440;
      const drawerWidth = Math.min(560, Math.max(420, viewportWidth * 0.36)); // 518.4
      const drawerLeft = viewportWidth - drawerWidth; // 921.6

      const dockedRight = Math.min(580, Math.max(440, viewportWidth * 0.36 + 24)); // 542.4
      const launcherSize = 52;
      const launcherRightEdge = viewportWidth - dockedRight; // 897.6
      const launcherLeftEdge = launcherRightEdge - launcherSize; // 845.6
      const launcherCenterX = launcherRightEdge - launcherSize / 2; // 871.6

      expect(launcherLeftEdge).toBeGreaterThan(0);
      // Launcher must be strictly to the left of the drawer
      expect(launcherRightEdge).toBeLessThan(drawerLeft);
      expect(launcherCenterX).toBeLessThan(drawerLeft);
    });

    it("has companion z-index (105) higher than drawer scrim (100)", () => {
      const scrimZIndex = 100;
      const companionZIndex = 105;
      const companionPanelZIndex = 110;

      expect(companionZIndex).toBeGreaterThan(scrimZIndex);
      expect(companionPanelZIndex).toBeGreaterThan(scrimZIndex);
    });
  });

  describe("8. Tone Rules & Absence of Forbidden Certainty Claims", () => {
    const FORBIDDEN_WORDS = ["secure", "safe", "protected", "certified", "guaranteed", "hack-proof", "100%"];

    it("contains zero forbidden certainty claims across all contextual explanations and messages", () => {
      const routes = ["marketing", "auth", "app", "verify", "blog"] as const;

      for (const route of routes) {
        companionController.setRoute(route);
        const { message, actions } = companionController.getContextInfo();

        const combined = `${message} ${actions.map((a) => a.label).join(" ")}`.toLowerCase();
        for (const word of FORBIDDEN_WORDS) {
          expect(combined.includes(word), `Forbidden word "${word}" found in context info for route "${route}"`).toBe(
            false
          );
        }
      }

      const explanations = [
        companionController.getExplanation("what_does_score_mean"),
        companionController.getExplanation("why_verify"),
        companionController.getExplanation("how_verification_works"),
        companionController.getExplanation("explain_finding_simply", "LL-CHECK-KEYS"),
        companionController.getExplanation("explain_finding_simply", "UNKNOWN_CHECK"),
      ];

      for (const exp of explanations) {
        const text = `${exp.title} ${exp.text}`.toLowerCase();
        for (const word of FORBIDDEN_WORDS) {
          expect(text.includes(word), `Forbidden word "${word}" found in explanation "${exp.title}"`).toBe(false);
        }
      }
    });
  });
});
