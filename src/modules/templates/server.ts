import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { copiesGrant, parentsFirst, type TemplateCounts } from "./logic";

type Tx = Prisma.TransactionClient;

/** What a template project holds, for the template page and the new-project form. */
export async function templateCounts(projectId: string): Promise<TemplateCounts> {
  const [folders, folderGrants, serviceGrants, members, issueTypes, issueStatuses, rootCauses, attributes, checklistTemplates, dailyLogItems] =
    await Promise.all([
      db.folder.count({ where: { projectId, root: null } }),
      db.folderPermission.count({ where: { folder: { projectId } } }),
      db.servicePermission.count({ where: { projectId } }),
      db.projectMember.count({ where: { projectId } }),
      db.issueType.count({ where: { projectId } }),
      db.issueStatus.count({ where: { projectId } }),
      db.issueRootCause.count({ where: { projectId } }),
      db.issueAttribute.count({ where: { projectId } }),
      db.checklistTemplate.count({ where: { projectId, archived: false } }),
      db.dailyLogTemplateItem.count({ where: { projectId } }),
    ]);
  return { folders, folderGrants, serviceGrants, members, issueTypes, issueStatuses, rootCauses, attributes, checklistTemplates, dailyLogItems };
}

export interface CopyResult {
  folders: number;
  folderGrants: number;
  serviceGrants: number;
  /** user ids of the members copied (not the creator), to announce afterwards */
  memberUserIds: string[];
  issueStatuses: number;
  issueTypes: number;
  checklistTemplates: number;
}

/**
 * Copies a template project's setup into a freshly created project, inside the caller's
 * transaction: subfolders and folder permissions, service permissions, optionally the
 * members (with their company, roles, access level and services), issue configuration,
 * checklist templates, daily log settings and the title-block regions. Documents, issues,
 * checklists, logs and locations are never copied. The target's root folders must exist.
 */
export async function copyProjectSetup(
  tx: Tx,
  opts: { sourceId: string; targetId: string; actorId: string; withMembers: boolean },
): Promise<CopyResult> {
  const { sourceId, targetId, actorId, withMembers } = opts;
  const result: CopyResult = { folders: 0, folderGrants: 0, serviceGrants: 0, memberUserIds: [], issueStatuses: 0, issueTypes: 0, checklistTemplates: 0 };

  // ---- members (first, so person grants below point at members) ----
  if (withMembers) {
    const members = await tx.projectMember.findMany({
      where: { projectId: sourceId, userId: { not: actorId } },
      include: { roles: true, user: { select: { passwordHash: true } } },
      orderBy: { addedAt: "asc" },
    });
    for (const m of members) {
      await tx.projectMember.create({
        data: {
          projectId: targetId,
          userId: m.userId,
          companyId: m.companyId,
          accessLevel: m.accessLevel,
          services: m.services,
          status: m.user.passwordHash ? "ACTIVE" : "INVITED",
          roles: m.roles.length ? { create: m.roles.map((r) => ({ roleId: r.roleId })) } : undefined,
        },
      });
      result.memberUserIds.push(m.userId);
    }
  }

  // ---- service permissions ----
  const grants = await tx.servicePermission.findMany({ where: { projectId: sourceId } });
  const serviceRows = grants
    .filter((g) => copiesGrant(g.subjectType, withMembers))
    .map((g) => ({ projectId: targetId, service: g.service, subjectType: g.subjectType, subjectId: g.subjectId, level: g.level }));
  if (serviceRows.length) result.serviceGrants = (await tx.servicePermission.createMany({ data: serviceRows, skipDuplicates: true })).count;

  // ---- folders and folder permissions ----
  const [sourceFolders, targetRoots] = await Promise.all([
    tx.folder.findMany({ where: { projectId: sourceId }, include: { permissions: true }, orderBy: [{ createdAt: "asc" }, { name: "asc" }] }),
    tx.folder.findMany({ where: { projectId: targetId, root: { not: null } } }),
  ]);
  const folderMap = new Map<string, string>();
  for (const f of sourceFolders) {
    if (!f.root) continue;
    const t = targetRoots.find((r) => r.root === f.root);
    if (t) folderMap.set(f.id, t.id);
    // a holding area set on a top-level folder carries over too
    if (t && f.holdUploads !== null) await tx.folder.update({ where: { id: t.id }, data: { holdUploads: f.holdUploads } });
  }
  for (const f of parentsFirst(sourceFolders)) {
    if (f.root) continue;
    const parentId = f.parentId ? folderMap.get(f.parentId) : undefined;
    if (!parentId) continue; // orphan: its parent wasn't copied
    const created = await tx.folder.create({ data: { projectId: targetId, parentId, name: f.name, createdById: actorId, holdUploads: f.holdUploads } });
    folderMap.set(f.id, created.id);
    result.folders++;
  }
  const folderGrantRows = sourceFolders.flatMap((f) => {
    const folderId = folderMap.get(f.id);
    if (!folderId) return [];
    return f.permissions
      .filter((p) => copiesGrant(p.subjectType, withMembers))
      .map((p) => ({ folderId, subjectType: p.subjectType, subjectId: p.subjectId, level: p.level }));
  });
  if (folderGrantRows.length) result.folderGrants = (await tx.folderPermission.createMany({ data: folderGrantRows, skipDuplicates: true })).count;

  // ---- issue configuration ----
  const statuses = await tx.issueStatus.findMany({ where: { projectId: sourceId }, orderBy: { order: "asc" } });
  const statusMap = new Map<string, string>();
  for (const s of parentsFirst(statuses)) {
    const created = await tx.issueStatus.create({
      data: {
        projectId: targetId,
        parentId: s.parentId ? (statusMap.get(s.parentId) ?? null) : null,
        name: s.name,
        color: s.color,
        closed: s.closed,
        draft: s.draft,
        isDefault: s.isDefault,
        order: s.order,
      },
    });
    statusMap.set(s.id, created.id);
    result.issueStatuses++;
  }
  const types = await tx.issueType.findMany({ where: { projectId: sourceId }, include: { subtypes: true }, orderBy: { name: "asc" } });
  for (const t of types) {
    await tx.issueType.create({
      data: {
        projectId: targetId,
        name: t.name,
        active: t.active,
        subtypes: t.subtypes.length ? { create: t.subtypes.map((s) => ({ name: s.name, active: s.active })) } : undefined,
      },
    });
    result.issueTypes++;
  }
  const [rootCauses, attributes] = await Promise.all([
    tx.issueRootCause.findMany({ where: { projectId: sourceId } }),
    tx.issueAttribute.findMany({ where: { projectId: sourceId }, orderBy: { createdAt: "asc" } }),
  ]);
  if (rootCauses.length) await tx.issueRootCause.createMany({ data: rootCauses.map((r) => ({ projectId: targetId, name: r.name })), skipDuplicates: true });
  for (const a of attributes)
    await tx.issueAttribute.create({ data: { projectId: targetId, name: a.name, kind: a.kind, options: a.options as Prisma.InputJsonValue } });

  // ---- checklist templates (archived ones stay behind) ----
  const checklistTemplates = await tx.checklistTemplate.findMany({
    where: { projectId: sourceId, archived: false },
    include: { sections: { include: { items: true } } },
    orderBy: { createdAt: "asc" },
  });
  for (const t of checklistTemplates) {
    await tx.checklistTemplate.create({
      data: {
        projectId: targetId,
        name: t.name,
        description: t.description,
        createdById: actorId,
        sections: {
          create: t.sections.map((s) => ({
            title: s.title,
            order: s.order,
            items: { create: s.items.map((i) => ({ label: i.label, kind: i.kind, required: i.required, order: i.order })) },
          })),
        },
      },
    });
    result.checklistTemplates++;
  }

  // ---- daily log settings and custom items ----
  const [logSettings, logItems, titleBlock] = await Promise.all([
    tx.dailyLogSettings.findUnique({ where: { projectId: sourceId } }),
    tx.dailyLogTemplateItem.findMany({ where: { projectId: sourceId } }),
    tx.titleBlockSettings.findUnique({ where: { projectId: sourceId } }),
  ]);
  if (logSettings) await tx.dailyLogSettings.create({ data: { projectId: targetId, workLogRequired: logSettings.workLogRequired } });
  if (logItems.length)
    await tx.dailyLogTemplateItem.createMany({
      data: logItems.map((i) => ({ projectId: targetId, label: i.label, kind: i.kind, required: i.required, order: i.order })),
    });

  // ---- sheet title-block regions ----
  if (titleBlock)
    await tx.titleBlockSettings.create({
      data: {
        projectId: targetId,
        numberRegion: titleBlock.numberRegion as Prisma.InputJsonValue,
        titleRegion: titleBlock.titleRegion as Prisma.InputJsonValue,
      },
    });

  return result;
}
