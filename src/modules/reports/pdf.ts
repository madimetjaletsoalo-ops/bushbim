import { buildDailyLogPdf, type DailyLogReport } from "@/modules/daily-logs/export";
import { REPORT_TITLES, clip, percent, rangeLabel, type ChecklistGroupRow, type ChecklistSummary, type DailyLogSummary, type DayRange, type IssueGroupRow, type IssueSummary } from "./logic";

// Report PDFs, laid out with the same table writer as the daily log PDF.

interface Header {
  project: string;
  range: DayRange;
  generated: string;
}

const head = (kind: keyof typeof REPORT_TITLES, h: Header, extra: [string, string][]): Pick<DailyLogReport, "kicker" | "title" | "lines" | "photos"> => ({
  kicker: "BushBIM report",
  title: `${REPORT_TITLES[kind]}: ${h.project}`,
  lines: [["Project", h.project], ["Period", rangeLabel(h.range)], ["Generated", h.generated], ...extra],
  photos: [],
});

const issueGroup = (title: string, name: string, rows: IssueGroupRow[]) => ({
  title,
  table: {
    head: [name, "Total", "Open", "Overdue", "Closed"],
    widths: [0.52, 0.12, 0.12, 0.12, 0.12],
    rows: rows.map((r) => [r.label, String(r.total), String(r.open), String(r.overdue), String(r.closed)]),
  },
});

export function issueReportPdf(s: IssueSummary, h: Header) {
  return buildDailyLogPdf({
    ...head("issues", h, [["Issues", `${s.total} in total: ${s.open} open (${s.overdue} overdue), ${s.closed} closed`]]),
    sections: [
      {
        title: "By status",
        table: {
          head: ["Status", "Issues", "Overdue", "Share"],
          widths: [0.52, 0.16, 0.16, 0.16],
          rows: s.byStatus.map((r) => [r.label, String(r.total), String(r.overdue), `${percent(r.total, s.total)}%`]),
          foot: ["Total", String(s.total), String(s.overdue), s.total ? "100%" : "0%"],
        },
      },
      issueGroup("By company", "Company", s.byCompany),
      issueGroup("By location", "Location", s.byLocation),
    ],
  });
}

const checklistGroup = (title: string, name: string, rows: ChecklistGroupRow[]) => ({
  title,
  table: {
    head: [name, "Total", "Not started", "In progress", "Completed", "Overdue", "Done"],
    widths: [0.31, 0.09, 0.12, 0.12, 0.13, 0.11, 0.12],
    rows: rows.map((r) => [r.label, String(r.total), String(r.notStarted), String(r.inProgress), String(r.completed), String(r.overdue), `${percent(r.completed, r.total)}%`]),
  },
});

export function checklistReportPdf(s: ChecklistSummary, h: Header) {
  const a = s.all;
  return buildDailyLogPdf({
    ...head("checklists", h, [
      ["Checklists", `${a.total} in total: ${a.completed} completed (${percent(a.completed, a.total)}%), ${a.inProgress} in progress, ${a.notStarted} not started`],
      ["Overdue", String(a.overdue)],
      ["Items answered", `${a.answered} of ${a.items} (${percent(a.answered, a.items)}%)`],
    ]),
    sections: [checklistGroup("By template", "Template", s.byTemplate), checklistGroup("By company", "Company", s.byCompany), checklistGroup("By location", "Location", s.byLocation)],
  });
}

export function dailyLogReportPdf(s: DailyLogSummary, h: Header) {
  const day = new Intl.DateTimeFormat("en-ZA", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return buildDailyLogPdf({
    ...head("daily-logs", h, [
      ["Logs", `${s.logs} (${s.published} published, ${s.drafts} draft)`],
      ["Days without a log", String(s.missing)],
      ["Labour", `${s.personDays} person-days, ${s.manHours} man-hours`],
      ["Visitors", String(s.visitors)],
    ]),
    sections: [
      {
        title: "Labour by company",
        table: {
          head: ["Company / crew", "Days on site", "Person-days", "Man-hours"],
          widths: [0.46, 0.18, 0.18, 0.18],
          rows: s.byCompany.map((c) => [c.label, String(c.days), String(c.personDays), String(c.manHours)]),
          foot: s.byCompany.length ? ["Total", "", String(s.personDays), String(s.manHours)] : undefined,
        },
      },
      {
        title: "Day by day",
        table: {
          head: ["Date", "Status", "People", "Man-h", "Weather", "Work log"],
          widths: [0.13, 0.1, 0.08, 0.08, 0.25, 0.36],
          rows: s.days.map((d) => [
            day.format(new Date(`${d.day}T00:00:00Z`)),
            d.status === "PUBLISHED" ? "Published" : d.status === "DRAFT" ? "Draft" : "No log",
            d.status ? String(d.headcount) : "",
            d.status ? String(d.manHours) : "",
            d.weather,
            clip(d.work, 160),
          ]),
        },
      },
    ],
  });
}
