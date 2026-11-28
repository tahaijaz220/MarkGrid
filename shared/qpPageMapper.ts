/**
 * Pure Cambridge Question-Paper Page Mapper.
 * Accurately maps parsed questions (e.g. "1(a)", "1(b)(i)", "4(b)", "6(a)")
 * to their exact PDF page numbers so cover/data/blank pages are skipped and
 * teacher red-pen marks land on the actual question pages.
 */

export interface MappableQuestion {
  question_number: string;
  page_numbers: number[];
  order_index: number;
}

function stripCambridgePageChrome(raw: string): string {
  let cleaned = raw.replace(/\s+/g, " ").trim();
  // Remove leading page header: "<page> 9702/22/M/J/26 © Cambridge ... 2026 [Turn over"
  cleaned = cleaned.replace(
    /^\d{1,2}\s+\d{4}\/\d{2}\/[A-Z]\/[A-Z]\/\d{2}.*?(?:©\s*(?:Cambridge|UCLES)[^]*?20\d{2})\s*(?:\[Turn over\s*)?/i,
    "",
  );
  // Remove footer barcode / margin warnings
  cleaned = cleaned.replace(/\*\s*\d{6,}\s*\*.*$/i, "");
  cleaned = cleaned.replace(/DO NOT WRITE IN THIS MARGIN/gi, "");
  cleaned = cleaned.replace(/\[Turn over\]?/gi, "");
  return cleaned.trim();
}

function isNonQuestionPage(pageNum: number, rawText: string, totalPages: number): boolean {
  const lower = rawText.toLowerCase();
  if (lower.includes("blank page") && rawText.length < 600) {
    return true;
  }
  if (lower.includes("permission to reproduce items") && pageNum === totalPages) {
    return true;
  }
  if (
    pageNum === 1 &&
    totalPages >= 3 &&
    (lower.includes("candidate name") ||
      lower.includes("centre number") ||
      lower.includes("instructions") ||
      lower.includes("this document has") ||
      lower.includes("additional materials"))
  ) {
    return true;
  }
  if (
    pageNum <= 3 &&
    totalPages >= 4 &&
    (lower.includes("acceleration of free fall") ||
      lower.includes("speed of light in free space") ||
      lower.includes("data booklet") ||
      lower.includes("list of formulae") ||
      lower.includes("formulae and"))
  ) {
    return true;
  }
  return false;
}

function parseQuestionHierarchy(qNum: string): {
  main: number;
  part: string;
  sub: string;
} {
  const m = qNum.trim().match(/^(\d+)(?:\(([a-z])\))?(?:\(([ivx]+)\))?/i);
  if (!m) {
    return { main: 0, part: "", sub: "" };
  }
  return {
    main: parseInt(m[1]!, 10),
    part: (m[2] ?? "").toLowerCase(),
    sub: (m[3] ?? "").toLowerCase(),
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Computes accurate 1-based QP page numbers for every question in order.
 */
export function mapQuestionsToQpPages<T extends MappableQuestion>(
  qpTextPages: string[],
  questions: T[],
): T[] {
  if (qpTextPages.length === 0 || questions.length === 0) {
    return questions;
  }

  const totalPages = qpTextPages.length;
  const contentPages: Array<{ pageNum: number; body: string }> = [];

  for (let i = 0; i < totalPages; i++) {
    const pageNum = i + 1;
    const raw = qpTextPages[i] ?? "";
    if (!isNonQuestionPage(pageNum, raw, totalPages)) {
      contentPages.push({
        pageNum,
        body: stripCambridgePageChrome(raw),
      });
    }
  }

  if (contentPages.length === 0) {
    return questions;
  }

  // Unique main question numbers present in the parsed question list
  const expectedMainNums = Array.from(
    new Set(
      questions
        .map((q) => parseQuestionHierarchy(q.question_number).main)
        .filter((n) => n > 0),
    ),
  ).sort((a, b) => a - b);

  // Locate start page for each main question N in monotonically increasing order
  const mainStartPage = new Map<number, number>();
  let minPageSearchIdx = 0;

  for (const mainNum of expectedMainNums) {
    let foundPage: number | null = null;

    // 1. Prefer explicit start anchor: e.g. "1 (a)", "4 An electric", "2 (a) State"
    const startRegex = new RegExp(
      `(?:^|\\s)${mainNum}\\s+(?:\\(a\\)|[A-Z][a-z]{1,}|A\\s|An\\s|Two\\s|Three\\s|Four\\s|Table\\s+${mainNum}|Fig(?:ure)?\\.?\\s+${mainNum})`,
    );

    for (let idx = minPageSearchIdx; idx < contentPages.length; idx++) {
      const cp = contentPages[idx]!;
      if (startRegex.test(cp.body)) {
        foundPage = cp.pageNum;
        minPageSearchIdx = idx;
        break;
      }
    }

    // 2. Secondary signal: "Table N.1" or "Figure N.1" or "Fig. N.1"
    if (foundPage === null) {
      const figRegex = new RegExp(`(?:Table|Figure|Fig\\.?)\\s+${mainNum}\\.\\d+`, "i");
      for (let idx = minPageSearchIdx; idx < contentPages.length; idx++) {
        const cp = contentPages[idx]!;
        if (figRegex.test(cp.body)) {
          foundPage = cp.pageNum;
          minPageSearchIdx = idx;
          break;
        }
      }
    }

    if (foundPage !== null) {
      mainStartPage.set(mainNum, foundPage);
    }
  }

  // Fallback interpolation if a main question start wasn't matched directly
  const firstContentPage = contentPages[0]!.pageNum;
  const lastContentPage = contentPages[contentPages.length - 1]!.pageNum;

  for (let i = 0; i < expectedMainNums.length; i++) {
    const mainNum = expectedMainNums[i]!;
    if (!mainStartPage.has(mainNum)) {
      const prevPage = i > 0 ? (mainStartPage.get(expectedMainNums[i - 1]!) ?? firstContentPage) : firstContentPage;
      const interpolated = Math.min(lastContentPage, prevPage + (i > 0 ? 1 : 0));
      mainStartPage.set(mainNum, interpolated);
    }
  }

  // Compute page range [startPage, endPage] for each main question
  const mainRange = new Map<number, { start: number; end: number }>();
  for (let i = 0; i < expectedMainNums.length; i++) {
    const mainNum = expectedMainNums[i]!;
    const start = mainStartPage.get(mainNum) ?? firstContentPage;
    const nextMain = expectedMainNums[i + 1];
    const nextStart = nextMain !== undefined ? (mainStartPage.get(nextMain) ?? lastContentPage + 1) : lastContentPage + 1;
    const end = Math.max(start, nextStart - 1);
    mainRange.set(mainNum, { start, end });
  }

  // Now locate each sub-question monotonically inside its main question's [start..end] page range
  const contentBodyByPage = new Map<number, string>(
    contentPages.map((cp) => [cp.pageNum, cp.body]),
  );

  let lastAssignedMain = 0;
  let lastAssignedPage = firstContentPage;
  let lastPartLetter = "";

  return questions.map((q) => {
    const parsed = parseQuestionHierarchy(q.question_number);
    if (parsed.main === 0) {
      return q;
    }

    const range = mainRange.get(parsed.main) ?? { start: firstContentPage, end: lastContentPage };
    if (parsed.main !== lastAssignedMain) {
      lastAssignedMain = parsed.main;
      lastAssignedPage = range.start;
      lastPartLetter = "";
    }

    let matchedPage = Math.max(range.start, lastAssignedPage);

    // Search forward inside [matchedPage..range.end] for sub-question marker
    const candidatePages: number[] = [];
    for (let p = matchedPage; p <= range.end; p++) {
      if (contentBodyByPage.has(p)) {
        candidatePages.push(p);
      }
    }

    if (candidatePages.length > 0) {
      const isNewPartLetter = Boolean(parsed.part && parsed.part !== lastPartLetter);
      if (parsed.part && isNewPartLetter) {
        const partRe = new RegExp(`(?:^|\\s)${parsed.main}?\\s*\\(${escapeRegExp(parsed.part)}\\)`, "i");
        for (const p of candidatePages) {
          const body = contentBodyByPage.get(p) ?? "";
          if (partRe.test(body)) {
            matchedPage = p;
            break;
          }
        }
      }

      if (parsed.sub) {
        const subRe = new RegExp(`\\(${escapeRegExp(parsed.sub)}\\)`, "i");
        for (const p of candidatePages) {
          if (p < matchedPage) continue;
          const body = contentBodyByPage.get(p) ?? "";
          if (subRe.test(body)) {
            matchedPage = p;
            break;
          }
        }
      }
    }

    if (parsed.part) {
      lastPartLetter = parsed.part;
    }
    lastAssignedPage = matchedPage;

    return {
      ...q,
      page_numbers: [matchedPage],
    };
  });
}
