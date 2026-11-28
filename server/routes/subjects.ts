import { Hono } from "hono";
import { z } from "zod";
import { authMiddleware, getAuthenticatedUser, type AuthContext } from "../middleware/auth.js";
import { formatErrorEnvelope } from "../lib/errors.js";
import {
  readR2Json,
  shouldUseR2Persistence,
  userDbKey,
  writeR2Json,
} from "../lib/r2DataStore.js";

export const subjectRoutes = new Hono<AuthContext>();

subjectRoutes.use("*", authMiddleware);

export interface SubjectRecord {
  id: string;
  user_id: string;
  code: string;
  name: string;
  syllabus_topics: string[];
  created_at: string;
  updated_at: string;
}

// In-memory store when R2 persistence is not configured (e.g. local dev/tests)
export const devSubjectsStore = new Map<string, SubjectRecord[]>();

export const DEFAULT_CAMBRIDGE_TEMPLATES = [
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
    code: "9702",
    name: "Physics",
    syllabus_topics: [
      "Physical quantities and units",
      "Kinematics & Dynamics",
      "Forces, density and pressure",
      "Work, energy and power",
      "Deformation of solids",
      "Waves & Superposition",
      "Electricity & D.C. circuits",
      "Particle physics",
      "Circular motion & Gravitation",
      "Thermal physics & Ideal gases",
      "Oscillations & Simple Harmonic Motion",
      "Electric & Magnetic fields",
      "Capacitance & Induction",
      "Quantum physics & Nuclear physics",
      "Medical physics & Astronomy",
    ],
  },
  {
    code: "9701",
    name: "Chemistry",
    syllabus_topics: [
      "Atoms, molecules and stoichiometry",
      "Atomic structure",
      "Chemical bonding",
      "States of matter",
      "Chemical energetics",
      "Electrochemistry",
      "Equilibria",
      "Reaction kinetics",
      "Inorganic Chemistry (Groups 2 & 17, Nitrogen/Sulfur)",
      "Organic Chemistry (Hydrocarbons, Halogenoalkanes, Alcohols, Carbonyls, Carboxylics)",
      "Analysis (Infrared, Mass Spectrometry, NMR)",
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
    code: "9609",
    name: "Business",
    syllabus_topics: [
      "Business & its Environment",
      "Human Resource Management",
      "Marketing & Operations Management",
      "Finance, Accounting & Strategic Management",
    ],
  },
];

const CreateSubjectSchema = z.object({
  code: z.string().min(1, "Subject code is required"),
  name: z.string().min(1, "Subject name is required"),
  syllabus_topics: z.array(z.string()).default([]),
});

export async function listUserSubjects(userId: string): Promise<SubjectRecord[]> {
  if (shouldUseR2Persistence()) {
    const list = await readR2Json<SubjectRecord[]>(userDbKey(userId, "subjects.json"), []);
    devSubjectsStore.set(userId, list);
    return list;
  }
  return devSubjectsStore.get(userId) ?? [];
}

export async function saveUserSubjects(userId: string, list: SubjectRecord[]): Promise<void> {
  devSubjectsStore.set(userId, list);
  await writeR2Json(userDbKey(userId, "subjects.json"), list);
}

/**
 * GET /api/subjects
 * Lists subjects for the authenticated user
 */
subjectRoutes.get("/", async (c) => {
  const user = getAuthenticatedUser(c);
  const subjects = await listUserSubjects(user.id);
  return c.json({
    subjects: subjects.slice().sort((a, b) => a.code.localeCompare(b.code)),
  });
});

/**
 * POST /api/subjects
 * Creates a new subject
 */
subjectRoutes.post("/", async (c) => {
  const user = getAuthenticatedUser(c);
  const rawBody = await c.req.json();
  const body = CreateSubjectSchema.parse(rawBody);

  const list = (await listUserSubjects(user.id)).slice();
  if (list.some((s) => s.code === body.code)) {
    return c.json(
      formatErrorEnvelope("CONFLICT", `Subject ${body.code} already exists`),
      409,
    );
  }

  const newSubject: SubjectRecord = {
    id: crypto.randomUUID(),
    user_id: user.id,
    code: body.code,
    name: body.name,
    syllabus_topics: body.syllabus_topics,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  list.push(newSubject);
  await saveUserSubjects(user.id, list);

  return c.json({ subject: newSubject }, 201);
});

/**
 * DELETE /api/subjects/:id
 * Deletes a subject
 */
subjectRoutes.delete("/:id", async (c) => {
  const user = getAuthenticatedUser(c);
  const subjectId = c.req.param("id");

  const list = await listUserSubjects(user.id);
  const nextList = list.filter((s) => s.id !== subjectId);
  await saveUserSubjects(user.id, nextList);

  return c.json({ success: true, id: subjectId });
});

/**
 * POST /api/subjects/templates
 * 1-click initialization of standard Cambridge A-Level subjects
 */
subjectRoutes.post("/templates", async (c) => {
  const user = getAuthenticatedUser(c);
  const list = (await listUserSubjects(user.id)).slice();

  for (const tmpl of DEFAULT_CAMBRIDGE_TEMPLATES) {
    if (!list.some((s) => s.code === tmpl.code)) {
      list.push({
        id: crypto.randomUUID(),
        user_id: user.id,
        code: tmpl.code,
        name: tmpl.name,
        syllabus_topics: tmpl.syllabus_topics,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
  }
  await saveUserSubjects(user.id, list);

  return c.json({ subjects: list });
});
