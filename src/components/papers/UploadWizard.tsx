import { useState, useEffect } from "react";
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Pencil,
  Save,
} from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import { apiClient } from "@/lib/apiClient.ts";
import { uploadFileToR2 } from "@/lib/uploadFile.ts";
import { extractPdfTextPages } from "@/lib/pdfExtractor.ts";
import type { SubjectItem } from "@/components/subjects/SubjectManager.tsx";

interface UploadWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

interface ParsedQuestionItem {
  id?: string;
  question_number: string;
  max_marks: number;
  topic_tag: string;
  ms_mark_codes: string[];
  ms_keywords: string[];
  mcq_correct_option?: string;
  page_numbers: number[];
}

export function UploadWizard({ open, onOpenChange, onSuccess }: UploadWizardProps) {
  const [step, setStep] = useState<"metadata" | "files" | "processing" | "verify">("metadata");
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);

  // Metadata form
  const [subjectId, setSubjectId] = useState("");
  const [paperCode, setPaperCode] = useState("9702/22/M/J/26");
  const [paperType, setPaperType] = useState<"structured" | "mcq">("structured");
  const [year, setYear] = useState(2026);
  const [session, setSession] = useState("m_j");
  const [variant, setVariant] = useState("22");
  const [durationMinutes] = useState(75);

  // Thresholds
  const [thresholdA, setThresholdA] = useState("44");
  const [thresholdB, setThresholdB] = useState("38");
  const [thresholdC, setThresholdC] = useState("32");
  const [thresholdD, setThresholdD] = useState("26");
  const [thresholdE, setThresholdE] = useState("20");

  // Files
  const [qpFile, setQpFile] = useState<File | null>(null);
  const [msFile, setMsFile] = useState<File | null>(null);
  const [erFile, setErFile] = useState<File | null>(null);

  // Processing state
  const [progressMsg, setProgressMsg] = useState("");
  const [progressPercent, setProgressPercent] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Verification grid state
  const [createdPaperId, setCreatedPaperId] = useState<string | null>(null);
  const [parsedQuestions, setParsedQuestions] = useState<ParsedQuestionItem[]>([]);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editQNum, setEditQNum] = useState("");
  const [editMarks, setEditMarks] = useState(1);
  const [editTopic, setEditTopic] = useState("");
  const [editOption, setEditOption] = useState("");

  useEffect(() => {
    if (open) {
      apiClient.get<{ subjects: SubjectItem[] }>("/api/subjects")
        .then((res) => {
          setSubjects(res.subjects || []);
          if (res.subjects?.length && !subjectId) {
            setSubjectId(res.subjects[0]?.id || "");
          }
        })
        .catch(() => {});
    }
  }, [open, subjectId]);

  const handleStartIngest = async () => {
    if (!qpFile || !msFile) {
      setErrorMsg("Please select both a Question Paper and a Mark Scheme PDF");
      return;
    }
    setErrorMsg(null);
    setStep("processing");

    try {
      const paperId = crypto.randomUUID();

      // 1. Client-Side PDF text extraction via pdfjs-dist
      setProgressMsg("Extracting Question Paper text layer...");
      setProgressPercent(15);
      const qpExtracted = await extractPdfTextPages(qpFile);

      setProgressMsg("Extracting Mark Scheme text layer...");
      setProgressPercent(35);
      const msExtracted = await extractPdfTextPages(msFile);

      let erExtractedPages: string[] = [];
      let erKey: string | null = null;
      if (erFile) {
        setProgressMsg("Extracting Examiner Report text layer...");
        const erExtracted = await extractPdfTextPages(erFile);
        erExtractedPages = erExtracted.pagesText;
      }

      // 2. Upload PDFs via presigned PUT URLs
      setProgressMsg("Uploading Question Paper...");
      setProgressPercent(50);
      const { objectKey: qpObjectKey } = await uploadFileToR2(qpFile, {
        fileType: "qp",
        paperId,
      });

      setProgressMsg("Uploading Mark Scheme...");
      setProgressPercent(70);
      const { objectKey: msObjectKey } = await uploadFileToR2(msFile, {
        fileType: "ms",
        paperId,
      });

      if (erFile) {
        setProgressMsg("Uploading Examiner Report...");
        const erUpload = await uploadFileToR2(erFile, {
          fileType: "er",
          paperId,
        });
        erKey = erUpload.objectKey;
      }

      // 3. Structured Ingestion & Auto-Chunking Endpoint
      setProgressMsg("Auto-chunking Cambridge questions and mark schemes...");
      setProgressPercent(85);

      const thresholds: Record<string, number> = {};
      if (thresholdA) thresholds["A"] = Number(thresholdA);
      if (thresholdB) thresholds["B"] = Number(thresholdB);
      if (thresholdC) thresholds["C"] = Number(thresholdC);
      if (thresholdD) thresholds["D"] = Number(thresholdD);
      if (thresholdE) thresholds["E"] = Number(thresholdE);

      const ingestPayload = {
        subjectId: subjectId || "default-subject",
        paperCode,
        paperType,
        year,
        session,
        variant,
        durationMinutes,
        qpObjectKey,
        msObjectKey,
        erObjectKey: erKey,
        gradeThresholds: Object.keys(thresholds).length > 0 ? thresholds : null,
        qpTextPages: qpExtracted.pagesText,
        msTextPages: msExtracted.pagesText,
        erTextPages: erExtractedPages,
      };

      const res = await apiClient.post<{
        paper: { id: string; paper_code: string; total_marks: number };
        questions: ParsedQuestionItem[];
      }>("/api/papers/ingest", ingestPayload);

      setProgressPercent(100);
      setProgressMsg("Ingestion complete!");
      setCreatedPaperId(res.paper.id);
      setParsedQuestions(res.questions || []);
      setStep("verify");
    } catch (err) {
      console.error("Ingestion failed:", err);
      setErrorMsg(err instanceof Error ? err.message : "Failed to process past paper");
      setStep("files");
    }
  };

  const startEditRow = (idx: number) => {
    const q = parsedQuestions[idx]!;
    setEditingIndex(idx);
    setEditQNum(q.question_number);
    setEditMarks(q.max_marks);
    setEditTopic(q.topic_tag);
    setEditOption(q.mcq_correct_option || "A");
  };

  const saveEditRow = async (idx: number) => {
    const target = parsedQuestions[idx]!;
    const updated: ParsedQuestionItem = {
      ...target,
      question_number: editQNum,
      max_marks: Number(editMarks),
      topic_tag: editTopic,
      mcq_correct_option: editOption,
    };

    const nextList = [...parsedQuestions];
    nextList[idx] = updated;
    setParsedQuestions(nextList);
    setEditingIndex(null);

    // If already saved to server, sync patch
    if (createdPaperId && target.id) {
      try {
        await apiClient.patch(`/api/papers/${createdPaperId}/questions/${target.id}`, {
          question_number: updated.question_number,
          max_marks: updated.max_marks,
          topic_tag: updated.topic_tag,
          mcq_correct_option: updated.mcq_correct_option,
        });
      } catch (err) {
        console.error("Failed to sync question edit:", err);
      }
    }
  };

  const handleFinish = () => {
    onSuccess();
    onOpenChange(false);
    // Reset state
    setStep("metadata");
    setQpFile(null);
    setMsFile(null);
    setErFile(null);
    setParsedQuestions([]);
    setCreatedPaperId(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
            <DialogTitle>Paper Ingestion Wizard</DialogTitle>
          </div>
          <DialogDescription>
            Upload your Question Paper and Mark Scheme PDFs to extract and index questions automatically.
          </DialogDescription>
        </DialogHeader>

        {/* STEP 1: METADATA & THRESHOLDS */}
        {step === "metadata" && (
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-[var(--ink-secondary)]">Subject</label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="mt-1 flex h-9 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--ink-primary)]"
                >
                  {subjects.length > 0 ? (
                    subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))
                  ) : (
                    <option value="9702">9702 — Physics</option>
                  )}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-[var(--ink-secondary)]">Paper Code</label>
                <Input
                  value={paperCode}
                  onChange={(e) => setPaperCode(e.target.value)}
                  placeholder="e.g. 9702/22/M/J/26"
                  className="mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-[var(--ink-secondary)]">Paper Type</label>
                <div className="mt-1 flex gap-2">
                  <Button
                    type="button"
                    variant={paperType === "structured" ? "default" : "outline"}
                    size="sm"
                    className="flex-1"
                    onClick={() => setPaperType("structured")}
                  >
                    Structured (P2 / P3 / P4)
                  </Button>
                  <Button
                    type="button"
                    variant={paperType === "mcq" ? "default" : "outline"}
                    size="sm"
                    className="flex-1"
                    onClick={() => setPaperType("mcq")}
                  >
                    MCQ (Paper 1)
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">Year</label>
                  <Input
                    type="number"
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">Session</label>
                  <Input
                    value={session}
                    onChange={(e) => setSession(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">Variant</label>
                  <Input
                    value={variant}
                    onChange={(e) => setVariant(e.target.value)}
                    className="mt-1"
                  />
                </div>
              </div>
            </div>

            {/* Grade Thresholds */}
            <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
              <span className="text-[11px] font-semibold text-[var(--ink-primary)]">
                Grade Thresholds (Cutoffs)
              </span>
              <div className="mt-2 grid grid-cols-5 gap-2">
                <div>
                  <label className="text-[10px] text-[var(--ink-muted)]">A</label>
                  <Input
                    value={thresholdA}
                    onChange={(e) => setThresholdA(e.target.value)}
                    className="h-8 text-xs tabular-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--ink-muted)]">B</label>
                  <Input
                    value={thresholdB}
                    onChange={(e) => setThresholdB(e.target.value)}
                    className="h-8 text-xs tabular-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--ink-muted)]">C</label>
                  <Input
                    value={thresholdC}
                    onChange={(e) => setThresholdC(e.target.value)}
                    className="h-8 text-xs tabular-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--ink-muted)]">D</label>
                  <Input
                    value={thresholdD}
                    onChange={(e) => setThresholdD(e.target.value)}
                    className="h-8 text-xs tabular-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--ink-muted)]">E</label>
                  <Input
                    value={thresholdE}
                    onChange={(e) => setThresholdE(e.target.value)}
                    className="h-8 text-xs tabular-mono"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                type="button"
                variant="default"
                size="sm"
                className="gap-1.5"
                onClick={() => setStep("files")}
              >
                Next: Select PDF Files
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: PDF DROPZONES */}
        {step === "files" && (
          <div className="space-y-4 pt-2">
            {errorMsg && (
              <div className="flex items-center gap-2 p-2.5 rounded border border-red-500/30 bg-red-500/10 text-xs text-red-600 dark:text-red-400">
                <AlertCircle className="h-4 w-4 flex-shrink-0" strokeWidth={1.5} />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* QP Dropzone */}
            <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-center">
              <FileText className="mx-auto h-6 w-6 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              <div className="mt-2 text-xs font-semibold text-[var(--ink-primary)]">
                Question Paper (QP) PDF *
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                {qpFile ? qpFile.name : "Select or drag the official Cambridge Question Paper PDF"}
              </p>
              <input
                type="file"
                accept="application/pdf"
                id="qp-upload-input"
                className="hidden"
                onChange={(e) => setQpFile(e.target.files?.[0] || null)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2.5 h-8 text-xs"
                onClick={() => document.getElementById("qp-upload-input")?.click()}
              >
                {qpFile ? "Change QP File" : "Choose QP File"}
              </Button>
            </div>

            {/* MS Dropzone */}
            <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-center">
              <FileText className="mx-auto h-6 w-6 text-[var(--ink-secondary)]" strokeWidth={1.5} />
              <div className="mt-2 text-xs font-semibold text-[var(--ink-primary)]">
                Mark Scheme (MS) PDF *
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                {msFile ? msFile.name : "Select or drag the matching official Cambridge Mark Scheme PDF"}
              </p>
              <input
                type="file"
                accept="application/pdf"
                id="ms-upload-input"
                className="hidden"
                onChange={(e) => setMsFile(e.target.files?.[0] || null)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2.5 h-8 text-xs"
                onClick={() => document.getElementById("ms-upload-input")?.click()}
              >
                {msFile ? "Change MS File" : "Choose MS File"}
              </Button>
            </div>

            {/* ER Dropzone */}
            <div className="rounded-lg border border-dashed border-[var(--border-hairline)]/70 bg-[var(--bg-surface)] p-3 text-center">
              <div className="text-xs font-medium text-[var(--ink-primary)]">
                Examiner Report (ER) PDF (Optional)
              </div>
              <p className="text-[10px] text-[var(--ink-muted)] mt-0.5">
                {erFile ? erFile.name : "Optional commentary to extract student pitfalls & examiner traps"}
              </p>
              <input
                type="file"
                accept="application/pdf"
                id="er-upload-input"
                className="hidden"
                onChange={(e) => setErFile(e.target.files?.[0] || null)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-1.5 h-7 text-[11px]"
                onClick={() => document.getElementById("er-upload-input")?.click()}
              >
                {erFile ? "Change ER File" : "Choose Optional ER File"}
              </Button>
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setStep("metadata")}
                className="gap-1.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                Back
              </Button>

              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={!qpFile || !msFile}
                onClick={handleStartIngest}
                className="gap-1.5"
              >
                Extract & Ingest Paper
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: PROGRESS */}
        {step === "processing" && (
          <div className="py-8 text-center space-y-4">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-[var(--ink-secondary)]" strokeWidth={1.5} />
            <div>
              <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                {progressMsg || "Processing Paper..."}
              </h3>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">
                Extracting questions and uploading PDFs securely
              </p>
            </div>
            <div className="mx-auto max-w-xs w-full bg-[var(--bg-elevated)] h-2 rounded-full overflow-hidden border border-[var(--border-hairline)]">
              <div
                className="bg-[var(--btn-primary-bg)] h-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* STEP 4: EDITABLE VERIFICATION GRID */}
        {step === "verify" && (
          <div className="space-y-4 pt-1">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
              <div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" strokeWidth={1.5} />
                  <span className="text-xs font-semibold text-[var(--ink-primary)]">
                    Ingested: {parsedQuestions.length} Questions Parsed
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Verify or edit question breakdown in 5 seconds before finalizing.
                </p>
              </div>

              <Badge variant="outline" className="tabular-mono text-xs">
                Total Marks: {parsedQuestions.reduce((s, q) => s + q.max_marks, 0)}
              </Badge>
            </div>

            {/* Questions Table */}
            <div className="max-h-64 overflow-y-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-hairline)] text-[11px] text-[var(--ink-secondary)]">
                  <tr>
                    <th className="p-2 font-medium">Q#</th>
                    {paperType === "mcq" ? (
                      <th className="p-2 font-medium">Correct Key</th>
                    ) : (
                      <>
                        <th className="p-2 font-medium">Marks</th>
                        <th className="p-2 font-medium">Topic</th>
                        <th className="p-2 font-medium">Mark Codes</th>
                      </>
                    )}
                    <th className="p-2 font-medium text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {parsedQuestions.map((q, idx) => (
                    <tr key={idx} className="hover:bg-[var(--bg-elevated)]/50">
                      {editingIndex === idx ? (
                        <>
                          <td className="p-2">
                            <Input
                              value={editQNum}
                              onChange={(e) => setEditQNum(e.target.value)}
                              className="h-7 w-20 text-xs"
                            />
                          </td>
                          {paperType === "mcq" ? (
                            <td className="p-2">
                              <select
                                value={editOption}
                                onChange={(e) => setEditOption(e.target.value)}
                                className="h-7 rounded border border-[var(--border-hairline)] px-2 text-xs"
                              >
                                {["A", "B", "C", "D"].map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            </td>
                          ) : (
                            <>
                              <td className="p-2">
                                <Input
                                  type="number"
                                  value={editMarks}
                                  onChange={(e) => setEditMarks(Number(e.target.value))}
                                  className="h-7 w-16 text-xs tabular-mono"
                                />
                              </td>
                              <td className="p-2">
                                <Input
                                  value={editTopic}
                                  onChange={(e) => setEditTopic(e.target.value)}
                                  className="h-7 text-xs"
                                />
                              </td>
                              <td className="p-2 text-[10px] text-[var(--ink-muted)]">
                                {q.ms_mark_codes.join(", ") || "—"}
                              </td>
                            </>
                          )}
                          <td className="p-2 text-right">
                            <Button
                              type="button"
                              variant="default"
                              size="sm"
                              className="h-7 px-2"
                              onClick={() => saveEditRow(idx)}
                            >
                              <Save className="h-3 w-3" strokeWidth={1.5} />
                            </Button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="p-2 font-mono font-medium text-[var(--ink-primary)]">
                            {q.question_number}
                          </td>
                          {paperType === "mcq" ? (
                            <td className="p-2">
                              <Badge variant="default" className="w-6 justify-center">
                                {q.mcq_correct_option || "A"}
                              </Badge>
                            </td>
                          ) : (
                            <>
                              <td className="p-2 tabular-mono">{q.max_marks}</td>
                              <td className="p-2 truncate max-w-[140px] text-[var(--ink-secondary)]">
                                {q.topic_tag}
                              </td>
                              <td className="p-2 text-[10px] font-mono text-[var(--ink-muted)] truncate max-w-[100px]">
                                {q.ms_mark_codes.join(", ") || "—"}
                              </td>
                            </>
                          )}
                          <td className="p-2 text-right">
                            <button
                              type="button"
                              onClick={() => startEditRow(idx)}
                              className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] p-1"
                            >
                              <Pencil className="h-3 w-3" strokeWidth={1.5} />
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handleFinish}
                className="gap-1.5"
              >
                Finalize & Save Paper
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
