"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { getStorage } from "@/lib/storage";
import type { ActionState } from "@/modules/admin/types";
import { folderAccess, getDocsContext } from "./access";
import { SETTING_LABELS, files, groupByUploader, isController, parseDecision, publishOrder, settingOf, settingSchema, valueOf } from "./holding";
import { notifyDecision } from "./holding-server";
import { publishStoredFile } from "./publish";

// Holding area actions. Each one re-checks access: Document Control on the project,
// and Manage on the held file's folder (document controllers) or being its uploader.

const fail = (error: string): ActionState => ({ ok: false, error });
const revalidateDocs = (projectId: string) => revalidatePath(`/projects/${projectId}/docs`, "layout");

/** Turns a folder's holding area on or off, or makes it follow the parent folder. Needs Manage. */
export async function setHoldingArea(projectId: string, folderId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await folderAccess(projectId, folderId, "MANAGE");
  if (!ctx) return fail("You don't have permission to change this folder's holding area.");
  const parsed = settingSchema.safeParse(form.get("holding"));
  if (!parsed.success) return fail("Choose a setting.");
  const from = settingOf(ctx.folders.find((f) => f.id === folderId)?.holdUploads);
  if (from === parsed.data) return { ok: true, message: "No change" };
  await db.$transaction(async (tx) => {
    await tx.folder.update({ where: { id: folderId }, data: { holdUploads: valueOf(parsed.data) } });
    await tx.auditEvent.create({
      data: { actorId: ctx.user.id, projectId, action: "folder.holding_set", details: { folderId, folder: ctx.folder.name, from, to: parsed.data } },
    });
  });
  const waiting = await db.heldUpload.count({ where: { folderId, status: "PENDING" } });
  revalidateDocs(projectId);
  return {
    ok: true,
    message: `Saved: ${SETTING_LABELS[parsed.data]}${parsed.data !== "ON" && waiting ? `. ${files(waiting)} already waiting still need a decision.` : ""}`,
  };
}

class AlreadyDecided extends Error {}

/** Approves or rejects held files (one or many). Only document controllers of each file's folder. */
export async function decideHeldUploads(projectId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getDocsContext(projectId);
  if (!can(ctx.member, "DOCS", "view", ctx.grants)) return fail("You don't have access to Document Control.");
  const parsed = parseDecision(form);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const { ids, decision, note } = parsed.data;
  const rows = await db.heldUpload.findMany({ where: { id: { in: ids }, projectId, status: "PENDING" } });
  const allowed = rows.filter((r) => isController(ctx.levelOn(r.folderId)));
  if (!allowed.length) return fail(rows.length ? "You can't decide on these files: that needs Manage on their folder." : "These files were already decided or withdrawn.");
  const skipped = ids.length - allowed.length;

  const done: typeof allowed = [];
  if (decision === "APPROVE") {
    for (const h of publishOrder(allowed)) {
      try {
        await publishStoredFile(
          projectId,
          { folderId: h.folderId, key: h.storageKey, name: h.fileName, size: h.size, contentType: h.contentType, uploadedById: h.uploadedById },
          h.uploadedById ?? ctx.user.id,
          async (tx, versionId) => {
            // claim it: a second controller approving at the same moment gets nothing
            const claimed = await tx.heldUpload.updateMany({
              where: { id: h.id, status: "PENDING" },
              data: { status: "APPROVED", decidedById: ctx.user.id, decidedAt: new Date(), note: note || null, versionId },
            });
            if (claimed.count !== 1) throw new AlreadyDecided();
            await tx.auditEvent.create({
              data: {
                actorId: ctx.user.id,
                projectId,
                action: "document.held_approved",
                details: { heldUploadId: h.id, name: h.fileName, folderId: h.folderId, folder: ctx.index.byId.get(h.folderId)?.name ?? "", versionId, ...(note ? { note } : {}) },
              },
            });
          },
        );
        done.push(h);
      } catch (e) {
        if (!(e instanceof AlreadyDecided)) throw e;
      }
    }
  } else {
    await db.$transaction(async (tx) => {
      for (const h of allowed) {
        const claimed = await tx.heldUpload.updateMany({
          where: { id: h.id, status: "PENDING" },
          data: { status: "REJECTED", decidedById: ctx.user.id, decidedAt: new Date(), note },
        });
        if (claimed.count !== 1) continue;
        await tx.auditEvent.create({
          data: {
            actorId: ctx.user.id,
            projectId,
            action: "document.held_rejected",
            details: { heldUploadId: h.id, name: h.fileName, folderId: h.folderId, folder: ctx.index.byId.get(h.folderId)?.name ?? "", reason: note },
          },
        });
        done.push(h);
      }
    });
    // a rejected file is never published, so its stored object goes
    try {
      if (done.length) await getStorage().remove(done.map((h) => h.storageKey));
    } catch (e) {
      console.error("holding: failed to remove rejected files", e);
    }
  }

  if (!done.length) return fail("These files were already decided or withdrawn.");
  await notifyDecision(ctx, decision === "APPROVE", groupByUploader(done.filter((h) => h.uploadedById !== ctx.user.id)), note);
  revalidateDocs(projectId);
  revalidatePath(`/projects/${projectId}/search`);
  const missed = skipped + (allowed.length - done.length);
  return {
    ok: true,
    message: `${decision === "APPROVE" ? "Approved and published" : "Rejected"} ${files(done.length)}${missed ? ` (${missed} skipped: already decided or not yours to decide)` : ""}`,
  };
}

/** The uploader takes back a file that is still waiting. */
export async function withdrawHeldUpload(projectId: string, heldId: string) {
  const ctx = await getDocsContext(projectId);
  if (typeof heldId !== "string" || heldId.length > 64) return;
  const h = await db.heldUpload.findFirst({ where: { id: heldId, projectId, uploadedById: ctx.user.id, status: "PENDING" } });
  if (!h) return;
  const claimed = await db.$transaction(async (tx) => {
    const c = await tx.heldUpload.updateMany({ where: { id: h.id, status: "PENDING" }, data: { status: "WITHDRAWN", decidedById: ctx.user.id, decidedAt: new Date() } });
    if (c.count !== 1) return false;
    await tx.auditEvent.create({
      data: { actorId: ctx.user.id, projectId, action: "document.held_withdrawn", details: { heldUploadId: h.id, name: h.fileName, folderId: h.folderId } },
    });
    return true;
  });
  if (!claimed) return;
  try {
    await getStorage().remove([h.storageKey]);
  } catch (e) {
    console.error("holding: failed to remove withdrawn file", e);
  }
  revalidateDocs(projectId);
}
