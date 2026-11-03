import { describe, it, expect } from "vitest";
import { MATERIAL_ICON_PATHS, MaterialIcon } from "./MaterialIcon";
import fs from "node:fs";
import path from "node:path";

describe("MaterialIcon & SVG Asset Verification", () => {
  it("defines all essential blog and UI icons with non-empty SVG paths", () => {
    const requiredIcons = [
      "share",
      "rss_feed",
      "content_copy",
      "open_in_new",
      "mail",
      "email",
      "check",
      "check_circle",
      "delete",
      "refresh",
      "home",
      "logout",
      "info",
      "warning",
      "timer",
      "search",
      "volume_off",
      "volume_up",
      "sync",
      "priority_high",
      "bedtime",
      "close",
      "menu",
      "arrow_forward",
      "arrow_back",
      "arrow_downward",
      "chevron_right",
      "expand_more",
      "expand_less",
      "error",
    ];

    for (const name of requiredIcons) {
      const pathData = MATERIAL_ICON_PATHS[name];
      expect(pathData, `Icon "${name}" should be defined`).toBeDefined();
      if (!pathData) continue;
      expect(typeof pathData).toBe("string");
      expect(pathData.length).toBeGreaterThan(10);
      expect(pathData.startsWith("M") || pathData.startsWith("m")).toBe(true);
    }
  });

  it("throws loudly in dev/test when an unknown icon is rendered", () => {
    expect(() => {
      MaterialIcon({ children: "definitely_nonexistent_icon_xyz" });
    }).toThrow(/Unknown icon name: "definitely_nonexistent_icon_xyz"/);
  });

  it("renders a valid SVG element for a known icon", () => {
    const result = MaterialIcon({ children: "share", className: "custom-class" });
    expect(result.type).toBe("svg");
    expect(result.props.className).toContain("custom-class");
    expect(result.props["aria-hidden"]).toBe("true");
    expect(result.props.children.props.d).toBe(MATERIAL_ICON_PATHS.share);
  });

  it("every icon used in apps/web static source resolves to a registered SVG path", () => {
    function walk(dir: string): string[] {
      const results: string[] = [];
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...walk(full));
        } else if (/\.(tsx|ts)$/.test(entry.name) && !entry.name.endsWith(".test.ts") && !entry.name.endsWith(".test.tsx")) {
          results.push(full);
        }
      }
      return results;
    }

    const srcDir = path.resolve(__dirname, "../../");
    const files = walk(srcDir);
    const usedIcons = new Set<string>();

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const matches = content.matchAll(/<MaterialIcon[^>]*>([a-zA-Z0-9_-]+)<\/MaterialIcon>/g);
      for (const m of matches) {
        if (m[1]) {
          usedIcons.add(m[1].trim());
        }
      }
    }

    expect(usedIcons.size).toBeGreaterThan(10);

    for (const icon of usedIcons) {
      expect(
        MATERIAL_ICON_PATHS[icon],
        `Icon "${icon}" used in code must be defined in MATERIAL_ICON_PATHS`
      ).toBeDefined();
    }
  });
});
