// Pure Project template logic (item 15): what a template copies, in which order,
// and how it is described. No database access so it can be unit-tested.

export const TEMPLATE_PARTS = ["folders", "permissions", "issues", "checklists", "dailyLogs"] as const;
export type TemplatePart = (typeof TEMPLATE_PARTS)[number];

export const TEMPLATE_PART_LABELS: Record<TemplatePart, string> = {
  folders: "Folders, folder permissions and holding areas",
  permissions: "Service permissions for roles and companies",
  issues: "Issue types, statuses, root causes and custom attributes",
  checklists: "Checklist templates",
  dailyLogs: "Daily log settings and custom items",
};

/**
 * Orders tree rows so every parent comes before its children (rows whose parent
 * is not in the list count as top level). Rows in a cycle are dropped, never looped on.
 * Siblings keep their input order.
 */
export function parentsFirst<T extends { id: string; parentId: string | null }>(rows: T[]): T[] {
  const ids = new Set(rows.map((r) => r.id));
  const children = new Map<string | null, T[]>();
  for (const r of rows) {
    const key = r.parentId && ids.has(r.parentId) ? r.parentId : null;
    const list = children.get(key);
    if (list) list.push(r);
    else children.set(key, [r]);
  }
  const out: T[] = [];
  const queue = [...(children.get(null) ?? [])];
  while (queue.length) {
    const r = queue.shift()!;
    out.push(r);
    queue.push(...(children.get(r.id) ?? []));
  }
  return out;
}

export type GrantSubject = "DEFAULT" | "USER" | "ROLE" | "COMPANY";

/**
 * Whether a service or folder grant is copied into the new project. Roles, companies and
 * the "project members" default always come across; a grant to one person only when
 * the template's members are copied too (otherwise it would point at a non-member).
 */
export function copiesGrant(subjectType: GrantSubject, withMembers: boolean): boolean {
  return subjectType === "USER" ? withMembers : true;
}

export interface TemplateCounts {
  folders: number;
  folderGrants: number;
  serviceGrants: number;
  members: number;
  issueTypes: number;
  issueStatuses: number;
  rootCauses: number;
  attributes: number;
  checklistTemplates: number;
  dailyLogItems: number;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Lines describing what a template holds, for the template page and the new-project form. */
export function describeTemplate(c: TemplateCounts, withMembers = false): string[] {
  const lines: string[] = [];
  lines.push(`${plural(c.folders, "subfolder")} with ${plural(c.folderGrants, "folder permission")}`);
  lines.push(plural(c.serviceGrants, "service permission"));
  if (withMembers) lines.push(plural(c.members, "member"));
  lines.push(`${plural(c.issueTypes, "issue type")}, ${plural(c.issueStatuses, "status", "statuses")}, ${plural(c.rootCauses, "root cause")}, ${plural(c.attributes, "custom attribute")}`);
  lines.push(plural(c.checklistTemplates, "checklist template"));
  lines.push(plural(c.dailyLogItems, "daily log item"));
  return lines;
}

/** Short one-line summary for a template choice, e.g. "8 folders · 9 statuses · 3 checklist templates". */
export function templateBlurb(c: Pick<TemplateCounts, "folders" | "issueStatuses" | "checklistTemplates">): string {
  return [plural(c.folders, "folder"), plural(c.issueStatuses, "status", "statuses"), plural(c.checklistTemplates, "checklist template")].join(" · ");
}
