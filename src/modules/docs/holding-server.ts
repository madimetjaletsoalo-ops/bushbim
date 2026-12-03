import "server-only";
import { db } from "@/lib/db";
import type { MemberContext, ServiceKey } from "@/lib/permissions";
import { notify } from "@/modules/notifications/server";
import { getDocsContext } from "./access";
import { folderLevel } from "./folder-permissions";
import { files, isController } from "./holding";

type DocsCtx = Awaited<ReturnType<typeof getDocsContext>>;

/** Members with Manage on the folder: the document controllers who approve held uploads. */
export async function folderControllers(ctx: DocsCtx, folderId: string): Promise<string[]> {
  const members = await db.projectMember.findMany({
    where: { projectId: ctx.project.id },
    include: { user: { select: { accountRole: true } }, roles: { select: { roleId: true } } },
  });
  return members
    .filter((m) => {
      const mc: MemberContext = {
        userId: m.userId,
        accessLevel: m.accessLevel,
        isAccountAdmin: m.user.accountRole === "ACCOUNT_ADMIN",
        companyId: m.companyId,
        roleIds: m.roles.map((r) => r.roleId),
        services: m.services as ServiceKey[],
      };
      return isController(folderLevel(mc, ctx.grants, ctx.index, folderId));
    })
    .map((m) => m.userId);
}

/** A burst of uploads by one person to one folder notifies the controllers once. */
const BATCH_WINDOW_MS = 10 * 60 * 1000;

/** Keeps a stored upload in the folder's holding area and tells the document controllers. */
export async function holdUpload(ctx: DocsCtx, file: { folderId: string; key: string; name: string; size: number; contentType: string }) {
  const folderName = ctx.index.byId.get(file.folderId)?.name ?? "a folder";
  const recent = await db.heldUpload.count({
    where: { folderId: file.folderId, uploadedById: ctx.user.id, status: "PENDING", createdAt: { gte: new Date(Date.now() - BATCH_WINDOW_MS) } },
  });
  const held = await db.$transaction(async (tx) => {
    const h = await tx.heldUpload.create({
      data: {
        projectId: ctx.project.id,
        folderId: file.folderId,
        storageKey: file.key,
        fileName: file.name,
        size: file.size,
        contentType: file.contentType,
        uploadedById: ctx.user.id,
      },
    });
    await tx.auditEvent.create({
      data: { actorId: ctx.user.id, projectId: ctx.project.id, action: "document.held", details: { heldUploadId: h.id, name: h.fileName, folderId: file.folderId, folder: folderName, size: h.size } },
    });
    return h;
  });
  if (recent === 0) {
    await notify({
      projectId: ctx.project.id,
      actorId: ctx.user.id,
      userIds: await folderControllers(ctx, file.folderId),
      kind: "document.held",
      title: `Files waiting for approval in ${folderName}`,
      body: `${ctx.user.name} uploaded ${held.fileName} to ${folderName} on ${ctx.project.name}. It waits in the holding area until a document controller approves it.`,
      link: `/projects/${ctx.project.id}/docs/holding`,
    });
  }
  return held;
}

/** Tells each uploader what happened to their files, one message per person. */
export async function notifyDecision(
  ctx: DocsCtx,
  approved: boolean,
  uploaderFiles: Map<string, { fileName: string; folderId: string }[]>,
  note: string,
) {
  for (const [userId, rows] of uploaderFiles) {
    const folderIds = [...new Set(rows.map((r) => r.folderId))];
    const where = folderIds.length === 1 ? (ctx.index.byId.get(folderIds[0])?.name ?? "a folder") : `${folderIds.length} folders`;
    const names = rows.slice(0, 5).map((r) => r.fileName).join(", ") + (rows.length > 5 ? ` and ${rows.length - 5} more` : "");
    await notify({
      projectId: ctx.project.id,
      actorId: ctx.user.id,
      userIds: [userId],
      kind: approved ? "document.held_approved" : "document.held_rejected",
      title: approved ? `${files(rows.length)} approved in ${where}` : `${files(rows.length)} rejected in ${where}`,
      body: approved
        ? `${ctx.user.name} approved ${names} on ${ctx.project.name}. ${rows.length === 1 ? "It is" : "They are"} now published.${note ? ` Note: ${note}` : ""}`
        : `${ctx.user.name} rejected ${names} on ${ctx.project.name}. Reason: ${note}`,
      link: approved && folderIds.length === 1 ? `/projects/${ctx.project.id}/docs/folders/${folderIds[0]}` : `/projects/${ctx.project.id}/docs/holding?tab=mine`,
    });
  }
}
