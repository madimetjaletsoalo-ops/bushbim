import Link from "next/link";
import { notFound } from "next/navigation";
import { card, td, th } from "@/components/ui";
import { CountTable, ReportToolbar, Stat } from "@/components/reports/ReportParts";
import { MAX_RANGE_DAYS, clip } from "@/modules/reports/logic";
import { loadDailyLogReport } from "@/modules/reports/server";

export default async function DailyLogRangeReport({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { projectId } = await params;
  const data = await loadDailyLogReport(projectId, await searchParams);
  if (!data) notFound();
  const { summary: s, range, ctx } = data;
  const day = new Intl.DateTimeFormat("en-ZA", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold">Daily log range</h2>
        <p className="text-sm text-ink-soft">Labour, weather and work across a range of days, with the days that have no log.</p>
      </div>
      <ReportToolbar projectId={projectId} kind="daily-logs" range={range} max={ctx.today} note={`Up to ${MAX_RANGE_DAYS} days; the last 30 days when no dates are given.`} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Logs" value={s.logs} hint={`${s.published} published, ${s.drafts} draft`} testId="logs-count" />
        <Stat label="Days without a log" value={s.missing} testId="logs-missing" />
        <Stat label="Man-hours" value={s.manHours} hint={`${s.personDays} person-days`} testId="logs-hours" />
        <Stat label="Visitors" value={s.visitors} testId="logs-visitors" />
      </div>
      <CountTable title="Labour by company" testId="logs-by-company" head={["Company / crew", "Days on site", "Person-days", "Man-hours"]} rows={s.byCompany.map((c) => [c.label, c.days, c.personDays, c.manHours])} empty="No labour recorded in this period." />
      <section className="space-y-2">
        <h3 className="font-semibold">Day by day</h3>
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full" data-testid="logs-by-day">
            <thead className="border-b border-line bg-muted/50">
              <tr>
                <th className={th}>Date</th>
                <th className={th}>Status</th>
                <th className={`${th} text-right`}>People</th>
                <th className={`${th} text-right`}>Man-h</th>
                <th className={`${th} hidden sm:table-cell`}>Weather</th>
                <th className={`${th} hidden md:table-cell`}>Work log</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...s.days].reverse().map((d) => (
                <tr key={d.day} data-testid="report-day">
                  <td className={`${td} whitespace-nowrap`}>
                    {d.status ? <Link href={`/projects/${projectId}/daily-logs/${d.day}`} className="font-medium hover:underline">{day.format(new Date(`${d.day}T00:00:00Z`))}</Link> : day.format(new Date(`${d.day}T00:00:00Z`))}
                  </td>
                  <td className={td}>{d.status === "PUBLISHED" ? "Published" : d.status === "DRAFT" ? "Draft" : <span className="text-amber-700">No log</span>}</td>
                  <td className={`${td} text-right tabular-nums`}>{d.status ? d.headcount : ""}</td>
                  <td className={`${td} text-right tabular-nums`}>{d.status ? d.manHours : ""}</td>
                  <td className={`${td} hidden sm:table-cell`}>{d.weather}</td>
                  <td className={`${td} hidden md:table-cell`}>{clip(d.work, 140)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
