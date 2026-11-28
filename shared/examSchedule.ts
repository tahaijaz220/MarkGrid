/**
 * Canonical Syllabus, City/Zone, School Catalog & Automatic Exam Session Calculator.
 * Shared across frontend (React/Vite) and backend (Hono/Node).
 */

export type SyllabusId =
  | "caie-alevel"
  | "caie-igcse"
  | "edexcel-ial"
  | "oxford-aqa";

export type PaperVariant = "Variant 1" | "Variant 2" | "Variant 3";

export interface CityOption {
  city: string;
  country: string;
  examZone: string;
  recommendedVariant: PaperVariant;
  isIndiaFebMarchEligible: boolean;
  regionNote: string;
}

export interface SyllabusSubjectOption {
  code: string;
  name: string;
  syllabus_topics: string[];
}

export interface SyllabusCatalogEntry {
  id: SyllabusId;
  name: string;
  board: string;
  shortName: string;
  description: string;
  subjects: SyllabusSubjectOption[];
}

export interface ExamSessionCalculation {
  sessionLabel: string;
  examStartDate: string;
  examEndDate: string;
  registrationDeadline: string;
  lateEntryDeadline: string;
  mockReadinessDate: string;
  resultsReleaseDate: string;
  zoneLabel: string;
  recommendedVariant: PaperVariant;
  isRecommended: boolean;
  availabilityNote: string;
  daysUntilExam: number;
  weeksUntilExam: number;
  recommendedWeeklyPapers: number;
}

export const CITY_CATALOG: CityOption[] = [
  {
    city: "Lahore",
    country: "Pakistan",
    examZone: "Zone 4",
    recommendedVariant: "Variant 2",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 4 (South Asia) — Paper Variant 2.",
  },
  {
    city: "Karachi",
    country: "Pakistan",
    examZone: "Zone 4",
    recommendedVariant: "Variant 2",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 4 (South Asia) — Paper Variant 2.",
  },
  {
    city: "Islamabad",
    country: "Pakistan",
    examZone: "Zone 4",
    recommendedVariant: "Variant 2",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 4 (South Asia) — Paper Variant 2.",
  },
  {
    city: "Dubai",
    country: "United Arab Emirates",
    examZone: "Zone 4",
    recommendedVariant: "Variant 2",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 4 (UAE) — Paper Variant 2.",
  },
  {
    city: "Abu Dhabi",
    country: "United Arab Emirates",
    examZone: "Zone 4",
    recommendedVariant: "Variant 2",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 4 (UAE) — Paper Variant 2.",
  },
  {
    city: "Riyadh",
    country: "Saudi Arabia",
    examZone: "Zone 3",
    recommendedVariant: "Variant 1",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 3 (Middle East) — Paper Variant 1.",
  },
  {
    city: "Doha",
    country: "Qatar",
    examZone: "Zone 3",
    recommendedVariant: "Variant 1",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 3 (Middle East) — Paper Variant 1.",
  },
  {
    city: "London",
    country: "United Kingdom",
    examZone: "Zone 3",
    recommendedVariant: "Variant 1",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 3 (UK/Europe) — Paper Variant 1.",
  },
  {
    city: "Manchester",
    country: "United Kingdom",
    examZone: "Zone 3",
    recommendedVariant: "Variant 1",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 3 (UK/Europe) — Paper Variant 1.",
  },
  {
    city: "Singapore",
    country: "Singapore",
    examZone: "Zone 5",
    recommendedVariant: "Variant 3",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 5 (Asia-Pacific) — Paper Variant 3.",
  },
  {
    city: "Kuala Lumpur",
    country: "Malaysia",
    examZone: "Zone 5",
    recommendedVariant: "Variant 3",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 5 (Asia-Pacific) — Paper Variant 3.",
  },
  {
    city: "Hong Kong",
    country: "Hong Kong",
    examZone: "Zone 5",
    recommendedVariant: "Variant 3",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 5 (East Asia) — Paper Variant 3.",
  },
  {
    city: "Mumbai",
    country: "India",
    examZone: "Zone 4",
    recommendedVariant: "Variant 2",
    isIndiaFebMarchEligible: true,
    regionNote: "Cambridge Zone 4 (India) — Variant 2 & Feb/March series eligible.",
  },
  {
    city: "New Delhi",
    country: "India",
    examZone: "Zone 4",
    recommendedVariant: "Variant 2",
    isIndiaFebMarchEligible: true,
    regionNote: "Cambridge Zone 4 (India) — Variant 2 & Feb/March series eligible.",
  },
  {
    city: "Bengaluru",
    country: "India",
    examZone: "Zone 4",
    recommendedVariant: "Variant 2",
    isIndiaFebMarchEligible: true,
    regionNote: "Cambridge Zone 4 (India) — Variant 2 & Feb/March series eligible.",
  },
  {
    city: "Cairo",
    country: "Egypt",
    examZone: "Zone 3",
    recommendedVariant: "Variant 1",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 3 (North Africa) — Paper Variant 1.",
  },
  {
    city: "Nairobi",
    country: "Kenya",
    examZone: "Zone 3",
    recommendedVariant: "Variant 1",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 3 (East Africa) — Paper Variant 1.",
  },
  {
    city: "Dhaka",
    country: "Bangladesh",
    examZone: "Zone 4",
    recommendedVariant: "Variant 2",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 4 (South Asia) — Paper Variant 2.",
  },
  {
    city: "Colombo",
    country: "Sri Lanka",
    examZone: "Zone 4",
    recommendedVariant: "Variant 2",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 4 (South Asia) — Paper Variant 2.",
  },
  {
    city: "Toronto",
    country: "Canada",
    examZone: "Zone 2",
    recommendedVariant: "Variant 1",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 2 (Americas) — Paper Variant 1.",
  },
  {
    city: "New York",
    country: "United States",
    examZone: "Zone 2",
    recommendedVariant: "Variant 1",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 2 (Americas) — Paper Variant 1.",
  },
  {
    city: "Sydney",
    country: "Australia",
    examZone: "Zone 5",
    recommendedVariant: "Variant 3",
    isIndiaFebMarchEligible: false,
    regionNote: "Cambridge Administrative Zone 5 (Oceania) — Paper Variant 3.",
  },
];

export const SCHOOL_SUGGESTIONS_BY_CITY: Record<string, string[]> = {
  Lahore: [
    "Lahore Grammar School (LGS)",
    "Aitchison College",
    "Beaconhouse School System",
    "The City School",
    "Roots Millennium Schools",
    "Private Candidate",
  ],
  Karachi: [
    "Karachi Grammar School",
    "Nixor College",
    "Cedar College",
    "The Lyceum",
    "Beaconhouse School System",
    "Private Candidate",
  ],
  Islamabad: [
    "Roots International Schools",
    "Beaconhouse Margalla Campus",
    "Froebel's International School",
    "The City School Capital Campus",
    "Westminster Academy",
    "Private Candidate",
  ],
  Dubai: [
    "Dubai College",
    "Jumeirah College",
    "Repton School Dubai",
    "GEMS Wellington International School",
    "Dubai British School",
    "Private Candidate",
  ],
  "Abu Dhabi": [
    "The British School Al Khubairat",
    "Brighton College Abu Dhabi",
    "Cranleigh Abu Dhabi",
    "Repton School Abu Dhabi",
    "Private Candidate",
  ],
  Riyadh: [
    "British International School Riyadh",
    "King Faisal School",
    "Reigate Grammar School Riyadh",
    "SEK International School Riyadh",
    "Private Candidate",
  ],
  Doha: [
    "Doha College",
    "Sherborne Qatar",
    "Park House English School",
    "Newton British School",
    "Private Candidate",
  ],
  London: [
    "Westminster School",
    "St Paul's School",
    "King's College School Wimbledon",
    "Harris Westminster Sixth Form",
    "Private Candidate",
  ],
  Manchester: [
    "The Manchester Grammar School",
    "Withington Girls' School",
    "Loreto Sixth Form College",
    "Xaverian College",
    "Private Candidate",
  ],
  Singapore: [
    "Raffles Institution",
    "Hwa Chong Institution",
    "Tanglin Trust School",
    "Dulwich College Singapore",
    "Private Candidate",
  ],
  "Kuala Lumpur": [
    "Garden International School",
    "Alice Smith School",
    "Kolej Tuanku Ja'afar",
    "Sunway College",
    "Private Candidate",
  ],
  "Hong Kong": [
    "Harrow International School Hong Kong",
    "King George V School",
    "Yew Chung International School",
    "Diocesan Boys' School",
    "Private Candidate",
  ],
  Mumbai: [
    "Dhirubhai Ambani International School",
    "Cathedral & John Connon School",
    "Oberoi International School",
    "BD Somani International School",
    "Private Candidate",
  ],
  "New Delhi": [
    "The British School New Delhi",
    "Pathways World School",
    "Sanskriti School",
    "Vasant Valley School",
    "Private Candidate",
  ],
  Bengaluru: [
    "Inventure Academy",
    "The International School Bangalore (TISB)",
    "Greenwood High International School",
    "Indus International School",
    "Private Candidate",
  ],
  Cairo: [
    "The British International School in Cairo",
    "New Cairo British International School",
    "Maadi British International School",
    "Malvern College Egypt",
    "Private Candidate",
  ],
  Nairobi: [
    "Brookhouse School",
    "Braeburn School",
    "Peponi School",
    "Hillcrest International Schools",
    "Private Candidate",
  ],
  Dhaka: [
    "Scholastica",
    "Sunnydale School",
    "Mastermind School",
    "Maple Leaf International School",
    "Private Candidate",
  ],
  Colombo: [
    "The British School in Colombo",
    "Colombo International School",
    "Elizabeth Moir School",
    "Lyceum International School",
    "Private Candidate",
  ],
  Toronto: [
    "Upper Canada College",
    "Havergal College",
    "Branksome Hall",
    "Toronto French School",
    "Private Candidate",
  ],
  "New York": [
    "British International School of New York",
    "Nord Anglia International School",
    "Dwight School",
    "Private Candidate",
  ],
  Sydney: [
    "Sydney Grammar School",
    "Cranbrook School",
    "SCEGGS Darlinghurst",
    "Redlands",
    "Private Candidate",
  ],
};

export const SYLLABUS_CATALOG: SyllabusCatalogEntry[] = [
  {
    id: "caie-alevel",
    name: "CAIE AS & A-Level",
    board: "Cambridge International",
    shortName: "CAIE A-Level",
    description: "Cambridge Assessment International Education AS & A-Level (9700 series).",
    subjects: [
      {
        code: "9709",
        name: "Mathematics",
        syllabus_topics: [
          "Pure Mathematics 1 (P1)",
          "Pure Mathematics 3 (P3)",
          "Mechanics (P4)",
          "Probability & Statistics 1 (P5)",
        ],
      },
      {
        code: "9702",
        name: "Physics",
        syllabus_topics: [
          "Physical quantities and units",
          "Kinematics & Dynamics",
          "Forces, density and pressure",
          "Work, energy and power",
          "Waves & Superposition",
          "Electricity & D.C. circuits",
          "Thermal physics & Ideal gases",
          "Oscillations & Simple Harmonic Motion",
          "Electric & Magnetic fields",
          "Quantum physics & Nuclear physics",
        ],
      },
      {
        code: "9701",
        name: "Chemistry",
        syllabus_topics: [
          "Atoms, molecules and stoichiometry",
          "Atomic structure & Chemical bonding",
          "Chemical energetics & Electrochemistry",
          "Equilibria & Reaction kinetics",
          "Inorganic Chemistry (Groups 2 & 17)",
          "Organic Chemistry & Synthesis",
          "Analysis (IR, Mass Spec, NMR)",
        ],
      },
      {
        code: "9700",
        name: "Biology",
        syllabus_topics: [
          "Cell structure & Biological molecules",
          "Enzymes & Cell membranes",
          "Mitotic cell cycle & Nucleic acids",
          "Transport in plants & mammals",
          "Gas exchange & Infectious diseases",
          "Energy, respiration & Photosynthesis",
          "Homeostasis, Coordination & Genetics",
        ],
      },
      {
        code: "9618",
        name: "Computer Science",
        syllabus_topics: [
          "Theory Fundamentals (P1)",
          "Fundamental Problem-solving & Programming (P2)",
          "Advanced Theory (P3)",
          "Further Problem-solving & Programming Skills (P4)",
        ],
      },
      {
        code: "9231",
        name: "Further Mathematics",
        syllabus_topics: [
          "Further Pure Mathematics 1",
          "Further Pure Mathematics 2",
          "Further Mechanics",
          "Further Probability & Statistics",
        ],
      },
      {
        code: "9706",
        name: "Accounting",
        syllabus_topics: [
          "Financial Accounting (AS & A Level)",
          "Cost and Management Accounting",
          "Partnership & Limited Company Accounts",
          "Budgeting, Variance & Investment Appraisal",
        ],
      },
      {
        code: "9708",
        name: "Economics",
        syllabus_topics: [
          "Basic Economic Ideas & Resource Allocation",
          "The Price System & Microeconomy",
          "Government Microeconomic Intervention",
          "The Macroeconomy & International Economic Issues",
        ],
      },
      {
        code: "9609",
        name: "Business",
        syllabus_topics: [
          "Business & its Environment",
          "Human Resource Management",
          "Marketing & Operations Management",
          "Finance, Accounting & Strategic Management",
        ],
      },
      {
        code: "9990",
        name: "Psychology",
        syllabus_topics: [
          "Research Methods & Issues and Debates",
          "Biological Approach",
          "Cognitive Approach",
          "Learning & Social Approaches",
          "Clinical, Consumer, Health & Organisational Psychology",
        ],
      },
      {
        code: "9699",
        name: "Sociology",
        syllabus_topics: [
          "Socialisation, Identity & Research Methods",
          "The Family & Social Stratification",
          "Education & Globalisation",
          "Media & Religion",
        ],
      },
    ],
  },
  {
    id: "caie-igcse",
    name: "CAIE IGCSE / O-Level",
    board: "Cambridge International",
    shortName: "CAIE IGCSE",
    description: "Cambridge IGCSE & O-Level core extended and international syllabuses.",
    subjects: [
      {
        code: "0580",
        name: "Mathematics",
        syllabus_topics: [
          "Number & Algebra",
          "Coordinate Geometry & Graphs",
          "Geometry & Mensuration",
          "Trigonometry & Vectors",
          "Probability & Statistics",
        ],
      },
      {
        code: "0625",
        name: "Physics",
        syllabus_topics: [
          "Motion, forces and energy",
          "Thermal physics",
          "Waves & Light",
          "Electricity and magnetism",
          "Nuclear & Space physics",
        ],
      },
      {
        code: "0620",
        name: "Chemistry",
        syllabus_topics: [
          "States of matter & Atomic structure",
          "Stoichiometry & Electrochemistry",
          "Chemical energetics & Reactions",
          "Acids, bases, salts & Periodic Table",
          "Organic chemistry & Experimental techniques",
        ],
      },
      {
        code: "0610",
        name: "Biology",
        syllabus_topics: [
          "Characteristics & Classification of organisms",
          "Organisation & Movement into cells",
          "Biological molecules & Enzymes",
          "Plant & Human nutrition, Transport & Respiration",
          "Inheritance, Variation & Ecology",
        ],
      },
      {
        code: "0478",
        name: "Computer Science",
        syllabus_topics: [
          "Data representation & Transmission",
          "Hardware, Software & Logic gates",
          "Algorithm design & Problem-solving",
          "Programming & Databases",
        ],
      },
      {
        code: "0455",
        name: "Economics",
        syllabus_topics: [
          "The basic economic problem",
          "Allocation of resources",
          "Microeconomic decision makers",
          "Government & the macroeconomy",
          "International trade & globalisation",
        ],
      },
      {
        code: "0450",
        name: "Business Studies",
        syllabus_topics: [
          "Understanding business activity",
          "People in business",
          "Marketing & Operations management",
          "Financial information & decisions",
        ],
      },
      {
        code: "0500",
        name: "First Language English",
        syllabus_topics: [
          "Reading comprehension & Summary",
          "Writer's effect & Language analysis",
          "Directed writing",
          "Descriptive & Narrative composition",
        ],
      },
    ],
  },
  {
    id: "edexcel-ial",
    name: "Pearson Edexcel IAL",
    board: "Pearson Edexcel",
    shortName: "Edexcel IAL",
    description: "Pearson Edexcel International Advanced Level modular qualifications.",
    subjects: [
      {
        code: "WMA11",
        name: "Mathematics (Pure P1–P4 / M1 / S1)",
        syllabus_topics: [
          "Algebra & Functions (WMA11)",
          "Coordinate Geometry & Sequences",
          "Trigonometry & Calculus (WMA12–WMA14)",
          "Mechanics & Statistics Units",
        ],
      },
      {
        code: "WPH11",
        name: "Physics",
        syllabus_topics: [
          "Mechanics & Materials (WPH11)",
          "Waves & Electricity (WPH12)",
          "Further Mechanics, Fields & Particles (WPH14)",
          "Thermodynamics, Radiation & Cosmology (WPH15)",
        ],
      },
      {
        code: "WCH11",
        name: "Chemistry",
        syllabus_topics: [
          "Structure, Bonding & Alkanes (WCH11)",
          "Energetics, Group Chemistry & Alcohols (WCH12)",
          "Rates, Equilibria & Organic Synthesis (WCH14)",
          "Transition Metals & Organic Nitrogen (WCH15)",
        ],
      },
      {
        code: "WBI11",
        name: "Biology",
        syllabus_topics: [
          "Molecules, Diet, Transport & Health (WBI11)",
          "Cells, Development, Biodiversity & Conservation (WBI12)",
          "Energy, Environment, Microbiology & Immunity (WBI14)",
          "Respiration, Internal Environment & Coordination (WBI15)",
        ],
      },
      {
        code: "WEC11",
        name: "Economics",
        syllabus_topics: [
          "Markets in Action (WEC11)",
          "Macroeconomic Performance & Policy (WEC12)",
          "Business Behaviour (WEC13)",
          "Developments in the Global Economy (WEC14)",
        ],
      },
      {
        code: "WBS11",
        name: "Business",
        syllabus_topics: [
          "Marketing & People (WBS11)",
          "Managing Business Activities (WBS12)",
          "Business Decisions & Strategy (WBS13)",
          "Global Business (WBS14)",
        ],
      },
    ],
  },
  {
    id: "oxford-aqa",
    name: "OxfordAQA International A-Level",
    board: "OxfordAQA",
    shortName: "OxfordAQA IAL",
    description: "Oxford International AQA Examinations AS & A-Level qualifications.",
    subjects: [
      {
        code: "9660",
        name: "Mathematics",
        syllabus_topics: [
          "Pure Mathematics (P1 & P2)",
          "Pure, Statistics & Mechanics (PSM1)",
          "Further Calculus & Differential Equations",
          "Hypothesis Testing & Kinematics",
        ],
      },
      {
        code: "9630",
        name: "Physics",
        syllabus_topics: [
          "Mechanics, Materials & Atoms",
          "Electricity, Waves & Particles",
          "Fields & Their Consequences",
          "Energy & Nuclear Physics",
        ],
      },
      {
        code: "9620",
        name: "Chemistry",
        syllabus_topics: [
          "Inorganic & Physical Chemistry (AS)",
          "Organic & Physical Chemistry (AS)",
          "Inorganic & Physical Chemistry (A2)",
          "Organic & Physical Chemistry (A2)",
        ],
      },
      {
        code: "9610",
        name: "Biology",
        syllabus_topics: [
          "Core Principles of Biology",
          "Biological Systems & Disease",
          "Populations & Genes",
          "Control in Cells & Organisms",
        ],
      },
    ],
  },
];

function formatUtcDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function toUtcMidnight(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function firstWeekdayOnOrAfter(year: number, monthIndexZeroBased: number, day: number): Date {
  const d = new Date(Date.UTC(year, monthIndexZeroBased, day));
  const dow = d.getUTCDay();
  if (dow === 0) return addUtcDays(d, 1); // Sunday -> Monday
  if (dow === 6) return addUtcDays(d, 2); // Saturday -> Monday
  return d;
}

export function resolveExamZoneForCity(city: string): {
  zone: string;
  variant: PaperVariant;
  regionNote: string;
  matchedCity?: CityOption;
} {
  const normalized = city.trim().toLowerCase();
  if (!normalized) {
    return {
      zone: "Zone 4",
      variant: "Variant 2",
      regionNote: "Default international zone (Zone 4, Variant 2). Select your city to auto-resolve.",
    };
  }

  const exact = CITY_CATALOG.find((c) => c.city.toLowerCase() === normalized);
  if (exact) {
    return {
      zone: exact.examZone,
      variant: exact.recommendedVariant,
      regionNote: exact.regionNote,
      matchedCity: exact,
    };
  }

  const partial = CITY_CATALOG.find(
    (c) => c.city.toLowerCase().includes(normalized) || normalized.includes(c.city.toLowerCase()),
  );
  if (partial) {
    return {
      zone: partial.examZone,
      variant: partial.recommendedVariant,
      regionNote: partial.regionNote,
      matchedCity: partial,
    };
  }

  return {
    zone: "Zone 4",
    variant: "Variant 2",
    regionNote: `Custom city (${city.trim()}) — defaulted to Zone 4, Variant 2. Verify with your exam centre.`,
  };
}

export function getSchoolsForCity(city: string): string[] {
  const normalized = city.trim().toLowerCase();
  if (!normalized) {
    return ["Private Candidate"];
  }

  for (const [key, schools] of Object.entries(SCHOOL_SUGGESTIONS_BY_CITY)) {
    if (key.toLowerCase() === normalized) {
      return schools.includes("Private Candidate")
        ? schools.slice()
        : [...schools, "Private Candidate"];
    }
  }

  return ["Private Candidate"];
}

export function getSyllabusById(id: string): SyllabusCatalogEntry {
  const found = SYLLABUS_CATALOG.find((s) => s.id === id) ?? SYLLABUS_CATALOG[0];
  if (!found) {
    throw new Error("SYLLABUS_CATALOG must contain at least one entry");
  }
  return found;
}

interface RawSessionTemplate {
  sessionLabel: string;
  startDate: Date;
  windowLengthDays: number;
  regLeadDays: number;
  lateLeadDays: number;
  resultsOffsetDays: number;
  isAvailable: boolean;
  availabilityNote: string;
}

function buildSessionsForYear(
  syllabusId: SyllabusId,
  year: number,
  cityInfo: ReturnType<typeof resolveExamZoneForCity>,
): RawSessionTemplate[] {
  const isIndia = cityInfo.matchedCity?.isIndiaFebMarchEligible ?? false;
  const cityLabel = cityInfo.matchedCity?.city ?? "your region";

  if (syllabusId === "caie-alevel" || syllabusId === "caie-igcse") {
    return [
      {
        sessionLabel: `Feb/March ${year}`,
        startDate: firstWeekdayOnOrAfter(year, 1, 15),
        windowLengthDays: 31,
        regLeadDays: 82,
        lateLeadDays: 55,
        resultsOffsetDays: 95,
        isAvailable: isIndia,
        availabilityNote: isIndia
          ? `Available in ${cityLabel} (${cityInfo.zone}, India Feb/March series).`
          : `Zone 4 India-only series — not offered in ${cityLabel}. Use May/June or Oct/Nov.`,
      },
      {
        sessionLabel: `May/June ${year}`,
        startDate: firstWeekdayOnOrAfter(year, 4, 3),
        windowLengthDays: 39,
        regLeadDays: 71,
        lateLeadDays: 47,
        resultsOffsetDays: 101,
        isAvailable: true,
        availabilityNote: `Main international sitting for ${cityInfo.zone} (${cityInfo.variant}).`,
      },
      {
        sessionLabel: `Oct/Nov ${year}`,
        startDate: firstWeekdayOnOrAfter(year, 9, 4),
        windowLengthDays: 40,
        regLeadDays: 68,
        lateLeadDays: 44,
        resultsOffsetDays: 98,
        isAvailable: true,
        availabilityNote: `Autumn international sitting for ${cityInfo.zone} (${cityInfo.variant}).`,
      },
    ];
  }

  if (syllabusId === "edexcel-ial") {
    return [
      {
        sessionLabel: `Jan ${year}`,
        startDate: firstWeekdayOnOrAfter(year, 0, 8),
        windowLengthDays: 18,
        regLeadDays: 80,
        lateLeadDays: 52,
        resultsOffsetDays: 56,
        isAvailable: true,
        availabilityNote: "Pearson Edexcel IAL January modular sitting.",
      },
      {
        sessionLabel: `May/June ${year}`,
        startDate: firstWeekdayOnOrAfter(year, 4, 7),
        windowLengthDays: 42,
        regLeadDays: 77,
        lateLeadDays: 49,
        resultsOffsetDays: 98,
        isAvailable: true,
        availabilityNote: "Pearson Edexcel IAL Summer modular sitting.",
      },
      {
        sessionLabel: `Oct/Nov ${year}`,
        startDate: firstWeekdayOnOrAfter(year, 9, 7),
        windowLengthDays: 24,
        regLeadDays: 65,
        lateLeadDays: 40,
        resultsOffsetDays: 92,
        isAvailable: true,
        availabilityNote: "Pearson Edexcel IAL October modular sitting.",
      },
    ];
  }

  // oxford-aqa
  return [
    {
      sessionLabel: `Jan ${year}`,
      startDate: firstWeekdayOnOrAfter(year, 0, 6),
      windowLengthDays: 19,
      regLeadDays: 78,
      lateLeadDays: 50,
      resultsOffsetDays: 58,
      isAvailable: true,
      availabilityNote: "OxfordAQA International A-Level January sitting.",
    },
    {
      sessionLabel: `May/June ${year}`,
      startDate: firstWeekdayOnOrAfter(year, 4, 11),
      windowLengthDays: 38,
      regLeadDays: 74,
      lateLeadDays: 46,
      resultsOffsetDays: 94,
      isAvailable: true,
      availabilityNote: "OxfordAQA International A-Level May/June sitting.",
    },
  ];
}

function computeRecommendedWeeklyPapers(daysUntilExam: number): number {
  if (daysUntilExam <= 45) return 6;
  if (daysUntilExam <= 90) return 5;
  if (daysUntilExam <= 150) return 4;
  if (daysUntilExam <= 240) return 3;
  return 2;
}

export function getEligibleExamSessions({
  syllabusId,
  city,
  referenceDate = new Date(),
}: {
  syllabusId: SyllabusId | string;
  city: string;
  referenceDate?: Date;
}): ExamSessionCalculation[] {
  const resolvedSyllabus = getSyllabusById(syllabusId).id;
  const cityInfo = resolveExamZoneForCity(city);
  const refMidnight = toUtcMidnight(referenceDate);
  const baseYear = refMidnight.getUTCFullYear();

  const rawSessions: RawSessionTemplate[] = [
    ...buildSessionsForYear(resolvedSyllabus, baseYear, cityInfo),
    ...buildSessionsForYear(resolvedSyllabus, baseYear + 1, cityInfo),
    ...buildSessionsForYear(resolvedSyllabus, baseYear + 2, cityInfo),
  ];

  // Keep upcoming sessions whose start date is in the future (or >= referenceDate),
  // capped to a practical 6-session horizon.
  const upcoming = rawSessions
    .filter((s) => s.startDate.getTime() >= refMidnight.getTime())
    .slice(0, 6);

  // Nearest realistic (available) session >= 60 days ahead
  const recommendedIndex = upcoming.findIndex((s) => {
    const days = Math.ceil((s.startDate.getTime() - refMidnight.getTime()) / (1000 * 60 * 60 * 24));
    return s.isAvailable && days >= 60;
  });

  const fallbackIndex = upcoming.findIndex((s) => s.isAvailable);
  const chosenRecommendedIndex =
    recommendedIndex >= 0 ? recommendedIndex : fallbackIndex >= 0 ? fallbackIndex : 0;

  return upcoming.map((s, idx) => {
    const daysUntilExam = Math.max(
      0,
      Math.ceil((s.startDate.getTime() - refMidnight.getTime()) / (1000 * 60 * 60 * 24)),
    );
    const weeksUntilExam = Math.max(1, Math.ceil(daysUntilExam / 7));

    return {
      sessionLabel: s.sessionLabel,
      examStartDate: formatUtcDate(s.startDate),
      examEndDate: formatUtcDate(addUtcDays(s.startDate, s.windowLengthDays)),
      registrationDeadline: formatUtcDate(addUtcDays(s.startDate, -s.regLeadDays)),
      lateEntryDeadline: formatUtcDate(addUtcDays(s.startDate, -s.lateLeadDays)),
      mockReadinessDate: formatUtcDate(addUtcDays(s.startDate, -42)),
      resultsReleaseDate: formatUtcDate(addUtcDays(s.startDate, s.resultsOffsetDays)),
      zoneLabel: cityInfo.zone,
      recommendedVariant: cityInfo.variant,
      isRecommended: idx === chosenRecommendedIndex,
      availabilityNote: s.availabilityNote,
      daysUntilExam,
      weeksUntilExam,
      recommendedWeeklyPapers: computeRecommendedWeeklyPapers(daysUntilExam),
    };
  });
}

export function calculateExamSessionDates({
  syllabusId,
  city,
  examSession,
  referenceDate = new Date(),
}: {
  syllabusId: SyllabusId | string;
  city: string;
  examSession?: string;
  referenceDate?: Date;
}): ExamSessionCalculation {
  const sessions = getEligibleExamSessions({ syllabusId, city, referenceDate });
  if (examSession) {
    const normalized = examSession.trim().toLowerCase();
    const matched = sessions.find((s) => s.sessionLabel.toLowerCase() === normalized);
    if (matched) return matched;
  }

  const chosen = sessions.find((s) => s.isRecommended) ?? sessions[0];
  if (!chosen) {
    throw new Error("Unable to resolve an upcoming exam session");
  }
  return chosen;
}
