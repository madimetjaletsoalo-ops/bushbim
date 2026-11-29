import { notFound } from "next/navigation";
import { CountTable, ReportToolbar, Stat, StackBar } from "@/components/reports/ReportParts";
import { percent } from "@/modules/reports/logic";
import { loadIssueReport } from "@/modules/reports/server";

export default async function IssueSummaryReport({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { projectId } = await params;
  const data = await loadIssueReport(projectId, await searchParams);
  if (!data) notFound();
  const { summary: s, range } = data;
  const group = (rows: typeof s.byCompany) => rows.map((r) => [r.label, r.total, r.open, r.overdue, r.closed]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold">Issue summary</h2>
        <p className="text-sm text-ink-soft">Issues by status, company and location. Company is the assignee&apos;s company.</p>
      </div>
      <ReportToolbar projectId={projectId} kind="issues" range={range} note="Dates filter on when the issue was created; leave them empty for all issues." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Total" value={s.total} testId="issues-total" />
        <Stat label="Open" value={s.open} testId="issues-open" />
        <Stat label="Overdue" value={s.overdue} testId="issues-overdue" />
        <Stat label="Closed" value={s.closed} testId="issues-closed" />
      </div>
      <StackBar label="Issues by status" parts={s.byStatus.map((r) => ({ label: r.label, value: r.total, color: r.color }))} />
      <CountTable title="By status" testId="issues-by-status" head={["Status", "Issues", "Overdue", "Share"]} rows={s.byStatus.map((r) => [r.label, r.total, r.overdue, `${percent(r.total, s.total)}%`])} />
      <CountTable title="By company" testId="issues-by-company" head={["Company", "Total", "Open", "Overdue", "Closed"]} rows={group(s.byCompany)} empty="No issues in this period." />
      <CountTable title="By location" testId="issues-by-location" head={["Location", "Total", "Open", "Overdue", "Closed"]} rows={group(s.byLocation)} empty="No issues in this period." />
    </div>
  );
}
