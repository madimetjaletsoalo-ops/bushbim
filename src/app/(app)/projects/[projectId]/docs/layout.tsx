import { notFound } from "next/navigation";
import { DocsSidebar } from "@/components/docs/DocsSidebar";
import { db } from "@/lib/db";
import { getProjectContext } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getDocsContext } from "@/modules/docs/access";
import { buildTree, type RootKey } from "@/modules/docs/logic";
import { ensureRootFolders } from "@/modules/docs/roots";
import { holdingCounts } from "@/modules/docs/holding-queries";

export default async function DocsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { member, grants } = await getProjectContext(projectId);
  if (!can(member, "DOCS", "view", grants)) notFound();
  await ensureRootFolders(db, projectId);
  const docsCtx = await getDocsContext(projectId);
  const { folders, visible } = docsCtx;
  const counts = await holdingCounts(docsCtx);
  const holding = counts.anyFolderHolds || counts.toDecide > 0 || counts.mine > 0 ? { waiting: counts.toDecide + counts.mine } : null;
  // only folders the member can open, plus the path down to them
  const { visible: shown, openable } = visible();
  const tree = buildTree(
    folders.filter((f) => shown.has(f.id)).map((f) => ({ ...f, root: f.root as RootKey | null, locked: !openable.has(f.id) })),
  );
  const sets = await db.sheetSet.findMany({
    where: { projectId },
    include: { sheets: { select: { sheet: { select: { version: { select: { document: { select: { folderId: true } } } } } } } } },
    orderBy: { createdAt: "asc" },
  });
  // count only the sheets this member can see
  const visibleCount = (s: (typeof sets)[number]) => s.sheets.filter((x) => openable.has(x.sheet.version.document.folderId)).length;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 md:flex-row md:gap-6 md:py-6">
      <aside className="md:w-60 md:shrink-0">
        <DocsSidebar projectId={projectId} tree={tree} sets={sets.map((s) => ({ id: s.id, name: s.name, count: visibleCount(s) }))} holding={holding} />
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
