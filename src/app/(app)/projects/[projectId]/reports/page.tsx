import Link from "next/link";
import { card } from "@/components/ui";
import { Stat, StackBar } from "@/components/reports/ReportParts";
import { STATUS_COLORS as CHECKLIST_COLORS, STATUS_LABELS as CHECKLIST_LABELS } from "@/modules/checklists/logic";
import { STATUS_LABELS as LOG_LABELS } from "@/modules/daily-logs/logic";
import { percent } from "@/modules/reports/logic";
import { loadDashboard } from "@/modules/reports/server";

export default async function ProjectDashboard({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const d = await loadDashboard(projectId);
  const base = `/projects/${projectId}`;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Project dashboard</h2>
        <p className="text-sm text-ink-soft">Counts across the modules you can open, as of today ({d.rc.today}).</p>
      </div>

      {d.issues && (
        <section className="space-y-3" aria-labelledby="dash-issues" data-testid="dash-issues">
          <div className="flex items-baseline justify-between gap-2">
            <h3 id="dash-issues" className="font-semibold">Issues</h3>
            <Link href={`${base}/reports/issues`} className="text-sm text-brand hover:underline">Issue summary</Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Open" value={d.issues.open} testId="stat-issues-open" />
            <Stat label="Overdue" value={d.issues.overdue} testId="stat-issues-overdue" />
            <Stat label="Closed" value={d.issues.closed} testId="stat-issues-closed" />
            <Stat label="Total" value={d.issues.total} testId="stat-issues-total" />
          </div>
          <StackBar label="Issues by status" parts={d.issues.byStatus.map((s) => ({ label: s.label, value: s.total, color: s.color }))} />
        </section>
      )}

      {d.checklists && (
        <section className="space-y-3" aria-labelledby="dash-checklists" data-testid="dash-checklists">
          <div className="flex items-baseline justify-between gap-2">
            <h3 id="dash-checklists" className="font-semibold">Checklists</h3>
            <Link href={`${base}/reports/checklists`} className="text-sm text-brand hover:underline">Checklist completion</Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Completed" value={d.checklists.all.completed} hint={`${percent(d.checklists.all.completed, d.checklists.all.total)}% of ${d.checklists.all.total}`} testId="stat-checklists-completed" />
            <Stat label="In progress" value={d.checklists.all.inProgress} testId="stat-checklists-progress" />
            <Stat label="Not started" value={d.checklists.all.notStarted} testId="stat-checklists-not-started" />
            <Stat label="Overdue" value={d.checklists.all.overdue} testId="stat-checklists-overdue" />
          </div>
          <StackBar
            label="Checklists by status"
            parts={(["COMPLETED", "IN_PROGRESS", "NOT_STARTED"] as const).map((s) => ({
              label: CHECKLIST_LABELS[s],
              value: s === "COMPLETED" ? d.checklists!.all.completed : s === "IN_PROGRESS" ? d.checklists!.all.inProgress : d.checklists!.all.notStarted,
              color: CHECKLIST_COLORS[s],
            }))}
          />
        </section>
      )}

      {d.dailyLogs && (
        <section className="space-y-3" aria-labelledby="dash-logs" data-testid="dash-logs">
          <div className="flex items-baseline justify-between gap-2">
            <h3 id="dash-logs" className="font-semibold">Daily Logs</h3>
            <Link href={`${base}/reports/daily-logs`} className="text-sm text-brand hover:underline">Daily log range</Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Today" value={d.dailyLogs.today ? LOG_LABELS[d.dailyLogs.today] : "Not started"} testId="stat-logs-today" />
            <Stat label="Logs this month" value={d.dailyLogs.month} testId="stat-logs-month" />
            <Stat label="Man-hours, 7 days" value={d.dailyLogs.week.manHours} hint={`${d.dailyLogs.week.personDays} person-days`} testId="stat-logs-hours" />
            <Stat label="Missing, 7 days" value={d.dailyLogs.week.missing} hint="days without a log" testId="stat-logs-missing" />
          </div>
        </section>
      )}

      {d.docs && (
        <section className="space-y-3" aria-labelledby="dash-docs" data-testid="dash-docs">
          <h3 id="dash-docs" className="font-semibold">Document Control</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Documents" value={d.docs.documents} testId="stat-docs" />
            <Stat label="Open reviews" value={d.docs.openReviews} testId="stat-reviews" />
            <Stat label="Transmittals" value={d.docs.transmittals} hint={`${d.docs.activeTransmittals} with live links`} testId="stat-transmittals" />
          </div>
        </section>
      )}

      {!d.issues && !d.checklists && !d.dailyLogs && !d.docs && <div className={`${card} p-8 text-center text-sm text-ink-soft`}>Nothing to report yet.</div>}
    </div>
  );
}
