import { describe, it, expect } from "vitest";
import {
  CITY_CATALOG,
  SCHOOL_SUGGESTIONS_BY_CITY,
  SYLLABUS_CATALOG,
  calculateExamSessionDates,
  getEligibleExamSessions,
  getSchoolsForCity,
  getSyllabusById,
  resolveExamZoneForCity,
} from "./examSchedule.js";

describe("shared/examSchedule", () => {
  it("contains all 22 required cities with valid zones and variants", () => {
    const expectedCities = [
      "Lahore",
      "Karachi",
      "Islamabad",
      "Dubai",
      "Abu Dhabi",
      "Riyadh",
      "Doha",
      "London",
      "Manchester",
      "Singapore",
      "Kuala Lumpur",
      "Hong Kong",
      "Mumbai",
      "New Delhi",
      "Bengaluru",
      "Cairo",
      "Nairobi",
      "Dhaka",
      "Colombo",
      "Toronto",
      "New York",
      "Sydney",
    ];

    const catalogNames = new Set(CITY_CATALOG.map((c) => c.city));
    for (const city of expectedCities) {
      expect(catalogNames.has(city)).toBe(true);
    }

    for (const entry of CITY_CATALOG) {
      expect(entry.country.length).toBeGreaterThan(0);
      expect(entry.examZone).toMatch(/^Zone [1-5]$/);
      expect(["Variant 1", "Variant 2", "Variant 3"]).toContain(entry.recommendedVariant);
      expect(typeof entry.isIndiaFebMarchEligible).toBe("boolean");
    }
  });

  it("resolves exam zone & variant for known and unknown cities", () => {
    const lahore = resolveExamZoneForCity("  lahore ");
    expect(lahore.zone).toBe("Zone 4");
    expect(lahore.variant).toBe("Variant 2");
    expect(lahore.matchedCity?.country).toBe("Pakistan");
    expect(lahore.matchedCity?.isIndiaFebMarchEligible).toBe(false);

    const london = resolveExamZoneForCity("London");
    expect(london.zone).toBe("Zone 3");
    expect(london.variant).toBe("Variant 1");

    const singapore = resolveExamZoneForCity("Singapore");
    expect(singapore.zone).toBe("Zone 5");
    expect(singapore.variant).toBe("Variant 3");

    const toronto = resolveExamZoneForCity("Toronto");
    expect(toronto.zone).toBe("Zone 2");
    expect(toronto.variant).toBe("Variant 1");

    const mumbai = resolveExamZoneForCity("Mumbai");
    expect(mumbai.zone).toBe("Zone 4");
    expect(mumbai.matchedCity?.isIndiaFebMarchEligible).toBe(true);

    const custom = resolveExamZoneForCity("Timbuktu");
    expect(custom.zone).toBe("Zone 4");
    expect(custom.variant).toBe("Variant 2");
    expect(custom.matchedCity).toBeUndefined();
  });

  it("returns curated school suggestions plus Private Candidate", () => {
    for (const city of Object.keys(SCHOOL_SUGGESTIONS_BY_CITY)) {
      const schools = getSchoolsForCity(city);
      expect(schools.length).toBeGreaterThan(1);
      expect(schools).toContain("Private Candidate");
    }

    expect(getSchoolsForCity("dubai")).toContain("Dubai College");
    expect(getSchoolsForCity("Unknown City")).toEqual(["Private Candidate"]);
    expect(getSchoolsForCity("")).toEqual(["Private Candidate"]);
  });

  it("exposes all 4 syllabuses with required subject codes and topics", () => {
    expect(SYLLABUS_CATALOG.map((s) => s.id)).toEqual([
      "caie-alevel",
      "caie-igcse",
      "edexcel-ial",
      "oxford-aqa",
    ]);

    const caieAL = getSyllabusById("caie-alevel");
    expect(caieAL.subjects.map((s) => s.code)).toEqual([
      "9709",
      "9702",
      "9701",
      "9700",
      "9618",
      "9231",
      "9706",
      "9708",
      "9609",
      "9990",
      "9699",
    ]);

    const igcse = getSyllabusById("caie-igcse");
    expect(igcse.subjects.map((s) => s.code)).toEqual([
      "0580",
      "0625",
      "0620",
      "0610",
      "0478",
      "0455",
      "0450",
      "0500",
    ]);

    const edexcel = getSyllabusById("edexcel-ial");
    expect(edexcel.subjects.map((s) => s.code)).toEqual([
      "WMA11",
      "WPH11",
      "WCH11",
      "WBI11",
      "WEC11",
      "WBS11",
    ]);

    const aqa = getSyllabusById("oxford-aqa");
    expect(aqa.subjects.map((s) => s.code)).toEqual(["9660", "9630", "9620", "9610"]);

    for (const syl of SYLLABUS_CATALOG) {
      for (const sub of syl.subjects) {
        expect(sub.name.length).toBeGreaterThan(0);
        expect(sub.syllabus_topics.length).toBeGreaterThan(0);
      }
    }

    // Fallback for unknown syllabus id
    expect(getSyllabusById("non-existent").id).toBe("caie-alevel");
  });

  it("computes eligible CAIE sessions and recommends May/June 2027 for non-India cities in Nov 2026", () => {
    const ref = new Date("2026-11-28T00:00:00Z");
    const sessions = getEligibleExamSessions({
      syllabusId: "caie-alevel",
      city: "Lahore",
      referenceDate: ref,
    });

    expect(sessions.length).toBe(6);
    expect(sessions[0]?.sessionLabel).toBe("Feb/March 2027");
    expect(sessions[0]?.isRecommended).toBe(false);
    expect(sessions[0]?.availabilityNote).toContain("India-only");

    const mayJune = sessions.find((s) => s.sessionLabel === "May/June 2027");
    expect(mayJune).toBeDefined();
    if (!mayJune) throw new Error("Expected May/June 2027 session");
    expect(mayJune.isRecommended).toBe(true);
    expect(mayJune.examStartDate).toBe("2027-05-03");
    expect(mayJune.examEndDate).toBe("2027-06-11");
    expect(mayJune.registrationDeadline).toBe("2027-02-21");
    expect(mayJune.mockReadinessDate).toBe("2027-03-22");
    expect(mayJune.resultsReleaseDate).toBe("2027-08-12");
    expect(mayJune.zoneLabel).toBe("Zone 4");
    expect(mayJune.recommendedVariant).toBe("Variant 2");
    expect(mayJune.daysUntilExam).toBeGreaterThanOrEqual(60);

    for (const s of sessions) {
      expect(s.examStartDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.examEndDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.registrationDeadline).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.lateEntryDeadline).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.mockReadinessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.resultsReleaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.weeksUntilExam).toBeGreaterThanOrEqual(1);
      expect(s.recommendedWeeklyPapers).toBeGreaterThanOrEqual(2);
    }
  });

  it("recommends Feb/March 2027 for India cities when >= 60 days ahead", () => {
    const ref = new Date("2026-11-28T00:00:00Z");
    const calc = calculateExamSessionDates({
      syllabusId: "caie-alevel",
      city: "Mumbai",
      referenceDate: ref,
    });

    expect(calc.sessionLabel).toBe("Feb/March 2027");
    expect(calc.isRecommended).toBe(true);
    expect(calc.zoneLabel).toBe("Zone 4");
    expect(calc.availabilityNote).toContain("Mumbai");
  });

  it("handles Edexcel IAL and OxfordAQA session schedules and explicit session selection", () => {
    const ref = new Date("2026-11-28T00:00:00Z");

    const edexcelSessions = getEligibleExamSessions({
      syllabusId: "edexcel-ial",
      city: "Dubai",
      referenceDate: ref,
    });
    expect(edexcelSessions.slice(0, 3).map((s) => s.sessionLabel)).toEqual([
      "Jan 2027",
      "May/June 2027",
      "Oct/Nov 2027",
    ]);
    // Jan 2027 is < 60 days from Nov 28, 2026 so May/June 2027 is recommended
    expect(edexcelSessions[0]?.isRecommended).toBe(false);
    expect(edexcelSessions[1]?.isRecommended).toBe(true);

    const aqaSessions = getEligibleExamSessions({
      syllabusId: "oxford-aqa",
      city: "London",
      referenceDate: ref,
    });
    expect(aqaSessions.slice(0, 4).map((s) => s.sessionLabel)).toEqual([
      "Jan 2027",
      "May/June 2027",
      "Jan 2028",
      "May/June 2028",
    ]);
    expect(aqaSessions[1]?.isRecommended).toBe(true);

    const explicit = calculateExamSessionDates({
      syllabusId: "caie-igcse",
      city: "Singapore",
      examSession: "Oct/Nov 2027",
      referenceDate: ref,
    });
    expect(explicit.sessionLabel).toBe("Oct/Nov 2027");
    expect(explicit.zoneLabel).toBe("Zone 5");
    expect(explicit.recommendedVariant).toBe("Variant 3");
  });
});
