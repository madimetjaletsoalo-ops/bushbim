import { describe, expect, it } from "vitest";
import {
  addProblem,
  buildTree,
  defaultKind,
  flatten,
  kindOf,
  locationRows,
  moveProblem,
  parseKind,
  parseLocationCsv,
  planImport,
  subtreeIds,
  type Loc,
} from "@/modules/locations/logic";
import { toCsv } from "@/modules/issues/logic";

const tree: Loc[] = [
  { id: "site", parentId: null, name: "Main Lodge" },
  { id: "north", parentId: "site", name: "North" },
  { id: "v10", parentId: "north", name: "Villa 10" },
  { id: "v2", parentId: "north", name: "Villa 2" },
  { id: "bath", parentId: "v2", name: "Bathroom", kind: "ROOM" },
  { id: "spa", parentId: null, name: "Spa", kind: "AREA" },
];

describe("kinds", () => {
  it("defaults by depth, with suites at the villa level", () => {
    expect([0, 1, 2, 3, 4].map((d) => defaultKind(d))).toEqual(["SITE", "ZONE", "VILLA", "ROOM", "AREA"]);
    expect(defaultKind(2, "Suite 4")).toBe("SUITE");
    expect(defaultKind(2, "Suitcase store")).toBe("VILLA");
    expect(kindOf({ name: "Spa", kind: "AREA" }, 0)).toBe("AREA");
  });
  it("parses form values", () => {
    expect(parseKind("villa")).toBe("VILLA");
    expect(parseKind("")).toBeNull();
    expect(parseKind("auto")).toBeNull();
    expect(parseKind("castle")).toBeUndefined();
  });
});

describe("tree", () => {
  it("builds paths in natural order", () => {
    const flat = flatten(buildTree(tree));
    expect(flat.map((n) => n.path)).toEqual(["Main Lodge", "Main Lodge › North", "Main Lodge › North › Villa 2", "Main Lodge › North › Villa 2 › Bathroom", "Main Lodge › North › Villa 10", "Spa"]);
    expect(flat.map((n) => n.kind)).toEqual(["SITE", "ZONE", "VILLA", "ROOM", "VILLA", "AREA"]);
  });
  it("survives a cycle and orphans", () => {
    const bad: Loc[] = [
      { id: "a", parentId: "b", name: "A" },
      { id: "b", parentId: "a", name: "B" },
      { id: "c", parentId: "gone", name: "C" },
    ];
    expect(flatten(buildTree(bad)).map((n) => n.name)).toEqual(["C"]);
    expect(subtreeIds(bad, "a").sort()).toEqual(["a", "b"]);
  });
  it("collects a subtree", () => {
    expect(subtreeIds(tree, "north").sort()).toEqual(["bath", "north", "v10", "v2"]);
    expect(subtreeIds(tree, "nope")).toEqual([]);
  });
});

describe("moves and adds", () => {
  it("refuses moving into itself, duplicates and too deep", () => {
    expect(moveProblem(tree, "north", "v2")).toMatch(/inside itself/);
    expect(moveProblem(tree, "north", "site")).toMatch(/already there/);
    expect(moveProblem(tree, "v2", null)).toBeNull();
    expect(moveProblem([...tree, { id: "x", parentId: "spa", name: "villa 2" }], "v2", "spa")).toMatch(/already a "Villa 2"/);
    const deep: Loc[] = [0, 1, 2, 3, 4, 5].map((i) => ({ id: `d${i}`, parentId: i ? `d${i - 1}` : null, name: `L${i}` }));
    expect(moveProblem([...deep, ...tree], "north", "d4")).toMatch(/6 levels/);
    expect(moveProblem([...deep, ...tree], "spa", "d4")).toBeNull();
  });
  it("checks new names", () => {
    expect(addProblem(tree, "north", "site")).toMatch(/already there/);
    expect(addProblem(tree, "South", "site")).toBeNull();
    expect(addProblem(tree, "X", "missing")).toMatch(/parent/);
  });
});

describe("CSV import", () => {
  it("reads columns with a header, villa/suite kinds and a Type column", () => {
    const { rows, errors } = parseLocationCsv("Site,Zone,Villa/Suite,Room,Type\nMain Lodge,North,Villa 3,Bedroom,\nMain Lodge,North,Suite 1,,\nMain Lodge,Pool deck,,,area\n");
    expect(errors).toEqual([]);
    expect(rows[0].cells.map((c) => c.kind)).toEqual(["SITE", "ZONE", "VILLA", "ROOM"]);
    expect(rows[1].cells[2]).toEqual({ name: "Suite 1", kind: "SUITE", explicit: false });
    expect(rows[2].cells[1]).toEqual({ name: "Pool deck", kind: "AREA", explicit: true });
  });
  it("reads an indented outline and path cells without a header", () => {
    const { rows, errors } = parseLocationCsv("Main Lodge\n,North\n,,Villa 1\n,,,Lounge\nSpa > Treatment room 1\n\"Spa › Treatment room 2\"\n");
    expect(errors).toEqual([]);
    expect(rows.map((r) => r.cells.map((c) => c.name).join("/"))).toEqual(["Main Lodge", "Main Lodge/North", "Main Lodge/North/Villa 1", "Main Lodge/North/Villa 1/Lounge", "Spa/Treatment room 1", "Spa/Treatment room 2"]);
  });
  it("reports blank levels, bad types, long names and too deep rows by line", () => {
    const { rows, errors } = parseLocationCsv(`,Orphan\nA,,C\nA,B,C,D,E,F,G\nA,${"x".repeat(61)}\nA,B,Villa\n`);
    expect(rows.map((r) => r.line)).toEqual([5]);
    expect(errors.map((e) => e.line)).toEqual([1, 2, 3, 4]);
    expect(errors[1].message).toMatch(/Level 2 is blank/);
    expect(errors[2].message).toMatch(/6 levels/);
    const typed = parseLocationCsv("Site,Type\nZ,castle\nY,zone\n");
    expect(typed.errors).toEqual([{ line: 2, message: 'Unknown type "castle". Use Site, Zone, Villa, Suite, Room or Area.' }]);
    expect(typed.rows[0].cells).toEqual([{ name: "Y", kind: "ZONE", explicit: true }]);
  });
  it("plans only what's missing, parents first, matching names case-insensitively", () => {
    const { rows } = parseLocationCsv("Site,Zone,Villa/Suite,Room\nmain lodge,North,Villa 2,Bathroom\nMain Lodge,North,Villa 2,Bedroom\nMain Lodge,South,Suite 9,Deck\nMain Lodge,South,Suite 9,Lounge\n");
    const plan = planImport(tree, rows);
    expect(plan.errors).toEqual([]);
    expect(plan.matched).toBe(4);
    expect(plan.creates.map((c) => [c.name, c.kind, c.parentId, c.depth])).toEqual([
      ["Bedroom", "ROOM", "v2", 3],
      ["South", "ZONE", "site", 1],
      ["Suite 9", "SUITE", null, 2],
      ["Deck", "ROOM", null, 3],
      ["Lounge", "ROOM", null, 3],
    ]);
    expect(plan.creates[2].parentKey).toBe(plan.creates[1].key);
    expect(plan.creates[4].parentKey).toBe(plan.creates[2].key);
  });
  it("changes kinds of existing places only from a Type column", () => {
    const header = planImport(tree, parseLocationCsv("Site,Zone,Room\nMain Lodge,North,Villa 2\n").rows);
    expect(header.kindUpdates).toEqual([]);
    const typed = planImport(tree, parseLocationCsv("Site,Zone,Villa/Suite,Type\nMain Lodge,North,Villa 2,Suite\n").rows);
    expect(typed.kindUpdates).toEqual([{ id: "v2", kind: "SUITE" }]);
  });
  it("stops at the project limit", () => {
    const many: Loc[] = Array.from({ length: 1999 }, (_, i) => ({ id: `l${i}`, parentId: null, name: `L${i}` }));
    const plan = planImport(many, parseLocationCsv("A\nB\n").rows);
    expect(plan.creates.map((c) => c.name)).toEqual(["A"]);
    expect(plan.errors).toEqual([{ line: 2, message: "A project can have up to 2000 locations." }]);
  });
  it("round-trips through the export", () => {
    const named: Loc[] = [...tree, { id: "eq", parentId: "spa", name: "=SUM(1)" }];
    const csv = toCsv(locationRows(named));
    expect(csv.split("\r\n")[0]).toBe("Site,Zone,Villa/Suite,Room,Type");
    expect(csv).toContain("Main Lodge,North,Villa 2,Bathroom,Room");
    const again = planImport(named, parseLocationCsv(csv).rows);
    expect(again.creates).toEqual([]);
    expect(again.kindUpdates).toEqual([]);
    expect(again.matched).toBe(named.length);
    // into an empty project it rebuilds the same tree
    const fresh = planImport([], parseLocationCsv(csv).rows);
    expect(fresh.creates.map((c) => `${c.name}:${c.kind}`)).toEqual(["Main Lodge:SITE", "North:ZONE", "Villa 2:VILLA", "Bathroom:ROOM", "Villa 10:VILLA", "Spa:AREA", "=SUM(1):ZONE"]);
  });
});
