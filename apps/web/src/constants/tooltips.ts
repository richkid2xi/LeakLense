/**
 * LeakLens Tooltip Content Dictionary
 *
 * Ground rules:
 * - Short, plain, and a little dry.
 * - Maximum 12 words per tooltip.
 * - Same tone rules as companion: NO forbidden words (secure, safe, protected, certified, guaranteed, hack-proof, 100%).
 * - No jokes on high or critical severity items.
 */

export interface TooltipItem {
  id: string;
  text: string;
  shortcut?: string;
}

export const TOOLTIP_CONTENT = {
  // Companion controls
  companion_launcher: {
    id: "companion_launcher",
    text: "Open LeakLens assistant panel",
  },
  companion_close: {
    id: "companion_close",
    text: "Close companion panel",
    shortcut: "Esc",
  },
  companion_hush: {
    id: "companion_hush",
    text: "Silence unprompted dialogue bubbles",
  },
  companion_unmute: {
    id: "companion_unmute",
    text: "Allow unprompted dialogue bubbles",
  },
  companion_dismiss: {
    id: "companion_dismiss",
    text: "Dismiss this message",
  },

  // Navbar & Global
  nav_account: {
    id: "nav_account",
    text: "View account settings and workspace",
  },
  blog_rss: {
    id: "blog_rss",
    text: "Subscribe via RSS 2.0 feed",
  },

  // Scanner & Results
  scan_id_copy: {
    id: "scan_id_copy",
    text: "Copy scan ID to clipboard",
  },
  score_exposure: {
    id: "score_exposure",
    text: "Higher score indicates fewer detected exposures in checks",
  },
  score_delta: {
    id: "score_delta",
    text: "Score change compared with previous scan",
  },
  finding_fingerprint: {
    id: "finding_fingerprint",
    text: "Groups the same issue across scans",
  },
  finding_drawer_close: {
    id: "finding_drawer_close",
    text: "Close finding details drawer",
    shortcut: "Esc",
  },
  finding_copy_prompt: {
    id: "finding_copy_prompt",
    text: "Copy fix prompt for your coding agent",
  },
  copy_block_btn: {
    id: "copy_block_btn",
    text: "Copy code snippet to clipboard",
  },

  // Domains & Workspace
  domain_remove: {
    id: "domain_remove",
    text: "Remove domain from your workspace",
  },
  domain_rescan: {
    id: "domain_rescan",
    text: "Run new scan against verified endpoints",
  },
  domain_rescan_running: {
    id: "domain_rescan_running",
    text: "Scan currently in progress",
  },
  domain_rescan_expired: {
    id: "domain_rescan_expired",
    text: "Domain verification expired, reverify first",
  },
  domain_badge_settings: {
    id: "domain_badge_settings",
    text: "Configure and preview Scanned by LeakLens badge",
  },
  domain_verification_expired: {
    id: "domain_verification_expired",
    text: "Domain verification expired after 30 days",
  },
  account_email_locked: {
    id: "account_email_locked",
    text: "Account email address cannot be modified",
  },

  // Badge Panel
  badge_panel_close: {
    id: "badge_panel_close",
    text: "Close badge settings panel",
    shortcut: "Esc",
  },
  badge_copy_html: {
    id: "badge_copy_html",
    text: "Copy embed HTML snippet to clipboard",
  },
  badge_copy_markdown: {
    id: "badge_copy_markdown",
    text: "Copy embed Markdown snippet to clipboard",
  },
  badge_copy_svg_url: {
    id: "badge_copy_svg_url",
    text: "Copy public badge SVG URL to clipboard",
  },
  badge_copy_verify_url: {
    id: "badge_copy_verify_url",
    text: "Copy public verification URL to clipboard",
  },

  // Comparison Delta Chips
  delta_resolved: {
    id: "delta_resolved",
    text: "Issue confirmed resolved since prior scan",
  },
  delta_new: {
    id: "delta_new",
    text: "New exposure detected in latest scan",
  },
  delta_unchanged: {
    id: "delta_unchanged",
    text: "Exposure persists from prior scan",
  },
  delta_not_tested: {
    id: "delta_not_tested",
    text: "Check could not run during scan",
  },

  // Table Headers
  table_col_severity: {
    id: "table_col_severity",
    text: "Assessed severity based on exposure impact",
  },
  table_col_status: {
    id: "table_col_status",
    text: "Review and remediation tracking status",
  },
  table_col_check: {
    id: "table_col_check",
    text: "Identifier of specific detector check executed",
  },
  table_col_where: {
    id: "table_col_where",
    text: "Endpoint or asset where exposure was observed",
  },
} as const satisfies Record<string, TooltipItem>;

export type TooltipKey = keyof typeof TOOLTIP_CONTENT;

