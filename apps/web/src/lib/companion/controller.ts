import { companionEvents, type CompanionEventKey, type CompanionEventPayloads, type SeverityLevel } from "./events";
import { type CompanionState, type StateMachineContext, transitionCompanionState } from "./stateMachine";
import { companionStorage } from "./storage";
import { dialogueEngine } from "./dialogue";
import { getKbEntry } from "@leaklens/kb";

export type SpeechPriority = "idle" | "normal" | "priority";

export interface CompanionAction {
  label: string;
  action: string;
  payload?: unknown;
}

export interface CompanionSpeech {
  id: string;
  text: string;
  priority: SpeechPriority;
  actions?: CompanionAction[];
  timestamp: number;
}

export interface ActiveFindingData {
  id: string | number;
  title: string;
  severity: SeverityLevel;
  checkId?: string;
  category?: string;
  where?: string;
  remediationPrompt?: string;
}

export interface ControllerContext extends StateMachineContext {
  isTyping: boolean;
  isDocumentHidden: boolean;
  isModalOpen: boolean;
  activeFindingSeverity: string | null;
  activeFinding: ActiveFindingData | null;
  activeDomain: string | null;
  activeBlogSummary: { title: string; summary: string } | null;
  scanResults: {
    clean: boolean;
    severityCounts: { critical: number; high: number; medium: number; low: number };
    score: number;
    couldNotTestCount: number;
  } | null;
  verificationFailureReason: string | null;
  lastEvent: CompanionEventKey | null;
}

export interface ControllerSnapshot {
  state: CompanionState;
  speech: CompanionSpeech | null;
  isOpen: boolean; // refers to active speech bubble
  isPanelOpen: boolean; // refers to anchored companion panel
  hasUnreadTip: boolean; // brand blue notification dot
  isMuted: boolean;
  isSleeping: boolean;
  isDocked: boolean;
  isTyping: boolean;
  contextMessage: string;
  actions: ContextualAction[];
}

export interface ContextualAction {
  id: string;
  label: string;
  description?: string;
  perform: () => void | Promise<void>;
}

export interface ExplanationResult {
  title: string;
  text: string;
  isKnown: boolean;
}

export type ControllerSubscriber = (snapshot: ControllerSnapshot) => void;

// Rate limit: at most one unprompted line every 8 seconds
const MIN_SPEECH_INTERVAL_MS = 8000;
// Idle timeout: 45 seconds of user inactivity before falling asleep
const IDLE_TIMEOUT_MS = 45000;

export class CompanionController {
  private state: CompanionState = "idle";
  private context: ControllerContext = {
    route: "marketing",
    screen: undefined,
    isScanning: false,
    hasCriticalOrHigh: false,
    hasFindings: false,
    isDrawerOpen: false,
    isIdle: false,
    isTyping: false,
    isDocumentHidden: false,
    isModalOpen: false,
    activeFindingSeverity: null,
    activeFinding: null,
    activeDomain: null,
    activeBlogSummary: null,
    scanResults: null,
    verificationFailureReason: null,
    lastEvent: null,
  };

  private currentSpeech: CompanionSpeech | null = null;
  private isBubbleOpen: boolean = false;
  private isPanelOpen: boolean = false;
  private hasUnreadTip: boolean = false;
  private lastSpeechTime: number = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private speechDismissTimer: ReturnType<typeof setTimeout> | null = null;
  private firstVisitTimer: ReturnType<typeof setTimeout> | null = null;
  private subscribers = new Set<ControllerSubscriber>();
  private unsubs: Array<() => void> = [];
  private actionHandlers = new Map<string, (payload?: unknown) => void | Promise<void>>();

  constructor() {
    this.initStorageAndState();
    this.setupEventListeners();
    this.setupDomListeners();
    this.resetIdleTimer();
  }

  private initStorageAndState(): void {
    const storage = companionStorage.load();
    if (storage.firstVisit) {
      this.state = "curious";
      this.hasUnreadTip = true;
      companionStorage.markVisited();
      if (typeof window !== "undefined") {
        this.firstVisitTimer = setTimeout(() => {
          this.speak(
            "first_visit_welcome",
            "Welcome. I am your LeakLens guide. I follow along while you run checks.",
            "normal"
          );
        }, 1500);
      }
    } else {
      this.state = "idle";
    }
  }

  private setupEventListeners(): void {
    const events: CompanionEventKey[] = [
      "route_changed",
      "section_in_view",
      "scan_started",
      "scan_step_changed",
      "scan_finished",
      "scan_failed",
      "verification_started",
      "verification_succeeded",
      "verification_failed",
      "finding_opened",
      "finding_closed",
      "blog_post_viewed",
      "drawer_opened",
      "drawer_closed",
      "fix_prompt_copied",
      "finding_status_changed",
      "idle_started",
      "idle_ended",
      "error_shown",
      "modal_opened",
      "modal_closed",
      "companion_action_requested",
    ];

    for (const evt of events) {
      const unsub = companionEvents.on(evt, (payload) => {
        this.handleEvent(evt, payload);
      });
      this.unsubs.push(unsub);
    }
  }

  private setupDomListeners(): void {
    if (typeof window === "undefined") return;

    // Inactivity tracking (resets idle timer on any user gesture)
    const onUserActivity = () => {
      this.handleUserActivity();
    };

    const activityEvents = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];
    for (const evt of activityEvents) {
      window.addEventListener(evt, onUserActivity, { passive: true });
    }
    this.unsubs.push(() => {
      for (const evt of activityEvents) {
        window.removeEventListener(evt, onUserActivity);
      }
    });

    // Typing tracking (suppress unprompted speech while typing)
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        this.context.isTyping = true;
      }
    };

    const onFocusOut = () => {
      this.context.isTyping = false;
    };

    window.addEventListener("focusin", onFocusIn, { passive: true });
    window.addEventListener("focusout", onFocusOut, { passive: true });
    this.unsubs.push(() => {
      window.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("focusout", onFocusOut);
    });

    // Tab visibility (pause animations & speech when tab is hidden)
    const onVisibilityChange = () => {
      this.context.isDocumentHidden = document.hidden;
      if (document.hidden) {
        this.clearSpeechDismissTimer();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    this.unsubs.push(() => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    });
  }

  private handleUserActivity(): void {
    if (this.context.isIdle || this.state === "sleeping") {
      this.context.isIdle = false;
      companionEvents.emit("idle_ended", {});
    }
    this.resetIdleTimer();
  }

  private resetIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (typeof window === "undefined") return;

    this.idleTimer = setTimeout(() => {
      this.context.isIdle = true;
      companionEvents.emit("idle_started", { idleSeconds: 45 });
    }, IDLE_TIMEOUT_MS);
  }

  private handleEvent(event: CompanionEventKey, payload: unknown): void {
    this.context.lastEvent = event;

    // Update context based on event payload
    switch (event) {
      case "route_changed": {
        const p = payload as CompanionEventPayloads["route_changed"];
        this.context.route = p.route;
        this.context.screen = p.screen;
        if (p.route === "marketing") {
          this.context.isScanning = false;
          this.context.hasFindings = false;
          this.context.hasCriticalOrHigh = false;
        }
        break;
      }

      case "scan_started": {
        const p = payload as CompanionEventPayloads["scan_started"];
        this.context.isScanning = true;
        this.context.activeDomain = p.url;
        break;
      }

      case "scan_finished": {
        const p = payload as CompanionEventPayloads["scan_finished"];
        this.context.isScanning = false;
        this.context.scanResults = p;
        this.context.hasFindings = !p.clean;
        this.context.hasCriticalOrHigh = p.severityCounts.critical > 0 || p.severityCounts.high > 0;
        companionStorage.incrementScanCount();
        this.hasUnreadTip = true;
        break;
      }

      case "scan_failed": {
        this.context.isScanning = false;
        break;
      }

      case "verification_started": {
        const p = payload as CompanionEventPayloads["verification_started"];
        this.context.activeDomain = p.domain;
        break;
      }

      case "verification_failed": {
        const p = payload as CompanionEventPayloads["verification_failed"];
        this.context.verificationFailureReason = p.reason;
        this.hasUnreadTip = true;
        break;
      }

      case "finding_opened": {
        const p = payload as CompanionEventPayloads["finding_opened"];
        this.context.isDrawerOpen = true;
        this.context.activeFindingSeverity = p.severity;
        this.context.activeFinding = {
          id: p.id,
          title: p.title,
          severity: p.severity,
          checkId: p.checkId,
          category: p.category,
          where: p.where,
          remediationPrompt: p.remediationPrompt,
        };
        break;
      }

      case "finding_closed": {
        this.context.isDrawerOpen = false;
        this.context.activeFinding = null;
        this.context.activeFindingSeverity = null;
        break;
      }

      case "drawer_opened": {
        this.context.isDrawerOpen = true;
        break;
      }

      case "drawer_closed": {
        this.context.isDrawerOpen = false;
        break;
      }

      case "blog_post_viewed": {
        const p = payload as CompanionEventPayloads["blog_post_viewed"];
        this.context.activeBlogSummary = {
          title: p.title,
          summary: p.summary || "",
        };
        break;
      }

      case "modal_opened": {
        this.context.isModalOpen = true;
        break;
      }

      case "modal_closed": {
        this.context.isModalOpen = false;
        break;
      }

      case "companion_action_requested": {
        const p = payload as CompanionEventPayloads["companion_action_requested"];
        this.triggerAction(p.actionId, p.payload);
        break;
      }
    }

    // State machine evaluation
    const prevState = this.state;
    this.state = transitionCompanionState(this.state, event, payload, this.context);

    // Dialogue engine evaluation (only if not muted)
    if (!companionStorage.isMuted()) {
      const line = dialogueEngine.pickLine(event, payload, this.context);
      if (line) {
        this.speak(line.id, line.text, line.priority, line.actions, line.cooldownMs);
      }
    }

    if (prevState !== this.state) {
      this.notifySubscribers();
    }
  }

  private canSpeak(priority: SpeechPriority): boolean {
    if (companionStorage.isMuted()) return false;
    if (this.context.isDocumentHidden) return false;
    if (this.context.isModalOpen) return false;
    if (this.context.isTyping && priority !== "priority") return false;
    if (this.state === "sleeping" && priority !== "priority") return false;
    if (this.isPanelOpen && priority !== "priority") return false;

    // Rate limiting: at most one unprompted line per 8s
    const now = Date.now();
    if (now - this.lastSpeechTime < MIN_SPEECH_INTERVAL_MS && priority !== "priority") {
      return false;
    }

    return true;
  }

  public speak(
    id: string,
    text: string,
    priority: SpeechPriority = "normal",
    actions?: CompanionAction[],
    durationMs: number = 7000
  ): boolean {
    if (!this.canSpeak(priority)) {
      return false;
    }

    this.clearSpeechDismissTimer();

    this.currentSpeech = {
      id,
      text,
      priority,
      actions,
      timestamp: Date.now(),
    };
    this.isBubbleOpen = true;
    this.hasUnreadTip = true;
    this.lastSpeechTime = Date.now();

    companionStorage.addSeenLine(id);

    // Auto dismiss after duration if not having actions
    if (durationMs > 0 && (!actions || actions.length === 0)) {
      this.speechDismissTimer = setTimeout(() => {
        this.dismissSpeech();
      }, durationMs);
    }

    this.notifySubscribers();
    return true;
  }

  public dismissSpeech(): void {
    this.clearSpeechDismissTimer();
    this.isBubbleOpen = false;
    this.notifySubscribers();
  }

  private clearSpeechDismissTimer(): void {
    if (this.speechDismissTimer) {
      clearTimeout(this.speechDismissTimer);
      this.speechDismissTimer = null;
    }
  }

  // Panel toggling
  public togglePanel(): void {
    this.isPanelOpen = !this.isPanelOpen;
    if (this.isPanelOpen) {
      this.hasUnreadTip = false;
      this.isBubbleOpen = false;
      this.clearSpeechDismissTimer();
    }
    this.notifySubscribers();
  }

  public openPanel(): void {
    if (!this.isPanelOpen) {
      this.isPanelOpen = true;
      this.hasUnreadTip = false;
      this.isBubbleOpen = false;
      this.clearSpeechDismissTimer();
      this.notifySubscribers();
    }
  }

  public closePanel(): void {
    if (this.isPanelOpen) {
      this.isPanelOpen = false;
      this.notifySubscribers();
    }
  }

  public clearUnreadTip(): void {
    this.hasUnreadTip = false;
    this.notifySubscribers();
  }

  // Interactive poke
  public poke(): void {
    if (this.state === "sleeping") {
      this.state = "curious";
      this.context.isIdle = false;
      this.resetIdleTimer();
      this.openPanel();
    } else {
      this.togglePanel();
    }
  }

  // Action registration & dispatch
  public registerActionHandler(action: string, handler: (payload?: unknown) => void | Promise<void>): () => void {
    this.actionHandlers.set(action, handler);
    return () => {
      this.actionHandlers.delete(action);
    };
  }

  public async triggerAction(action: string, payload?: unknown): Promise<void> {
    const handler = this.actionHandlers.get(action);
    if (handler) {
      try {
        await handler(payload);
      } catch (err) {
        console.error(`[Companion] Error in action handler "${action}":`, err);
      }
    } else {
      // Default fallback executions for standard navigation / DOM actions
      this.executeDefaultAction(action, payload);
    }
  }

  private executeDefaultAction(action: string, _payload?: unknown): void {
    if (typeof window === "undefined") return;

    switch (action) {
      case "how_verification_works": {
        const el = document.getElementById("verification") || document.getElementById("how-it-works");
        el?.scrollIntoView({ behavior: "smooth" });
        break;
      }
      case "what_do_you_check": {
        const el = document.getElementById("coverage") || document.getElementById("checks");
        el?.scrollIntoView({ behavior: "smooth" });
        break;
      }
      case "scan_my_app": {
        const el = document.getElementById("scan") || document.getElementById("top");
        el?.scrollIntoView({ behavior: "smooth" });
        const input = document.querySelector<HTMLInputElement>(
          "input[type='url'], input[name='url'], input[placeholder*='http']"
        );
        input?.focus();
        break;
      }
      case "see_coverage": {
        window.location.hash = "#coverage";
        const el = document.getElementById("coverage");
        el?.scrollIntoView({ behavior: "smooth" });
        break;
      }
      case "view_weekly_picks": {
        const el = document.querySelector(".blog-grid");
        el?.scrollIntoView({ behavior: "smooth" });
        break;
      }
      case "subscribe_rss": {
        window.open("/blog/rss.xml", "_blank", "noopener,noreferrer");
        break;
      }
      case "show_verification_steps": {
        const el = document.getElementById("verification-instructions") || document.getElementById("verification");
        el?.scrollIntoView({ behavior: "smooth" });
        break;
      }
    }
  }

  public toggleMute(): void {
    const nextMuted = !companionStorage.isMuted();
    companionStorage.setMuted(nextMuted);
    if (nextMuted) {
      this.dismissSpeech();
    }
    this.notifySubscribers();
  }

  // Contextual information & actions for current screen
  public getContextInfo(): { message: string; actions: ContextualAction[] } {
    const { route, screen, isDrawerOpen, activeFinding, scanResults } = this.context;

    // 1. Finding Sheet Context (when drawer is open)
    if (isDrawerOpen && activeFinding) {
      return {
        message: `Reviewing: ${activeFinding.title}`,
        actions: [
          {
            id: "explain_finding_simply",
            label: "Explain this simply",
            perform: () => this.triggerAction("explain_finding_simply", activeFinding),
          },
          {
            id: "copy_fix_prompt",
            label: "Copy fix prompt",
            perform: () => this.triggerAction("copy_fix_prompt", activeFinding),
          },
        ],
      };
    }

    // 2. Results Screen
    if (route === "app" && screen === "results") {
      const findingsCount = scanResults
        ? scanResults.severityCounts.critical +
          scanResults.severityCounts.high +
          scanResults.severityCounts.medium +
          scanResults.severityCounts.low
        : 0;

      const message =
        findingsCount > 0
          ? `${findingsCount} findings detected. Review each exposure below.`
          : "No exposures detected. Clean report.";

      return {
        message,
        actions: [
          {
            id: "show_worst_finding",
            label: "Show me the worst finding",
            perform: () => this.triggerAction("show_worst_finding"),
          },
          {
            id: "copy_fix_prompt",
            label: "Copy the fix prompt",
            perform: () => this.triggerAction("copy_fix_prompt"),
          },
          {
            id: "rescan",
            label: "Rescan",
            perform: () => this.triggerAction("rescan"),
          },
          {
            id: "what_does_score_mean",
            label: "What does this score mean?",
            perform: () => this.triggerAction("what_does_score_mean"),
          },
        ],
      };
    }

    // 3. Apps / Dashboard
    if (route === "app" && (screen === "domains" || screen === "dashboard" || !screen)) {
      return {
        message: "Manage your registered applications and domain ownership verifications.",
        actions: [
          {
            id: "rescan",
            label: "Rescan",
            perform: () => this.triggerAction("rescan"),
          },
          {
            id: "open_badge_settings",
            label: "Open badge settings",
            perform: () => this.triggerAction("open_badge_settings"),
          },
        ],
      };
    }

    // 4. Verify Screen
    if (route === "verify" || screen === "verify") {
      return {
        message: "Confirm domain ownership before running exhaustive scans against your endpoints.",
        actions: [
          {
            id: "show_verification_steps",
            label: "Show me the steps again",
            perform: () => this.triggerAction("show_verification_steps"),
          },
          {
            id: "why_verify",
            label: "Why do you ask me to verify?",
            perform: () => this.triggerAction("why_verify"),
          },
        ],
      };
    }

    // 5. Blog
    if (route === "blog") {
      return {
        message: "Weekly security research and disclosures on AI-assisted application stacks.",
        actions: [
          {
            id: "explain_blog_pick",
            label: "Explain this pick in one line",
            perform: () => this.triggerAction("explain_blog_pick"),
          },
          {
            id: "view_weekly_picks",
            label: "View weekly picks",
            perform: () => this.triggerAction("view_weekly_picks"),
          },
          {
            id: "subscribe_rss",
            label: "Subscribe via RSS",
            perform: () => this.triggerAction("subscribe_rss"),
          },
        ],
      };
    }

    // 6. Landing / Marketing (default)
    return {
      message: "Reviewing web applications for exposed credentials and publicly accessible configuration.",
      actions: [
        {
          id: "how_verification_works",
          label: "How verification works",
          perform: () => this.triggerAction("how_verification_works"),
        },
        {
          id: "what_do_you_check",
          label: "What do you check?",
          perform: () => this.triggerAction("what_do_you_check"),
        },
        {
          id: "scan_my_app",
          label: "Scan my app",
          perform: () => this.triggerAction("scan_my_app"),
        },
        {
          id: "see_coverage",
          label: "See the coverage page",
          perform: () => this.triggerAction("see_coverage"),
        },
      ],
    };
  }

  // Deterministic explanations (strictly from KB and page data)
  public getExplanation(topic: string, checkId?: string, customData?: Record<string, any>): ExplanationResult {
    if (topic === "what_does_score_mean" || topic === "score") {
      return {
        title: "Exposure Score",
        text: "The score reflects verified checks run against your application endpoints. A score of 100 indicates baseline with zero detected exposures; deductions apply per confirmed finding based on severity.",
        isKnown: true,
      };
    }

    if (topic === "why_verify" || topic === "verification") {
      return {
        title: "Domain Verification",
        text: "Domain verification confirms that you own or control the target domain before exhaustive scans are performed, preventing unauthorized third-party probing.",
        isKnown: true,
      };
    }

    if (topic === "how_verification_works") {
      return {
        title: "Verification Methods",
        text: "LeakLens supports three non-destructive verification methods: adding a DNS TXT record, placing an HTML meta tag in your root page, or uploading a verification token file to /.well-known.",
        isKnown: true,
      };
    }

    if ((topic === "explain_finding_simply" || topic === "finding") && checkId) {
      const checkIdMap: Record<string, string> = {
        "LL-CHECK-KEYS": "LL-KEY-001",
        "LL-CHECK-SUPA-ANON": "LL-SUPA-001",
        "LL-CHECK-SUPA-RLS": "LL-SUPA-002",
        "LL-CHECK-FIREBASE": "LL-FIRE-001",
        "LL-CHECK-STORAGE": "LL-STOR-001",
        "LL-CHECK-ENV": "LL-ENV-NAME-001",
      };
      const resolvedId = checkIdMap[checkId] || checkId;
      const entry = getKbEntry(resolvedId);
      if (entry) {
        const fixHint = entry.fixSteps?.[0] ? ` ${entry.fixSteps[0]}` : "";
        return {
          title: entry.title,
          text: `${entry.plainEnglishExplanation}${fixHint}`,
          isKnown: true,
        };
      }
    }

    if (topic === "explain_blog_pick" || topic === "blog") {
      const summaryText = customData?.summary || this.context.activeBlogSummary?.summary;
      if (summaryText) {
        const firstSentence = summaryText.match(/^.+?\.(?=\s|$)/)?.[0] || summaryText;
        return {
          title: customData?.title || this.context.activeBlogSummary?.title || "Weekly Pick",
          text: firstSentence,
          isKnown: true,
        };
      }
    }

    // Honest fallback when no data is known
    return {
      title: "Coverage Reference",
      text: "I do not have detailed notes for that item. You can check the full coverage specification on the coverage page.",
      isKnown: false,
    };
  }

  // Subscriptions for React components
  public subscribe(subscriber: ControllerSubscriber): () => void {
    this.subscribers.add(subscriber);
    subscriber(this.getSnapshot());
    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  public getSnapshot(): ControllerSnapshot {
    const { message, actions } = this.getContextInfo();
    return {
      state: this.state,
      speech: this.currentSpeech,
      isOpen: this.isBubbleOpen && !companionStorage.isMuted(),
      isPanelOpen: this.isPanelOpen,
      hasUnreadTip: this.hasUnreadTip,
      isMuted: companionStorage.isMuted(),
      isSleeping: this.state === "sleeping",
      isDocked: this.context.isDrawerOpen || this.context.isModalOpen,
      isTyping: this.context.isTyping,
      contextMessage: message,
      actions,
    };
  }

  public getContext(): Readonly<ControllerContext> {
    return this.context;
  }

  public getState(): CompanionState {
    return this.state;
  }

  public getIsPanelOpen(): boolean {
    return this.isPanelOpen;
  }

  public getHasUnreadTip(): boolean {
    return this.hasUnreadTip;
  }

  public setRoute(
    route: "marketing" | "auth" | "app" | "verify" | "badge_terms" | "about_scanner" | "blog",
    screen?: string
  ): void {
    companionEvents.emit("route_changed", { route, screen });
  }

  private notifySubscribers(): void {
    const snapshot = this.getSnapshot();
    for (const sub of this.subscribers) {
      try {
        sub(snapshot);
      } catch (err) {
        console.error("Companion subscriber error", err);
      }
    }
  }

  public resetForTests(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.firstVisitTimer) clearTimeout(this.firstVisitTimer);
    this.clearSpeechDismissTimer();
    this.state = "idle";
    this.context = {
      route: "marketing",
      screen: undefined,
      isScanning: false,
      hasCriticalOrHigh: false,
      hasFindings: false,
      isDrawerOpen: false,
      isIdle: false,
      isTyping: false,
      isDocumentHidden: false,
      isModalOpen: false,
      activeFindingSeverity: null,
      activeFinding: null,
      activeDomain: null,
      activeBlogSummary: null,
      scanResults: null,
      verificationFailureReason: null,
      lastEvent: null,
    };
    this.currentSpeech = null;
    this.isBubbleOpen = false;
    this.isPanelOpen = false;
    this.hasUnreadTip = false;
    this.lastSpeechTime = 0;
    this.notifySubscribers();
  }

  public forceStateForTests(state: CompanionState): void {
    this.state = state;
    this.notifySubscribers();
  }

  public destroy(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.firstVisitTimer) clearTimeout(this.firstVisitTimer);
    this.clearSpeechDismissTimer();
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs = [];
    this.subscribers.clear();
    this.actionHandlers.clear();
  }
}

// Global singleton instance for the web app
export const companionController = new CompanionController();
