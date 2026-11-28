import { useNavigate } from "react-router";
import { useAuth } from "@/contexts/AuthContext.tsx";
import { ThemeToggle } from "@/components/ThemeToggle.tsx";
import { Button } from "@/components/ui/button.tsx";
import { CursorField, MagneticCTA } from "@/components/landing/CursorField.tsx";
import { Hero3DExamStack } from "@/components/landing/Hero3DExamStack.tsx";
import { ScrollResistancePipeline } from "@/components/landing/ScrollResistancePipeline.tsx";
import "@/styles/landing-motion.css";

export interface LandingPageProps {
  onGetStarted?: () => void;
  onSignIn?: () => void;
  onExploreWorkspace?: () => void;
}

const PAPER_INDEX = [
  { code: "9709/32/M/J/25", subject: "Pure Mathematics 3", marks: "75" },
  { code: "9702/42/O/N/24", subject: "Physics A-Level", marks: "100" },
  { code: "9701/22/M/J/25", subject: "Chemistry Structured", marks: "60" },
];

const MARK_CODE_LEGEND = [
  {
    code: "M1",
    label: "Method mark",
    detail: "Awarded for valid mathematical or physical method even if arithmetic slips later.",
    tone: "earned" as const,
  },
  {
    code: "A1",
    label: "Accuracy mark",
    detail: "Dependent on preceding M1. Requires exact simplified form or correct boundary constant.",
    tone: "partial" as const,
  },
  {
    code: "B1",
    label: "Independent mark",
    detail: "Credited for stated conditions, units, or key physical principles without method dependency.",
    tone: "missed" as const,
  },
];

const LEDGER_ROWS = [
  {
    dimension: "Grading unit",
    generic: "Whole-answer right or wrong",
    markgrid: "Line-by-line [M1] [A1] [B1] script audit",
  },
  {
    dimension: "Feedback artifact",
    generic: "Generic text summary",
    markgrid: "Red-pen examiner ink overlaid on your working",
  },
  {
    dimension: "Mistake retention",
    generic: "Static bookmarks you never revisit",
    markgrid: "Mistake Vault SM-2 spaced recovery queue",
  },
  {
    dimension: "Workspace surface",
    generic: "Chat prompt box",
    markgrid: "Ruled exam script, LaTeX, and PDF canvas",
  },
];

export function LandingPage({
  onGetStarted,
  onSignIn,
  onExploreWorkspace,
}: LandingPageProps) {
  const navigate = useNavigate();
  const { user, isClerkEnabled, openSignIn, openSignUp } = useAuth();

  const handleGetStarted = () => {
    if (onGetStarted) {
      onGetStarted();
      return;
    }
    if (user) {
      void navigate("/dashboard");
      return;
    }
    if (isClerkEnabled) {
      openSignUp();
      return;
    }
    void navigate("/onboarding");
  };

  const handleSignIn = () => {
    if (onSignIn) {
      onSignIn();
      return;
    }
    if (user) {
      void navigate("/dashboard");
      return;
    }
    if (isClerkEnabled) {
      openSignIn();
      return;
    }
    void navigate("/dashboard");
  };

  const handleExploreWorkspace = () => {
    if (onExploreWorkspace) {
      onExploreWorkspace();
      return;
    }
    void navigate("/dashboard");
  };

  return (
    <div className="landing-drafting-grid relative min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <CursorField />

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/92 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <a
              href="#top"
              className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-[var(--ink-primary)]"
            >
              <span
                aria-hidden="true"
                className="grid h-6 w-6 place-items-center border border-[var(--border-strong)] bg-[var(--bg-surface)] tabular-mono text-[11px] font-bold"
              >
                M
              </span>
              <span>MarkGrid</span>
            </a>

            <nav
              aria-label="Primary landing navigation"
              className="hidden items-center gap-5 text-xs font-medium text-[var(--ink-secondary)] md:flex"
            >
              <a href="#workflow" className="hover:text-[var(--ink-primary)]">
                Workflow
              </a>
              <a href="#mark-codes" className="hover:text-[var(--ink-primary)]">
                Mark Codes
              </a>
              <a href="#vault" className="hover:text-[var(--ink-primary)]">
                Mistake Vault
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle variant="outline" showLabel className="hidden sm:inline-flex" />
            <ThemeToggle variant="outline" className="sm:hidden" />

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleSignIn}
            >
              Sign in
            </Button>

            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={handleGetStarted}
            >
              Start solving
            </Button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 lg:pt-16 lg:pb-24">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-6">
              {/* Architectural Spec Strip */}
              <div className="mb-6 inline-flex flex-wrap items-center border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] text-[var(--ink-secondary)]">
                <span className="tabular-mono border-r border-[var(--border-hairline)] px-2.5 py-1 font-semibold text-[var(--ink-primary)]">
                  CAIE &amp; IB
                </span>
                <span className="tabular-mono border-r border-[var(--border-hairline)] px-2.5 py-1">
                  9709 / 9702 / 9701
                </span>
                <span className="tabular-mono px-2.5 py-1 text-[var(--mark-earned-fg)]">
                  [M1 A1 B1]
                </span>
              </div>

              <h1 className="text-4xl font-semibold tracking-tight text-[var(--ink-primary)] sm:text-5xl lg:leading-[1.08]">
                Past papers graded like a senior examiner sits beside you.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)]">
                Solve authentic Cambridge papers on a crisp exam-desk canvas, receive line-by-line
                red-pen mark scheme annotations, and drill dropped marks in your spaced Mistake Vault.
              </p>

              {/* Magnetic CTAs (no trailing arrows) */}
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <MagneticCTA>
                  <Button
                    type="button"
                    size="lg"
                    onClick={handleGetStarted}
                    data-testid="hero-get-started"
                  >
                    Start solving free
                  </Button>
                </MagneticCTA>

                <MagneticCTA strength={5}>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={handleExploreWorkspace}
                    data-testid="hero-explore-workspace"
                  >
                    Open workspace
                  </Button>
                </MagneticCTA>
              </div>

              {/* Paper Code Index Strip */}
              <div className="mt-10 grid grid-cols-1 border border-[var(--border-hairline)] bg-[var(--bg-surface)] sm:grid-cols-3">
                {PAPER_INDEX.map((item, idx) => (
                  <div
                    key={item.code}
                    className={`p-3 ${
                      idx < PAPER_INDEX.length - 1
                        ? "border-b border-[var(--border-hairline)] sm:border-r sm:border-b-0"
                        : ""
                    }`}
                  >
                    <span className="tabular-mono block text-xs font-semibold text-[var(--ink-primary)]">
                      {item.code}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-[var(--ink-secondary)]">
                      {item.subject}
                    </span>
                    <span className="tabular-mono mt-1 block text-[10px] text-[var(--ink-muted)]">
                      {item.marks} marks
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Column: Interactive 3D Exam Script Stack */}
            <div className="lg:col-span-6">
              <Hero3DExamStack />
            </div>
          </div>
        </section>

        {/* Scroll Resistance 3-Stage Showcase */}
        <ScrollResistancePipeline />

        {/* Mark Code Architecture Section */}
        <section
          id="mark-codes"
          className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
                Built around official mark-scheme grammar
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Every line of your working is audited against examiner criteria so you know
                precisely which step earned credit and which condition slipped.
              </p>
            </div>

            <div className="grid grid-cols-1 border border-[var(--border-hairline)] bg-[var(--bg-surface)] md:grid-cols-3">
              {MARK_CODE_LEGEND.map((item, idx) => (
                <div
                  key={item.code}
                  className={`p-6 ${
                    idx < MARK_CODE_LEGEND.length - 1
                      ? "border-b border-[var(--border-hairline)] md:border-r md:border-b-0"
                      : ""
                  }`}
                >
                  <span
                    className={`tabular-mono inline-block border px-2 py-0.5 text-xs font-semibold ${
                      item.tone === "earned"
                        ? "border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]"
                        : item.tone === "partial"
                          ? "border-[var(--mark-partial-border)] bg-[var(--mark-partial-bg)] text-[var(--mark-partial-fg)]"
                          : "border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)]"
                    }`}
                  >
                    [{item.code}]
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-[var(--ink-primary)]">
                    {item.label}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Mistake Vault Ledger Comparison */}
        <section id="vault" className="border-t border-[var(--border-hairline)] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
                  The Mistake Vault closes every dropped mark
                </h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--ink-secondary)]">
                  Instead of burying errors in a PDF folder, MarkGrid isolates the exact step
                  where marks were lost and schedules a redemption drill before exam day.
                </p>
              </div>
              <Button type="button" variant="outline" onClick={handleExploreWorkspace}>
                Inspect dashboard
              </Button>
            </div>

            <div className="overflow-x-auto border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-strong)] bg-[var(--bg-elevated)]">
                    <th className="tabular-mono px-4 py-3 font-semibold text-[var(--ink-muted)]">
                      DIMENSION
                    </th>
                    <th className="tabular-mono px-4 py-3 font-semibold text-[var(--ink-muted)]">
                      GENERIC STUDY TOOLS
                    </th>
                    <th className="tabular-mono px-4 py-3 font-semibold text-[var(--ink-primary)]">
                      MARKGRID EXAM DESK
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {LEDGER_ROWS.map((row) => (
                    <tr
                      key={row.dimension}
                      className="border-b border-[var(--border-hairline)] last:border-b-0"
                    >
                      <td className="px-4 py-3.5 font-medium text-[var(--ink-primary)]">
                        {row.dimension}
                      </td>
                      <td className="px-4 py-3.5 text-[var(--ink-muted)]">{row.generic}</td>
                      <td className="px-4 py-3.5 font-medium text-[var(--ink-primary)]">
                        {row.markgrid}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6">
          <div>
            <p className="text-sm font-semibold text-[var(--ink-primary)]">MarkGrid</p>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Exam-desk precision for Cambridge &amp; international A-Level candidates.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button type="button" variant="outline" size="sm" onClick={handleSignIn}>
              Sign in
            </Button>
            <Button type="button" variant="default" size="sm" onClick={handleGetStarted}>
              Start solving
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
}
