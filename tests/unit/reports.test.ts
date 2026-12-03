import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  MAX_RANGE_DAYS,
  NO_COMPANY,
  NO_LOCATION,
  UNASSIGNED,
  assigneeCompany,
  checklistSummaryCsv,
  clip,
  dailyLogRangeCsv,
  daysBetween,
  isReportKind,
  issueSummaryCsv,
  parseFormat,
  parseRange,
  percent,
  rangeLabel,
  reportFileName,
  summarizeChecklists,
  summarizeDailyLogs,
  summarizeIssues,
  type ChecklistFact,
  type IssueFact,
} from "@/modules/reports/logic";
import { checklistReportPdf, dailyLogReportPdf, issueReportPdf } from "@/modules/reports/pdf";

const TODAY = "2026-11-29";

describe("parseRange", () => {
  it("keeps valid days, drops invalid ones and swaps a reversed range", () => {
    expect(parseRange({ from: "2026-11-01", to: "2026-11-10" }, { today: TODAY })).toEqual({ from: "2026-11-01", to: "2026-11-10" });
    expect(parseRange({ from: "2026-02-30", to: "nope" }, { today: TODAY })).toEqual({ from: null, to: null });
    expect(parseRange({ from: "2026-11-10", to: "2026-11-01" }, { today: TODAY })).toEqual({ from: "2026-11-01", to: "2026-11-10" });
    expect(parseRange({ from: ["2026-11-03", "x"] }, { today: TODAY })).toEqual({ from: "2026-11-03", to: null });
  });
  it("fills a required range with the last 30 days and caps its length", () => {
    expect(parseRange({}, { today: TODAY, required: true })).toEqual({ from: "2026-10-31", to: TODAY });
    expect(parseRange({ to: "2026-11-05" }, { today: TODAY, required: true })).toEqual({ from: "2026-10-07", to: "2026-11-05" });
    expect(parseRange({ from: "2026-11-20" }, { today: TODAY, required: true })).toEqual({ from: "2026-11-20", to: TODAY });
    const long = parseRange({ from: "2020-01-01", to: TODAY }, { today: TODAY, required: true });
    expect(long.to).toBe(TODAY);
    expect(daysBetween(long.from!, long.to!)).toHaveLength(MAX_RANGE_DAYS);
  });
  it("labels ranges", () => {
    expect(rangeLabel({ from: null, to: null })).toBe("All dates");
    expect(rangeLabel({ from: "2026-11-01", to: "2026-11-01" })).toBe("1 Nov 2026");
    expect(rangeLabel({ from: "2026-11-01", to: "2026-11-30" })).toBe("1 Nov 2026 – 30 Nov 2026");
    expect(rangeLabel({ from: "2026-11-01", to: null })).toBe("From 1 Nov 2026");
  });
  it("lists the days of a range", () => {
    expect(daysBetween("2026-02-27", "2026-03-02")).toEqual(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
    expect(daysBetween("2026-03-02", "2026-03-01")).toEqual([]);
  });
});

describe("report kinds and names", () => {
  it("accepts only known reports and formats", () => {
    expect(isReportKind("issues")).toBe(true);
    expect(isReportKind("daily-logs")).toBe(true);
    expect(isReportKind("../etc")).toBe(false);
    expect(parseFormat("pdf")).toBe("pdf");
    expect(parseFormat("xlsx")).toBeNull();
  });
  it("builds safe file names", () => {
    expect(reportFileName({ code: "KLV", name: "Kruger" }, "issues", { from: "2026-11-01", to: "2026-11-30" }, "csv")).toBe("KLV-issue-summary-2026-11-01-to-2026-11-30.csv");
    expect(reportFileName({ code: null, name: "Sabi Sand / Villas" }, "daily-logs", { from: null, to: null }, "pdf")).toBe("Sabi-Sand-Villas-daily-log-range.pdf");
  });
  it("clips long text on a word", () => {
    expect(clip("short", 10)).toBe("short");
    expect(clip("Thatch the  main lodge roof today", 20)).toBe("Thatch the main…");
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBe(0);
  });
});

describe("assigneeCompany", () => {
  const lookup = { company: (id: string) => ({ c1: "Mopane Thatchers" })[id], userCompany: (id: string) => ({ u1: "Mopane Thatchers", u2: null })[id] };
  it("resolves companies, people's companies, roles and gaps", () => {
    expect(assigneeCompany("COMPANY", "c1", lookup)).toBe("Mopane Thatchers");
    expect(assigneeCompany("COMPANY", "gone", lookup)).toBe("Removed company");
    expect(assigneeCompany("USER", "u1", lookup)).toBe("Mopane Thatchers");
    expect(assigneeCompany("USER", "u2", lookup)).toBe(NO_COMPANY);
    expect(assigneeCompany("ROLE", "r1", lookup)).toBe("Assigned to a role");
    expect(assigneeCompany(null, null, lookup)).toBe(UNASSIGNED);
  });
});

const statuses = [
  { id: "open", label: "Open", color: "#2563eb", closed: false },
  { id: "done", label: "Closed", color: "#16a34a", closed: true },
  { id: "void", label: "Void", color: "#6b7280", closed: true },
];
const issue = (statusId: string, company: string, location: string | null, overdue = false): IssueFact => ({ statusId, closed: statusId !== "open", overdue, company, location });

describe("summarizeIssues", () => {
  const s = summarizeIssues(
    [
      issue("open", "Mopane Thatchers", "Site › Villa 1", true),
      issue("open", "Mopane Thatchers", "Site › Villa 2"),
      issue("done", "Baobab Pools", "Site › Villa 1"),
      issue("open", UNASSIGNED, null),
      issue("ghost", "Baobab Pools", null),
    ],
    statuses,
  );
  it("counts totals and every status in order, ignoring unknown statuses in the status table", () => {
    expect(s.total).toBe(5);
    expect(s.open).toBe(3);
    expect(s.closed).toBe(2);
    expect(s.overdue).toBe(1);
    expect(s.byStatus.map((r) => [r.label, r.total, r.overdue])).toEqual([["Open", 3, 1], ["Closed", 1, 0], ["Void", 0, 0]]);
  });
  it("groups by company (most first, catch-alls last) and location (A–Z, no location last)", () => {
    expect(s.byCompany.map((r) => [r.label, r.total, r.open, r.overdue, r.closed])).toEqual([
      ["Baobab Pools", 2, 0, 0, 2],
      ["Mopane Thatchers", 2, 2, 1, 0],
      [UNASSIGNED, 1, 1, 0, 0],
    ]);
    expect(s.byLocation.map((r) => [r.label, r.total])).toEqual([["Site › Villa 1", 2], ["Site › Villa 2", 1], [NO_LOCATION, 2]]);
  });
  it("writes a flat CSV", () => {
    const lines = issueSummaryCsv(s).trim().split("\r\n");
    expect(lines[0]).toBe("Breakdown,Name,Total,Open,Overdue,Closed");
    expect(lines[1]).toBe("All issues,Total,5,3,1,2");
    expect(lines).toContain("Status,Closed,1,0,0,1");
    expect(lines).toContain("Company,Mopane Thatchers,2,2,1,0");
    expect(lines).toContain("Location,No location,2,1,0,1");
  });
  it("renders a PDF", async () => {
    const pdf = await issueReportPdf(s, { project: "Kruger Villas", range: { from: null, to: null }, generated: "today" });
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(doc.getTitle()).toBe("Issue summary: Kruger Villas");
  });
});

describe("summarizeChecklists", () => {
  const c = (status: ChecklistFact["status"], template: string, overdue = false, items = 4, answered = 0): ChecklistFact => ({ status, template, overdue, company: "Baobab Pools", location: null, items, answered });
  const s = summarizeChecklists([c("COMPLETED", "Pool commissioning", false, 4, 4), c("IN_PROGRESS", "Pool commissioning", true, 4, 2), c("NOT_STARTED", "Thatch roof inspection", true)]);
  it("counts completion overall and by template", () => {
    expect(s.all).toMatchObject({ total: 3, completed: 1, inProgress: 1, notStarted: 1, overdue: 2, items: 12, answered: 6 });
    expect(s.byTemplate.map((r) => [r.label, r.total, r.completed])).toEqual([["Pool commissioning", 2, 1], ["Thatch roof inspection", 1, 0]]);
    expect(s.byLocation.map((r) => r.label)).toEqual([NO_LOCATION]);
  });
  it("writes a CSV with % complete", () => {
    const lines = checklistSummaryCsv(s).trim().split("\r\n");
    expect(lines[0]).toBe("Breakdown,Name,Total,Not started,In progress,Completed,Overdue,% complete,Items answered,Items");
    expect(lines[1]).toBe("All checklists,Total,3,1,1,1,2,33,6,12");
    expect(lines).toContain("Template,Pool commissioning,2,0,1,1,1,50,6,8");
  });
  it("renders a PDF", async () => {
    const doc = await PDFDocument.load(await checklistReportPdf(s, { project: "P", range: { from: "2026-11-01", to: "2026-11-30" }, generated: "today" }));
    expect(doc.getPageCount()).toBe(1);
  });
});

describe("summarizeDailyLogs", () => {
  const s = summarizeDailyLogs(
    [
      { day: "2026-11-27", status: "PUBLISHED", weather: "Partly cloudy", labour: [{ company: "Mopane Thatchers", headcount: 6, hours: 8 }, { company: "Mopane Thatchers", headcount: 2, hours: 4 }, { company: "Baobab Pools", headcount: 3, hours: 7.5 }], equipment: 1, visitors: 2, photos: 3, work: "Thatching, =cmd" },
      { day: "2026-11-29", status: "DRAFT", weather: "", labour: [{ company: "Mopane Thatchers", headcount: 5, hours: 8 }], equipment: 0, visitors: 0, photos: 0, work: null },
      { day: "2026-12-05", status: "DRAFT", weather: "", labour: [], equipment: 0, visitors: 0, photos: 0, work: null },
    ],
    { from: "2026-11-26", to: "2026-11-30" },
    TODAY,
  );
  it("lists every past day, marks missing days and skips future days without a log", () => {
    expect(s.days.map((d) => [d.day, d.status])).toEqual([["2026-11-26", null], ["2026-11-27", "PUBLISHED"], ["2026-11-28", null], ["2026-11-29", "DRAFT"]]);
    expect(s.missing).toBe(2);
    expect(s.logs).toBe(2);
    expect(s.published).toBe(1);
    expect(s.drafts).toBe(1);
  });
  it("totals labour per day and per company", () => {
    expect(s.days[1]).toMatchObject({ headcount: 11, manHours: 78.5, companies: 2, visitors: 2 });
    expect(s.personDays).toBe(16);
    expect(s.manHours).toBe(118.5);
    expect(s.byCompany).toEqual([
      { label: "Mopane Thatchers", days: 2, personDays: 13, manHours: 96 },
      { label: "Baobab Pools", days: 1, personDays: 3, manHours: 22.5 },
    ]);
  });
  it("writes one CSV row per day and defuses formulas", () => {
    const lines = dailyLogRangeCsv(s).trim().split("\r\n");
    expect(lines).toHaveLength(5);
    expect(lines[1]).toBe("2026-11-26,No log,,0,0,0,0,0,0,");
    expect(lines[2]).toContain("Published,Partly cloudy,11,78.5,2,1,2,3");
    expect(lines[2]).not.toMatch(/,=cmd/);
  });
  it("renders a PDF", async () => {
    const doc = await PDFDocument.load(await dailyLogReportPdf(s, { project: "P", range: { from: "2026-11-26", to: "2026-11-30" }, generated: "today" }));
    expect(doc.getPageCount()).toBe(1);
  });
});
