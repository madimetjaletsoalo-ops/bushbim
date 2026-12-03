// Holding area (quarantine) per folder. Pure logic, unit tested.
//
// Rules:
// - A folder's setting is On, Off or "Same as parent" (null). The nearest folder with a
//   setting decides, walking up to the root; with none, uploads publish straight away.
// - When the holding area is on, an upload by someone below Manage on the folder is held:
//   it is stored, but it isn't a document (no version, sheets, search, reviews or
//   transmittals) until a document controller approves it.
// - Document controllers are the members with Manage on the folder (project admins,
//   Document Control managers and anyone granted Manage there). Their own uploads publish.
// - The uploader can see and withdraw their own held files while they wait.
import { z } from "zod";
import { levelAtLeast, type FolderLevel } from "./folder-permissions";

export interface HoldingNode {
  id: string;
  parentId: string | null;
  name: string;
  holdUploads?: boolean | null;
}

export type HoldingSetting = "INHERIT" | "ON" | "OFF";
export const HOLDING_SETTINGS: HoldingSetting[] = ["INHERIT", "ON", "OFF"];

export const settingOf = (v: boolean | null | undefined): HoldingSetting => (v === true ? "ON" : v === false ? "OFF" : "INHERIT");
export const valueOf = (s: HoldingSetting): boolean | null => (s === "ON" ? true : s === "OFF" ? false : null);

export interface HoldingState {
  on: boolean;
  /** null when set on this folder (or nowhere); otherwise the folder the setting comes from */
  inheritedFrom: { id: string; name: string } | null;
  /** whether any folder on the path sets it */
  explicit: boolean;
}

/** Whether uploads to `folderId` are held, and which folder decides it. Cycle-safe. */
export function holdingFor(byId: Map<string, HoldingNode>, folderId: string): HoldingState {
  const seen = new Set<string>();
  let cur = byId.get(folderId);
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.holdUploads === true || cur.holdUploads === false) {
      return { on: cur.holdUploads, inheritedFrom: cur.id === folderId ? null : { id: cur.id, name: cur.name }, explicit: true };
    }
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return { on: false, inheritedFrom: null, explicit: false };
}

/** Document controllers (Manage) publish directly; everyone else waits when the holding area is on. */
export const mustHold = (holding: Pick<HoldingState, "on">, uploaderLevel: FolderLevel) => holding.on && !levelAtLeast(uploaderLevel, "MANAGE");

export const isController = (level: FolderLevel) => levelAtLeast(level, "MANAGE");

/** What approving a held file will do, given the current version of a same-named document in the folder (if any). */
export function approvalOutcome(currentVersion: number | null | undefined): string {
  return currentVersion ? `Will be V${currentVersion + 1}` : "New file";
}

export const MAX_DECISION_BATCH = 100;
export const MAX_NOTE = 1000;

export const decisionSchema = z
  .object({
    ids: z.array(z.string().min(1).max(64)).min(1, "Choose at least one file.").max(MAX_DECISION_BATCH, `Choose up to ${MAX_DECISION_BATCH} files at a time.`),
    decision: z.enum(["APPROVE", "REJECT"]),
    note: z.string().trim().max(MAX_NOTE, `Keep the note under ${MAX_NOTE} characters.`).default(""),
  })
  .refine((d) => d.decision !== "REJECT" || d.note.length > 0, { message: "Give a reason for the rejection.", path: ["note"] });

export type Decision = z.infer<typeof decisionSchema>;

/** Reads the decision form: checked ids (deduplicated), the button pressed and the note. */
export function parseDecision(form: { getAll(name: string): unknown[]; get(name: string): unknown }) {
  const ids = [...new Set(form.getAll("ids").map(String).filter(Boolean))];
  return decisionSchema.safeParse({ ids, decision: String(form.get("decision") ?? ""), note: String(form.get("note") ?? "") });
}

export const settingSchema = z.enum(["INHERIT", "ON", "OFF"]);

export const SETTING_LABELS: Record<HoldingSetting, string> = {
  INHERIT: "Same as parent folder",
  ON: "On: hold uploads for approval",
  OFF: "Off: publish uploads straight away",
};

/** One line describing the folder's state, for the settings panel and the banner. */
export function describeHolding(state: HoldingState): string {
  if (!state.explicit) return "Off. Uploads publish straight away.";
  const where = state.inheritedFrom ? ` (from ${state.inheritedFrom.name})` : "";
  return state.on ? `On${where}. Uploads wait for a document controller's approval.` : `Off${where}. Uploads publish straight away.`;
}

/** "3 files", "1 file" */
export const files = (n: number) => `${n} file${n === 1 ? "" : "s"}`;

/** Groups decided files by uploader so each person gets one notification per decision. */
export function groupByUploader<T extends { uploadedById: string | null }>(rows: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    if (!r.uploadedById) continue;
    out.set(r.uploadedById, [...(out.get(r.uploadedById) ?? []), r]);
  }
  return out;
}

/**
 * Within one approval batch, the order to publish files in: oldest upload first, so two
 * held files with the same name stack as consecutive versions in the order they arrived.
 */
export function publishOrder<T extends { createdAt: Date; id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
}
