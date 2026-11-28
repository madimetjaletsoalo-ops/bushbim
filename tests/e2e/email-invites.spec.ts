import { expect, test, type Browser, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";

// Email (item 13): invites, transmittal links and review assignments are emailed, and a user can
// choose one daily digest instead. The web server sends email to tests/e2e/mock-messaging.mjs.

const MESSAGING = "http://localhost:3102";
const CRON = "Bearer test-cron-secret-0123456789";
type Mail = { channel: string; to: string; subject: string; text: string };
const mails = async (page: Page, to: string) => ((await (await page.request.get(`${MESSAGING}/sent`)).json()) as Mail[]).filter((m) => m.channel === "email" && m.to === to);
const linkIn = (text: string, path: string) => text.match(new RegExp(`https?://\\S+${path}\\S+`))?.[0] ?? null;

async function drawing(name: string, label: string) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([600, 400]).drawText(label, { x: 40, y: 360, size: 20, font });
  return { name, mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}

async function addMember(admin: Page, email: string, name: string) {
  const add = admin.getByTestId("add-member-form");
  await add.getByLabel("Email").fill(email);
  await add.getByLabel("Name").fill(name);
  await add.getByRole("button", { name: "Add member" }).click();
  await expect(add.getByRole("status")).toContainText(`Added ${email} and emailed the invite`);
}

/** Opens the invite link from the email and joins. */
async function joinFromEmail(admin: Page, browser: Browser, email: string, subject: string) {
  await expect.poll(async () => (await mails(admin, email)).filter((m) => m.subject === subject).length).toBeGreaterThan(0);
  const mail = (await mails(admin, email)).filter((m) => m.subject === subject).at(-1)!;
  const link = linkIn(mail.text, "/invite/");
  expect(link).not.toBeNull();
  const page = await (await browser.newContext()).newPage();
  await page.goto(link!);
  await page.getByLabel("Password").fill("password456");
  await page.getByRole("button", { name: "Join project" }).click();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  return page;
}

test("invites, transmittal links and review assignments are emailed; daily digest instead of single emails", async ({ page, browser }) => {
  const stamp = Date.now();
  const project = `Sabi Sands Lodge ${stamp}`;
  await page.goto("/signup");
  await page.getByLabel("Organisation").fill(`Lowveld Retreats ${stamp}`);
  await page.getByLabel("Your name").fill("Naledi Admin");
  await page.getByLabel("Work email").fill(`mail${stamp}@lowveld.test`);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Name").fill(project);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Members" })).toBeVisible();
  const projectPath = new URL(page.url()).pathname.split("/").slice(0, 3).join("/");
  const subject = `Naledi Admin invited you to ${project} on BushBIM`;

  // ---- invites ----
  const zola = `zola${stamp}@lowveld.test`;
  const sipho = `sipho${stamp}@lowveld.test`;
  await addMember(page, zola, "Zola Foreman");
  await addMember(page, sipho, "Sipho Architect");
  await expect.poll(async () => (await mails(page, zola)).filter((m) => m.subject === subject).length).toBe(1);
  const invite = (await mails(page, zola))[0];
  expect(invite.text).toContain(`Naledi Admin (Lowveld Retreats ${stamp}) invited you to ${project}`);
  await page.reload();
  const zolaRow = page.getByTestId("members-table").getByRole("row", { name: /Zola Foreman/ });
  await expect(zolaRow.getByTestId("invite-state").locator("[data-status]")).toHaveAttribute("data-status", "SENT");
  await expect(zolaRow.getByTestId("invite-state")).toContainText("Invite emailed");
  // "Email again" is limited to once a minute, so the invite just sent can't be repeated straight away
  await zolaRow.getByTestId("resend-invite").getByRole("button", { name: "Email again" }).click();
  await expect(zolaRow.getByTestId("resend-invite").getByRole("alert")).toContainText("less than a minute ago");

  const zolaPage = await joinFromEmail(page, browser, zola, subject);
  const siphoPage = await joinFromEmail(page, browser, sipho, subject);

  // ---- daily digest: Zola chooses one email a day ----
  await zolaPage.goto("/account/notifications");
  const prefs = zolaPage.getByTestId("notification-prefs");
  await prefs.getByTestId("email-digest").check();
  await prefs.getByRole("button", { name: "Save preferences" }).click();
  await expect(prefs.getByRole("status")).toContainText("Saved");

  await page.goto(`${projectPath}/issues/new`);
  const form = page.getByTestId("issue-form");
  await form.getByLabel("Title").fill("Thatch ridge capping loose at suite 3");
  await form.getByLabel("Assigned to").selectOption({ label: "Zola Foreman" });
  await form.getByRole("button", { name: "Create issue" }).click();
  await expect(page.getByRole("heading", { name: /#1 Thatch ridge capping/ })).toBeVisible();

  await zolaPage.reload();
  const held = zolaPage.getByTestId("notification-row").filter({ hasText: "#1 assigned to you" }).getByTestId("delivery-email");
  await expect(held).toHaveAttribute("data-digest", "1");
  await expect(held).toContainText("In the next digest");
  expect((await mails(page, zola)).some((m) => m.subject === "BushBIM: #1 assigned to you")).toBe(false);

  // the morning job: refused without the secret, then one digest email
  expect((await page.request.get("/api/jobs/email-digest")).status()).toBe(401);
  const run = await page.request.get("/api/jobs/email-digest", { headers: { authorization: CRON } });
  expect(run.status()).toBe(200);
  await expect.poll(async () => (await mails(page, zola)).filter((m) => m.subject === "BushBIM: your daily digest (1 update)").length).toBe(1);
  const digest = (await mails(page, zola)).find((m) => m.subject.startsWith("BushBIM: your daily digest"))!;
  expect(digest.text).toContain(project);
  expect(digest.text).toContain("#1 assigned to you");
  expect(linkIn(digest.text, "/issues/")).toMatch(/\/projects\/.+\/issues\/.+/);
  await zolaPage.reload();
  await expect(held).toHaveAttribute("data-status", "SENT");
  await expect(held).toContainText("Sent in digest");
  // a second run the same morning sends nothing more
  await page.request.get("/api/jobs/email-digest", { headers: { authorization: CRON } });
  expect((await mails(page, zola)).filter((m) => m.subject.startsWith("BushBIM: your daily digest")).length).toBe(1);

  // ---- review assignment: a workflow that starts on upload to Project Files, reviewed by Sipho ----
  await page.goto(`${projectPath}/reviews/workflows`);
  const wf = page.getByTestId("workflow-form");
  await wf.getByLabel("Workflow name").fill("Architect check");
  await wf.getByLabel("Step 1 name").fill("Architect review");
  await wf.getByLabel("Step 1 reviewers").selectOption({ label: "Sipho Architect" });
  await wf.getByLabel("Start automatically on upload to").selectOption({ label: "Project Files" });
  await wf.getByRole("button", { name: "Create workflow" }).click();
  await expect(wf.getByRole("status")).toContainText("Created workflow Architect check");

  await page.goto(`${projectPath}/docs`);
  await page.getByTestId("folder-tree").getByRole("link", { name: "Project Files" }).click();
  await expect(page.getByRole("heading", { name: "Project Files", level: 2 })).toBeVisible();
  await page.getByLabel("Choose files to upload").setInputFiles([await drawing("Suite 3 roof.pdf", "SUITE 3 ROOF")]);
  await expect(page.getByTestId("upload-list").getByText("Saved as V1")).toBeVisible();
  await expect.poll(async () => (await mails(page, sipho)).filter((m) => m.subject === "BushBIM: Review #1 needs your decision").length).toBe(1);
  const reviewMail = (await mails(page, sipho)).find((m) => m.subject === "BushBIM: Review #1 needs your decision")!;
  expect(reviewMail.text).toContain('"Suite 3 roof.pdf V1" (1 file) is at step 1 "Architect review"');
  await siphoPage.goto(linkIn(reviewMail.text, "/reviews/")!);
  await expect(siphoPage.getByRole("heading", { name: /Suite 3 roof\.pdf V1/ })).toBeVisible();

  // ---- transmittal: each recipient gets their own link by email ----
  const qs = `qs${stamp}@outside.test`;
  await page.getByTestId("send-transmittal").click();
  const tx = page.getByTestId("transmittal-form");
  await tx.getByLabel("Subject").fill("Suite 3 roof for pricing");
  await tx.getByLabel("Include Suite 3 roof.pdf", { exact: true }).check();
  await tx.getByLabel("External email addresses").fill(qs);
  await tx.getByRole("button", { name: "Send transmittal" }).click();
  await expect(page.getByRole("heading", { name: /T-1 Suite 3 roof for pricing/ })).toBeVisible();
  await expect.poll(async () => (await mails(page, qs)).length).toBe(1);
  const txMail = (await mails(page, qs))[0];
  expect(txMail.subject).toBe(`T-1: Suite 3 roof for pricing (${project})`);
  expect(txMail.text).toContain("Naledi Admin sent you 1 file");
  expect(txMail.text).toContain("• Suite 3 roof.pdf (V1)");
  await page.reload();
  const recipient = page.getByTestId("recipient-row").filter({ hasText: qs });
  await expect(recipient.getByTestId("recipient-email")).toHaveAttribute("data-status", "SENT");
  await expect(recipient.getByTestId("recipient-email")).toContainText("Emailed");
  // the emailed link works without signing in
  const outsider = await (await browser.newContext()).newPage();
  await outsider.goto(linkIn(txMail.text, "/t/")!);
  await expect(outsider.getByText("Suite 3 roof.pdf")).toBeVisible();
});
