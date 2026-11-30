import { describe, expect, it } from "vitest";
import { copiesGrant, describeTemplate, parentsFirst, templateBlurb, type TemplateCounts } from "@/modules/templates/logic";

const row = (id: string, parentId: string | null = null) => ({ id, parentId });

describe("parentsFirst", () => {
  it("puts every parent before its children", () => {
    const rows = [row("c", "b"), row("b", "a"), row("a"), row("d", "a")];
    const order = parentsFirst(rows).map((r) => r.id);
    expect(order).toEqual(["a", "b", "d", "c"]);
  });
  it("keeps sibling order", () => {
    expect(parentsFirst([row("x"), row("y"), row("z")]).map((r) => r.id)).toEqual(["x", "y", "z"]);
  });
  it("treats rows whose parent is missing as top level", () => {
    expect(parentsFirst([row("a", "gone"), row("b", "a")]).map((r) => r.id)).toEqual(["a", "b"]);
  });
  it("drops rows in a cycle instead of looping", () => {
    expect(parentsFirst([row("a", "b"), row("b", "a"), row("c")]).map((r) => r.id)).toEqual(["c"]);
  });
  it("handles an empty list", () => expect(parentsFirst([])).toEqual([]));
});

describe("copiesGrant", () => {
  it("always copies defaults, roles and companies", () => {
    for (const t of ["DEFAULT", "ROLE", "COMPANY"] as const) {
      expect(copiesGrant(t, false)).toBe(true);
      expect(copiesGrant(t, true)).toBe(true);
    }
  });
  it("copies a person's grant only with the members", () => {
    expect(copiesGrant("USER", false)).toBe(false);
    expect(copiesGrant("USER", true)).toBe(true);
  });
});

const counts: TemplateCounts = {
  folders: 1,
  folderGrants: 3,
  serviceGrants: 2,
  members: 4,
  issueTypes: 6,
  issueStatuses: 9,
  rootCauses: 1,
  attributes: 0,
  checklistTemplates: 3,
  dailyLogItems: 2,
};

describe("describeTemplate", () => {
  it("lists what is copied, with singulars and plurals", () => {
    expect(describeTemplate(counts)).toEqual([
      "1 subfolder with 3 folder permissions",
      "2 service permissions",
      "6 issue types, 9 statuses, 1 root cause, 0 custom attributes",
      "3 checklist templates",
      "2 daily log items",
    ]);
  });
  it("mentions members only when they are copied", () => {
    expect(describeTemplate(counts, true)).toContain("4 members");
    expect(describeTemplate({ ...counts, members: 1 }, true)).toContain("1 member");
  });
});

describe("templateBlurb", () => {
  it("summarises a template on one line", () => {
    expect(templateBlurb(counts)).toBe("1 folder · 9 statuses · 3 checklist templates");
    expect(templateBlurb({ folders: 0, issueStatuses: 1, checklistTemplates: 1 })).toBe("0 folders · 1 status · 1 checklist template");
  });
});
