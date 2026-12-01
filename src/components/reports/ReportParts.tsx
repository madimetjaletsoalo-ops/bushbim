import { btnGhost, card, input, label, td, th } from "@/components/ui";
import { rangeLabel, rangeQuery, type DayRange, type ReportKind } from "@/modules/reports/logic";

/** Date range form plus CSV and PDF download links for one report. */
export function ReportToolbar({ projectId, kind, range, max, note }: { projectId: string; kind: ReportKind; range: DayRange; max?: string; note: string }) {
  const q = rangeQuery(range);
  const href = (format: "csv" | "pdf") => `/api/projects/${projectId}/reports/${kind}?${new URLSearchParams({ format, ...Object.fromEntries(new URLSearchParams(q)) })}`;
  return (
    <div className="flex flex-wrap items-end gap-3">
      <form className="flex flex-wrap items-end gap-2" aria-label="Report period">
        <div>
          <label className={label} htmlFor="from">From</label>
          <input id="from" name="from" type="date" className={input} defaultValue={range.from ?? ""} max={max} />
        </div>
        <div>
          <label className={label} htmlFor="to">To</label>
          <input id="to" name="to" type="date" className={input} defaultValue={range.to ?? ""} max={max} />
        </div>
        <button type="submit" className={btnGhost}>Show</button>
      </form>
      <div className="flex gap-2 sm:ml-auto">
        <a href={href("csv")} className={btnGhost} download data-testid="download-csv">Download CSV</a>
        <a href={href("pdf")} className={btnGhost} download data-testid="download-pdf">Download PDF</a>
      </div>
      <p className="w-full text-sm text-ink-soft" data-testid="report-period">
        {rangeLabel(range)}. {note}
      </p>
    </div>
  );
}

export function Stat({ label: l, value, hint, testId }: { label: string; value: string | number; hint?: string; testId?: string }) {
  return (
    <div className={`${card} p-4`} data-testid={testId}>
      <div className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{l}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums" data-testid={testId ? `${testId}-value` : undefined}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-ink-soft">{hint}</div>}
    </div>
  );
}

/** A simple counts table; the first column is the name, the rest are right-aligned numbers. */
export function CountTable({ title, head, rows, testId, empty = "Nothing to show." }: { title: string; head: string[]; rows: (string | number)[][]; testId: string; empty?: string }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <div className={`${card} p-4 text-sm text-ink-soft`}>{empty}</div>
      ) : (
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full" data-testid={testId}>
            <thead className="border-b border-line bg-muted/50">
              <tr>
                {head.map((h, i) => (
                  <th key={h} className={`${th} ${i ? "text-right" : ""}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, i) => (
                    <td key={i} className={`${td} ${i ? "text-right tabular-nums" : ""}`}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** A stacked horizontal bar of counts (e.g. issues by status). */
export function StackBar({ parts, label: l }: { parts: { label: string; value: number; color: string }[]; label: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return null;
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${l}: ${parts.filter((p) => p.value).map((p) => `${p.label} ${p.value}`).join(", ")}`}>
        {parts.filter((p) => p.value).map((p) => (
          <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${p.value}`} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
        {parts.filter((p) => p.value).map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: p.color }} aria-hidden />
            {p.label} <span className="tabular-nums text-ink">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
