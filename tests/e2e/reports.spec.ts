import { expect, test, type Browser, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

async function signUpWithProject(page: Page, stamp: number, project: string) {
  await page.goto("/signup");
  await page.getByLabel("Organisation").fill(`Madikwe Lodges ${stamp}`);
  await page.getByLabel("Your name").fill("Lerato Director");
  await page.getByLabel("Work email").fill(`rep${stamp}@madikwe.test`);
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

const csvLines = (s: string) => s.replace(/^﻿/, "").trim().split("\r\n");

async function pdfOf(page: Page, href: string) {
  const res = await page.request.get(href);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/pdf");
  return PDFDocument.load(await res.body());
}

test("reports: dashboard counts, issue summary, checklist completion and daily log range as CSV and PDF, gated by module access", async ({ page, browser }) => {
  const stamp = Date.now();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await signUpWithProject(page, stamp, "Madikwe Suites");
  const projectUrl = page.url().replace(/\/admin.*$/, "");
  const projectId = projectUrl.split("/").pop()!;

  // a subcontractor company and a location
  await page.goto(`${projectUrl}/admin/companies`);
  await page.getByLabel("Name").fill("Mopane Thatchers");
  await page.getByLabel("Trade").fill("Thatching");
  await page.getByRole("button", { name: "Add company" }).click();
  await expect(page.getByRole("cell", { name: "Mopane Thatchers" })).toBeVisible();
  await page.goto(`${projectUrl}/issues/settings`);
  const loc = page.getByTestId("add-location-form");
  await loc.getByLabel("Location name").fill("Villa 3");
  await loc.getByRole("button", { name: "Add location" }).click();
  await expect(loc.getByRole("status")).toContainText("Added Villa 3");

  // #1: Mopane Thatchers, overdue, Villa 3; #2: unassigned, no location
  await page.goto(`${projectUrl}/issues/new`);
  let form = page.getByTestId("issue-form");
  await form.getByLabel("Title").fill("Thatch ridge not capped");
  await form.getByLabel("Assigned to").selectOption({ label: "Mopane Thatchers (company)" });
  await form.getByLabel("Due date").fill("2026-01-15");
  await form.getByLabel("Location").selectOption({ label: "Villa 3" });
  await form.getByRole("button", { name: "Create issue" }).click();
  await expect(page.getByRole("heading", { name: /#1 Thatch ridge/ })).toBeVisible();
  await page.goto(`${projectUrl}/issues/new`);
  form = page.getByTestId("issue-form");
  await form.getByLabel("Title").fill("Pool coping chipped");
  await form.getByRole("button", { name: "Create issue" }).click();
  await expect(page.getByRole("heading", { name: /#2 Pool coping/ })).toBeVisible();

  // a checklist from a starter template, assigned to the company
  await page.goto(`${projectUrl}/checklists/new`);
  const cl = page.getByTestId("checklist-form");
  const pool = await cl.getByLabel("Template").locator("option", { hasText: "Pool commissioning" }).getAttribute("value");
  await cl.getByLabel("Template").selectOption(pool!);
  await cl.getByLabel("Title").fill("Villa 3 plunge pool");
  await cl.getByLabel("Assigned to").selectOption({ label: "Mopane Thatchers (company)" });
  await cl.getByLabel("Location").selectOption({ label: "Villa 3" });
  await cl.getByRole("button", { name: "Create checklist" }).click();
  await expect(page.getByRole("heading", { name: "Villa 3 plunge pool" })).toBeVisible();

  // today's daily log with 6 thatchers for 8 hours
  await page.goto(`${projectUrl}/daily-logs`);
  await page.getByTestId("start-today-form").getByRole("button", { name: "Start today's log" }).click();
  await expect(page.getByTestId("log-status")).toHaveText("Draft");
  const today = page.url().split("/").pop()!;
  const labour = page.getByTestId("add-labour-form");
  await labour.getByLabel("Company").selectOption({ label: "Mopane Thatchers" });
  await labour.getByLabel("Headcount").fill("6");
  await labour.getByLabel("Hours each").fill("8");
  await labour.getByRole("button", { name: "Add labour" }).click();
  await expect(page.getByTestId("labour-total")).toHaveText("6 people · 48 man-hours");

  // dashboard
  await page.getByRole("navigation", { name: "Modules" }).getByRole("link", { name: "Reports" }).click();
  await expect(page.getByRole("heading", { name: "Project dashboard" })).toBeVisible();
  await expect(page.getByTestId("stat-issues-open-value")).toHaveText("2");
  await expect(page.getByTestId("stat-issues-overdue-value")).toHaveText("1");
  await expect(page.getByTestId("stat-issues-closed-value")).toHaveText("0");
  await expect(page.getByTestId("stat-checklists-not-started-value")).toHaveText("1");
  await expect(page.getByTestId("stat-logs-today-value")).toHaveText("Draft");
  await expect(page.getByTestId("stat-logs-hours-value")).toHaveText("48");
  await expect(page.getByTestId("stat-docs-value")).toHaveText("0");
  await expect(page.getByRole("img", { name: /Issues by status: Open 2/ })).toBeVisible();

  // issue summary
  await page.getByRole("navigation", { name: "Reports" }).getByRole("link", { name: "Issue summary" }).click();
  await expect(page.getByTestId("issues-total-value")).toHaveText("2");
  await expect(page.getByTestId("issues-by-company").getByRole("row", { name: /Mopane Thatchers/ })).toHaveText(/Mopane Thatchers\s*1\s*1\s*1\s*0/);
  await expect(page.getByTestId("issues-by-company").getByRole("row", { name: /Unassigned/ })).toBeVisible();
  await expect(page.getByTestId("issues-by-location").getByRole("row", { name: /Villa 3/ })).toBeVisible();
  await expect(page.getByTestId("issues-by-location").getByRole("row", { name: /No location/ })).toBeVisible();
  let csv = await page.request.get((await page.getByTestId("download-csv").getAttribute("href"))!);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(csv.headers()["content-disposition"]).toContain("issue-summary.csv");
  let lines = csvLines(await csv.text());
  expect(lines[0]).toBe("Breakdown,Name,Total,Open,Overdue,Closed");
  expect(lines).toContain("All issues,Total,2,2,1,0");
  expect(lines).toContain("Status,Open,2,2,1,0");
  expect(lines).toContain("Company,Mopane Thatchers,1,1,1,0");
  expect(lines).toContain("Location,Villa 3,1,1,1,0");
  expect((await pdfOf(page, (await page.getByTestId("download-pdf").getAttribute("href"))!)).getTitle()).toBe("Issue summary: Madikwe Suites");
  // a date range before the issues were raised leaves nothing
  await page.getByLabel("From").fill("2026-01-01");
  await page.getByLabel("To").fill("2026-01-31");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByTestId("report-period")).toContainText("1 Jan 2026 – 31 Jan 2026");
  await expect(page.getByTestId("issues-total-value")).toHaveText("0");

  // checklist completion
  await page.getByRole("navigation", { name: "Reports" }).getByRole("link", { name: "Checklist completion" }).click();
  await expect(page.getByTestId("checklists-total-value")).toHaveText("1");
  await expect(page.getByTestId("checklists-by-template")).toContainText("Pool commissioning");
  await expect(page.getByTestId("checklists-by-company")).toContainText("Mopane Thatchers");
  csv = await page.request.get((await page.getByTestId("download-csv").getAttribute("href"))!);
  lines = csvLines(await csv.text());
  expect(lines[1]).toMatch(/^All checklists,Total,1,1,0,0,0,0,0,\d+$/);
  expect(lines.some((l) => l.startsWith("Template,Pool commissioning,1,1,0,0,0,0,"))).toBe(true);
  expect((await pdfOf(page, (await page.getByTestId("download-pdf").getAttribute("href"))!)).getPageCount()).toBeGreaterThanOrEqual(1);

  // daily log range: last 30 days by default, then just today
  await page.getByRole("navigation", { name: "Reports" }).getByRole("link", { name: "Daily log range" }).click();
  await expect(page.getByTestId("logs-count-value")).toHaveText("1");
  await expect(page.getByTestId("logs-missing-value")).toHaveText("29");
  await expect(page.getByTestId("logs-by-company").getByRole("row", { name: /Mopane Thatchers/ })).toHaveText(/Mopane Thatchers\s*1\s*6\s*48/);
  await page.getByLabel("From").fill(today);
  await page.getByLabel("To").fill(today);
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByTestId("report-day")).toHaveCount(1);
  await expect(page.getByTestId("logs-missing-value")).toHaveText("0");
  csv = await page.request.get((await page.getByTestId("download-csv").getAttribute("href"))!);
  expect(csv.headers()["content-disposition"]).toContain(`daily-log-range-${today}-to-${today}.csv`);
  lines = csvLines(await csv.text());
  expect(lines).toHaveLength(2);
  expect(lines[1]).toMatch(new RegExp(`^${today},Draft,.*,6,48,1,0,0,0,$`));
  expect((await pdfOf(page, (await page.getByTestId("download-pdf").getAttribute("href"))!)).getTitle()).toBe("Daily log range: Madikwe Suites");

  // the exports are in the activity log
  await page.goto(`${projectUrl}/admin/activity`);
  await expect(page.getByText(/report\.exported|report exported/i).first()).toBeVisible();

  // someone with only Issues sees the issue summary, and nothing else
  await page.goto(`${projectUrl}/admin/members`);
  const ayanda = await inviteIssuesViewer(page, browser, `ayanda${stamp}@madikwe.test`, "Ayanda Viewer");
  await ayanda.goto(`/projects/${projectId}/reports`);
  await expect(ayanda.getByRole("heading", { name: "Project dashboard" })).toBeVisible();
  await expect(ayanda.getByTestId("stat-issues-open-value")).toHaveText("2");
  await expect(ayanda.getByTestId("dash-checklists")).toHaveCount(0);
  await expect(ayanda.getByTestId("dash-logs")).toHaveCount(0);
  await expect(ayanda.getByTestId("dash-docs")).toHaveCount(0);
  const nav = ayanda.getByRole("navigation", { name: "Reports" });
  await expect(nav.getByRole("link", { name: "Issue summary" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Checklist completion" })).toHaveCount(0);
  expect((await ayanda.request.get(`/api/projects/${projectId}/reports/checklists?format=csv`)).status()).toBe(404);
  expect((await ayanda.request.get(`/api/projects/${projectId}/reports/daily-logs?format=pdf`)).status()).toBe(404);
  expect((await ayanda.request.get(`/api/projects/${projectId}/reports/issues?format=xlsx`)).status()).toBe(404);
  expect((await ayanda.request.get(`/api/projects/${projectId}/reports/issues?format=csv`)).status()).toBe(200);
  const blocked = await ayanda.goto(`/projects/${projectId}/reports/daily-logs`);
  expect(blocked?.status()).toBe(404);
});
