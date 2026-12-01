// Pure helpers for the project location tree (Site → Zone → Villa/Suite → Room):
// tree building, kinds, moves, CSV import planning and CSV export.
// No database imports, so everything here is unit tested.
import { z } from "zod";
import { splitLine } from "@/lib/csv";

export const LOCATION_KINDS = ["SITE", "ZONE", "VILLA", "SUITE", "ROOM", "AREA"] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];
export const KIND_LABELS: Record<LocationKind, string> = { SITE: "Site", ZONE: "Zone", VILLA: "Villa", SUITE: "Suite", ROOM: "Room", AREA: "Area" };

/** Six levels: Site › Zone › Villa/Suite › Room, plus two spare (e.g. a wing or an en-suite). */
export const MAX_DEPTH = 6;
export const MAX_LOCATIONS = 2000;
export const MAX_NAME = 60;
/** Lines read from one CSV import, so a stray huge file can't tie up the server. */
export const MAX_IMPORT_LINES = 5000;

export type Loc = { id: string; parentId: string | null; name: string; kind?: LocationKind | null };

/** The usual kind at each depth (0 = top level). Names starting "Suite" at the villa level are suites. */
export function defaultKind(depth: number, name = ""): LocationKind {
  if (depth === 0) return "SITE";
  if (depth === 1) return "ZONE";
  if (depth === 2) return /^\s*suite\b/i.test(name) ? "SUITE" : "VILLA";
  if (depth === 3) return "ROOM";
  return "AREA";
}

/** The kind to show: the stored one, or the default for its depth (places made before kinds existed). */
export const kindOf = (l: Pick<Loc, "kind" | "name">, depth: number): LocationKind => l.kind ?? defaultKind(depth, l.name);

/** Reads a kind from a form or CSV value ("villa", "Villa", "VILLA"); "" or "auto" means none. */
export function parseKind(v: string): LocationKind | null | undefined {
  const s = v.trim().toUpperCase();
  if (!s || s === "AUTO") return null;
  return (LOCATION_KINDS as readonly string[]).includes(s) ? (s as LocationKind) : undefined;
}

export const nameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name")
  .max(MAX_NAME, `Keep names under ${MAX_NAME} characters`)
  .refine((s) => !/[\u0000-\u001f›]/.test(s), "Names can't contain › or control characters");

const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

export type TreeNode = { id: string; name: string; kind: LocationKind; depth: number; path: string; parentId: string | null; children: TreeNode[] };

/** The locations as a tree, siblings in natural order ("Villa 2" before "Villa 10"). Orphans become roots. */
export function buildTree(locs: Loc[]): TreeNode[] {
  const ids = new Set(locs.map((l) => l.id));
  const kids = new Map<string | null, Loc[]>();
  for (const l of locs) {
    const p = l.parentId && ids.has(l.parentId) ? l.parentId : null;
    kids.set(p, [...(kids.get(p) ?? []), l]);
  }
  const seen = new Set<string>();
  const walk = (parentId: string | null, depth: number, prefix: string): TreeNode[] =>
    (kids.get(parentId) ?? [])
      .filter((l) => !seen.has(l.id))
      .sort((a, b) => natural(a.name, b.name))
      .map((l) => {
        seen.add(l.id);
        const path = prefix ? `${prefix} › ${l.name}` : l.name;
        return { id: l.id, name: l.name, kind: kindOf(l, depth), depth, path, parentId, children: depth < 20 ? walk(l.id, depth + 1, path) : [] };
      });
  return walk(null, 0, "");
}

/** Depth-first list of the tree: the order of a location picker. */
export function flatten(tree: TreeNode[]): TreeNode[] {
  const out: TreeNode[] = [];
  const visit = (n: TreeNode) => {
    out.push(n);
    n.children.forEach(visit);
  };
  tree.forEach(visit);
  return out;
}

/** A location and everything inside it: filtering by "Zone North" includes its villas and rooms. */
export function subtreeIds(locs: Pick<Loc, "id" | "parentId">[], id: string): string[] {
  if (!locs.some((l) => l.id === id)) return [];
  const kids = new Map<string, string[]>();
  for (const l of locs) if (l.parentId) kids.set(l.parentId, [...(kids.get(l.parentId) ?? []), l.id]);
  const out: string[] = [];
  const seen = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    out.push(cur);
    stack.push(...(kids.get(cur) ?? []));
  }
  return out;
}

/** Depth of a location (0 = top level). */
export function depthOf(locs: Pick<Loc, "id" | "parentId">[], id: string): number {
  const byId = new Map(locs.map((l) => [l.id, l]));
  let d = 0;
  for (let l = byId.get(id); l?.parentId && d < 50; l = byId.get(l.parentId)) d++;
  return d;
}

/** Levels below a location, counting itself (a room alone is 1). */
function height(locs: Pick<Loc, "id" | "parentId">[], id: string): number {
  const kids = locs.filter((l) => l.parentId === id);
  return 1 + Math.max(0, ...kids.map((k) => height(locs, k.id)));
}

/** Why a location can't move under newParentId (null = top level), or null when it can. */
export function moveProblem(locs: Loc[], id: string, newParentId: string | null): string | null {
  const l = locs.find((x) => x.id === id);
  if (!l) return "Location not found.";
  if (newParentId === l.parentId) return "It's already there.";
  if (newParentId) {
    if (!locs.some((x) => x.id === newParentId)) return "Choose where to move it from the list.";
    if (subtreeIds(locs, id).includes(newParentId)) return "A location can't move inside itself.";
  }
  const top = newParentId ? depthOf(locs, newParentId) + 1 : 0;
  if (top + height(locs, id) > MAX_DEPTH) return `Locations go up to ${MAX_DEPTH} levels deep.`;
  if (locs.some((x) => x.id !== id && x.parentId === newParentId && x.name.toLowerCase() === l.name.toLowerCase())) return `There's already a "${l.name}" there.`;
  return null;
}

/** Why a new place named `name` can't go under parentId, or null. */
export function addProblem(locs: Loc[], name: string, parentId: string | null): string | null {
  if (parentId && !locs.some((l) => l.id === parentId)) return "Choose a parent from the list.";
  if (parentId && depthOf(locs, parentId) + 1 >= MAX_DEPTH) return `Locations go up to ${MAX_DEPTH} levels deep.`;
  if (locs.some((l) => l.parentId === parentId && l.name.toLowerCase() === name.toLowerCase())) return `"${name}" is already there.`;
  if (locs.length >= MAX_LOCATIONS) return `A project can have up to ${MAX_LOCATIONS} locations.`;
  return null;
}

// ---------- CSV import ----------

/** One path from the file; `explicit` marks a kind from a Type column rather than a column header. */
export type CsvRow = { line: number; cells: { name: string; kind: LocationKind | null; explicit: boolean }[] };
export type CsvError = { line: number; message: string };

const HEADER_KINDS: Record<string, LocationKind | "VILLA_OR_SUITE" | "TYPE" | "PATH" | null> = {
  site: "SITE",
  zone: "ZONE",
  villa: "VILLA",
  suite: "SUITE",
  "villa/suite": "VILLA_OR_SUITE",
  "villa or suite": "VILLA_OR_SUITE",
  "villa / suite": "VILLA_OR_SUITE",
  unit: "VILLA_OR_SUITE",
  room: "ROOM",
  area: "AREA",
  type: "TYPE",
  kind: "TYPE",
  path: "PATH",
  location: "PATH",
};
const headerKind = (cell: string) => {
  const k = cell.trim().toLowerCase();
  if (k in HEADER_KINDS) return HEADER_KINDS[k];
  return /^level\s*\d+$/.test(k) ? null : undefined;
};

/** Removes the quote our CSV export puts before =, +, - and @ so spreadsheets don't run them. */
const undefuse = (s: string) => (/^'[=+\-@]/.test(s) ? s.slice(1) : s);
/** "Main Lodge > North > Villa 3", "Main Lodge › North › Villa 3" or "Main Lodge / North / Villa 3". */
const splitPath = (s: string) => s.split(/\s*(?:›|>|\s\/\s)\s*/).map((p) => p.trim());

/**
 * Reads a location CSV. Each row is one path, one level per column: Site, Zone, Villa/Suite, Room…
 * - A header row is optional; its column names (Site, Zone, Villa, Suite, Villa/Suite, Room, Area, Level 5)
 *   set the kind of each level, and a "Type" column sets the kind of the row's last place.
 * - Leading blank cells repeat the row above, so an indented outline works too.
 * - A single "Path" column may hold "Site > Zone > Villa 3" (› and " / " also separate levels).
 */
export function parseLocationCsv(text: string): { rows: CsvRow[]; errors: CsvError[] } {
  const rows: CsvRow[] = [];
  const errors: CsvError[] = [];
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  if (lines.length > MAX_IMPORT_LINES) return { rows, errors: [{ line: MAX_IMPORT_LINES + 1, message: `Import up to ${MAX_IMPORT_LINES} lines at a time.` }] };
  let levels: (LocationKind | "VILLA_OR_SUITE" | null)[] = [];
  let typeCol = -1;
  let headerDone = false;
  let prev: string[] = [];
  lines.forEach((raw, idx) => {
    const line = idx + 1;
    if (!raw.trim()) return;
    let cells = splitLine(raw).map(undefuse);
    if (!headerDone) {
      headerDone = true;
      const kinds = cells.map(headerKind);
      if (cells.some((c) => c) && cells.every((c, i) => !c || kinds[i] !== undefined)) {
        typeCol = kinds.indexOf("TYPE");
        levels = kinds.filter((k) => k !== "TYPE").map((k) => (k === "PATH" ? null : (k ?? null))) as typeof levels;
        return;
      }
    }
    let typeValue = "";
    if (typeCol >= 0) {
      typeValue = cells[typeCol] ?? "";
      cells = cells.filter((_, i) => i !== typeCol);
    }
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    if (!cells.length) return;
    if (cells.filter(Boolean).length === 1 && cells[0] && /›|>|\s\/\s/.test(cells[0])) cells = splitPath(cells[0]);
    // leading blanks repeat the row above
    const lead = cells.findIndex(Boolean);
    if (lead > 0) {
      if (prev.length < lead) return void errors.push({ line, message: "Blank cells at the start of a row repeat the row above, but there's nothing above to repeat." });
      cells = [...prev.slice(0, lead), ...cells.slice(lead)];
    }
    const gap = cells.findIndex((c) => !c);
    if (gap >= 0) return void errors.push({ line, message: `Level ${gap + 1} is blank between two names.` });
    if (cells.length > MAX_DEPTH) return void errors.push({ line, message: `Locations go up to ${MAX_DEPTH} levels deep.` });
    for (const c of cells) {
      const ok = nameSchema.safeParse(c);
      if (!ok.success) return void errors.push({ line, message: `"${c.slice(0, 80)}": ${ok.error.issues[0]!.message}` });
    }
    const rowKind = typeValue ? parseKind(typeValue) : null;
    if (rowKind === undefined) return void errors.push({ line, message: `Unknown type "${typeValue.slice(0, 40)}". Use Site, Zone, Villa, Suite, Room or Area.` });
    prev = cells;
    rows.push({
      line,
      cells: cells.map((name, i) => {
        if (i === cells.length - 1 && rowKind) return { name, kind: rowKind, explicit: true };
        const h = levels[i];
        return { name, kind: h === "VILLA_OR_SUITE" ? (/^\s*suite\b/i.test(name) ? "SUITE" : "VILLA") : (h ?? null), explicit: false };
      }),
    });
  });
  return { rows, errors };
}

export type PlannedLocation = { key: string; parentKey: string | null; parentId: string | null; name: string; kind: LocationKind; depth: number };
export type ImportPlan = { creates: PlannedLocation[]; kindUpdates: { id: string; kind: LocationKind }[]; matched: number; errors: CsvError[] };

/**
 * What an import would do against the existing tree. Names match case-insensitively, so importing the
 * same file twice adds nothing. Parents come before their children in `creates`. New places take their
 * kind from the file (Type column, then column header, then depth); an existing place changes kind only
 * when a Type column names a different one for it.
 */
export function planImport(existing: Loc[], rows: CsvRow[]): ImportPlan {
  const errors: CsvError[] = [];
  const childKey = (parentId: string | null, name: string) => `${parentId ?? ""}\u0000${name.toLowerCase()}`;
  const children = new Map(existing.map((l) => [childKey(l.parentId, l.name), l]));
  const depthCache = new Map<string, number>();
  const depth = (id: string) => depthCache.get(id) ?? (depthCache.set(id, depthOf(existing, id)), depthCache.get(id)!);
  const creates: PlannedLocation[] = [];
  const planned = new Map<string, PlannedLocation>();
  const matched = new Set<string>();
  const kindUpdates = new Map<string, LocationKind>();
  for (const row of rows) {
    let parentId: string | null = null;
    let parentKey: string | null = null;
    for (let i = 0; i < row.cells.length; i++) {
      const { name, kind, explicit } = row.cells[i];
      const found: Loc | undefined = parentKey === null ? children.get(childKey(parentId, name)) : undefined;
      if (found) {
        matched.add(found.id);
        if (explicit && kind && kindOf(found, depth(found.id)) !== kind) kindUpdates.set(found.id, kind);
        parentId = found.id;
        continue;
      }
      const key: string = `${parentKey ?? parentId ?? ""}\u0001${name.toLowerCase()}`;
      const p = planned.get(key);
      if (p) {
        if (explicit && kind) p.kind = kind;
        parentKey = key;
        continue;
      }
      const at = parentKey ? planned.get(parentKey)!.depth + 1 : parentId ? depth(parentId) + 1 : 0;
      if (at >= MAX_DEPTH) {
        errors.push({ line: row.line, message: `Locations go up to ${MAX_DEPTH} levels deep.` });
        break;
      }
      if (existing.length + creates.length >= MAX_LOCATIONS) {
        errors.push({ line: row.line, message: `A project can have up to ${MAX_LOCATIONS} locations.` });
        break;
      }
      const c: PlannedLocation = { key, parentKey, parentId: parentKey ? null : parentId, name, kind: kind ?? defaultKind(at, name), depth: at };
      planned.set(key, c);
      creates.push(c);
      parentKey = key;
    }
  }
  return { creates, kindUpdates: [...kindUpdates].map(([id, kind]) => ({ id, kind })), matched: matched.size, errors };
}

// ---------- CSV export ----------

const LEVEL_HEADERS = ["Site", "Zone", "Villa/Suite", "Room", "Level 5", "Level 6"];

/** Every location as one row (its full path, one level per column) plus its type. Re-imports cleanly. */
export function locationRows(locs: Loc[]): string[][] {
  const nodes = flatten(buildTree(locs));
  const width = Math.max(1, ...nodes.map((n) => n.depth + 1));
  const header = [...LEVEL_HEADERS.slice(0, Math.min(width, MAX_DEPTH)), "Type"];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pathOf = (n: TreeNode): string[] => (n.parentId && byId.get(n.parentId) ? [...pathOf(byId.get(n.parentId)!), n.name] : [n.name]);
  return [header, ...nodes.map((n) => {
    const p = pathOf(n);
    return [...p, ...Array(width - p.length).fill(""), KIND_LABELS[n.kind]];
  })];
}
