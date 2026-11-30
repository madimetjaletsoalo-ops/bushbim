import { expect, test, type Page } from "@playwright/test";

// Item 15: a project marked as a template; new projects copy its folders, permissions,
// issue configuration, checklist templates and daily log settings, optionally its members.

async function createProject(page: Page, name: string, template?: string, withMembers = false) {
  await page.goto("/projects");
  const box = page.getByTestId("new-project");
  if (!(await page.getByLabel("Name", { exact: true }).isVisible())) await box.getByText("New project").click();
  if (template) {
    const start = page.getByLabel("Start from");
    const value = await start.locator("option", { hasText: `Template: ${template} (` }).getAttribute("value");
    await start.selectOption(value!);
  }
  if (withMembers) await page.getByLabel(/Also add the template.s members/).check();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Members" })).toBeVisible();
  return page.url().replace(/\/admin\/members.*$/, "");
}

test("project templates: mark a template, create projects from it with and without members", async ({ page }) => {
  const stamp = Date.now();
  await page.goto("/signup");
  await page.getByLabel("Organisation").fill(`Mara Lodges ${stamp}`);
  await page.getByLabel("Your name").fill("Amani Owner");
  await page.getByLabel("Work email").fill(`tpl${stamp}@mara.test`);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  // no templates yet: the form explains how to make one
  await expect(page.getByLabel("Start from").locator("option")).toHaveCount(1);
  await expect(page.getByText(/mark it as a template/)).toBeVisible();

  const tpl = await createProject(page, "Mara Template");

  // a company, a role and a member
  await page.goto(`${tpl}/admin/companies`);
  await page.getByLabel("Name").fill("Baobab QS");
  await page.getByRole("button", { name: "Add company" }).click();
  await expect(page.getByRole("cell", { name: "Baobab QS" })).toBeVisible();
  await page.goto(`${tpl}/admin/roles`);
  await page.getByLabel("Name").fill("Site Agent");
  await page.getByRole("button", { name: "Add role" }).click();
  await expect(page.getByRole("cell", { name: "Site Agent" })).toBeVisible();
  await page.goto(`${tpl}/admin/members`);
  const add = page.getByTestId("add-member-form");
  await add.getByLabel("Email").fill(`sipho${stamp}@mara.test`);
  await add.getByLabel("Name").fill("Sipho Agent");
  await add.getByLabel("Role").selectOption({ label: "Site Agent" });
  await add.getByRole("button", { name: "Add member" }).click();
  await expect(add.getByRole("status")).toContainText("Added");

  // service permissions: one to a role, one to a person
  await page.goto(`${tpl}/admin/services`);
  const grant = page.getByTestId("grant-form");
  for (const [service, subject, level] of [["ISSUES", "Site Agent", "MANAGER"], ["CHECKLISTS", "Sipho Agent", "CREATOR"]]) {
    await grant.getByLabel("Service").selectOption(service);
    await grant.getByLabel("Grant to").selectOption({ label: subject });
    await grant.getByLabel("Level").selectOption(level);
    await grant.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toContainText("Permission saved");
  }

  // folders: Plans › Architectural › Villas, Architectural shared with Baobab QS
  await page.goto(`${tpl}/docs`);
  await expect(page.getByRole("heading", { name: "Plans", level: 2 })).toBeVisible();
  await page.getByText("New folder", { exact: true }).click();
  await page.getByTestId("new-folder-form").getByLabel("Folder name").fill("Architectural");
  await page.getByTestId("new-folder-form").getByRole("button", { name: "Create" }).click();
  await expect(page.getByTestId("new-folder-form").getByRole("status")).toContainText("Created folder Architectural");
  await page.getByTestId("folder-row").getByRole("link", { name: "Architectural" }).click();
  await expect(page.getByRole("heading", { name: "Architectural", level: 2 })).toBeVisible();
  await page.getByText("New folder", { exact: true }).click();
  await page.getByTestId("new-folder-form").getByLabel("Folder name").fill("Villas");
  await page.getByTestId("new-folder-form").getByRole("button", { name: "Create" }).click();
  await expect(page.getByTestId("new-folder-form").getByRole("status")).toContainText("Created folder Villas");
  await page.getByTestId("folder-permissions").getByText(/Permissions/).first().click();
  const fgrant = page.getByTestId("folder-grant-form");
  await fgrant.getByLabel("Grant to").selectOption({ label: "Baobab QS" });
  await fgrant.getByLabel("Level").selectOption("VIEW");
  await fgrant.getByRole("button", { name: "Save" }).click();
  await expect(fgrant.getByRole("status")).toContainText("Saved: View");

  // issue statuses: the defaults plus a sub-status
  await page.goto(`${tpl}/issues/settings`);
  await expect(page.getByTestId("status-row")).toHaveCount(9);
  const addStatus = page.getByTestId("add-status-form");
  await addStatus.getByLabel("New status").fill("Awaiting subcontractor");
  await addStatus.getByLabel("Sub-status of").selectOption({ label: "Open" });
  await addStatus.getByRole("button", { name: "Add status" }).click();
  await expect(addStatus.getByRole("status")).toContainText("Added status Awaiting subcontractor");

  // checklist templates: a new one; an archived one stays behind
  await page.goto(`${tpl}/checklists/templates`);
  await expect(page.getByTestId("template-row")).toHaveCount(3);
  const create = page.getByTestId("new-template-form");
  await create.getByLabel("Template name").fill("Boma kitchen handover");
  await create.getByRole("button", { name: "Create template" }).click();
  await expect(page.getByTestId("template-name")).toHaveText("Boma kitchen handover");
  await page.goto(`${tpl}/checklists/templates`);
  await page.getByTestId("template-row").filter({ hasText: "Pool commissioning" }).getByRole("button", { name: "Archive" }).click();
  await expect(page.getByTestId("template-row").filter({ hasText: "Pool commissioning" })).toContainText(/Archived/i);

  // daily logs: mandatory work log
  await page.goto(`${tpl}/daily-logs/settings`);
  const settings = page.getByTestId("log-settings-form");
  await settings.getByLabel(/Make the work log mandatory/).check();
  await settings.getByRole("button", { name: "Save settings" }).click();
  await expect(settings.getByRole("status")).toContainText("Settings saved");

  // mark it as a template
  await page.goto(`${tpl}/admin/template`);
  await expect(page.getByRole("heading", { name: "Project template" })).toBeVisible();
  const contents = page.getByTestId("template-contents");
  await expect(contents).toContainText("2 subfolders with 1 folder permission");
  await expect(contents).toContainText("10 statuses");
  await expect(contents).toContainText("3 checklist templates");
  const form = page.getByTestId("template-form");
  await form.getByLabel(/Offer this project as a template/).check();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("status")).toContainText("This project is now a template");
  await expect(page.getByTestId("template-badge")).toBeVisible();

  // the project list marks it
  await page.goto("/projects");
  await expect(page.getByRole("link", { name: /Mara Template/ })).toContainText("Template");

  // ---- a new project from the template, without members ----
  const p2 = await createProject(page, "Mara Villas Phase 2", "Mara Template");
  await expect(page.getByTestId("members-table")).not.toContainText("Sipho Agent");

  await page.goto(`${p2}/admin/services`);
  const grantsTable = page.locator("section", { has: page.getByRole("heading", { name: "Grants", exact: true }) }).getByRole("table");
  await expect(grantsTable.getByRole("row", { name: /Site Agent/ })).toContainText("MANAGER");
  await expect(grantsTable).not.toContainText("Checklists");

  await page.goto(`${p2}/docs`);
  await page.getByTestId("folder-row").getByRole("link", { name: "Architectural" }).click();
  await expect(page.getByRole("heading", { name: "Architectural", level: 2 })).toBeVisible();
  await expect(page.getByTestId("folder-row").getByRole("link", { name: "Villas" })).toBeVisible();
  await page.getByTestId("folder-permissions").getByText(/Permissions/).first().click();
  await expect(page.getByTestId("access-table").getByRole("row", { name: /Baobab QS/ })).toContainText("Set here");

  await page.goto(`${p2}/issues/settings`);
  await expect(page.getByTestId("status-row")).toHaveCount(10);
  await expect(page.getByLabel("Name of Awaiting subcontractor")).toBeVisible();

  await page.goto(`${p2}/checklists/templates`);
  const rows = page.getByTestId("template-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: "Boma kitchen handover" })).toBeVisible();
  await expect(rows.filter({ hasText: "Pool commissioning" })).toHaveCount(0);

  await page.goto(`${p2}/daily-logs/settings`);
  await expect(page.getByTestId("log-settings-form").getByLabel(/Make the work log mandatory/)).toBeChecked();

  await page.goto(`${p2}/admin/template`);
  await expect(page.getByTestId("created-from")).toContainText("Mara Template");
  await expect(page.getByTestId("template-badge")).toHaveCount(0);

  // ---- and one with the template's members ----
  const p3 = await createProject(page, "Mara Villas Phase 3", "Mara Template", true);
  const sipho = page.getByTestId("members-table").getByRole("row", { name: /Sipho Agent/ });
  await expect(sipho).toContainText("Invited");
  await expect(sipho).toContainText("Site Agent");
  await page.goto(`${p3}/admin/services`);
  const grants3 = page.locator("section", { has: page.getByRole("heading", { name: "Grants", exact: true }) }).getByRole("table");
  await expect(grants3.getByRole("row", { name: /Sipho Agent/ })).toContainText("CREATOR");

  // the template lists both, and the activity log records the copy
  await page.goto(`${tpl}/admin/template`);
  const created = page.getByRole("region", { name: "Projects created from this template" });
  await expect(created.getByRole("link")).toHaveCount(2);
  await page.goto(`${p3}/admin/activity`);
  await expect(page.getByText("project.created_from_template")).toBeVisible();
});

test("project templates: a phone-width new-project form doesn't scroll sideways", async ({ page }) => {
  const stamp = Date.now();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/signup");
  await page.getByLabel("Organisation").fill(`Phone Lodges ${stamp}`);
  await page.getByLabel("Your name").fill("Phone Owner");
  await page.getByLabel("Work email").fill(`tplphone${stamp}@mara.test`);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByLabel("Start from")).toBeVisible();
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(scroll).toBeLessThanOrEqual(0);
});
