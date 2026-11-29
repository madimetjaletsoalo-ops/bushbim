// Pure Reports logic: date ranges, issue / checklist / daily log summaries and their CSV rows.
// No database access, so everything here is unit tested.

import { parseDay, shiftDay, dayDiff } from "@/modules/daily-logs/logic";
import { toCsv } from "@/modules/issues/logic";

export const REPORT_KINDS = ["issues", "checklists", "daily-logs"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const REPORT_TITLES: Record<ReportKind, string> = {
  issues: "Issue summary",
  checklists: "Checklist completion",
  "daily-logs": "Daily log range",
};
export const isReportKind = (s: unknown): s is ReportKind => typeof s === "string" && (REPORT_KINDS as readonly string[]).includes(s);

export const FORMATS = ["csv", "pdf"] as const;
export type ReportFormat = (typeof FORMATS)[number];
export const parseFormat = (s: unknown): ReportFormat | null => (s === "csv" || s === "pdf" ? s : null);

// ---------- date ranges ----------

/** The longest daily log range one report covers. */
export const MAX_RANGE_DAYS = 366;
/** The daily log range when none is given: the last 30 days up to today. */
export const DEFAULT_RANGE_DAYS = 30;

export interface DayRange {
  from: string | null;
  to: string | null;
}

/**
 * Reads ?from=&to= (YYYY-MM-DD). Invalid days are ignored; a reversed range is swapped.
 * With `required`, a missing end defaults to today and a missing start to 30 days before the end,
 * and the range is capped at MAX_RANGE_DAYS (keeping the end).
 */
export function parseRange(sp: { from?: unknown; to?: unknown }, opts: { today: string; required?: boolean }): DayRange {
  let from = parseDay(first(sp.from));
  let to = parseDay(first(sp.to));
  if (from && to && from > to) [from, to] = [to, from];
  if (!opts.required) return { from, to };
  to ??= from && from > opts.today ? from : opts.today;
  from ??= shiftDay(to, -(DEFAULT_RANGE_DAYS - 1));
  if (dayDiff(to, from) + 1 > MAX_RANGE_DAYS) from = shiftDay(to, -(MAX_RANGE_DAYS - 1));
  return { from, to };
}
const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "1 Nov 2026 – 30 Nov 2026", "From 1 Nov 2026", "All dates". */
export function rangeLabel(r: DayRange) {
  const f = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
  if (r.from && r.to) return r.from === r.to ? f(r.from) : `${f(r.from)} – ${f(r.to)}`;
  if (r.from) return `From ${f(r.from)}`;
  if (r.to) return `Up to ${f(r.to)}`;
  return "All dates";
}

/** Every day from `from` to `to` inclusive. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length <= MAX_RANGE_DAYS; d = shiftDay(d, 1)) out.push(d);
  return out;
}

export const rangeQuery = (r: DayRange) => new URLSearchParams({ ...(r.from ? { from: r.from } : {}), ...(r.to ? { to: r.to } : {}) }).toString();

// ---------- grouping helpers ----------

export const UNASSIGNED = "Unassigned";
export const NO_COMPANY = "No company";
export const NO_LOCATION = "No location";

/**
 * The company an assignment belongs to: the company itself, the assigned person's company,
 * or "Assigned to a role" / "No company" / "Unassigned".
 */
export function assigneeCompany(
  type: "USER" | "ROLE" | "COMPANY" | null,
  id: string | null,
  lookup: { company: (id: string) => string | undefined; userCompany: (userId: string) => string | null | undefined },
): string {
  if (!type || !id) return UNASSIGNED;
  if (type === "COMPANY") return lookup.company(id) ?? "Removed company";
  if (type === "ROLE") return "Assigned to a role";
  return lookup.userCompany(id) ?? NO_COMPANY;
}

const LAST = new Set([UNASSIGNED, NO_COMPANY, NO_LOCATION, "Assigned to a role", "Removed company"]);

/** Groups by label; rows sort by `order` (count = most first, name = A–Z), catch-all labels last. */
function groupBy<T, R extends { label: string; total: number }>(items: T[], labelOf: (t: T) => string, empty: (label: string) => R, add: (row: R, t: T) => void, order: "count" | "name"): R[] {
  const map = new Map<string, R>();
  for (const t of items) {
    const l = labelOf(t);
    let row = map.get(l);
    if (!row) map.set(l, (row = empty(l)));
    row.total++;
    add(row, t);
  }
  return [...map.values()].sort((a, b) => {
    const la = LAST.has(a.label) ? 1 : 0;
    const lb = LAST.has(b.label) ? 1 : 0;
    if (la !== lb) return la - lb;
    if (order === "count" && a.total !== b.total) return b.total - a.total;
    return a.label.localeCompare(b.label);
  });
}

export const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

// ---------- issues ----------

export interface IssueFact {
  statusId: string;
  closed: boolean;
  overdue: boolean;
  company: string;
  location: string | null;
}
export interface IssueStatusRow {
  id: string;
  label: string;
  color: string;
  closed: boolean;
  total: number;
  overdue: number;
}
export interface IssueGroupRow {
  label: string;
  total: number;
  open: number;
  overdue: number;
  closed: number;
}
export interface IssueSummary {
  total: number;
  open: number;
  overdue: number;
  closed: number;
  byStatus: IssueStatusRow[];
  byCompany: IssueGroupRow[];
  byLocation: IssueGroupRow[];
}

/** Issue counts by status (every status, in the project's order), by company and by location. */
export function summarizeIssues(issues: IssueFact[], statuses: { id: string; label: string; color: string; closed: boolean }[]): IssueSummary {
  const byStatus: IssueStatusRow[] = statuses.map((s) => ({ ...s, total: 0, overdue: 0 }));
  const statusRow = new Map(byStatus.map((s) => [s.id, s]));
  for (const i of issues) {
    const s = statusRow.get(i.statusId);
    if (!s) continue;
    s.total++;
    if (i.overdue) s.overdue++;
  }
  const empty = (label: string): IssueGroupRow => ({ label, total: 0, open: 0, overdue: 0, closed: 0 });
  const add = (r: IssueGroupRow, i: IssueFact) => {
    if (i.closed) r.closed++;
    else r.open++;
    if (i.overdue) r.overdue++;
  };
  const closed = issues.filter((i) => i.closed).length;
  return {
    total: issues.length,
    open: issues.length - closed,
    closed,
    overdue: issues.filter((i) => i.overdue).length,
    byStatus,
    byCompany: groupBy(issues, (i) => i.company, empty, add, "count"),
    byLocation: groupBy(issues, (i) => i.location ?? NO_LOCATION, empty, add, "name"),
  };
}

export const ISSUE_CSV_HEADER = ["Breakdown", "Name", "Total", "Open", "Overdue", "Closed"];

export function issueSummaryCsv(s: IssueSummary) {
  return toCsv([
    ISSUE_CSV_HEADER,
    ["All issues", "Total", s.total, s.open, s.overdue, s.closed],
    ...s.byStatus.map((r) => ["Status", r.label, r.total, r.closed ? 0 : r.total, r.overdue, r.closed ? r.total : 0]),
    ...s.byCompany.map((r) => ["Company", r.label, r.total, r.open, r.overdue, r.closed]),
    ...s.byLocation.map((r) => ["Location", r.label, r.total, r.open, r.overdue, r.closed]),
  ]);
}

// ---------- checklists ----------

export type ChecklistState = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
export interface ChecklistFact {
  status: ChecklistState;
  overdue: boolean;
  template: string;
  company: string;
  location: string | null;
  items: number;
  answered: number;
}
export interface ChecklistGroupRow {
  label: string;
  total: number;
  notStarted: number;
  inProgress: number;
  completed: number;
  overdue: number;
  /** answered items / all items, across the group's checklists */
  items: number;
  answered: number;
}
export interface ChecklistSummary {
  all: ChecklistGroupRow;
  byTemplate: ChecklistGroupRow[];
  byCompany: ChecklistGroupRow[];
  byLocation: ChecklistGroupRow[];
}

/** Checklist completion overall, by template, by assignee company and by location. */
export function summarizeChecklists(checklists: ChecklistFact[]): ChecklistSummary {
  const empty = (label: string): ChecklistGroupRow => ({ label, total: 0, notStarted: 0, inProgress: 0, completed: 0, overdue: 0, items: 0, answered: 0 });
  const add = (r: ChecklistGroupRow, c: ChecklistFact) => {
    if (c.status === "COMPLETED") r.completed++;
    else if (c.status === "IN_PROGRESS") r.inProgress++;
    else r.notStarted++;
    if (c.overdue) r.overdue++;
    r.items += c.items;
    r.answered += c.answered;
  };
  const all = empty("All checklists");
  for (const c of checklists) {
    all.total++;
    add(all, c);
  }
  return {
    all,
    byTemplate: groupBy(checklists, (c) => c.template, empty, add, "count"),
    byCompany: groupBy(checklists, (c) => c.company, empty, add, "count"),
    byLocation: groupBy(checklists, (c) => c.location ?? NO_LOCATION, empty, add, "name"),
  };
}

export const CHECKLIST_CSV_HEADER = ["Breakdown", "Name", "Total", "Not started", "In progress", "Completed", "Overdue", "% complete", "Items answered", "Items"];

const checklistCells = (r: ChecklistGroupRow) => [r.total, r.notStarted, r.inProgress, r.completed, r.overdue, percent(r.completed, r.total), r.answered, r.items];

export function checklistSummaryCsv(s: ChecklistSummary) {
  return toCsv([
    CHECKLIST_CSV_HEADER,
    ["All checklists", "Total", ...checklistCells(s.all)],
    ...s.byTemplate.map((r) => ["Template", r.label, ...checklistCells(r)]),
    ...s.byCompany.map((r) => ["Company", r.label, ...checklistCells(r)]),
    ...s.byLocation.map((r) => ["Location", r.label, ...checklistCells(r)]),
  ]);
}

// ---------- daily logs ----------

export interface DailyLogFact {
  day: string;
  status: "DRAFT" | "PUBLISHED";
  weather: string;
  labour: { company: string; headcount: number; hours: number }[];
  equipment: number;
  visitors: number;
  photos: number;
  work: string | null;
}
export interface DailyLogDayRow {
  day: string;
  /** null: no log that day */
  status: "DRAFT" | "PUBLISHED" | null;
  weather: string;
  headcount: number;
  manHours: number;
  companies: number;
  equipment: number;
  visitors: number;
  photos: number;
  work: string;
}
export interface DailyLogCompanyRow {
  label: string;
  /** days the company was on site */
  days: number;
  /** headcount summed over the days (person-days) */
  personDays: number;
  manHours: number;
}
export interface DailyLogSummary {
  days: DailyLogDayRow[];
  logs: number;
  published: number;
  drafts: number;
  /** past days in the range without a log */
  missing: number;
  personDays: number;
  manHours: number;
  visitors: number;
  byCompany: DailyLogCompanyRow[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** One row per day of the range (today and earlier also list days without a log) plus labour per company. */
export function summarizeDailyLogs(logs: DailyLogFact[], range: { from: string; to: string }, today: string): DailyLogSummary {
  const byDay = new Map(logs.map((l) => [l.day, l]));
  const companies = new Map<string, DailyLogCompanyRow>();
  const days: DailyLogDayRow[] = [];
  let missing = 0;
  for (const day of daysBetween(range.from, range.to)) {
    const l = byDay.get(day);
    if (!l) {
      if (day > today) continue;
      missing++;
      days.push({ day, status: null, weather: "", headcount: 0, manHours: 0, companies: 0, equipment: 0, visitors: 0, photos: 0, work: "" });
      continue;
    }
    let headcount = 0;
    let manHours = 0;
    const seen = new Set<string>();
    for (const r of l.labour) {
      headcount += r.headcount;
      manHours += r.headcount * r.hours;
      let c = companies.get(r.company);
      if (!c) companies.set(r.company, (c = { label: r.company, days: 0, personDays: 0, manHours: 0 }));
      if (!seen.has(r.company)) c.days++;
      seen.add(r.company);
      c.personDays += r.headcount;
      c.manHours += r.headcount * r.hours;
    }
    days.push({ day, status: l.status, weather: l.weather, headcount, manHours: round1(manHours), companies: seen.size, equipment: l.equipment, visitors: l.visitors, photos: l.photos, work: l.work ?? "" });
  }
  const inRange = days.filter((d) => d.status);
  return {
    days,
    logs: inRange.length,
    published: inRange.filter((d) => d.status === "PUBLISHED").length,
    drafts: inRange.filter((d) => d.status === "DRAFT").length,
    missing,
    personDays: inRange.reduce((a, d) => a + d.headcount, 0),
    manHours: round1(inRange.reduce((a, d) => a + d.manHours, 0)),
    visitors: inRange.reduce((a, d) => a + d.visitors, 0),
    byCompany: [...companies.values()].map((c) => ({ ...c, manHours: round1(c.manHours) })).sort((a, b) => b.manHours - a.manHours || a.label.localeCompare(b.label)),
  };
}

export const DAILY_LOG_CSV_HEADER = ["Date", "Status", "Weather", "People", "Man-hours", "Companies", "Equipment", "Visitors", "Photos", "Work log"];

export function dailyLogRangeCsv(s: DailyLogSummary) {
  return toCsv([
    DAILY_LOG_CSV_HEADER,
    ...s.days.map((d) => [d.day, d.status === "PUBLISHED" ? "Published" : d.status === "DRAFT" ? "Draft" : "No log", d.weather, d.headcount, d.manHours, d.companies, d.equipment, d.visitors, d.photos, d.work]),
  ]);
}

/** Shortens text for a table cell, on a word boundary where possible. */
export function clip(s: string, max: number) {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${sp > max * 0.6 ? cut.slice(0, sp) : cut}…`;
}

/** File name for a download: "KLV-issue-summary-2026-11-01-to-2026-11-30.csv". */
export function reportFileName(project: { code: string | null; name: string }, kind: ReportKind, range: DayRange, format: ReportFormat) {
  const p = (project.code || project.name).replace(/[^\w.-]+/g, "-").slice(0, 40);
  const r = range.from && range.to ? `-${range.from}-to-${range.to}` : range.from ? `-from-${range.from}` : range.to ? `-to-${range.to}` : "";
  return `${p}-${REPORT_TITLES[kind].toLowerCase().replace(/\s+/g, "-")}${r}.${format}`;
}
