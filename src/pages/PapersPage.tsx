import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router";
import {
  FileText,
  Plus,
  Search,
  Trash2,
  Eye,
  Pencil,
  Save,
  PenTool,
  FileCheck2,
  Cloud,
  CloudDownload,
  ExternalLink,
  FilterX,
  Loader2,
  BookOpen,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import { UploadWizard } from "@/components/papers/UploadWizard.tsx";
import { apiClient, getApiBaseUrl } from "@/lib/apiClient.ts";
import { useAuth } from "@/contexts/AuthContext.tsx";

export interface PaperItem {
  id: string;
  paper_code: string;
  paper_type: "mcq" | "structured";
  year: number;
  session: string;
  variant: string;
  total_marks: number;
  duration_minutes: number;
  qp_object_key: string;
  ms_object_key: string;
  parsed_status: string;
  created_at: string;
}

export interface CatalogPaperItem {
  id: string;
  subjectCode: string;
  subjectName: string;
  paperCode: string;
  paperNumber: string;
  paperType: "mcq" | "structured";
  year: number;
  session: "m_j" | "o_n" | "f_m";
  sessionLabel: string;
  variant: string;
  qpObjectKey: string;
  msObjectKey: string;
  cachedInR2: boolean;
  qpSizeBytes?: number;
  msSizeBytes?: number;
  totalMarks: number;
  durationMinutes: number;
}

export interface CatalogResponse {
  bucket: string;
  generatedAt: string;
  totalCount: number;
  cachedCount: number;
  onDemandCount: number;
  facets: {
    subjects: Array<{ code: string; name: string; count: number; cachedCount: number }>;
    years: number[];
    variants: string[];
    sessions: Array<{ value: string; label: string }>;
  };
  papers: CatalogPaperItem[];
}

export interface QuestionDetailItem {
  id: string;
  question_number: string;
  max_marks: number;
  topic_tag: string;
  ms_text: string;
  ms_mark_codes: string[];
  ms_keywords: string[];
  mcq_correct_option?: string | null;
  er_commentary?: string | null;
  page_numbers: number[];
  order_index: number;
}

export interface PaperAttemptSummary {
  id: string;
  paper_id: string;
  status: "in_progress" | "grading" | "graded";
  total_score?: number | null;
  max_score: number;
  predicted_grade?: string | null;
  submitted_at?: string | null;
  created_at: string;
}

export interface PaperStats {
  bestScore: number;
  maxScore: number;
  bestGrade: string | null;
  lastAttemptDate: string;
  latestGradedAttemptId: string | null;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PapersPage() {
  const { user, openSignIn } = useAuth();
  const navigate = useNavigate();

  // R2 Catalog state
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [selectedYear, setSelectedYear] = useState<string>("all");
  const [selectedVariant, setSelectedVariant] = useState<string>("all");
  const [selectedSession, setSelectedSession] = useState<string>("all");
  const [startingCatalogId, setStartingCatalogId] = useState<string | null>(null);
  const [previewPdf, setPreviewPdf] = useState<{
    title: string;
    url: string;
    kind: "qp" | "ms";
    paperId: string;
  } | null>(null);

  // User Workspace Papers state
  const [papers, setPapers] = useState<PaperItem[]>([]);
  const [attempts, setAttempts] = useState<PaperAttemptSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);

  // Shared Search + Type Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedType, setSelectedType] = useState<"all" | "structured" | "mcq">("all");

  // Details Modal
  const [detailPaper, setDetailPaper] = useState<PaperItem | null>(null);
  const [detailQuestions, setDetailQuestions] = useState<QuestionDetailItem[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);

  // Manual Question Edit State
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editNum, setEditNum] = useState("");
  const [editMarks, setEditMarks] = useState(1);
  const [editTopic, setEditTopic] = useState("");
  const [editCodes, setEditCodes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchCatalog = useCallback(async (forceRefresh = false) => {
    setLoadingCatalog(true);
    try {
      const data = await apiClient.get<CatalogResponse>("/api/catalog", {
        skipAuth: true,
        query: forceRefresh ? { refresh: "1" } : undefined,
      });
      setCatalog(data);
    } catch (err) {
      console.error("Failed to fetch R2 catalog:", err);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const fetchPapers = useCallback(async () => {
    if (!user) {
      setPapers([]);
      setAttempts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [papersRes, attemptsRes] = await Promise.all([
        apiClient.get<{ papers: PaperItem[] }>("/api/papers"),
        apiClient.get<{ attempts: PaperAttemptSummary[] }>("/api/attempts").catch(() => ({ attempts: [] })),
      ]);
      setPapers(papersRes.papers || []);
      setAttempts(attemptsRes.attempts || []);
    } catch (err) {
      console.error("Failed to fetch papers:", err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    void fetchPapers();
  }, [fetchPapers]);

  const statsByPaper = useMemo(() => {
    const map = new Map<string, PaperStats>();
    for (const att of attempts) {
      const dateStr = att.submitted_at ?? att.created_at;
      const existing = map.get(att.paper_id);
      const isGraded = att.status === "graded" && att.total_score !== null && att.total_score !== undefined;
      const score = isGraded ? Number(att.total_score) : -1;

      if (!existing) {
        map.set(att.paper_id, {
          bestScore: score,
          maxScore: att.max_score,
          bestGrade: isGraded ? (att.predicted_grade ?? null) : null,
          lastAttemptDate: dateStr,
          latestGradedAttemptId: isGraded ? att.id : null,
        });
      } else {
        if (new Date(dateStr).getTime() > new Date(existing.lastAttemptDate).getTime()) {
          existing.lastAttemptDate = dateStr;
          if (isGraded) {
            existing.latestGradedAttemptId = att.id;
          }
        }
        if (isGraded && score > existing.bestScore) {
          existing.bestScore = score;
          existing.maxScore = att.max_score;
          existing.bestGrade = att.predicted_grade ?? null;
        }
      }
    }
    return map;
  }, [attempts]);

  const filteredCatalogPapers = useMemo(() => {
    const all = catalog?.papers ?? [];
    const needle = searchQuery.trim().toLowerCase();

    return all.filter((p) => {
      if (selectedSubject !== "all" && p.subjectCode !== selectedSubject) return false;
      if (selectedYear !== "all" && String(p.year) !== selectedYear) return false;
      if (selectedVariant !== "all" && p.variant !== selectedVariant) return false;
      if (selectedSession !== "all" && p.session !== selectedSession) return false;
      if (selectedType !== "all" && p.paperType !== selectedType) return false;
      if (needle) {
        const hit =
          p.paperCode.toLowerCase().includes(needle) ||
          p.subjectName.toLowerCase().includes(needle) ||
          p.subjectCode.toLowerCase().includes(needle) ||
          p.variant.toLowerCase().includes(needle) ||
          String(p.year).includes(needle) ||
          p.sessionLabel.toLowerCase().includes(needle);
        if (!hit) return false;
      }
      return true;
    });
  }, [catalog, selectedSubject, selectedYear, selectedVariant, selectedSession, selectedType, searchQuery]);

  // Dynamic available variants/years given selected subject so browsing feels crisp
  const availableVariants = useMemo(() => {
    const all = catalog?.papers ?? [];
    const scoped = selectedSubject === "all" ? all : all.filter((p) => p.subjectCode === selectedSubject);
    return Array.from(new Set(scoped.map((p) => p.variant))).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
  }, [catalog, selectedSubject]);

  const availableYears = useMemo(() => {
    const all = catalog?.papers ?? [];
    const scoped = selectedSubject === "all" ? all : all.filter((p) => p.subjectCode === selectedSubject);
    return Array.from(new Set(scoped.map((p) => p.year))).sort((a, b) => b - a);
  }, [catalog, selectedSubject]);

  const hasActiveFilters =
    selectedSubject !== "all" ||
    selectedYear !== "all" ||
    selectedVariant !== "all" ||
    selectedSession !== "all" ||
    selectedType !== "all" ||
    searchQuery.trim().length > 0;

  const clearAllFilters = () => {
    setSelectedSubject("all");
    setSelectedYear("all");
    setSelectedVariant("all");
    setSelectedSession("all");
    setSelectedType("all");
    setSearchQuery("");
  };

  const openCatalogPdf = (paper: CatalogPaperItem, kind: "qp" | "ms") => {
    const base = getApiBaseUrl();
    const url = `${base}/api/catalog/${encodeURIComponent(paper.id)}/pdf?kind=${kind}`;
    setPreviewPdf({
      title: `${paper.paperCode} — ${kind === "qp" ? "Question Paper" : "Mark Scheme"}`,
      url,
      kind,
      paperId: paper.id,
    });
    if (!paper.cachedInR2) {
      // Refresh catalog status shortly after lazy-cache finishes
      setTimeout(() => {
        void fetchCatalog(true);
      }, 2500);
    }
  };

  const handleSolveCatalogPaper = async (catalogPaper: CatalogPaperItem) => {
    if (!user) {
      toast.info("Sign in to start solving and save your progress.");
      openSignIn();
      return;
    }

    setStartingCatalogId(catalogPaper.id);
    try {
      const res = await apiClient.post<{ paper: { id: string } }>(
        `/api/catalog/${encodeURIComponent(catalogPaper.id)}/start`,
      );
      if (!catalogPaper.cachedInR2) {
        void fetchCatalog(true);
      }
      navigate(`/solve?paperId=${res.paper.id}`);
    } catch (err) {
      console.error("Failed to start catalog paper:", err);
      toast.error(err instanceof Error ? err.message : "Unable to open paper in Solve Workspace");
    } finally {
      setStartingCatalogId(null);
    }
  };

  const openDetails = async (paper: PaperItem) => {
    setDetailPaper(paper);
    setLoadingQuestions(true);
    try {
      const data = await apiClient.get<{ paper: PaperItem; questions: QuestionDetailItem[] }>(
        `/api/papers/${paper.id}`,
      );
      setDetailQuestions(data.questions || []);
    } catch (err) {
      console.error("Failed to load paper details:", err);
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleDeletePaper = async (paperId: string) => {
    if (!confirm("Delete this past paper from your workspace?")) {
      return;
    }
    try {
      await apiClient.delete(`/api/papers/${paperId}`);
      setPapers((prev) => prev.filter((p) => p.id !== paperId));
      if (detailPaper?.id === paperId) {
        setDetailPaper(null);
      }
    } catch (err) {
      console.error("Failed to delete paper:", err);
    }
  };

  const startEditQuestion = (q: QuestionDetailItem) => {
    setEditingQuestionId(q.id);
    setEditNum(q.question_number);
    setEditMarks(q.max_marks);
    setEditTopic(q.topic_tag);
    setEditCodes(q.ms_mark_codes.join(", "));
  };

  const saveEditQuestion = async (paperId: string, qId: string) => {
    setSavingEdit(true);
    try {
      const codesArray = editCodes
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);

      const res = await apiClient.patch<{ question: QuestionDetailItem }>(
        `/api/papers/${paperId}/questions/${qId}`,
        {
          question_number: editNum,
          max_marks: Number(editMarks),
          topic_tag: editTopic,
          ms_mark_codes: codesArray,
        },
      );

      setDetailQuestions((prev) =>
        prev.map((q) => (q.id === qId ? { ...q, ...res.question } : q)),
      );
      setEditingQuestionId(null);
    } catch (err) {
      console.error("Failed to update question:", err);
    } finally {
      setSavingEdit(false);
    }
  };

  // Filter personal workspace papers
  const filteredPersonalPapers = papers.filter((p) => {
    const matchesSearch =
      p.paper_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(p.year).includes(searchQuery) ||
      p.variant.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = selectedType === "all" || p.paper_type === selectedType;
    const matchesYear = selectedYear === "all" || String(p.year) === selectedYear;
    const matchesVariant = selectedVariant === "all" || p.variant === selectedVariant;
    return matchesSearch && matchesType && matchesYear && matchesVariant;
  });

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            Cambridge Assessment Archive
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
              Past Paper Library
            </h1>
            {catalog && (
              <>
                <Badge variant="outline" className="tabular-mono text-[10px]">
                  {catalog.totalCount} A-Level Papers
                </Badge>
                <Badge variant="secondary" className="tabular-mono text-[10px] gap-1">
                  <Cloud className="h-3 w-3" strokeWidth={1.5} />
                  {catalog.cachedCount} Instant
                </Badge>
                {catalog.onDemandCount > 0 && (
                  <Badge variant="outline" className="tabular-mono text-[10px] gap-1">
                    <CloudDownload className="h-3 w-3" strokeWidth={1.5} />
                    {catalog.onDemandCount} On-Demand
                  </Badge>
                )}
              </>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Browse Cambridge A-Level Question Papers &amp; Mark Schemes across subjects, years, and variants.
          </p>
        </div>

        <Button
          variant="default"
          size="sm"
          className="gap-1.5 self-start sm:self-auto"
          onClick={() => setWizardOpen(true)}
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
          Upload New Paper
        </Button>
      </div>

      {/* Subject Pills Browser */}
      {catalog && catalog.facets.subjects.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Browse by Subject">
          <button
            type="button"
            onClick={() => {
              setSelectedSubject("all");
              setSelectedVariant("all");
            }}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              selectedSubject === "all"
                ? "bg-[var(--ink-primary)] text-[var(--bg-surface)] border-[var(--ink-primary)]"
                : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            }`}
          >
            All Subjects ({catalog.totalCount})
          </button>
          {catalog.facets.subjects.map((sub) => (
            <button
              key={sub.code}
              type="button"
              onClick={() => {
                setSelectedSubject(sub.code);
                setSelectedVariant("all");
              }}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors flex items-center gap-1.5 ${
                selectedSubject === sub.code
                  ? "bg-[var(--ink-primary)] text-[var(--bg-surface)] border-[var(--ink-primary)]"
                  : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span className="font-mono text-[10px] opacity-80">{sub.code}</span>
              <span>{sub.name}</span>
              <span className="tabular-mono text-[10px] opacity-70">({sub.count})</span>
            </button>
          ))}
        </div>
      )}

      {/* Filter Bar: Search, Year, Variant, Session, Paper Type */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
        <div className="relative lg:col-span-4">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} />
          <Input
            aria-label="Search past papers"
            placeholder="Search code (e.g. 9706, 9702/22) or subject..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label="Filter by year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="h-9 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--ink-primary)]"
          >
            <option value="all">All Years</option>
            {availableYears.map((yr) => (
              <option key={yr} value={String(yr)}>
                {yr}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label="Filter by variant"
            value={selectedVariant}
            onChange={(e) => setSelectedVariant(e.target.value)}
            className="h-9 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--ink-primary)]"
          >
            <option value="all">All Variants</option>
            {availableVariants.map((v) => (
              <option key={v} value={v}>
                Variant {v}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            aria-label="Filter by session"
            value={selectedSession}
            onChange={(e) => setSelectedSession(e.target.value)}
            className="h-9 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--ink-primary)]"
          >
            <option value="all">All Sessions</option>
            {(catalog?.facets.sessions ?? []).map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2 flex items-center gap-1.5">
          <div className="flex flex-1 items-center gap-0.5 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5 rounded-md h-9">
            {(["all", "structured", "mcq"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedType(t)}
                className={`flex-1 h-full px-1.5 text-[11px] font-medium rounded transition-colors ${
                  selectedType === t
                    ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {t === "all" ? "All" : t === "structured" ? "Struct" : "MCQ"}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 px-2.5"
              onClick={clearAllFilters}
              title="Clear all filters"
            >
              <FilterX className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Button>
          )}
        </div>
      </div>

      {/* SECTION 1: R2 A-LEVEL PAST PAPER CATALOG */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-3.5 w-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Cambridge A-Level Catalog ({filteredCatalogPapers.length})
            </h2>
          </div>
          {catalog && (
            <span className="text-[11px] text-[var(--ink-muted)]">
              Instant access &amp; on-demand paper retrieval
            </span>
          )}
        </div>

        {loadingCatalog ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : filteredCatalogPapers.length === 0 ? (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
            <FileText className="mx-auto h-6 w-6 text-[var(--ink-muted)]" strokeWidth={1.5} />
            <h3 className="mt-2.5 text-xs font-semibold text-[var(--ink-primary)]">
              {catalog && catalog.totalCount > 0
                ? "No papers match the selected subject, year, or variant"
                : "No Catalog Papers Available"}
            </h3>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              {catalog && catalog.totalCount > 0
                ? "Try adjusting your subject, year, variant, or search filters."
                : "Upload a Question Paper and Mark Scheme above to get started."}
            </p>
            {hasActiveFilters && (
              <Button variant="outline" size="sm" className="mt-3 text-xs" onClick={clearAllFilters}>
                Reset Filters
              </Button>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-hairline)] text-[11px] text-[var(--ink-secondary)]">
                <tr>
                  <th className="p-3 font-medium">Paper Code</th>
                  <th className="p-3 font-medium">Subject</th>
                  <th className="p-3 font-medium hidden sm:table-cell">Year &amp; Session</th>
                  <th className="p-3 font-medium">Variant</th>
                  <th className="p-3 font-medium hidden md:table-cell">Type</th>
                  <th className="p-3 font-medium hidden lg:table-cell">Availability</th>
                  <th className="p-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {filteredCatalogPapers.map((item) => {
                  const isStarting = startingCatalogId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-[var(--bg-elevated)]/50 transition-colors">
                      <td className="p-3 font-mono font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                        {item.paperCode}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {item.subjectCode}
                          </Badge>
                          <span className="text-[var(--ink-primary)] font-medium truncate max-w-[140px]">
                            {item.subjectName}
                          </span>
                        </div>
                      </td>
                      <td className="p-3 hidden sm:table-cell text-[var(--ink-secondary)] whitespace-nowrap">
                        <span className="tabular-mono font-medium text-[var(--ink-primary)]">{item.year}</span>{" "}
                        <span>{item.sessionLabel}</span>
                      </td>
                      <td className="p-3 font-mono tabular-nums text-[var(--ink-secondary)]">
                        {item.variant}
                      </td>
                      <td className="p-3 hidden md:table-cell">
                        <Badge variant={item.paperType === "mcq" ? "secondary" : "outline"}>
                          {item.paperType === "mcq" ? "MCQ" : "Structured"}
                        </Badge>
                      </td>
                      <td className="p-3 hidden lg:table-cell">
                        {item.cachedInR2 ? (
                          <Badge variant="secondary" className="text-[10px] gap-1 font-normal">
                            <Cloud className="h-3 w-3 text-[var(--mark-earned-fg)]" strokeWidth={1.5} />
                            Ready
                            {item.qpSizeBytes ? ` · ${formatBytes(item.qpSizeBytes)}` : ""}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] gap-1 font-normal text-[var(--ink-muted)]">
                            <CloudDownload className="h-3 w-3" strokeWidth={1.5} />
                            On-Demand
                          </Badge>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-[11px] gap-1"
                            onClick={() => openCatalogPdf(item, "qp")}
                            title="View Question Paper PDF"
                          >
                            <Eye className="h-3 w-3" strokeWidth={1.5} />
                            QP
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-[11px] gap-1"
                            onClick={() => openCatalogPdf(item, "ms")}
                            title="View Mark Scheme PDF"
                          >
                            <FileText className="h-3 w-3" strokeWidth={1.5} />
                            MS
                          </Button>
                          <Button
                            type="button"
                            variant="default"
                            size="sm"
                            disabled={isStarting}
                            className="h-7 px-2.5 text-[11px] gap-1 font-medium"
                            onClick={() => void handleSolveCatalogPaper(item)}
                          >
                            {isStarting ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <PenTool className="h-3 w-3" strokeWidth={1.5} />
                            )}
                            Solve
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* SECTION 2: USER WORKSPACE / CUSTOM UPLOADED PAPERS */}
      <section className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            My Active Workspace Papers ({filteredPersonalPapers.length})
          </h2>
        </div>

        {!user ? (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center space-y-2">
            <p className="text-xs text-[var(--ink-secondary)]">
              Sign in (or click Solve on any catalog paper above) to save attempts, grade scripts with Gemini, and manage custom PDFs.
            </p>
          </div>
        ) : loading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
          </div>
        ) : filteredPersonalPapers.length === 0 ? (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center">
            <p className="text-xs text-[var(--ink-secondary)]">
              No personal or imported papers in your active workspace yet. Click <strong>Solve</strong> on any catalog paper above or <strong>Upload New Paper</strong>.
            </p>
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-hairline)] text-[11px] text-[var(--ink-secondary)]">
                <tr>
                  <th className="p-3 font-medium">Paper Code</th>
                  <th className="p-3 font-medium hidden sm:table-cell">Series</th>
                  <th className="p-3 font-medium">Type</th>
                  <th className="p-3 font-medium tabular-mono">Marks</th>
                  <th className="p-3 font-medium hidden lg:table-cell">Best Score</th>
                  <th className="p-3 font-medium hidden md:table-cell">Duration</th>
                  <th className="p-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {filteredPersonalPapers.map((paper) => {
                  const stats = statsByPaper.get(paper.id);
                  return (
                    <tr key={paper.id} className="hover:bg-[var(--bg-elevated)]/50 transition-colors">
                      <td className="p-3 font-mono font-semibold text-[var(--ink-primary)]">
                        {paper.paper_code}
                      </td>
                      <td className="p-3 hidden sm:table-cell text-[var(--ink-secondary)]">
                        {paper.year} {paper.session.toUpperCase()}
                      </td>
                      <td className="p-3">
                        <Badge variant={paper.paper_type === "mcq" ? "secondary" : "outline"}>
                          {paper.paper_type === "mcq" ? "MCQ" : "Structured"}
                        </Badge>
                      </td>
                      <td className="p-3 tabular-mono font-medium">{paper.total_marks}</td>
                      <td className="p-3 hidden lg:table-cell tabular-mono text-[var(--ink-secondary)]">
                        {stats && stats.bestScore >= 0 ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="font-semibold text-[var(--ink-primary)]">
                              {stats.bestScore}/{stats.maxScore}
                            </span>
                            {stats.bestGrade && (
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {stats.bestGrade}
                              </Badge>
                            )}
                          </span>
                        ) : (
                          <span className="text-[var(--ink-muted)]">—</span>
                        )}
                      </td>
                      <td className="p-3 hidden md:table-cell text-[var(--ink-muted)] tabular-mono">
                        {paper.duration_minutes} min
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {stats?.latestGradedAttemptId && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 min-h-[44px] sm:min-h-0 px-2.5 text-[11px] gap-1 font-medium"
                              onClick={() => navigate(`/review/${stats.latestGradedAttemptId}`)}
                            >
                              <FileCheck2 className="h-3 w-3 text-[var(--mark-earned-fg)]" strokeWidth={1.5} />
                              Review
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="default"
                            size="sm"
                            className="h-7 min-h-[44px] sm:min-h-0 px-2.5 text-[11px] gap-1 font-medium"
                            onClick={() => navigate(`/solve?paperId=${paper.id}`)}
                          >
                            <PenTool className="h-3 w-3" strokeWidth={1.5} />
                            Solve
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 min-h-[44px] sm:min-h-0 px-2 text-[11px] gap-1"
                            onClick={() => openDetails(paper)}
                          >
                            <Eye className="h-3 w-3" strokeWidth={1.5} />
                            Questions
                          </Button>
                          <button
                            type="button"
                            onClick={() => handleDeletePaper(paper.id)}
                            className="flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 items-center justify-center p-1.5 text-[var(--ink-muted)] hover:text-[var(--mark-missed-fg)] transition-colors rounded"
                            title="Delete paper"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Catalog PDF Quick-Preview Modal */}
      {previewPdf && (
        <Dialog open={Boolean(previewPdf)} onOpenChange={() => setPreviewPdf(null)}>
          <DialogContent className="sm:max-w-4xl h-[85vh] flex flex-col">
            <DialogHeader>
              <div className="flex items-center justify-between gap-3 pr-6">
                <DialogTitle className="font-mono text-sm">{previewPdf.title}</DialogTitle>
                <div className="flex items-center gap-2">
                  <Button asChild variant="outline" size="sm" className="h-7 text-xs gap-1">
                    <a href={previewPdf.url} target="_blank" rel="noreferrer">
                      <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                      Open Tab
                    </a>
                  </Button>
                </div>
              </div>
              <DialogDescription className="text-xs">
                Official Cambridge A-Level PDF preview.
              </DialogDescription>
            </DialogHeader>
            <div className="flex-1 min-h-0 rounded border border-[var(--border-hairline)] overflow-hidden bg-[var(--bg-elevated)]">
              <iframe
                title={previewPdf.title}
                src={previewPdf.url}
                className="w-full h-full border-0"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Paper Details Drawer / Modal */}
      {detailPaper && (
        <Dialog open={Boolean(detailPaper)} onOpenChange={() => setDetailPaper(null)}>
          <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                  <DialogTitle className="font-mono">{detailPaper.paper_code}</DialogTitle>
                </div>
                <Badge variant="outline" className="tabular-mono text-xs">
                  {detailPaper.total_marks} Marks
                </Badge>
              </div>
              <DialogDescription>
                Chunked Cambridge questions breakdown. Click the edit icon to manually override any question.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 pt-2">
              {loadingQuestions ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : detailQuestions.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)] py-4 text-center">
                  No questions parsed for this paper.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-md">
                  {detailQuestions.map((q) => (
                    <div key={q.id} className="p-3 text-xs space-y-1">
                      {editingQuestionId === q.id ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="text-[10px] text-[var(--ink-muted)]">Q#</label>
                              <Input
                                value={editNum}
                                onChange={(e) => setEditNum(e.target.value)}
                                className="h-7 text-xs font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-[var(--ink-muted)]">Max Marks</label>
                              <Input
                                type="number"
                                value={editMarks}
                                onChange={(e) => setEditMarks(Number(e.target.value))}
                                className="h-7 text-xs tabular-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-[var(--ink-muted)]">Topic</label>
                              <Input
                                value={editTopic}
                                onChange={(e) => setEditTopic(e.target.value)}
                                className="h-7 text-xs"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="text-[10px] text-[var(--ink-muted)]">Mark Codes (comma-separated)</label>
                            <Input
                              value={editCodes}
                              onChange={(e) => setEditCodes(e.target.value)}
                              placeholder="e.g. M1, A1, B1"
                              className="h-7 text-xs font-mono"
                            />
                          </div>

                          <div className="flex justify-end gap-2 pt-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() => setEditingQuestionId(null)}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              variant="default"
                              size="sm"
                              className="h-7 text-xs gap-1"
                              disabled={savingEdit}
                              onClick={() => saveEditQuestion(detailPaper.id, q.id)}
                            >
                              <Save className="h-3 w-3" strokeWidth={1.5} />
                              Save Override
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-[var(--ink-primary)]">
                                Question {q.question_number}
                              </span>
                              <Badge variant="secondary" className="text-[10px]">
                                {q.max_marks} marks
                              </Badge>
                              {q.topic_tag && (
                                <span className="text-[11px] text-[var(--ink-muted)]">
                                  {q.topic_tag}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => startEditQuestion(q)}
                              className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] p-1"
                              title="Manual edit override"
                            >
                              <Pencil className="h-3 w-3" strokeWidth={1.5} />
                            </button>
                          </div>

                          {q.ms_mark_codes?.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {q.ms_mark_codes.map((code, idx) => (
                                <Badge key={idx} variant="outline" className="text-[9px] font-mono">
                                  {code}
                                </Badge>
                              ))}
                            </div>
                          )}

                          {q.ms_text && (
                            <p className="text-[11px] text-[var(--ink-secondary)] mt-1 line-clamp-2">
                              {q.ms_text}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Upload Wizard Dialog */}
      <UploadWizard
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        onSuccess={fetchPapers}
      />
    </div>
  );
}
