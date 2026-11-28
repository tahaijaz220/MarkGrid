import { useState, useEffect } from "react";
import { useSearchParams, useParams, useNavigate } from "react-router";
import { PenTool, Clock, Layers, FileText, ChevronRight, ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { apiClient } from "@/lib/apiClient.ts";
import { SolveWorkspace, type PaperData, type QuestionData, type ResponseData } from "@/components/solve/SolveWorkspace.tsx";
import { GradingProgressView } from "@/components/solve/GradingProgressView.tsx";

interface PaperListItem {
  id: string;
  paper_code: string;
  paper_type: "mcq" | "structured";
  year: number;
  session: string;
  variant: string;
  total_marks: number;
  duration_minutes: number;
  qp_object_key: string;
}

interface CatalogQuickItem {
  id: string;
  subjectCode: string;
  subjectName: string;
  paperCode: string;
  paperType: "mcq" | "structured";
  year: number;
  sessionLabel: string;
  variant: string;
  totalMarks: number;
  durationMinutes: number;
}

interface StartAttemptResponse {
  attempt: {
    id: string;
    paper_id: string;
    status: string;
    started_at: string;
  };
  paper: PaperData;
  questions: QuestionData[];
  responses: ResponseData[];
}

export function SolvePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { paperId: paramPaperId } = useParams();
  const navigate = useNavigate();
  const paperId = searchParams.get("paperId") || paramPaperId;

  const [availablePapers, setAvailablePapers] = useState<PaperListItem[]>([]);
  const [catalogPapers, setCatalogPapers] = useState<CatalogQuickItem[]>([]);
  const [startingCatalogId, setStartingCatalogId] = useState<string | null>(null);
  const [isLoadingPapers, setIsLoadingPapers] = useState(false);

  // Active attempt state
  const [isLoadingAttempt, setIsLoadingAttempt] = useState(false);
  const [attemptData, setAttemptData] = useState<StartAttemptResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExamCompleted, setIsExamCompleted] = useState(false);

  // Fetch papers if no paperId in query
  useEffect(() => {
    if (!paperId) {
      setIsLoadingPapers(true);
      Promise.all([
        apiClient.get<{ papers: PaperListItem[] }>("/api/papers").catch(() => ({ papers: [] })),
        apiClient
          .get<{ papers?: CatalogQuickItem[] }>("/api/catalog", { skipAuth: true })
          .catch(() => ({ papers: [] })),
      ])
        .then(([userRes, catalogRes]) => {
          setAvailablePapers(userRes.papers || []);
          const catList = (catalogRes.papers || []).filter(
            (item): item is CatalogQuickItem => "subjectCode" in item && "paperCode" in item,
          );
          setCatalogPapers(catList);
        })
        .finally(() => setIsLoadingPapers(false));
    }
  }, [paperId]);

  // Start or resume attempt when paperId is set
  useEffect(() => {
    setIsExamCompleted(false);
    if (!paperId) {
      setAttemptData(null);
      return;
    }

    let isMounted = true;
    setIsLoadingAttempt(true);
    setErrorMsg(null);

    apiClient
      .post<StartAttemptResponse>("/api/attempts/start", {
        paperId,
        resumeExisting: true,
      })
      .then((res) => {
        if (isMounted) {
          setAttemptData(res);
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load exam workspace");
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoadingAttempt(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [paperId]);

  // If exam was submitted, stream SSE grading and show live progress + summary
  if (isExamCompleted && attemptData) {
    return (
      <GradingProgressView
        attemptId={attemptData.attempt.id}
        paperCode={attemptData.paper.paper_code}
        totalQuestions={attemptData.questions.length}
        onBackToLibrary={() => {
          setIsExamCompleted(false);
          setSearchParams({});
        }}
        onOpenReview={() => navigate(`/review/${attemptData.attempt.id}`)}
        onStartFreshAttempt={() => {
          setIsExamCompleted(false);
          setIsLoadingAttempt(true);
          setAttemptData(null);
          if (paperId) {
            apiClient
              .post<StartAttemptResponse>("/api/attempts/start", {
                paperId,
                resumeExisting: false,
              })
              .then((res) => setAttemptData(res))
              .catch(() => navigate("/papers"))
              .finally(() => setIsLoadingAttempt(false));
          }
        }}
      />
    );
  }

  // Active attempt workspace
  if (paperId && attemptData) {
    return (
      <SolveWorkspace
        attemptId={attemptData.attempt.id}
        paper={attemptData.paper}
        questions={attemptData.questions}
        initialResponses={attemptData.responses}
        onExamSubmitted={() => setIsExamCompleted(true)}
      />
    );
  }

  // Loading attempt
  if (isLoadingAttempt) {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center space-y-3 text-xs text-[var(--ink-muted)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-primary)]" strokeWidth={1.5} />
        <p>Loading distraction-free exam workspace...</p>
      </div>
    );
  }

  // Error loading attempt
  if (errorMsg) {
    return (
      <div className="mx-auto max-w-md p-8 text-center space-y-4">
        <div className="p-4 rounded-lg bg-[var(--mark-missed-bg)] border border-[var(--mark-missed-border)] text-[var(--mark-missed-fg)] text-xs">
          <p className="font-semibold">Unable to Start Exam</p>
          <p className="mt-1 text-[11px] text-[var(--ink-secondary)]">{errorMsg}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setSearchParams({})}
          className="gap-1.5 min-h-[44px] sm:min-h-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          Choose Another Paper
        </Button>
      </div>
    );
  }

  // No paperId: Past Paper Selection View
  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            Distraction-Free Exam Desk
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
            Past Paper Solving Workspace
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Choose a Cambridge past paper from your library to begin solving in the distraction-free exam environment.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => navigate("/papers")}
          className="gap-1.5 self-start sm:self-auto text-xs"
        >
          <Layers className="h-3.5 w-3.5" strokeWidth={1.5} />
          Paper Library
        </Button>
      </div>

      {isLoadingPapers ? (
        <div className="flex h-48 items-center justify-center text-xs text-[var(--ink-muted)]">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          Loading your papers...
        </div>
      ) : availablePapers.length === 0 && catalogPapers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-12 text-center space-y-3">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
            <FileText className="h-5 w-5 text-[var(--ink-muted)]" strokeWidth={1.5} />
          </div>
          <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
            No Past Papers Ingested Yet
          </h3>
          <p className="text-xs text-[var(--ink-secondary)] max-w-sm mx-auto leading-relaxed">
            Upload your first Cambridge past paper (QP + MS PDF) to unlock the split-pane exam workspace with Stylus, Photo, and LaTeX input modes.
          </p>
          <div className="pt-2">
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => navigate("/papers")}
              className="text-xs"
            >
              Go to Papers & Ingest
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {availablePapers.length > 0 && (
            <div className="space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Your Workspace Papers ({availablePapers.length})
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {availablePapers.map((p) => (
                  <div
                    key={p.id}
                    className="group flex flex-col justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-all space-y-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-bold text-[var(--ink-primary)]">
                          {p.paper_code}
                        </span>
                        <Badge variant={p.paper_type === "mcq" ? "secondary" : "outline"} className="text-[10px]">
                          {p.paper_type === "mcq" ? "MCQ P1" : "Structured"}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-[var(--ink-secondary)]">
                        <span className="tabular-mono">{p.total_marks} Marks</span>
                        <span>•</span>
                        <span className="tabular-mono flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[var(--ink-muted)]" strokeWidth={1.5} />
                          {p.duration_minutes} min
                        </span>
                        <span>•</span>
                        <span>{p.year} {p.session.toUpperCase()}</span>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      onClick={() => setSearchParams({ paperId: p.id })}
                      className="w-full justify-between text-xs h-8 group-hover:bg-[var(--ink-primary)]"
                    >
                      <span className="flex items-center gap-1.5">
                        <PenTool className="h-3 w-3" strokeWidth={1.5} />
                        Solve Past Paper
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 opacity-70" strokeWidth={1.5} />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {catalogPapers.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Cambridge A-Level Catalog ({catalogPapers.length} Available)
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate("/papers")}
                  className="h-7 text-xs"
                >
                  Browse All Subjects, Variants &amp; Years →
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {catalogPapers.slice(0, 8).map((c) => (
                  <div
                    key={c.id}
                    className="group flex flex-col justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-all space-y-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-bold text-[var(--ink-primary)]">
                          {c.paperCode}
                        </span>
                        <Badge variant={c.paperType === "mcq" ? "secondary" : "outline"} className="text-[10px]">
                          {c.subjectName}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-[var(--ink-secondary)]">
                        <span className="tabular-mono">{c.totalMarks} Marks</span>
                        <span>•</span>
                        <span>Var {c.variant}</span>
                        <span>•</span>
                        <span>{c.year} {c.sessionLabel}</span>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={startingCatalogId === c.id}
                      onClick={async () => {
                        setStartingCatalogId(c.id);
                        try {
                          const res = await apiClient.post<{ paper: { id: string } }>(
                            `/api/catalog/${encodeURIComponent(c.id)}/start`,
                          );
                          setSearchParams({ paperId: res.paper.id });
                        } catch {
                          navigate("/papers");
                        } finally {
                          setStartingCatalogId(null);
                        }
                      }}
                      className="w-full justify-between text-xs h-8"
                    >
                      <span className="flex items-center gap-1.5">
                        {startingCatalogId === c.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <PenTool className="h-3 w-3" strokeWidth={1.5} />
                        )}
                        Start Solving Paper
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 opacity-70" strokeWidth={1.5} />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
