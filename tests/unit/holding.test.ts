import { describe, expect, it } from "vitest";
import {
  approvalOutcome,
  describeHolding,
  files,
  groupByUploader,
  holdingFor,
  isController,
  mustHold,
  parseDecision,
  publishOrder,
  settingOf,
  valueOf,
  type HoldingNode,
} from "@/modules/docs/holding";

const tree = (nodes: HoldingNode[]) => new Map(nodes.map((n) => [n.id, n]));

// Project Files › Commercial › Valuations › 2026, Plans
const folders = tree([
  { id: "pf", parentId: null, name: "Project Files" },
  { id: "com", parentId: "pf", name: "Commercial", holdUploads: true },
  { id: "val", parentId: "com", name: "Valuations" },
  { id: "y26", parentId: "val", name: "2026", holdUploads: false },
  { id: "plans", parentId: null, name: "Plans", holdUploads: null },
]);

function form(entries: [string, string][]) {
  return {
    getAll: (k: string) => entries.filter(([n]) => n === k).map(([, v]) => v),
    get: (k: string) => entries.find(([n]) => n === k)?.[1] ?? null,
  };
}

describe("holdingFor", () => {
  it("is off when no folder on the path sets it", () => {
    expect(holdingFor(folders, "plans")).toEqual({ on: false, inheritedFrom: null, explicit: false });
    expect(holdingFor(folders, "pf")).toEqual({ on: false, inheritedFrom: null, explicit: false });
  });
  it("is on where it is set", () => {
    expect(holdingFor(folders, "com")).toEqual({ on: true, inheritedFrom: null, explicit: true });
  });
  it("is inherited by subfolders, naming the folder it comes from", () => {
    expect(holdingFor(folders, "val")).toEqual({ on: true, inheritedFrom: { id: "com", name: "Commercial" }, explicit: true });
  });
  it("a subfolder can switch it off for itself and below", () => {
    expect(holdingFor(folders, "y26")).toEqual({ on: false, inheritedFrom: null, explicit: true });
  });
  it("treats unknown folders as off and survives cycles", () => {
    expect(holdingFor(folders, "nope").on).toBe(false);
    const loop = tree([
      { id: "a", parentId: "b", name: "A" },
      { id: "b", parentId: "a", name: "B" },
    ]);
    expect(holdingFor(loop, "a").on).toBe(false);
  });
});

describe("mustHold / isController", () => {
  it("holds uploads below Manage only when the holding area is on", () => {
    expect(mustHold({ on: true }, "UPLOAD")).toBe(true);
    expect(mustHold({ on: true }, "EDIT")).toBe(true);
    expect(mustHold({ on: true }, "MANAGE")).toBe(false);
    expect(mustHold({ on: false }, "UPLOAD")).toBe(false);
  });
  it("document controllers are the members with Manage", () => {
    expect(isController("MANAGE")).toBe(true);
    expect(isController("EDIT")).toBe(false);
    expect(isController("NONE")).toBe(false);
  });
});

describe("settings", () => {
  it("round-trips between the stored value and the form setting", () => {
    for (const v of [true, false, null]) expect(valueOf(settingOf(v))).toBe(v);
    expect(settingOf(undefined)).toBe("INHERIT");
  });
  it("describes the state for the panel", () => {
    expect(describeHolding(holdingFor(folders, "plans"))).toBe("Off. Uploads publish straight away.");
    expect(describeHolding(holdingFor(folders, "com"))).toBe("On. Uploads wait for a document controller's approval.");
    expect(describeHolding(holdingFor(folders, "val"))).toBe("On (from Commercial). Uploads wait for a document controller's approval.");
    expect(describeHolding(holdingFor(folders, "y26"))).toBe("Off. Uploads publish straight away.");
  });
});

describe("approvalOutcome", () => {
  it("says whether approval adds a file or stacks a version", () => {
    expect(approvalOutcome(null)).toBe("New file");
    expect(approvalOutcome(0)).toBe("New file");
    expect(approvalOutcome(2)).toBe("Will be V3");
  });
});

describe("parseDecision", () => {
  it("approves the checked files, deduplicated, with an optional note", () => {
    const r = parseDecision(form([["ids", "a"], ["ids", "b"], ["ids", "a"], ["decision", "APPROVE"], ["note", "  "]]));
    expect(r.success && r.data).toEqual({ ids: ["a", "b"], decision: "APPROVE", note: "" });
  });
  it("needs a reason to reject", () => {
    const r = parseDecision(form([["ids", "a"], ["decision", "REJECT"], ["note", ""]]));
    expect(r.success).toBe(false);
    expect(!r.success && r.error.issues[0].message).toBe("Give a reason for the rejection.");
    const ok = parseDecision(form([["ids", "a"], ["decision", "REJECT"], ["note", " Wrong revision "]]));
    expect(ok.success && ok.data.note).toBe("Wrong revision");
  });
  it("needs at least one file and a known decision", () => {
    expect(parseDecision(form([["decision", "APPROVE"]])).success).toBe(false);
    expect(parseDecision(form([["ids", "a"], ["decision", "DELETE"]])).success).toBe(false);
  });
  it("caps the batch and the note", () => {
    const many = Array.from({ length: 101 }, (_, i): [string, string] => ["ids", `id${i}`]);
    expect(parseDecision(form([...many, ["decision", "APPROVE"]])).success).toBe(false);
    expect(parseDecision(form([["ids", "a"], ["decision", "REJECT"], ["note", "x".repeat(1001)]])).success).toBe(false);
  });
});

describe("batches", () => {
  it("publishes the oldest upload first so same-named files stack in arrival order", () => {
    const t = (s: number) => new Date(2026, 11, 2, 9, 0, s);
    const rows = [
      { id: "c", createdAt: t(3) },
      { id: "a", createdAt: t(1) },
      { id: "b2", createdAt: t(2) },
      { id: "b1", createdAt: t(2) },
    ];
    expect(publishOrder(rows).map((r) => r.id)).toEqual(["a", "b1", "b2", "c"]);
    expect(rows[0].id).toBe("c"); // not sorted in place
  });
  it("groups decided files per uploader, skipping former members", () => {
    const g = groupByUploader([
      { id: "1", uploadedById: "u1" },
      { id: "2", uploadedById: null },
      { id: "3", uploadedById: "u2" },
      { id: "4", uploadedById: "u1" },
    ]);
    expect([...g.keys()]).toEqual(["u1", "u2"]);
    expect(g.get("u1")?.map((r) => r.id)).toEqual(["1", "4"]);
  });
  it("counts files", () => {
    expect(files(1)).toBe("1 file");
    expect(files(3)).toBe("3 files");
  });
});
