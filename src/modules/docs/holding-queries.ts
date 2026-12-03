import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { HeldRow } from "@/components/docs/HeldUploads";
import { getDocsContext } from "./access";
import { pathUp } from "./folder-permissions";
import { approvalOutcome, isController } from "./holding";
import { nameKey } from "./logic";

type DocsCtx = Awaited<ReturnType<typeof getDocsContext>>;

/**
 * Held uploads matching `where`, as rows for the holding-area tables. Only rows the member
 * may see: in folders they control (Manage), or their own uploads.
 */
export async function loadHeldRows(ctx: DocsCtx, where: Prisma.HeldUploadWhereInput, opts: { withFolder?: boolean; take?: number } = {}): Promise<HeldRow[]> {
  const rows = await db.heldUpload.findMany({
    where: { ...where, projectId: ctx.project.id },
    include: { uploadedBy: { select: { name: true } }, decidedBy: { select: { name: true } } },
    orderBy: where.status === "PENDING" ? { createdAt: "asc" } : { decidedAt: "desc" },
    take: opts.take ?? 200,
  });
  const visible = rows.filter((r) => isController(ctx.levelOn(r.folderId)) || r.uploadedById === ctx.user.id);
  // what approval would do: stack onto a same-named document, or add a new one
  const pending = visible.filter((r) => r.status === "PENDING");
  const docs = pending.length
    ? await db.document.findMany({
        where: { OR: [...new Set(pending.map((r) => r.folderId))].map((folderId) => ({ folderId, nameKey: { in: pending.filter((p) => p.folderId === folderId).map((p) => nameKey(p.fileName)) } })) },
        select: { folderId: true, nameKey: true, currentVersion: true },
      })
    : [];
  const current = new Map(docs.map((d) => [`${d.folderId}/${d.nameKey}`, d.currentVersion]));
  // two waiting files with one name stack in upload order: the second "will be" one higher
  const ahead = new Map<string, number>();
  const fmt = new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short", timeZone: ctx.project.timezone });
  const pathOf = (folderId: string) =>
    pathUp(ctx.index, folderId)
      .reverse()
      .map((id) => ctx.index.byId.get(id)?.name ?? "")
      .join(" / ");
  const pendingOrder = [...pending].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const outcomes = new Map<string, string>();
  for (const r of pendingOrder) {
    const k = `${r.folderId}/${nameKey(r.fileName)}`;
    const before = (current.get(k) ?? 0) + (ahead.get(k) ?? 0);
    outcomes.set(r.id, approvalOutcome(before || null));
    ahead.set(k, (ahead.get(k) ?? 0) + 1);
  }
  return visible.map((r) => {
    const level = ctx.levelOn(r.folderId);
    const mine = r.uploadedById === ctx.user.id;
    return {
      id: r.id,
      fileName: r.fileName,
      size: r.size,
      uploadedBy: r.uploadedBy?.name ?? "Former member",
      uploadedAt: fmt.format(r.createdAt),
      folder: opts.withFolder ? { id: r.folderId, path: pathOf(r.folderId) } : null,
      outcome: outcomes.get(r.id) ?? "",
      status: r.status,
      decidedBy: r.decidedBy?.name ?? null,
      decidedAt: r.decidedAt ? fmt.format(r.decidedAt) : null,
      note: r.note,
      versionId: r.status === "APPROVED" && level !== "NONE" && level !== "VIEW" ? r.versionId : null,
      canDownload: isController(level) || (mine && level !== "NONE"),
      canWithdraw: mine,
    };
  });
}

/** Waiting files the member can decide on, and their own waiting files: for the sidebar badge. */
export async function holdingCounts(ctx: DocsCtx) {
  const pending = await db.heldUpload.findMany({ where: { projectId: ctx.project.id, status: "PENDING" }, select: { folderId: true, uploadedById: true } });
  return {
    toDecide: pending.filter((p) => isController(ctx.levelOn(p.folderId))).length,
    mine: pending.filter((p) => p.uploadedById === ctx.user.id).length,
    anyFolderHolds: ctx.folders.some((f) => f.holdUploads === true),
  };
}
