import { expect, test, type Browser, type Page } from "@playwright/test";

async function signUpWithProject(page: Page, stamp: number, project: string) {
  await page.goto("/signup");
  await page.getByLabel("Organisation").fill(`Lowveld Retreats ${stamp}`);
  await page.getByLabel("Your name").fill("Naledi Planner");
  await page.getByLabel("Work email").fill(`loc${stamp}@lowveld.test`);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Name").fill(project);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Members" })).toBeVisible();
}

/** Adds a member with only Issues enabled (Viewer) and returns a signed-in page for them. */
async function inviteIssuesViewer(admin: Page, browser: Browser, email: string, name: string) {
  const add = admin.getByTestId("add-member-form");
  await add.getByLabel("Email").fill(email);
  await add.getByLabel("Name").fill(name);
  for (const s of ["Document Control", "Checklists", "Daily Logs"]) {
    const box = add.getByLabel(s);
    if (await box.isChecked()) await box.uncheck();
  }
  await add.getByLabel("Issues").check();
  await add.getByRole("button", { name: "Add member" }).click();
  await expect(add.getByRole("status")).toContainText(`Added ${email}`);
  await admin.getByTestId("members-table").getByRole("row", { name: new RegExp(name) }).getByRole("button", { name: "Copy invite link" }).click();
  const link = await admin.evaluate(() => navigator.clipboard.readText());
  const page = await (await browser.newContext()).newPage();
  await page.goto(link);
  await page.getByLabel("Password").fill("password456");
  await page.getByRole("button", { name: "Join project" }).click();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  return page;
}

/** A small PNG drawn in the browser. */
async function png(page: Page) {
  const b64 = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 480;
    const g = c.getContext("2d")!;
    g.fillStyle = "#2e6b4f";
    g.fillRect(0, 0, 640, 480);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  });
  return Buffer.from(b64, "base64");
}

const csvLines = (s: string) => s.replace(/^﻿/, "").trim().split("\r\n");

test("locations: build the resort tree, import and export CSV, and filter issues, checklists and photos by place", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const stamp = Date.now();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await signUpWithProject(page, stamp, "Blyde Canyon Lodge");
  const projectUrl = page.url().replace(/\/admin.*$/, "");
  const projectId = projectUrl.split("/").pop()!;

  // an Issues-only viewer, invited now so the admin stays on the members page
  const viewer = await inviteIssuesViewer(page, browser, `viewer${stamp}@lowveld.test`, "Pieter Viewer");

  // the Locations tab: empty, then the site by hand
  await page.getByRole("navigation", { name: "Modules" }).getByRole("link", { name: "Locations" }).click();
  await expect(page.getByRole("heading", { name: "Locations", exact: true })).toBeVisible();
  await expect(page.getByTestId("location-summary")).toHaveText("No locations yet.");
  const add = page.getByTestId("add-location-form");
  await add.getByLabel("Location name").fill("Main Lodge");
  await add.getByRole("button", { name: "Add location" }).click();
  await expect(add.getByRole("status")).toContainText("Added Main Lodge.");
  await expect(page.getByTestId("location-node").filter({ hasText: "Main Lodge" })).toContainText("Site");

  // a CSV with a header, an outline row and a suite; the existing site is matched, not duplicated
  const imp = page.getByTestId("import-locations-form");
  await imp.getByLabel("Paste CSV").fill(
    ["Site,Zone,Villa/Suite,Room", "main lodge,River camp,Villa 1,Bedroom", ",,,Bathroom", "Main Lodge,River camp,Suite 2,Lounge", "Main Lodge,Ridge camp,Villa 10,Deck", "Main Lodge,Ridge camp,Villa 2,"].join("\n"),
  );
  await imp.getByRole("button", { name: "Import" }).click();
  await expect(imp.getByRole("status")).toHaveText("Added 10 locations, 1 was already there.");
  await expect(page.getByTestId("location-summary")).toHaveText("11 of up to 2000: 1 site, 2 zones, 3 villas, 1 suite, 4 rooms");
  await expect(page.getByTestId("location-node").filter({ hasText: "Suite 2" }).first()).toContainText("Suite");
  // natural order: Villa 2 before Villa 10
  const names = await page.getByTestId("location-name").allTextContents();
  expect(names.indexOf("Villa 2")).toBeLessThan(names.indexOf("Villa 10"));

  // a broken file imports nothing and says which lines are wrong; the same file again adds nothing
  await imp.getByLabel("Paste CSV").fill("Main Lodge,,Villa 7\nMain Lodge,Spa,Room A,Shelf,Box,Lid,Hinge\n");
  await imp.getByRole("button", { name: "Import" }).click();
  await expect(imp.getByRole("alert")).toContainText("Nothing was imported");
  await expect(imp).toContainText("Line 1: Level 2 is blank between two names.");
  await expect(imp).toContainText("Line 2: Locations go up to 6 levels deep.");
  await imp.getByLabel("Paste CSV").fill("Site,Zone\nMain Lodge,River camp\n");
  await imp.getByRole("button", { name: "Import" }).click();
  await expect(imp.getByRole("status")).toHaveText("Nothing new: all 2 locations are already in the tree.");

  // edit: rename Villa 10 to Villa 9 and make it a suite, then move it into River camp
  await page.getByRole("link", { name: "Edit Main Lodge › Ridge camp › Villa 10", exact: true }).click();
  const edit = page.getByTestId("edit-location");
  await expect(edit.getByRole("heading")).toHaveText("Edit Main Lodge › Ridge camp › Villa 10");
  await edit.getByTestId("rename-location-form").getByLabel("Name").fill("Villa 9");
  await edit.getByTestId("rename-location-form").getByLabel("Type").selectOption("SUITE");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.getByTestId("rename-location-form").getByRole("status")).toHaveText("Renamed Villa 10 to Villa 9.");
  // it can't move inside itself, so its own room isn't offered
  await expect(edit.getByTestId("move-location-form").getByLabel("Move inside").locator("option", { hasText: "Villa 9 › Deck" })).toHaveCount(0);
  await edit.getByTestId("move-location-form").getByLabel("Move inside").selectOption({ label: "Main Lodge › River camp" });
  await edit.getByRole("button", { name: "Move" }).click();
  await expect(edit.getByTestId("move-location-form").getByRole("status")).toHaveText("Moved Villa 9 to Main Lodge › River camp.");
  await page.reload();
  await expect(page.getByRole("link", { name: "Edit Main Lodge › River camp › Villa 9", exact: true })).toBeVisible();
  await expect(page.getByTestId("location-node").filter({ hasText: "Villa 9" }).first()).toContainText("Suite");

  // issues at a room and a villa, and one with no location
  const newIssue = async (title: string, location?: string) => {
    await page.goto(`${projectUrl}/issues/new`);
    const form = page.getByTestId("issue-form");
    await form.getByLabel("Title").fill(title);
    if (location) await form.getByLabel("Location").selectOption({ label: location });
    await form.getByRole("button", { name: "Create issue" }).click();
    await expect(page.getByRole("heading", { name: new RegExp(title) })).toBeVisible();
  };
  await newIssue("Bedroom ceiling stain", "Main Lodge › River camp › Villa 1 › Bedroom");
  const bedroomIssue = page.url();
  await newIssue("Villa 2 gate latch", "Main Lodge › Ridge camp › Villa 2");
  await newIssue("Generator service");

  // ⭐ filtering by a zone includes the villas and rooms inside it, in the list and the CSV
  await page.goto(`${projectUrl}/issues`);
  await page.getByTestId("filter-panel").locator("summary").click();
  await page.getByLabel("Location", { exact: true }).selectOption({ label: "Main Lodge › River camp" });
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByTestId("issue-count")).toHaveText("1 issue");
  await expect(page.getByTestId("issues-table")).toContainText("Bedroom ceiling stain");
  const exportHref = await page.getByTestId("export-csv").getAttribute("href");
  expect(exportHref).toContain("location=");
  const issuesCsv = csvLines(await (await page.request.get(exportHref!)).text());
  expect(issuesCsv).toHaveLength(2);
  expect(issuesCsv[1]).toContain("Main Lodge › River camp › Villa 1 › Bedroom");

  // a checklist at Villa 1; the checklist list filters by place too
  await page.goto(`${projectUrl}/checklists/new`);
  const cl = page.getByTestId("checklist-form");
  const snag = await cl.getByLabel("Template").locator("option", { hasText: "Villa handover snag list" }).getAttribute("value");
  await cl.getByLabel("Template").selectOption(snag!);
  await cl.getByLabel("Title").fill("Villa 1 handover");
  await cl.getByLabel("Location").selectOption({ label: "Main Lodge › River camp › Villa 1" });
  await cl.getByRole("button", { name: "Create checklist" }).click();
  await expect(page.getByRole("heading", { name: "Villa 1 handover" })).toBeVisible();
  await page.goto(`${projectUrl}/checklists`);
  const clFilter = page.getByTestId("checklist-location-filter");
  await clFilter.getByLabel("Location").selectOption({ label: "Main Lodge › River camp" });
  await clFilter.getByRole("button", { name: "Show" }).click();
  await expect(page.getByTestId("checklist-count")).toHaveText("1 checklist");
  await clFilter.getByLabel("Location").selectOption({ label: "Main Lodge › Ridge camp" });
  await clFilter.getByRole("button", { name: "Show" }).click();
  await expect(page.getByTestId("checklist-count")).toHaveText("0 checklists");

  // the tree counts what's at and inside each place, linking to the filtered lists
  await page.goto(`${projectUrl}/locations`);
  await expect(page.getByRole("link", { name: "Issues at Main Lodge", exact: true })).toHaveText("2 issues");
  await expect(page.getByRole("link", { name: "Issues at Main Lodge › River camp", exact: true })).toHaveText("1 issue");
  await expect(page.getByRole("link", { name: "Checklists at Main Lodge › River camp › Villa 1", exact: true })).toHaveText("1 checklist");
  await page.getByRole("link", { name: "Issues at Main Lodge › Ridge camp", exact: true }).click();
  await expect(page.getByTestId("issue-count")).toHaveText("1 issue");
  await expect(page.getByTestId("issues-table")).toContainText("Villa 2 gate latch");

  // photos: a project photo taken at Villa 2, and one on the bedroom issue (which is where its issue is)
  await page.goto(`${projectUrl}/issues/photos`);
  await page.getByLabel("Location (optional)").selectOption({ label: "Main Lodge › Ridge camp › Villa 2" });
  await page.getByLabel("Choose photos").setInputFiles([{ name: "gate.png", mimeType: "image/png", buffer: await png(page) }]);
  await expect(page.getByTestId("photo-upload-list")).toContainText("Saved, 640×480");
  await page.goto(bedroomIssue);
  await page.getByTestId("issue-photos").getByLabel("Choose photos").setInputFiles([{ name: "ceiling.png", mimeType: "image/png", buffer: await png(page) }]);
  await expect(page.getByTestId("photo-upload-list")).toContainText("Saved, 640×480");

  await page.goto(`${projectUrl}/issues/photos`);
  const grid = page.getByTestId("photo-grid").getByTestId("photo");
  await expect(grid).toHaveCount(2);
  await expect(page.getByTestId("photo-location")).toHaveText(["📍 Main Lodge › River camp › Villa 1 › Bedroom", "📍 Main Lodge › Ridge camp › Villa 2"]);
  const phFilter = page.getByTestId("photo-location-filter");
  await phFilter.getByLabel("Location").selectOption({ label: "Main Lodge › River camp" });
  await phFilter.getByRole("button", { name: "Show" }).click();
  await expect(grid).toHaveCount(1);
  await expect(grid.first().getByTestId("photo-issue")).toContainText("Bedroom ceiling stain");
  await phFilter.getByLabel("Location").selectOption({ label: "Main Lodge › Ridge camp" });
  await phFilter.getByRole("button", { name: "Show" }).click();
  await expect(grid).toHaveCount(1);
  await expect(grid.first()).toContainText("Project photo");

  // the project photo moves to Villa 9; the issue photo follows its issue and has no picker
  await grid.first().getByRole("link", { name: "Change location" }).click();
  const pick = page.getByTestId("photo-location-form");
  await pick.getByLabel("Photo location").selectOption({ label: "Main Lodge › River camp › Villa 9" });
  await pick.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("no-photos")).toHaveText("No photos at this location.");
  await expect(page).not.toHaveURL(/place=/);
  await page.goto(`${projectUrl}/docs/photos?location=${new URL(page.url()).searchParams.get("location")}`);
  await expect(page.getByTestId("no-photos")).toBeVisible();
  await page.goto(`${projectUrl}/issues/photos`);
  await expect(page.getByTestId("photo-location")).toHaveText(["📍 Main Lodge › River camp › Villa 1 › Bedroom", "📍 Main Lodge › River camp › Villa 9"]);
  await expect(page.getByRole("link", { name: "Change location" })).toHaveCount(1);

  // export: one row per place with its type, and it imports back unchanged
  await page.goto(`${projectUrl}/locations`);
  const exported = await (await page.request.get(`/api/projects/${projectId}/locations/export`)).text();
  const lines = csvLines(exported);
  expect(lines[0]).toBe("Site,Zone,Villa/Suite,Room,Type");
  expect(lines).toContain("Main Lodge,River camp,Villa 9,,Suite");
  expect(lines).toContain("Main Lodge,River camp,Villa 1,Bedroom,Room");
  expect(lines).toHaveLength(12);
  await imp.getByLabel("Paste CSV").fill(exported.replace(/^﻿/, ""));
  await imp.getByRole("button", { name: "Import" }).click();
  await expect(imp.getByRole("status")).toHaveText("Nothing new: all 11 locations are already in the tree.");

  // the viewer sees the tree and counts but can't build it
  await viewer.goto(`${projectUrl}/locations`);
  await expect(viewer.getByTestId("location-summary")).toContainText("11 of up to 2000");
  await expect(viewer.getByTestId("add-location-form")).toHaveCount(0);
  await expect(viewer.getByTestId("import-locations-form")).toHaveCount(0);
  await expect(viewer.getByRole("link", { name: /^Edit / })).toHaveCount(0);
  await expect(viewer.getByRole("link", { name: /^Checklists at / })).toHaveCount(0);

  // deleting Ridge camp removes Villa 2 too; its issue keeps everything but the location
  await page.getByRole("link", { name: "Edit Main Lodge › Ridge camp", exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("edit-location").getByRole("button", { name: "Delete location" }).click();
  await expect(page.getByTestId("location-summary")).toContainText("9 of up to 2000");
  await page.goto(`${projectUrl}/issues?q=gate`);
  await expect(page.getByTestId("issues-table")).toContainText("Villa 2 gate latch");
  await expect(page.getByTestId("issues-table").getByRole("row", { name: /gate latch/ })).not.toContainText("Ridge camp");

  // the activity log records the tree changes
  await page.goto(`${projectUrl}/admin/activity`);
  for (const a of ["location.created", "location.imported", "location.updated", "location.moved", "location.deleted", "photo.location_set"]) await expect(page.getByText(a).first()).toBeVisible();

  // usable at phone width
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`${projectUrl}/locations`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
