import { useMemo } from "react";
import { Check, X } from "lucide-react";

interface KeywordDiffProps {
  msKeywords: string[];
  matchedKeywords?: string[];
  missingKeywords?: string[];
  studentAnswerText?: string | null;
  hasEvaluatedWorking?: boolean;
}

interface TextSegment {
  text: string;
  matched: boolean;
}

/**
 * Splits student answer text cleanly into React spans highlighting matched
 * mandatory Cambridge phrases with semantic underline styling (XSS-safe).
 */
function highlightStudentPhrases(
  answerText: string,
  matchedPhrases: string[],
): TextSegment[] {
  const validPhrases = matchedPhrases.filter((p) => p.trim().length > 0);
  if (!answerText.trim() || validPhrases.length === 0) {
    return [{ text: answerText, matched: false }];
  }

  const sorted = [...validPhrases].sort((a, b) => b.length - a.length);
  const escaped = sorted.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");

  const parts = answerText.split(regex);
  return parts
    .filter((p) => p.length > 0)
    .map((part) => {
      const isMatch = sorted.some((phrase) => phrase.toLowerCase() === part.toLowerCase());
      return { text: part, matched: isMatch };
    });
}

export function KeywordDiff({
  msKeywords,
  matchedKeywords = [],
  missingKeywords = [],
  studentAnswerText,
  hasEvaluatedWorking = false,
}: KeywordDiffProps) {
  const { foundList, missingList } = useMemo(() => {
    const missingLower = new Set(missingKeywords.map((k) => k.trim().toLowerCase()));
    const matchedLower = new Set(matchedKeywords.map((k) => k.trim().toLowerCase()));
    const lowerText = (studentAnswerText ?? "").toLowerCase();

    const allKeywords = new Set<string>();
    for (const k of msKeywords) {
      if (k.trim()) allKeywords.add(k.trim());
    }
    for (const k of matchedKeywords) {
      if (k.trim()) allKeywords.add(k.trim());
    }
    for (const k of missingKeywords) {
      if (k.trim()) allKeywords.add(k.trim());
    }

    const found: string[] = [];
    const missing: string[] = [];

    for (const kw of allKeywords) {
      const lower = kw.toLowerCase();
      if (missingLower.has(lower)) {
        missing.push(kw);
      } else if (matchedLower.has(lower) || (lowerText && lowerText.includes(lower))) {
        found.push(kw);
      } else if (hasEvaluatedWorking && missingKeywords.length === 0 && msKeywords.length > 0) {
        // Handwritten/photo working was graded with zero missing keywords reported
        found.push(kw);
      } else {
        missing.push(kw);
      }
    }

    return { foundList: found, missingList: missing };
  }, [hasEvaluatedWorking, matchedKeywords, missingKeywords, msKeywords, studentAnswerText]);

  const highlightedSegments = useMemo(() => {
    if (!studentAnswerText || !studentAnswerText.trim()) return [];
    return highlightStudentPhrases(studentAnswerText, foundList);
  }, [foundList, studentAnswerText]);

  if (foundList.length === 0 && missingList.length === 0) {
    return null;
  }

  return (
    <div
      aria-label="Cambridge Keyword Diff"
      className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
          Mandatory Cambridge MS Phrases
        </span>
        <span className="font-mono tabular-nums text-[var(--ink-secondary)]">
          {foundList.length}/{foundList.length + missingList.length} matched
        </span>
      </div>

      {/* Phrase Checklist with Underlined Diff Styling */}
      <div className="flex flex-wrap gap-1.5">
        {foundList.map((kw) => (
          <span
            key={`found-${kw}`}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium border border-[var(--mark-earned-border)] bg-[var(--mark-earned-bg)] text-[var(--mark-earned-fg)]"
          >
            <Check className="h-3 w-3 flex-shrink-0" strokeWidth={1.5} />
            <span className="underline decoration-[var(--mark-earned-accent)] decoration-2 underline-offset-2">
              {kw}
            </span>
          </span>
        ))}

        {missingList.map((kw) => (
          <span
            key={`miss-${kw}`}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium border border-[var(--mark-missed-border)] bg-[var(--mark-missed-bg)] text-[var(--mark-missed-fg)]"
          >
            <X className="h-3 w-3 flex-shrink-0" strokeWidth={1.5} />
            <span className="underline decoration-dashed decoration-[var(--mark-missed-accent)] decoration-2 underline-offset-2">
              {kw}
            </span>
          </span>
        ))}
      </div>

      {/* Inline Phrase Highlighting inside Typed Phrasing (when available) */}
      {highlightedSegments.some((s) => s.matched) && (
        <div className="border-t border-[var(--border-hairline)] pt-2 text-[11px] text-[var(--ink-secondary)] leading-relaxed">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mr-1.5">
            Phrasing Match:
          </span>
          {highlightedSegments.map((seg, idx) =>
            seg.matched ? (
              <mark
                key={idx}
                className="rounded-xs bg-[var(--mark-earned-bg)] px-1 py-0.5 text-[var(--mark-earned-fg)] font-medium underline decoration-[var(--mark-earned-accent)] decoration-2 underline-offset-2"
              >
                {seg.text}
              </mark>
            ) : (
              <span key={idx}>{seg.text}</span>
            ),
          )}
        </div>
      )}
    </div>
  );
}
