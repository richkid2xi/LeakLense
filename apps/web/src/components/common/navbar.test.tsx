import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import {
  Navbar,
  isNavbarScrolled,
  NAVBAR_SCROLL_THRESHOLD_PX,
} from "./Navbar";

describe("Shared Navbar Component Specification", () => {
  it("defines scroll threshold at 8px as required by specification", () => {
    expect(NAVBAR_SCROLL_THRESHOLD_PX).toBe(8);
    expect(isNavbarScrolled(0)).toBe(false);
    expect(isNavbarScrolled(7)).toBe(false);
    expect(isNavbarScrolled(8)).toBe(false);
    expect(isNavbarScrolled(9)).toBe(true);
    expect(isNavbarScrolled(100)).toBe(true);
  });

  it("renders with topbar element and correct brand wordmark", () => {
    const html = renderToString(<Navbar activeRoute="blog" />);
    expect(html).toContain("topbar");
    expect(html).toContain("LEAKLENS");
    expect(html).toContain("menu-toggle");
  });

  it("marks Blog link as active and current page when activeRoute is blog", () => {
    const html = renderToString(<Navbar activeRoute="blog" />);
    expect(html).toMatch(/<a[^>]*href="\/blog"[^>]*class="[^"]*active[^"]*"[^>]*aria-current="page"/);
  });

  it("does not mark Blog link as active when activeRoute is home", () => {
    const html = renderToString(<Navbar activeRoute="home" />);
    expect(html).not.toMatch(/<a[^>]*href="\/blog"[^>]*class="[^"]*active/);
  });

  it("renders Scan my app CTA when logged out, and Open scanner when logged in", () => {
    const loggedOutHtml = renderToString(<Navbar isLoggedIn={false} />);
    expect(loggedOutHtml).toContain("Scan my app");
    expect(loggedOutHtml).toContain("Log in");
    expect(loggedOutHtml).not.toContain("Open scanner");

    const loggedInHtml = renderToString(
      <Navbar
        isLoggedIn={true}
        user={{ name: "Alice Security", email: "alice@example.com" }}
      />
    );
    expect(loggedInHtml).toContain("Open scanner");
    expect(loggedInHtml).toContain("Alice Security");
    expect(loggedInHtml).not.toContain("Log in");
  });

  it("includes all primary navigation links matching landing page spec", () => {
    const html = renderToString(<Navbar activeRoute="blog" showBadgeSection={true} />);
    expect(html).toContain("What we find");
    expect(html).toContain("Coverage");
    expect(html).toContain("How it works");
    expect(html).toContain("Safety");
    expect(html).toContain("Blog");
    expect(html).toContain("Badges");
    expect(html).toContain("FAQ");
  });
});
