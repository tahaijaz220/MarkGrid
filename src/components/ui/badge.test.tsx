import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { Badge } from "./badge.tsx";

describe("Badge Primitive (Cambridge Mark Tokens)", () => {
  it("renders default badge", () => {
    render(<Badge>9709/32/M/J/24</Badge>);
    expect(screen.getByText("9709/32/M/J/24")).toBeInTheDocument();
  });

  it("renders earned mark token (M1/A1/B1)", () => {
    render(<Badge variant="earned">M1 1/1</Badge>);
    const badge = screen.getByText("M1 1/1");
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain("var(--mark-earned-fg)");
  });

  it("renders missed mark token (0/1)", () => {
    render(<Badge variant="missed">A1 0/1</Badge>);
    const badge = screen.getByText("A1 0/1");
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain("var(--mark-missed-fg)");
  });

  it("renders partial mark token (FT/ecf)", () => {
    render(<Badge variant="partial">FT 1/1</Badge>);
    const badge = screen.getByText("FT 1/1");
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain("var(--mark-partial-fg)");
  });
});
