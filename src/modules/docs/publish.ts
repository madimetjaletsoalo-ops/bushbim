import "server-only";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { autoStartReviews } from "@/modules/reviews/server";
import { queueVersion, runIndexJobs } from "@/modules/search/indexer";
import { nameKey, versionLabel } from "./logic";
import { syncSheetsForVersion } from "./sheets-server";

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export type StoredFile = { folderId: string; key: string; name: string; size: number; contentType: string; uploadedById: string | null };

/**
 * Makes a stored file a document version: a file whose name matches an existing document
 * in the folder (ignoring case) stacks as the next version (V2, V3…). Then splits sheets,
 * auto-starts reviews and queues text indexing. Used by direct uploads and by approvals
 * from the holding area. `actorId` is who the audit event names; `extra` runs in the same
 * transaction (e.g. marking a held upload approved).
 */
export async function publishStoredFile(
  projectId: string,
  file: StoredFile,
  actorId: string,
  extra?: (tx: Prisma.TransactionClient, versionId: string) => Promise<unknown>,
) {
  const save = () =>
    db.$transaction(async (tx) => {
      const key = nameKey(file.name);
      const existing = await tx.document.findUnique({ where: { folderId_nameKey: { folderId: file.folderId, nameKey: key } } });
      const doc = existing
        ? await tx.document.update({
            where: { id: existing.id },
            data: { currentVersion: { increment: 1 }, size: file.size, contentType: file.contentType, updatedAt: new Date() },
          })
        : await tx.document.create({
            data: { projectId, folderId: file.folderId, name: file.name, nameKey: key, currentVersion: 1, size: file.size, contentType: file.contentType },
          });
      const version = await tx.documentVersion.create({
        data: {
          documentId: doc.id,
          number: doc.currentVersion,
          storageKey: file.key,
          fileName: file.name,
          size: file.size,
          contentType: file.contentType,
          uploadedById: file.uploadedById,
        },
      });
      await tx.auditEvent.create({
        data: {
          actorId,
          projectId,
          action: existing ? "document.version_added" : "document.uploaded",
          details: { documentId: doc.id, name: doc.name, version: versionLabel(doc.currentVersion), size: file.size },
        },
      });
      if (extra) await extra(tx, version.id);
      return { ...doc, versionId: version.id };
    });

  let doc;
  try {
    doc = await save();
  } catch (e) {
    // two uploads of a new name at once: the second retries and stacks
    if (!isUniqueViolation(e)) throw e;
    doc = await save();
  }
  // PDFs and images under Plans become sheets (number and title read from the title block)
  try {
    await syncSheetsForVersion(projectId, doc.versionId);
  } catch (e) {
    console.error("sheets: failed for", doc.name, e);
  }
  // workflows set to auto-start on this folder open a review of the new version
  try {
    if (await autoStartReviews(projectId, file.folderId, doc.versionId, file.uploadedById ?? actorId))
      revalidatePath(`/projects/${projectId}/reviews`, "layout");
  } catch (e) {
    console.error("reviews: auto-start failed for", doc.name, e);
  }
  // full-text search: read the file's text (OCR for scans) once the response is sent
  try {
    await queueVersion(projectId, doc.versionId);
    after(() => runIndexJobs({ limit: 10 }).catch((e) => console.error("search: index run failed", e)));
  } catch (e) {
    console.error("search: couldn't queue", doc.name, e);
  }
  return doc;
}
