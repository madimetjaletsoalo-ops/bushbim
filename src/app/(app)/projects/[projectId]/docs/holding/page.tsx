import Link from "next/link";
import { notFound } from "next/navigation";
import { HeldDecisionTable, HeldList } from "@/components/docs/HeldUploads";
import { card } from "@/components/ui";
import { can } from "@/lib/permissions";
import { getDocsContext } from "@/modules/docs/access";
import { isController } from "@/modules/docs/holding";
import { holdingCounts, loadHeldRows } from "@/modules/docs/holding-queries";

type Tab = "waiting" | "mine" | "decided";

/** The holding area across the project: files waiting for approval, your own uploads, and recent decisions. */
export default async function HoldingPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { projectId } = await params;
  const sp = await searchParams;
  const ctx = await getDocsContext(projectId);
  if (!can(ctx.member, "DOCS", "view", ctx.grants)) notFound();
  const controls = ctx.folders.some((f) => isController(ctx.levelOn(f.id)));
  const counts = await holdingCounts(ctx);
  const tab: Tab = sp.tab === "mine" || sp.tab === "decided" ? sp.tab : controls ? "waiting" : "mine";

  const rows =
    tab === "waiting"
      ? (await loadHeldRows(ctx, { status: "PENDING" }, { withFolder: true })).filter((r) => r.folder && isController(ctx.levelOn(r.folder.id)))
      : tab === "mine"
        ? await loadHeldRows(ctx, { uploadedById: ctx.user.id }, { withFolder: true, take: 100 })
        : (await loadHeldRows(ctx, { status: { in: ["APPROVED", "REJECTED", "WITHDRAWN"] } }, { withFolder: true, take: 100 })).filter(
            (r) => r.folder && isController(ctx.levelOn(r.folder.id)),
          );
  // "mine": waiting files first, then the most recent decisions
  if (tab === "mine") rows.sort((a, b) => Number(b.status === "PENDING") - Number(a.status === "PENDING"));

  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: "waiting", label: `Waiting for approval${counts.toDecide ? ` (${counts.toDecide})` : ""}`, show: controls },
    { key: "mine", label: `My uploads${counts.mine ? ` (${counts.mine})` : ""}`, show: true },
    { key: "decided", label: "Decided", show: controls },
  ];
  const base = `/projects/${projectId}/docs/holding`;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Holding area</h2>
        <p className="mt-1 text-sm text-ink-soft">
          In folders with a holding area, uploads wait here until a document controller (anyone with Manage on the folder) approves them. Until then
          nobody else sees them: they aren&apos;t in the folder, search, sheets, reviews or transmittals.
        </p>
      </div>
      <nav className="flex overflow-x-auto rounded-md border border-line text-sm" aria-label="Holding area">
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <Link
              key={t.key}
              href={`${base}?tab=${t.key}`}
              aria-current={tab === t.key ? "page" : undefined}
              className={`flex-1 whitespace-nowrap px-3 py-1.5 text-center font-medium ${tab === t.key ? "bg-brand text-white" : "bg-surface hover:bg-muted"}`}
            >
              {t.label}
            </Link>
          ))}
      </nav>
      {rows.length === 0 ? (
        <div className={`${card} p-8 text-center text-sm text-ink-soft`} data-testid="holding-empty">
          {tab === "waiting" ? "Nothing is waiting for your approval." : tab === "mine" ? "You have no uploads in a holding area." : "No decisions yet."}
        </div>
      ) : tab === "waiting" ? (
        <HeldDecisionTable projectId={projectId} rows={rows} />
      ) : (
        <HeldList projectId={projectId} rows={rows} testId={tab === "mine" ? "my-held" : "decided-held"} />
      )}
    </div>
  );
}
