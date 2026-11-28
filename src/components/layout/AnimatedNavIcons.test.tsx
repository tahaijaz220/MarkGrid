import { render } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AnimatedDashboardIcon,
  AnimatedPapersIcon,
  AnimatedSolveIcon,
  AnimatedVaultIcon,
  AnimatedRedemptionIcon,
  AnimatedAnalyticsIcon,
  AnimatedSettingsIcon,
} from "./AnimatedNavIcons.tsx";

describe("AnimatedNavIcons", () => {
  it("renders all 7 navigation icons with aria-hidden and nav-anim-icon class", () => {
    const icons = [
      AnimatedDashboardIcon,
      AnimatedPapersIcon,
      AnimatedSolveIcon,
      AnimatedVaultIcon,
      AnimatedRedemptionIcon,
      AnimatedAnalyticsIcon,
      AnimatedSettingsIcon,
    ];

    for (const Icon of icons) {
      const { container } = render(<Icon className="h-4 w-4" />);
      const svg = container.querySelector("svg");
      expect(svg).toBeInTheDocument();
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
      expect(svg).toHaveClass("nav-anim-icon", "h-4", "w-4");
    }
  });

  it("renders Dashboard with 4 staggered tile rects", () => {
    const { container } = render(<AnimatedDashboardIcon />);
    const tiles = container.querySelectorAll("rect.nav-tile");
    expect(tiles).toHaveLength(4);
    expect(tiles[0]).toHaveClass("nav-tile-1");
    expect(tiles[1]).toHaveClass("nav-tile-2");
    expect(tiles[2]).toHaveClass("nav-tile-3");
    expect(tiles[3]).toHaveClass("nav-tile-4");
  });

  it("renders Past Papers with normalized pathLength=1 on doc lines", () => {
    const { container } = render(<AnimatedPapersIcon />);
    const lines = container.querySelectorAll("path.nav-doc-line");
    expect(lines).toHaveLength(3);
    lines.forEach((line) => {
      expect(line).toHaveAttribute("pathLength", "1");
    });
  });

  it("renders Solve Workspace with nav-pen-group", () => {
    const { container } = render(<AnimatedSolveIcon />);
    expect(container.querySelector("g.nav-pen-group")).toBeInTheDocument();
  });

  it("renders Mistake Vault with lid and slot classes", () => {
    const { container } = render(<AnimatedVaultIcon />);
    expect(container.querySelector(".nav-archive-lid")).toBeInTheDocument();
    expect(container.querySelector(".nav-archive-slot")).toBeInTheDocument();
  });

  it("renders Redemption and Settings with rotation classes", () => {
    const { container: redemption } = render(<AnimatedRedemptionIcon />);
    expect(redemption.querySelector("svg")).toHaveClass("nav-rotate-ccw");

    const { container: settings } = render(<AnimatedSettingsIcon />);
    expect(settings.querySelector("svg")).toHaveClass("nav-gear-spin");
  });

  it("renders Gap Analytics with 3 staggered bars", () => {
    const { container } = render(<AnimatedAnalyticsIcon />);
    const bars = container.querySelectorAll(".nav-bar");
    expect(bars).toHaveLength(3);
    expect(bars[0]).toHaveClass("nav-bar-3");
    expect(bars[1]).toHaveClass("nav-bar-2");
    expect(bars[2]).toHaveClass("nav-bar-1");
  });

  it("uses smooth bidirectional transitions, hover media query, and reduced-motion guard in nav-icons.css", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/styles/nav-icons.css"),
      "utf8",
    );
    expect(css).toContain("@media (hover: hover)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain("transform-box: view-box");
    expect(css).toContain("transform-box: border-box");
    expect(css).toContain("cubic-bezier(0.4, 0, 0.2, 1)");
    expect(css).not.toContain("translateY(-2.2px)");
    expect(css).toContain("rotate(-180deg)");
    expect(css).toContain("rotate(120deg)");
  });
});
