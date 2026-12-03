import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { badge, btn, btnDanger, btnGhost, card, input, label, td, th } from "@/components/ui";
import { SelectAll } from "./SelectAll";
import { decideHeldUploads, withdrawHeldUpload } from "@/modules/docs/holding-actions";
import { MAX_NOTE } from "@/modules/docs/holding";
import { fileKind, formatBytes } from "@/modules/docs/logic";

export type HeldRow = {
  id: string;
  fileName: string;
  size: number;
  uploadedBy: string;
  uploadedAt: string;
  folder: { id: string; path: string } | null;
  /** "New file" or "Will be V3" */
  outcome: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN";
  decidedBy?: string | null;
  decidedAt?: string | null;
  note?: string | null;
  /** latest version link once approved */
  versionId?: string | null;
  canDownload: boolean;
  canWithdraw: boolean;
};

const statusBadge: Record<HeldRow["status"], [string, string]> = {
  PENDING: ["Waiting for approval", "bg-amber-100 text-amber-900"],
  APPROVED: ["Approved", "bg-emerald-100 text-emerald-900"],
  REJECTED: ["Rejected", "bg-red-50 text-red-800"],
  WITHDRAWN: ["Withdrawn", "bg-muted text-ink-soft"],
};

function FileCell({ projectId, r }: { projectId: string; r: HeldRow }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <span className="mt-0.5 w-12 shrink-0 rounded bg-muted px-1 py-0.5 text-center text-[10px] font-semibold uppercase text-ink-soft">{fileKind(r.fileName)}</span>
      <div className="min-w-0">
        {r.canDownload && r.status === "PENDING" ? (
          <a href={`/api/projects/${projectId}/held/${r.id}`} className="break-all font-medium hover:underline" data-testid="held-download">{r.fileName}</a>
        ) : r.versionId ? (
          <a href={`/api/projects/${projectId}/versions/${r.versionId}`} className="break-all font-medium hover:underline">{r.fileName}</a>
        ) : (
          <span className="break-all font-medium">{r.fileName}</span>
        )}
        <p className="mt-1 text-xs text-ink-soft">
          {formatBytes(r.size)} · {r.uploadedBy} · {r.uploadedAt}
        </p>
        {r.folder && (
          <p className="mt-0.5 text-xs text-ink-soft">
            in <Link href={`/projects/${projectId}/docs/folders/${r.folder.id}`} className="hover:underline">{r.folder.path}</Link>
          </p>
        )}
      </div>
    </div>
  );
}

/** Files waiting for a decision, with checkboxes and Approve / Reject (document controllers). */
export function HeldDecisionTable({ projectId, rows, testId = "held-queue" }: { projectId: string; rows: HeldRow[]; testId?: string }) {
  return (
    <ActionForm action={decideHeldUploads.bind(null, projectId)} className={`${card} overflow-hidden`} testId={testId}>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed sm:table-auto">
          <thead className="border-b border-line bg-muted/50">
            <tr>
              <th className={`${th} w-10 px-3`}><SelectAll name="ids" label="Select all waiting files" /></th>
              <th className={th}>Waiting file</th>
              <th className={`${th} w-24 sm:w-auto`}>On approval</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} data-testid="held-row">
                <td className={`${td} px-3`}>
                  <input type="checkbox" name="ids" value={r.id} aria-label={`Select ${r.fileName}`} className="mt-1 h-4 w-4 accent-brand" />
                </td>
                <td className={`${td} break-words`}><FileCell projectId={projectId} r={r} /></td>
                <td className={`${td} text-xs`}>{r.outcome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-3 border-t border-line p-4">
        <div>
          <label className={label} htmlFor={`${testId}-note`}>Note (required to reject)</label>
          <textarea className={input} id={`${testId}-note`} name="note" rows={2} maxLength={MAX_NOTE} placeholder="e.g. Wrong revision in the title block" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" name="decision" value="APPROVE" className={btn}>Approve and publish</button>
          <button type="submit" name="decision" value="REJECT" className={btnGhost}>Reject</button>
        </div>
      </div>
    </ActionForm>
  );
}

/** Read-only list (the uploader's own files, or decided files), with Withdraw while waiting. */
export function HeldList({ projectId, rows, testId = "held-list" }: { projectId: string; rows: HeldRow[]; testId?: string }) {
  return (
    <ul className={`${card} divide-y divide-line`} data-testid={testId}>
      {rows.map((r) => {
        const [text, cls] = statusBadge[r.status];
        return (
          <li key={r.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between" data-testid="held-item">
            <div className="min-w-0 flex-1">
              <FileCell projectId={projectId} r={r} />
              {r.status !== "PENDING" && r.decidedBy && (
                <p className="mt-1 pl-14 text-xs text-ink-soft">
                  {text} by {r.decidedBy}{r.decidedAt ? ` · ${r.decidedAt}` : ""}
                </p>
              )}
              {r.note && <p className="mt-1 pl-14 text-xs text-ink">{r.status === "REJECTED" ? "Reason: " : "Note: "}{r.note}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-2 pl-14 sm:pl-0">
              <span className={`${badge} ${cls}`}>{text}</span>
              {r.status === "PENDING" && <span className="text-xs text-ink-soft">{r.outcome}</span>}
              {r.canWithdraw && r.status === "PENDING" && (
                <form action={withdrawHeldUpload.bind(null, projectId, r.id)}>
                  <button className={btnDanger} aria-label={`Withdraw ${r.fileName}`}>Withdraw</button>
                </form>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
