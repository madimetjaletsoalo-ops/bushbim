import { notFound } from "next/navigation";
import { CountTable, ReportToolbar, Stat } from "@/components/reports/ReportParts";
import { percent, type ChecklistGroupRow } from "@/modules/reports/logic";
import { loadChecklistReport } from "@/modules/reports/server";

const HEAD = ["Total", "Not started", "In progress", "Completed", "Overdue", "Done"];
const cells = (r: ChecklistGroupRow) => [r.label, r.total, r.notStarted, r.inProgress, r.completed, r.overdue, `${percent(r.completed, r.total)}%`];

export default async function ChecklistCompletionReport({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { projectId } = await params;
  const data = await loadChecklistReport(projectId, await searchParams);
  if (!data) notFound();
  const { summary: s, range } = data;
  const a = s.all;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold">Checklist completion</h2>
        <p className="text-sm text-ink-soft">Checklists completed, in progress and not started, by template, company and location.</p>
      </div>
      <ReportToolbar projectId={projectId} kind="checklists" range={range} note="Dates filter on when the checklist was created; leave them empty for all checklists." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Checklists" value={a.total} testId="checklists-total" />
        <Stat label="Completed" value={`${percent(a.completed, a.total)}%`} hint={`${a.completed} of ${a.total}`} testId="checklists-completed" />
        <Stat label="Overdue" value={a.overdue} testId="checklists-overdue" />
        <Stat label="Items answered" value={`${percent(a.answered, a.items)}%`} hint={`${a.answered} of ${a.items}`} testId="checklists-items" />
      </div>
      <CountTable title="By template" testId="checklists-by-template" head={["Template", ...HEAD]} rows={s.byTemplate.map(cells)} empty="No checklists in this period." />
      <CountTable title="By company" testId="checklists-by-company" head={["Company", ...HEAD]} rows={s.byCompany.map(cells)} empty="No checklists in this period." />
      <CountTable title="By location" testId="checklists-by-location" head={["Location", ...HEAD]} rows={s.byLocation.map(cells)} empty="No checklists in this period." />
    </div>
  );
}
