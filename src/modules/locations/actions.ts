"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { ActionState } from "@/modules/admin/types";
import { KIND_LABELS, MAX_IMPORT_LINES, addProblem, moveProblem, nameSchema, parseKind, parseLocationCsv, planImport, subtreeIds } from "./logic";
import { getLocationsContext, type LocationsContext } from "./server";

// Building the tree needs project admin, or Manager on Issues or Checklists (getLocationsContext.canManage).
// Every action re-checks that, validates its input with Zod and writes an AuditEvent.

const fail = (error: string): ActionState => ({ ok: false, error });
const ok = (message: string, details?: string[]): ActionState => ({ ok: true, message, details });
const str = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};
const idSchema = z.string().min(1).max(64);
const optionalId = z.string().max(64).transform((s) => s || null);
const kindSchema = z.string().max(10).transform((s, c) => {
  const k = parseKind(s);
  if (k === undefined) {
    c.addIssue({ code: "custom", message: "Choose a type from the list." });
    return z.NEVER;
  }
  return k;
});
const NOT_MANAGER = "Building the location tree needs project admin, or Manager on Issues or Checklists.";
const unique = (e: unknown) => typeof e === "object" && e !== null && "code" in e && (e as { code: string }).code === "P2002";

const refresh = (projectId: string) => {
  revalidatePath(`/projects/${projectId}/locations`);
  revalidatePath(`/projects/${projectId}/issues`, "layout");
  revalidatePath(`/projects/${projectId}/checklists`, "layout");
  revalidatePath(`/projects/${projectId}/docs/photos`);
};
const audit = (ctx: LocationsContext, action: string, details: Prisma.InputJsonValue, tx: Prisma.TransactionClient = db) =>
  tx.auditEvent.create({ data: { actorId: ctx.user.id, projectId: ctx.project.id, action, details } });

async function manager(projectId: string) {
  const ctx = await getLocationsContext(projectId);
  return ctx.canManage ? ctx : null;
}

export async function addLocation(projectId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await manager(projectId);
  if (!ctx) return fail(NOT_MANAGER);
  const parsed = z.object({ name: nameSchema, parentId: optionalId, kind: kindSchema }).safeParse({ name: str(form, "name"), parentId: str(form, "parentId"), kind: str(form, "kind") });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const { name, parentId, kind } = parsed.data;
  // Postgres treats NULL parents as distinct, so top-level duplicates are checked here
  const problem = addProblem(ctx.locations, name, parentId);
  if (problem) return fail(problem);
  try {
    await db.$transaction(async (tx) => {
      const l = await tx.location.create({ data: { projectId, parentId, name, kind } });
      await audit(ctx, "location.created", { locationId: l.id, name, parentId, kind }, tx);
    });
  } catch (e) {
    if (unique(e)) return fail(`"${name}" is already there.`);
    throw e;
  }
  refresh(projectId);
  return ok(`Added ${name}.`);
}

/** Renames a location and/or changes its type. */
export async function updateLocation(projectId: string, id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await manager(projectId);
  if (!ctx) return fail(NOT_MANAGER);
  const l = idSchema.safeParse(id).success ? ctx.locations.find((x) => x.id === id) : undefined;
  if (!l) return fail("Location not found.");
  const parsed = z.object({ name: nameSchema, kind: kindSchema }).safeParse({ name: str(form, "name"), kind: str(form, "kind") });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const { name, kind } = parsed.data;
  if (name === l.name && kind === l.kind) return ok("No changes.");
  if (ctx.locations.some((x) => x.id !== id && x.parentId === l.parentId && x.name.toLowerCase() === name.toLowerCase())) return fail(`"${name}" is already there.`);
  try {
    await db.$transaction(async (tx) => {
      await tx.location.update({ where: { id }, data: { name, kind } });
      await audit(ctx, "location.updated", { locationId: id, from: { name: l.name, kind: l.kind }, to: { name, kind } }, tx);
    });
  } catch (e) {
    if (unique(e)) return fail(`"${name}" is already there.`);
    throw e;
  }
  refresh(projectId);
  return ok(name === l.name ? `Saved ${name}.` : `Renamed ${l.name} to ${name}.`);
}

/** Moves a location (and everything inside it) under another one, or to the top level. */
export async function moveLocation(projectId: string, id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await manager(projectId);
  if (!ctx) return fail(NOT_MANAGER);
  const l = idSchema.safeParse(id).success ? ctx.locations.find((x) => x.id === id) : undefined;
  if (!l) return fail("Location not found.");
  const parsed = optionalId.safeParse(str(form, "parentId"));
  if (!parsed.success) return fail("Choose where to move it from the list.");
  const parentId = parsed.data;
  const problem = moveProblem(ctx.locations, id, parentId);
  if (problem) return fail(problem);
  const to = parentId ? ctx.flat.find((n) => n.id === parentId)!.path : "the top level";
  try {
    await db.$transaction(async (tx) => {
      await tx.location.update({ where: { id }, data: { parentId } });
      await audit(ctx, "location.moved", { locationId: id, name: l.name, fromParentId: l.parentId, toParentId: parentId, to }, tx);
    });
  } catch (e) {
    if (unique(e)) return fail(`There's already a "${l.name}" there.`);
    throw e;
  }
  refresh(projectId);
  return ok(`Moved ${l.name} to ${to}.`);
}

/** Deletes a location and the places inside it; issues, checklists and photos there lose their location. */
export async function deleteLocation(projectId: string, id: string) {
  const ctx = await manager(projectId);
  const l = ctx && idSchema.safeParse(id).success ? ctx.locations.find((x) => x.id === id) : undefined;
  if (!ctx || !l) return;
  const ids = subtreeIds(ctx.locations, id);
  await db.$transaction(async (tx) => {
    const [issues, checklists, photos] = await Promise.all([
      tx.issue.count({ where: { projectId, locationId: { in: ids } } }),
      tx.checklist.count({ where: { projectId, locationId: { in: ids } } }),
      tx.photo.count({ where: { projectId, locationId: { in: ids } } }),
    ]);
    await tx.location.delete({ where: { id } });
    await audit(ctx, "location.deleted", { locationId: id, name: l.name, places: ids.length, issues, checklists, photos }, tx);
  });
  refresh(projectId);
}

/**
 * Adds the places in a CSV (pasted, or a chosen file) that aren't in the tree yet.
 * All or nothing: if any line has a problem, nothing is added and every problem is listed.
 */
export async function importLocations(projectId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await manager(projectId);
  if (!ctx) return fail(NOT_MANAGER);
  const file = form.get("file");
  let text = str(form, "csv");
  if (file instanceof File && file.size > 0) {
    if (file.size > 1024 * 1024) return fail("The CSV file must be under 1 MB.");
    text = await file.text();
  }
  if (!z.string().trim().min(1).max(1024 * 1024).safeParse(text).success) return fail("Paste the CSV or choose a file.");
  const { rows, errors } = parseLocationCsv(text);
  const plan = planImport(ctx.locations, rows);
  const problems = [...errors, ...plan.errors].sort((a, b) => a.line - b.line);
  if (problems.length) {
    const shown = problems.slice(0, 20).map((e) => `Line ${e.line}: ${e.message}`);
    if (problems.length > 20) shown.push(`…and ${problems.length - 20} more.`);
    return { ok: false, error: `Nothing was imported. Fix ${problems.length === 1 ? "this line" : `these ${problems.length} lines`} and try again (up to ${MAX_IMPORT_LINES} lines).`, details: shown };
  }
  if (!rows.length) return fail("The CSV has no locations in it.");
  if (!plan.creates.length && !plan.kindUpdates.length) return ok(`Nothing new: all ${plan.matched} locations are already in the tree.`);
  try {
    await db.$transaction(
      async (tx) => {
        const ids = new Map<string, string>();
        for (const c of plan.creates) {
          const parentId = c.parentKey ? ids.get(c.parentKey)! : c.parentId;
          const row = await tx.location.create({ data: { projectId, parentId, name: c.name, kind: c.kind }, select: { id: true } });
          ids.set(c.key, row.id);
        }
        for (const u of plan.kindUpdates) await tx.location.update({ where: { id: u.id }, data: { kind: u.kind } });
        await audit(ctx, "location.imported", { added: plan.creates.length, retyped: plan.kindUpdates.length, alreadyThere: plan.matched, lines: rows.length }, tx);
      },
      { timeout: 60_000 },
    );
  } catch (e) {
    if (unique(e)) return fail("Someone changed the tree while it was importing. Try again.");
    throw e;
  }
  refresh(projectId);
  const parts = [`Added ${plan.creates.length} ${plan.creates.length === 1 ? "location" : "locations"}`];
  if (plan.kindUpdates.length) parts.push(`changed the type of ${plan.kindUpdates.length}`);
  if (plan.matched) parts.push(`${plan.matched} ${plan.matched === 1 ? "was" : "were"} already there`);
  return ok(
    `${parts.join(", ")}.`,
    plan.creates.slice(0, 10).map((c) => `${c.name} (${KIND_LABELS[c.kind]})`).concat(plan.creates.length > 10 ? [`…and ${plan.creates.length - 10} more`] : []),
  );
}
