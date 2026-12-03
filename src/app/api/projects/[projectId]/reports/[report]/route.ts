import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { contentDisposition } from "@/modules/docs/logic";
import { checklistSummaryCsv, dailyLogRangeCsv, isReportKind, issueSummaryCsv, parseFormat, reportFileName } from "@/modules/reports/logic";
import { checklistReportPdf, dailyLogReportPdf, issueReportPdf } from "@/modules/reports/pdf";
import { loadChecklistReport, loadDailyLogReport, loadIssueReport } from "@/modules/reports/server";

/**
 * A report as CSV or PDF (?format=csv|pdf&from=&to=). Each report needs view access to its
 * module and counts only what the member could see there. Every export is written to the activity log.
 */
export async function GET(req: Request, { params }: { params: Promise<{ projectId: string; report: string }> }) {
  const { projectId, report } = await params;
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  const format = parseFormat(sp.format);
  if (!isReportKind(report) || !format) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const data = report === "issues" ? await loadIssueReport(projectId, sp) : report === "checklists" ? await loadChecklistReport(projectId, sp) : await loadDailyLogReport(projectId, sp);
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { ctx, range } = data;

  try {
    let body: Uint8Array | string;
    if (format === "csv") {
      const csv = data.report === "issues" ? issueSummaryCsv(data.summary) : data.report === "checklists" ? checklistSummaryCsv(data.summary) : dailyLogRangeCsv(data.summary);
      body = "﻿" + csv;
    } else {
      const header = {
        project: ctx.project.name,
        range,
        generated: `${new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short", timeZone: ctx.project.timezone }).format(new Date())} by ${ctx.user.name}`,
      };
      body = data.report === "issues" ? await issueReportPdf(data.summary, header) : data.report === "checklists" ? await checklistReportPdf(data.summary, header) : await dailyLogReportPdf(data.summary, header);
    }
    await db.auditEvent.create({ data: { actorId: ctx.user.id, projectId, action: "report.exported", details: { report, format, from: range.from, to: range.to } } });
    return new NextResponse(typeof body === "string" ? body : Buffer.from(body), {
      headers: {
        "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/pdf",
        "Content-Disposition": contentDisposition(reportFileName(ctx.project, report, range, format)),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    console.error("reports: export failed", report, format, e);
    return NextResponse.json({ error: "Export failed" }, { status: 500 });
  }
}
