import { expect, test, type Browser, type Page } from "@playwright/test";

// Holding area per folder (item 17): uploads to a quarantined folder wait for a document
// controller (Manage on the folder) to approve them before anyone else sees them.

const MESSAGING = "http://localhost:3102";
type Mail = { channel: string; to: string; subject: string; text: string };
const mails = async (page: Page, to: string) => ((await (await page.request.get(`${MESSAGING}/sent`)).json()) as Mail[]).filter((m) => m.channel === "email" && m.to === to);
const pdf = (name: string, text: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.4\n${text}`) });

/** Adds a member (Document Control + Issues, Viewer) and returns a signed-in page for them. */
async function inviteAndJoin(admin: Page, browser: Browser, email: string, name: string) {
  // straight to Members: "Project Admin" redirects there, and a late redirect would replace the refreshed table
  const adminHref = await admin.getByRole("link", { name: "Project Admin" }).getAttribute("href");
  await admin.goto(`${adminHref}/members`);
  const add = admin.getByTestId("add-member-form");
  await add.getByLabel("Email").fill(email);
  await add.getByLabel("Name").fill(name);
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

test("holding area: uploads wait for a document controller, who approves or rejects them", async ({ page, browser }) => {
  const stamp = Date.now();
  const adminEmail = `hold${stamp}@estate.test`;
  const siphoEmail = `sipho${stamp}@joinery.test`;
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/signup");
  await page.getByLabel("Organisation").fill(`Kruger Lodges ${stamp}`);
  await page.getByLabel("Your name").fill("Lindiwe Controller");
  await page.getByLabel("Work email").fill(adminEmail);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Name").fill("Sabi Sand Treehouses");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Members" })).toBeVisible();
  const projectUrl = page.url().replace(/\/admin.*$/, "");

  const sipho = await inviteAndJoin(page, browser, siphoEmail, "Sipho Joiner");
  const thandi = await inviteAndJoin(page, browser, `thandi${stamp}@qs.test`, "Thandi Viewer");

  // Shop drawings under Project Files, with a first version before the holding area is on
  await page.getByRole("link", { name: "Document Control" }).click();
  const tree = page.getByTestId("folder-tree");
  await tree.getByRole("link", { name: "Project Files" }).click();
  await expect(page.getByRole("heading", { name: "Project Files", level: 2 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByText("New folder", { exact: true }).click();
  await page.getByTestId("new-folder-form").getByLabel("Folder name").fill("Shop drawings");
  await page.getByTestId("new-folder-form").getByRole("button", { name: "Create" }).click();
  await tree.getByRole("link", { name: "Shop drawings" }).click();
  await expect(page.getByRole("heading", { name: "Shop drawings", level: 2 })).toBeVisible();
  const folderUrl = page.url().split("?")[0];
  await page.getByLabel("Choose files to upload").setInputFiles([pdf("Joinery.pdf", "joinery one")]);
  await expect(page.getByTestId("upload-list").getByText("Saved as V1")).toBeVisible();
  await expect(page.getByTestId("holding-link")).toHaveCount(0); // no holding areas in the project yet

  // turn the holding area on, and give Sipho Upload here
  const settings = page.getByTestId("holding-settings");
  await expect(settings.getByTestId("holding-state")).toHaveText("Off");
  await settings.locator("summary").click();
  await settings.getByLabel("On: hold uploads for approval").check();
  await settings.getByRole("button", { name: "Save holding area" }).click();
  await expect(settings.getByRole("status")).toContainText("Saved: On: hold uploads for approval");
  await expect(settings.getByTestId("holding-state")).toHaveText("On");
  await expect(settings.getByTestId("holding-description")).toHaveText("On. Uploads wait for a document controller's approval.");
  await page.getByTestId("folder-permissions").locator("summary").first().click();
  const grant = page.getByTestId("folder-grant-form");
  await grant.getByLabel("Grant to").selectOption({ label: "Sipho Joiner" });
  await grant.getByLabel("Level").selectOption("UPLOAD");
  await grant.getByRole("button", { name: "Save" }).click();
  await expect(grant.getByRole("status")).toContainText("Saved: Upload");
  await page.waitForLoadState("networkidle");

  // a subfolder follows the parent, and can switch it off for itself
  await page.getByText("New folder", { exact: true }).click();
  await page.getByTestId("new-folder-form").getByLabel("Folder name").fill("Kitchens");
  await page.getByTestId("new-folder-form").getByRole("button", { name: "Create" }).click();
  await tree.getByRole("link", { name: "Kitchens" }).click();
  await expect(page.getByRole("heading", { name: "Kitchens", level: 2 })).toBeVisible();
  const kitchensUrl = page.url().split("?")[0];
  const kSettings = page.getByTestId("holding-settings");
  await expect(kSettings.getByTestId("holding-state")).toHaveText("On");
  await kSettings.locator("summary").click();
  await expect(kSettings.getByTestId("holding-description")).toHaveText("On (from Shop drawings). Uploads wait for a document controller's approval.");
  await kSettings.getByLabel("Off: publish uploads straight away").check();
  await kSettings.getByRole("button", { name: "Save holding area" }).click();
  await expect(kSettings.getByRole("status")).toContainText("Saved: Off");
  await expect(kSettings.getByTestId("holding-state")).toHaveText("Off");

  // ---- Sipho uploads: a new version of Joinery, a new Stair drawing and a mistake ----
  await sipho.goto(folderUrl);
  await expect(sipho.getByTestId("holding-banner")).toBeVisible();
  await expect(sipho.getByTestId("holding-settings")).toHaveCount(0);
  await sipho.getByLabel("Choose files to upload").setInputFiles([pdf("JOINERY.pdf", "joinery two"), pdf("Stair.pdf", "stair"), pdf("Oops.pdf", "wrong file")]);
  await expect(sipho.getByTestId("upload-list").getByText("Waiting for approval")).toHaveCount(3);
  // nothing published: the folder still shows Joinery V1 only, and his own files as waiting
  await sipho.reload();
  await expect(sipho.getByTestId("file-row")).toHaveCount(1);
  await expect(sipho.getByTestId("file-row")).toContainText("V1");
  const mine = sipho.getByTestId("folder-my-held");
  await expect(mine.getByTestId("held-item")).toHaveCount(3);
  await expect(mine.getByTestId("held-item").filter({ hasText: "JOINERY.pdf" })).toContainText("Will be V2");
  await expect(mine.getByTestId("held-item").filter({ hasText: "Stair.pdf" })).toContainText("New file");
  // he can fetch his own waiting file, and withdraw the mistake
  const ownHref = await mine.getByTestId("held-item").filter({ hasText: "Stair.pdf" }).getByTestId("held-download").getAttribute("href");
  expect((await sipho.request.get(ownHref!, { maxRedirects: 0 })).status()).toBe(302);
  await mine.getByRole("button", { name: "Withdraw Oops.pdf" }).click();
  await expect(mine.getByTestId("held-item")).toHaveCount(2);
  // in Kitchens (holding off) his upload publishes straight away
  await sipho.goto(kitchensUrl);
  await expect(sipho.getByTestId("holding-banner")).toHaveCount(0);
  await sipho.getByLabel("Choose files to upload").setInputFiles([pdf("Kitchen 1.pdf", "kitchen")]);
  await expect(sipho.getByTestId("upload-list").getByText("Saved as V1")).toBeVisible();

  // other members can't see or fetch the waiting files
  await thandi.goto(folderUrl);
  await expect(thandi.getByTestId("file-row")).toHaveCount(1);
  await expect(thandi.getByText("Stair.pdf")).toHaveCount(0);
  expect((await thandi.request.get(ownHref!, { maxRedirects: 0 })).status()).toBe(403);
  await thandi.goto(`${projectUrl}/docs/holding`);
  await expect(thandi.getByTestId("holding-empty")).toHaveText("You have no uploads in a holding area.");
  await expect(thandi.getByRole("link", { name: /Waiting for approval/ })).toHaveCount(0);

  // the controller gets one email for the batch
  await expect.poll(async () => (await mails(page, adminEmail)).filter((m) => m.subject.includes("Files waiting for approval in Shop drawings")).length).toBe(1);

  // ---- the controller decides ----
  await page.goto(folderUrl);
  await expect(page.getByTestId("holding-link")).toContainText("2");
  const queue = page.getByTestId("folder-held-queue");
  await expect(queue.getByTestId("held-row")).toHaveCount(2);
  await expect(queue.getByTestId("held-row").filter({ hasText: "JOINERY.pdf" })).toContainText("Will be V2");
  // nothing is ticked to start with; rejecting needs a reason
  await queue.getByRole("button", { name: "Reject" }).click();
  await expect(queue.getByRole("alert")).toHaveText("Choose at least one file.");
  await queue.getByLabel("Select Stair.pdf").check();
  await queue.getByRole("button", { name: "Reject" }).click();
  await expect(queue.getByRole("alert")).toHaveText("Give a reason for the rejection.");
  await queue.getByLabel("Select Stair.pdf").check();
  await queue.getByLabel(/^Note/).fill("Stair stringer detail missing");
  await queue.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Rejected 1 file" })).toBeVisible();

  // approve from the project-wide holding area
  await page.getByTestId("holding-link").click();
  await expect(page.getByRole("heading", { name: "Holding area" })).toBeVisible();
  const waiting = page.getByTestId("held-queue");
  await expect(waiting.getByTestId("held-row")).toHaveCount(1);
  await expect(waiting).toContainText("Project Files / Shop drawings");
  await waiting.getByLabel("Select all waiting files").check();
  await expect(waiting.getByLabel("Select JOINERY.pdf")).toBeChecked();
  await waiting.getByLabel(/^Note/).fill("Matches site measure");
  await waiting.getByRole("button", { name: "Approve and publish" }).click();
  // the last waiting file is gone from the queue
  await expect(page.getByTestId("holding-empty")).toHaveText("Nothing is waiting for your approval.");
  await expect(page.getByTestId("holding-link")).not.toContainText(/\d/);
  await page.goto(`${projectUrl}/docs/holding?tab=decided`);
  const decided = page.getByTestId("decided-held");
  await expect(decided.getByTestId("held-item").filter({ hasText: "Stair.pdf" })).toContainText("Reason: Stair stringer detail missing");
  await expect(decided.getByTestId("held-item").filter({ hasText: "JOINERY.pdf" })).toContainText("Approved by Lindiwe Controller");
  await expect(decided.getByTestId("held-item").filter({ hasText: "Oops.pdf" })).toContainText("Withdrawn");

  // the approved file stacked as V2, uploaded by Sipho; everyone sees it now
  await thandi.goto(folderUrl);
  await expect(thandi.getByTestId("file-row")).toHaveCount(1);
  await expect(thandi.getByTestId("file-row")).toContainText("V2");
  await thandi.getByTestId("file-row").getByRole("button", { name: /Version history/ }).click();
  await expect(thandi.getByRole("dialog", { name: /Version history/ })).toContainText("Sipho Joiner");

  // a controller's own upload publishes straight away
  await page.goto(folderUrl);
  await page.getByLabel("Choose files to upload").setInputFiles([pdf("Vanity.pdf", "vanity")]);
  await expect(page.getByTestId("upload-list").getByText("Saved as V1")).toBeVisible();

  // Sipho hears about both decisions and sees them under My uploads
  await expect.poll(async () => (await mails(page, siphoEmail)).filter((m) => m.subject.includes("1 file rejected in Shop drawings")).length).toBe(1);
  await expect.poll(async () => (await mails(page, siphoEmail)).filter((m) => m.subject.includes("1 file approved in Shop drawings")).length).toBe(1);
  await sipho.goto(`${projectUrl}/docs/holding`);
  const myUploads = sipho.getByTestId("my-held");
  await expect(myUploads.getByTestId("held-item").filter({ hasText: "Stair.pdf" })).toContainText("Rejected");
  await expect(myUploads.getByTestId("held-item").filter({ hasText: "Stair.pdf" })).toContainText("Reason: Stair stringer detail missing");
  await expect(myUploads.getByTestId("held-item").filter({ hasText: "JOINERY.pdf" })).toContainText("Approved");
  // a decided file can't be fetched through the holding area any more
  expect((await sipho.request.get(ownHref!, { maxRedirects: 0 })).status()).toBe(404);

  // the activity log records each step
  await page.goto(`${projectUrl}/admin/activity`);
  for (const a of ["folder.holding_set", "document.held", "document.held_withdrawn", "document.held_rejected", "document.held_approved"])
    await expect(page.getByText(a, { exact: true }).first()).toBeVisible();

  // usable at phone width
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`${projectUrl}/docs/holding?tab=decided`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await sipho.setViewportSize({ width: 390, height: 800 });
  await sipho.goto(`${projectUrl}/docs/holding`);
  expect(await sipho.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
