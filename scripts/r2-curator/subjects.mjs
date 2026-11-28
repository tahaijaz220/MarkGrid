export const SESSIONS = {
  s: { code: "m_j", label: "May/June", short: "M/J", slug: "may-june" },
  w: { code: "o_n", label: "Oct/Nov", short: "O/N", slug: "oct-nov" },
  m: { code: "f_m", label: "Feb/March", short: "F/M", slug: "feb-march" },
};

export const SUBJECTS = [
  {
    code: "9706",
    name: "Accounting",
    slug: "accounting-9706",
    variants: ["12", "22", "32", "42", "11", "21", "31", "41", "13", "23", "33", "43"],
    mcqPapers: new Set(["1"]),
    paperMeta: {
      "1": { totalMarks: 30, durationMinutes: 60 },
      "2": { totalMarks: 90, durationMinutes: 105 },
      "3": { totalMarks: 75, durationMinutes: 90 },
      "4": { totalMarks: 50, durationMinutes: 60 },
    },
  },
  {
    code: "9708",
    name: "Economics",
    slug: "economics-9708",
    variants: ["12", "22", "32", "42", "11", "21", "31", "41", "13", "23", "33", "43"],
    mcqPapers: new Set(["1", "3"]),
    paperMeta: {
      "1": { totalMarks: 30, durationMinutes: 60 },
      "2": { totalMarks: 60, durationMinutes: 120 },
      "3": { totalMarks: 30, durationMinutes: 75 },
      "4": { totalMarks: 60, durationMinutes: 120 },
    },
  },
  {
    code: "9702",
    name: "Physics",
    slug: "physics-9702",
    variants: ["12", "22", "42", "11", "21", "41", "13", "23", "43", "52"],
    mcqPapers: new Set(["1"]),
    paperMeta: {
      "1": { totalMarks: 40, durationMinutes: 75 },
      "2": { totalMarks: 60, durationMinutes: 75 },
      "4": { totalMarks: 100, durationMinutes: 120 },
      "5": { totalMarks: 30, durationMinutes: 75 },
    },
  },
  {
    code: "9701",
    name: "Chemistry",
    slug: "chemistry-9701",
    variants: ["12", "22", "42", "11", "21", "41", "13", "23", "43", "52"],
    mcqPapers: new Set(["1"]),
    paperMeta: {
      "1": { totalMarks: 40, durationMinutes: 75 },
      "2": { totalMarks: 60, durationMinutes: 75 },
      "4": { totalMarks: 100, durationMinutes: 120 },
      "5": { totalMarks: 30, durationMinutes: 75 },
    },
  },
  {
    code: "9709",
    name: "Mathematics",
    slug: "mathematics-9709",
    variants: ["12", "32", "42", "52", "13", "33", "43", "53", "11", "31", "41", "51"],
    mcqPapers: new Set(),
    paperMeta: {
      "1": { totalMarks: 75, durationMinutes: 110 },
      "2": { totalMarks: 50, durationMinutes: 75 },
      "3": { totalMarks: 75, durationMinutes: 110 },
      "4": { totalMarks: 50, durationMinutes: 75 },
      "5": { totalMarks: 50, durationMinutes: 75 },
      "6": { totalMarks: 50, durationMinutes: 75 },
    },
  },
  {
    code: "9231",
    name: "Further Mathematics",
    slug: "further-mathematics-9231",
    variants: ["12", "22", "32", "42", "11", "21", "31", "41", "13", "23", "33", "43"],
    mcqPapers: new Set(),
    paperMeta: {
      "1": { totalMarks: 75, durationMinutes: 120 },
      "2": { totalMarks: 75, durationMinutes: 120 },
      "3": { totalMarks: 50, durationMinutes: 90 },
      "4": { totalMarks: 50, durationMinutes: 90 },
    },
  },
  {
    code: "9700",
    name: "Biology",
    slug: "biology-9700",
    variants: ["12", "22", "42", "11", "21", "41", "13", "23", "43", "52"],
    mcqPapers: new Set(["1"]),
    paperMeta: {
      "1": { totalMarks: 40, durationMinutes: 75 },
      "2": { totalMarks: 60, durationMinutes: 75 },
      "4": { totalMarks: 100, durationMinutes: 120 },
      "5": { totalMarks: 30, durationMinutes: 75 },
    },
  },
  {
    code: "9990",
    name: "Psychology",
    slug: "psychology-9990",
    variants: ["12", "22", "32", "42", "11", "21", "31", "41", "13", "23", "33", "43"],
    mcqPapers: new Set(),
    paperMeta: {
      "1": { totalMarks: 60, durationMinutes: 90 },
      "2": { totalMarks: 60, durationMinutes: 90 },
      "3": { totalMarks: 60, durationMinutes: 90 },
      "4": { totalMarks: 60, durationMinutes: 90 },
    },
  },
  {
    code: "9699",
    name: "Sociology",
    slug: "sociology-9699",
    variants: ["12", "22", "32", "42", "11", "21", "31", "41", "13", "23", "33", "43"],
    mcqPapers: new Set(),
    paperMeta: {
      "1": { totalMarks: 60, durationMinutes: 90 },
      "2": { totalMarks: 60, durationMinutes: 90 },
      "3": { totalMarks: 50, durationMinutes: 75 },
      "4": { totalMarks: 70, durationMinutes: 105 },
    },
  },
  {
    code: "9618",
    name: "Computer Science",
    slug: "computer-science-9618",
    variants: ["12", "22", "32", "42", "11", "21", "31", "41", "13", "23", "33", "43"],
    mcqPapers: new Set(),
    paperMeta: {
      "1": { totalMarks: 75, durationMinutes: 90 },
      "2": { totalMarks: 75, durationMinutes: 120 },
      "3": { totalMarks: 75, durationMinutes: 90 },
      "4": { totalMarks: 75, durationMinutes: 150 },
    },
  },
  {
    code: "9609",
    name: "Business",
    slug: "business-9609",
    variants: ["12", "22", "32", "42", "11", "21", "31", "41", "13", "23", "33", "43"],
    mcqPapers: new Set(),
    paperMeta: {
      "1": { totalMarks: 40, durationMinutes: 75 },
      "2": { totalMarks: 60, durationMinutes: 90 },
      "3": { totalMarks: 60, durationMinutes: 105 },
      "4": { totalMarks: 40, durationMinutes: 75 },
    },
  },
];

export const UPLOAD_BASE = "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload";

export function buildPaperMetadata(subject, sessionLetter, yy, variant) {
  const sess = SESSIONS[sessionLetter];
  const year = 2000 + Number(yy);
  const paperNumber = variant[0];
  const paperType = subject.mcqPapers.has(paperNumber) ? "mcq" : "structured";
  const meta = subject.paperMeta[paperNumber] || { totalMarks: 60, durationMinutes: 75 };
  const qpFilename = `${subject.code}_${sessionLetter}${yy}_qp_${variant}.pdf`;
  const msFilename = `${subject.code}_${sessionLetter}${yy}_ms_${variant}.pdf`;

  return {
    id: `${subject.code}-${year}-${sess.code}-${variant}`,
    subjectCode: subject.code,
    subjectName: subject.name,
    paperCode: `${subject.code}/${variant}/${sess.short}/${yy}`,
    paperNumber,
    paperType,
    year,
    session: sess.code,
    sessionLabel: sess.label,
    variant,
    qpFilename,
    msFilename,
    qpObjectKey: `catalog/${subject.code}/${year}/${sess.code}/${qpFilename}`,
    msObjectKey: `catalog/${subject.code}/${year}/${sess.code}/${msFilename}`,
    sourceQpUrl: `${UPLOAD_BASE}/${qpFilename}`,
    sourceMsUrl: `${UPLOAD_BASE}/${msFilename}`,
    totalMarks: meta.totalMarks,
    durationMinutes: meta.durationMinutes,
  };
}
