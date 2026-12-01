import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { getProjectContext } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { buildTree, flatten, subtreeIds } from "./logic";

/**
 * The project's location tree and the member's rights on it, once per request.
 * Anyone who uses Issues, Checklists or Document Control (photos) can see the tree;
 * project admins and Issues or Checklists Managers build it.
 */
export const getLocationsContext = cache(async (projectId: string) => {
  const ctx = await getProjectContext(projectId);
  const locations = await db.location.findMany({ where: { projectId }, select: { id: true, parentId: true, name: true, kind: true }, orderBy: { name: "asc" } });
  const tree = buildTree(locations);
  return {
    ...ctx,
    locations,
    tree,
    flat: flatten(tree),
    canView: ctx.isAdmin || (["ISSUES", "CHECKLISTS", "DOCS"] as const).some((s) => can(ctx.member, s, "view", ctx.grants)),
    canManage: ctx.isAdmin || can(ctx.member, "ISSUES", "manage", ctx.grants) || can(ctx.member, "CHECKLISTS", "manage", ctx.grants),
  };
});
export type LocationsContext = Awaited<ReturnType<typeof getLocationsContext>>;

/** Ids of a location and everything inside it, for "at this location" filters; null when the id isn't in the project. */
export function locationFilterIds(locations: { id: string; parentId: string | null }[], id: string): string[] | null {
  if (!id) return null;
  const ids = subtreeIds(locations, id);
  return ids.length ? ids : null;
}
