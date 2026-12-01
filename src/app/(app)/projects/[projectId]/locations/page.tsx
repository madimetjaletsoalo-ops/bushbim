import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { ConfirmButton } from "@/components/docs/ConfirmButton";
import { badge, btnDanger, btnGhost, card, input, label } from "@/components/ui";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { addLocation, deleteLocation, importLocations, moveLocation, updateLocation } from "@/modules/locations/actions";
import { KIND_LABELS, LOCATION_KINDS, MAX_DEPTH, MAX_LOCATIONS, subtreeIds, type TreeNode } from "@/modules/locations/logic";
import { getLocationsContext } from "@/modules/locations/server";

const KIND_STYLES: Record<string, string> = {
  SITE: "bg-brand/10 text-brand",
  ZONE: "bg-amber-100 text-amber-900",
  VILLA: "bg-emerald-100 text-emerald-900",
  SUITE: "bg-teal-100 text-teal-900",
  ROOM: "bg-sky-100 text-sky-900",
  AREA: "bg-muted text-ink-soft",
};

export default async function LocationsPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { projectId } = await params;
  const { edit } = await searchParams;
  const ctx = await getLocationsContext(projectId);
  if (!ctx.canView) notFound();
  const base = `/projects/${projectId}`;
  const seeIssues = can(ctx.member, "ISSUES", "view", ctx.grants);
  const issueManager = can(ctx.member, "ISSUES", "manage", ctx.grants);
  const seeChecklists = can(ctx.member, "CHECKLISTS", "view", ctx.grants);
  const seePhotos = seeIssues || seeChecklists || can(ctx.member, "DOCS", "view", ctx.grants);

  // what's at each place (only the modules the member can open; drafts only for their creator unless Manager)
  const [issueCounts, checklistCounts] = await Promise.all([
    seeIssues
      ? db.issue.groupBy({
          by: ["locationId"],
          where: { projectId, locationId: { not: null }, ...(issueManager ? {} : { OR: [{ status: { draft: false } }, { createdById: ctx.user.id }] }) },
          _count: true,
        })
      : [],
    seeChecklists ? db.checklist.groupBy({ by: ["locationId"], where: { projectId, locationId: { not: null } }, _count: true }) : [],
  ]);
  const direct = (rows: { locationId: string | null; _count: number }[]) => new Map(rows.map((r) => [r.locationId!, r._count]));
  const issuesAt = direct(issueCounts);
  const checklistsAt = direct(checklistCounts);
  // totals include everything inside each place: one pass up the tree
  const totals = new Map<string, { issues: number; checklists: number }>();
  const sum = (n: TreeNode): { issues: number; checklists: number } => {
    const t = { issues: issuesAt.get(n.id) ?? 0, checklists: checklistsAt.get(n.id) ?? 0 };
    for (const c of n.children) {
      const ct = sum(c);
      t.issues += ct.issues;
      t.checklists += ct.checklists;
    }
    totals.set(n.id, t);
    return t;
  };
  ctx.tree.forEach(sum);

  const editing = edit ? ctx.flat.find((n) => n.id === edit) : undefined;
  const editingIds = new Set(editing ? subtreeIds(ctx.locations, editing.id) : []);
  // the places to open so the one being edited shows
  const openIds = new Set<string>();
  for (let p = editing?.parentId; p && !openIds.has(p); p = ctx.locations.find((l) => l.id === p)?.parentId ?? null) openIds.add(p);
  const kindCounts = LOCATION_KINDS.map((k) => [k, ctx.flat.filter((n) => n.kind === k).length] as const).filter(([, n]) => n > 0);

  const Node = ({ n }: { n: TreeNode }) => {
    const { issues, checklists } = totals.get(n.id) ?? { issues: 0, checklists: 0 };
    const row = (
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-sm ${editing?.id === n.id ? "rounded bg-brand/5" : ""}`} data-testid="location-node">
        <span className={`${badge} ${KIND_STYLES[n.kind]}`}>{KIND_LABELS[n.kind]}</span>
        <span className="min-w-0 break-words font-medium" data-testid="location-name">{n.name}</span>
        <span className="flex flex-wrap gap-x-3 text-xs">
          {seeIssues && (
            <Link href={`${base}/issues?location=${n.id}`} className="text-brand hover:underline" aria-label={`Issues at ${n.path}`}>
              {issues === 1 ? "1 issue" : `${issues} issues`}
            </Link>
          )}
          {seeChecklists && (
            <Link href={`${base}/checklists?location=${n.id}`} className="text-brand hover:underline" aria-label={`Checklists at ${n.path}`}>
              {checklists === 1 ? "1 checklist" : `${checklists} checklists`}
            </Link>
          )}
          {seePhotos && (
            <Link href={`${base}/${seeIssues ? "issues" : "docs"}/photos?location=${n.id}`} className="text-brand hover:underline" aria-label={`Photos at ${n.path}`}>
              Photos
            </Link>
          )}
          {ctx.canManage && (
            <Link href={`?edit=${n.id}#edit-location`} className="text-ink-soft hover:underline" aria-label={`Edit ${n.path}`}>
              Edit
            </Link>
          )}
        </span>
      </div>
    );
    if (!n.children.length) return <li>{row}</li>;
    return (
      <li>
        <details open={n.depth < 2 || editingIds.has(n.id) || openIds.has(n.id)} className="group">
          <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className="flex items-start gap-1">
              <span aria-hidden className="mt-1.5 inline-block w-3 text-xs text-ink-soft transition group-open:rotate-90">▶</span>
              <span className="min-w-0 flex-1">{row}</span>
            </span>
          </summary>
          <ul className="ml-1.5 border-l border-line pl-3">
            {n.children.map((c) => <Node key={c.id} n={c} />)}
          </ul>
        </details>
      </li>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Locations</h2>
          <p className="mt-1 text-sm text-ink-soft">
            The places on this resort: Site › Zone › Villa or Suite › Room. Issues, checklists and photos are recorded against them, and filtering by a place includes everything inside it.
          </p>
        </div>
        {ctx.flat.length > 0 && (
          <a href={`/api/projects/${projectId}/locations/export`} className={btnGhost} data-testid="export-locations">Export CSV</a>
        )}
      </div>

      <section className={`${card} p-4 sm:p-5`} data-testid="location-tree">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">Tree</h3>
          <p className="text-xs text-ink-soft" data-testid="location-summary">
            {ctx.flat.length === 0 ? "No locations yet." : `${ctx.flat.length} of up to ${MAX_LOCATIONS}: ${kindCounts.map(([k, n]) => `${n} ${KIND_LABELS[k].toLowerCase()}${n === 1 ? "" : "s"}`).join(", ")}`}
          </p>
        </div>
        {ctx.flat.length === 0 ? (
          <p className="text-sm text-ink-soft">
            {ctx.canManage ? "Add the site below, then its zones, villas, suites and rooms, or import them all from a CSV." : "A project admin or Issues Manager hasn't set up the locations yet."}
          </p>
        ) : (
          <ul className="space-y-0.5">{ctx.tree.map((n) => <Node key={n.id} n={n} />)}</ul>
        )}
      </section>

      {ctx.canManage && editing && (
        <section id="edit-location" className={`${card} space-y-4 p-4 sm:p-5`} data-testid="edit-location">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="min-w-0 break-words font-semibold">Edit {editing.path}</h3>
            <Link href="?" className="text-sm text-ink-soft hover:underline">Close</Link>
          </div>
          <ActionForm key={`u-${editing.id}`} action={updateLocation.bind(null, projectId, editing.id)} resetOnSuccess={false} className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end" testId="rename-location-form">
            <div>
              <label className={label} htmlFor="el-name">Name</label>
              <input className={input} id="el-name" name="name" maxLength={60} required defaultValue={editing.name} />
            </div>
            <div>
              <label className={label} htmlFor="el-kind">Type</label>
              <select className={input} id="el-kind" name="kind" defaultValue={ctx.locations.find((l) => l.id === editing.id)?.kind ?? ""}>
                <option value="">Automatic ({KIND_LABELS[editing.kind]})</option>
                {LOCATION_KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
              </select>
            </div>
            <SubmitButton>Save</SubmitButton>
          </ActionForm>
          <ActionForm key={`m-${editing.id}`} action={moveLocation.bind(null, projectId, editing.id)} resetOnSuccess={false} className="grid gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_auto] sm:items-end" testId="move-location-form">
            <div>
              <label className={label} htmlFor="el-parent">Move inside</label>
              <select className={input} id="el-parent" name="parentId" defaultValue={editing.parentId ?? ""}>
                <option value="">— Top level —</option>
                {ctx.flat.filter((n) => !editingIds.has(n.id) && n.depth < MAX_DEPTH - 1).map((n) => <option key={n.id} value={n.id}>{n.path}</option>)}
              </select>
            </div>
            <SubmitButton>Move</SubmitButton>
          </ActionForm>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
            <p className="text-sm text-ink-soft">
              {editingIds.size > 1 ? `Deleting removes the ${editingIds.size - 1} places inside it too. ` : ""}Issues, checklists and photos there keep their details but lose their location.
            </p>
            <form action={deleteLocation.bind(null, projectId, editing.id)}>
              <ConfirmButton className={btnDanger} message={`Delete ${editing.path}${editingIds.size > 1 ? ` and the ${editingIds.size - 1} places inside it` : ""}?`}>Delete location</ConfirmButton>
            </form>
          </div>
        </section>
      )}

      {ctx.canManage && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className={`${card} p-4 sm:p-5`}>
            <h3 className="font-semibold">Add a location</h3>
            <ActionForm action={addLocation.bind(null, projectId)} className="mt-3 space-y-3" testId="add-location-form">
              <div>
                <label className={label} htmlFor="nl-name">Location name</label>
                <input className={input} id="nl-name" name="name" maxLength={60} required placeholder="e.g. Villa 3" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={label} htmlFor="nl-parent">Inside</label>
                  <select className={input} id="nl-parent" name="parentId" defaultValue={editing && editing.depth < MAX_DEPTH - 1 ? editing.id : ""}>
                    <option value="">— Top level —</option>
                    {ctx.flat.filter((n) => n.depth < MAX_DEPTH - 1).map((n) => <option key={n.id} value={n.id}>{n.path}</option>)}
                  </select>
                </div>
                <div>
                  <label className={label} htmlFor="nl-kind">Type</label>
                  <select className={input} id="nl-kind" name="kind" defaultValue="">
                    <option value="">Automatic (by level)</option>
                    {LOCATION_KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                  </select>
                </div>
              </div>
              <SubmitButton>Add location</SubmitButton>
            </ActionForm>
          </section>

          <section className={`${card} p-4 sm:p-5`}>
            <h3 className="font-semibold">Import from CSV</h3>
            <p className="mt-1 text-sm text-ink-soft">
              One place per row, one level per column. Places already in the tree are matched by name and skipped, so you can import the same file again after adding rows.
            </p>
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-medium text-brand">Format and example</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">
                <li>An optional header names the levels: <code>Site</code>, <code>Zone</code>, <code>Villa/Suite</code> (or <code>Villa</code>, <code>Suite</code>), <code>Room</code>, <code>Area</code>, <code>Level 5</code>.</li>
                <li>An optional <code>Type</code> column sets the type of the row&apos;s last place.</li>
                <li>Blank cells at the start of a row repeat the row above, so an indented outline works.</li>
                <li>A single column like <code>Main Lodge &gt; North &gt; Villa 3</code> works too.</li>
                <li>Exported CSVs import back unchanged. Up to {MAX_DEPTH} levels and {MAX_LOCATIONS} places.</li>
              </ul>
              <pre className="mt-2 overflow-x-auto rounded bg-muted p-2 text-xs">{`Site,Zone,Villa/Suite,Room
Main Lodge,North camp,Villa 1,Bedroom
Main Lodge,North camp,Villa 1,Bathroom
Main Lodge,North camp,Suite 2,Lounge
Main Lodge,Spa,,`}</pre>
            </details>
            <ActionForm action={importLocations.bind(null, projectId)} className="mt-3 space-y-3" testId="import-locations-form">
              <div>
                <label className={label} htmlFor="il-csv">Paste CSV</label>
                <textarea className={`${input} font-mono`} id="il-csv" name="csv" rows={6} spellCheck={false} placeholder="Site,Zone,Villa/Suite,Room" />
              </div>
              <div>
                <label className={label} htmlFor="il-file">…or choose a CSV file</label>
                <input className="block w-full text-sm" id="il-file" name="file" type="file" accept=".csv,text/csv,text/plain" />
              </div>
              <SubmitButton>Import</SubmitButton>
            </ActionForm>
          </section>
        </div>
      )}
    </div>
  );
}
