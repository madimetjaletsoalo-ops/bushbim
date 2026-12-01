import { describe, expect, it } from "vitest";
import {
  assigneeUserIds,
  channelsFor,
  digestEmail,
  emailProvider,
  ignoresPreferences,
  inviteEmail,
  isDigestible,
  MAX_DIGEST_ITEMS,
  smtpOptions,
  transmittalEmail,
  incomingMessages,
  isStopMessage,
  maskPhone,
  messageText,
  normalisePhone,
  parseWhatsappResponse,
  preferencesSchema,
  recipients,
  whatsappPayload,
} from "@/modules/notifications/logic";

describe("normalisePhone", () => {
  it("turns local South African numbers into E.164", () => {
    expect(normalisePhone("082 123 4567")).toBe("+27821234567");
    expect(normalisePhone("(082) 123-4567")).toBe("+27821234567");
  });
  it("keeps international formats", () => {
    expect(normalisePhone("+27 82 123 4567")).toBe("+27821234567");
    expect(normalisePhone("0027821234567")).toBe("+27821234567");
    expect(normalisePhone("+254 712 345678")).toBe("+254712345678");
    expect(normalisePhone("+263 77 123 4567")).toBe("+263771234567");
  });
  it("uses another default country code when asked", () => {
    expect(normalisePhone("0712 345678", "254")).toBe("+254712345678");
  });
  it("rejects things that aren't phone numbers", () => {
    expect(normalisePhone("")).toBeNull();
    expect(normalisePhone("hello")).toBeNull();
    expect(normalisePhone("12345")).toBeNull();
    expect(normalisePhone("+27 82 123")).toBeNull();
    expect(normalisePhone("27+821234567")).toBeNull();
    expect(normalisePhone("+27 82 123 4567 89")).toBeNull();
  });
});

it("masks the middle of a number", () => {
  expect(maskPhone("+27821234567")).toBe("+27 82 *** 4567");
});

describe("preferencesSchema", () => {
  it("normalises the number", () => {
    const r = preferencesSchema.safeParse({ emailNotifications: true, whatsappOptIn: true, whatsappNumber: "082 123 4567" });
    expect(r.success && r.data).toEqual({ emailNotifications: true, emailDigest: false, whatsappOptIn: true, whatsappNumber: "+27821234567" });
  });
  it("needs a number to opt in", () => {
    const r = preferencesSchema.safeParse({ emailNotifications: true, whatsappOptIn: true, whatsappNumber: "" });
    expect(r.success).toBe(false);
  });
  it("rejects a bad number even when not opted in", () => {
    expect(preferencesSchema.safeParse({ emailNotifications: false, whatsappOptIn: false, whatsappNumber: "abc" }).success).toBe(false);
  });
  it("allows clearing the number", () => {
    const r = preferencesSchema.safeParse({ emailNotifications: false, whatsappOptIn: false, whatsappNumber: " " });
    expect(r.success && r.data.whatsappNumber).toBeNull();
  });
});

describe("channelsFor", () => {
  const base = { email: "a@b.test", emailNotifications: true, whatsappOptIn: false, whatsappNumber: null };
  it("sends email by default and WhatsApp only after opting in with a number", () => {
    expect(channelsFor(base)).toEqual(["EMAIL"]);
    expect(channelsFor({ ...base, whatsappOptIn: true })).toEqual(["EMAIL"]);
    expect(channelsFor({ ...base, whatsappOptIn: true, whatsappNumber: "+27821234567" })).toEqual(["EMAIL", "WHATSAPP"]);
    expect(channelsFor({ ...base, emailNotifications: false, whatsappNumber: "+27821234567" })).toEqual([]);
  });
});

it("never notifies the actor and removes duplicates", () => {
  expect(recipients(["a", "b", "a", null, undefined, "actor"], "actor")).toEqual(["a", "b"]);
});

describe("assigneeUserIds", () => {
  const members = [
    { userId: "u1", companyId: "c1", roleIds: ["r1"] },
    { userId: "u2", companyId: "c1", roleIds: [] },
    { userId: "u3", companyId: null, roleIds: ["r1", "r2"] },
  ];
  it("expands users, roles and companies to project members", () => {
    expect(assigneeUserIds({ type: "USER", id: "u2" }, members)).toEqual(["u2"]);
    expect(assigneeUserIds({ type: "USER", id: "stranger" }, members)).toEqual([]);
    expect(assigneeUserIds({ type: "ROLE", id: "r1" }, members)).toEqual(["u1", "u3"]);
    expect(assigneeUserIds({ type: "COMPANY", id: "c1" }, members)).toEqual(["u1", "u2"]);
    expect(assigneeUserIds({ type: null, id: null }, members)).toEqual([]);
  });
});

describe("whatsappPayload", () => {
  const n = { title: "#12 assigned to you", body: "Naledi assigned\n\"Cracked tile\" to you.", url: "https://app.test/projects/p/issues/i" };
  it("uses the approved template with three variables, without newlines", () => {
    const p = whatsappPayload("+27821234567", n, { name: "bushbim_notification", language: "en" });
    expect(p.to).toBe("27821234567");
    expect(p.type).toBe("template");
    const params = (p as { template: { components: { parameters: { text: string }[] }[] } }).template.components[0].parameters.map((x) => x.text);
    expect(params).toEqual(["#12 assigned to you", 'Naledi assigned "Cracked tile" to you.', "https://app.test/projects/p/issues/i"]);
  });
  it("falls back to a text message", () => {
    const p = whatsappPayload("+27821234567", n, null) as { type: string; text: { body: string } };
    expect(p.type).toBe("text");
    expect(p.text.body).toBe(messageText(n));
    expect(p.text.body).toContain("https://app.test/projects/p/issues/i");
  });
  it("never sends an empty template variable", () => {
    const p = whatsappPayload("+27821234567", { ...n, url: null }, { name: "t", language: "en" }) as { template: { components: { parameters: { text: string }[] }[] } };
    expect(p.template.components[0].parameters[2].text).toBe("-");
  });
});

describe("parseWhatsappResponse", () => {
  it("reads the message id", () => {
    expect(parseWhatsappResponse(200, { messages: [{ id: "wamid.1" }] })).toEqual({ ok: true, id: "wamid.1" });
  });
  it("reports the API error", () => {
    const r = parseWhatsappResponse(400, { error: { message: "Template name does not exist", code: 132001 } });
    expect(r).toEqual({ ok: false, error: "WhatsApp: Template name does not exist (132001)" });
  });
  it("copes with an empty reply", () => {
    expect(parseWhatsappResponse(500, null)).toEqual({ ok: false, error: "WhatsApp: HTTP 500" });
  });
});

describe("webhook replies", () => {
  it("finds incoming text and button replies", () => {
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  { from: "27821234567", type: "text", text: { body: "STOP" } },
                  { from: "27821234568", type: "button", button: { text: "Stop" } },
                  { from: "bad", type: "text", text: { body: "stop" } },
                ],
              },
            },
          ],
        },
      ],
    };
    expect(incomingMessages(payload)).toEqual([
      { from: "+27821234567", text: "STOP" },
      { from: "+27821234568", text: "Stop" },
    ]);
    expect(incomingMessages({})).toEqual([]);
    expect(incomingMessages(null)).toEqual([]);
  });
  it("recognises opt-out words", () => {
    expect(isStopMessage(" stop ")).toBe(true);
    expect(isStopMessage("Unsubscribe.")).toBe(true);
    expect(isStopMessage("don't stop")).toBe(false);
  });
});

describe("smtpOptions", () => {
  it("is null without a host", () => {
    expect(smtpOptions({})).toBeNull();
    expect(smtpOptions({ SMTP_HOST: "  " })).toBeNull();
  });
  it("defaults to 587 with STARTTLS, or 465 when secure", () => {
    expect(smtpOptions({ SMTP_HOST: "smtp.example.com" })).toEqual({ host: "smtp.example.com", port: 587, secure: false });
    expect(smtpOptions({ SMTP_HOST: "smtp.example.com", SMTP_SECURE: "true" })).toMatchObject({ port: 465, secure: true });
    expect(smtpOptions({ SMTP_HOST: "smtp.example.com", SMTP_SECURE: "1", SMTP_PORT: "2465" })).toMatchObject({ port: 2465, secure: true });
  });
  it("adds credentials only when a user is given", () => {
    expect(smtpOptions({ SMTP_HOST: "h", SMTP_USER: "apikey", SMTP_PASS: "s3cret" })?.auth).toEqual({ user: "apikey", pass: "s3cret" });
    expect(smtpOptions({ SMTP_HOST: "h", SMTP_PASS: "s3cret" })?.auth).toBeUndefined();
  });
  it("rejects a port that isn't one", () => {
    expect(smtpOptions({ SMTP_HOST: "h", SMTP_PORT: "abc" })).toBeNull();
    expect(smtpOptions({ SMTP_HOST: "h", SMTP_PORT: "70000" })).toBeNull();
  });
});

describe("emailProvider", () => {
  it("needs EMAIL_FROM", () => {
    expect(emailProvider({ RESEND_API_KEY: "k" })).toBeNull();
    expect(emailProvider({ SMTP_HOST: "h" })).toBeNull();
  });
  it("prefers SMTP over Resend", () => {
    expect(emailProvider({ EMAIL_FROM: "a@b.co", RESEND_API_KEY: "k" })).toBe("resend");
    expect(emailProvider({ EMAIL_FROM: "a@b.co", RESEND_API_KEY: "k", SMTP_HOST: "h" })).toBe("smtp");
    expect(emailProvider({ EMAIL_FROM: "a@b.co" })).toBeNull();
  });
});

describe("digest rules", () => {
  it("never holds invites and tests", () => {
    expect(isDigestible("issue.assigned")).toBe(true);
    expect(isDigestible("review.assigned")).toBe(true);
    expect(isDigestible("invite")).toBe(false);
    expect(isDigestible("test")).toBe(false);
    expect(ignoresPreferences("invite")).toBe(true);
    expect(ignoresPreferences("issue.commented")).toBe(false);
  });
  it("accepts the digest preference", () => {
    const r = preferencesSchema.safeParse({ emailNotifications: true, emailDigest: true, whatsappOptIn: false, whatsappNumber: "" });
    expect(r.success && r.data.emailDigest).toBe(true);
    const d = preferencesSchema.safeParse({ emailNotifications: true, whatsappOptIn: false, whatsappNumber: "" });
    expect(d.success && d.data.emailDigest).toBe(false);
  });
});

describe("digestEmail", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 10, 27, h));
  const items = [
    { title: "#3 is now Closed", body: "Ann closed it", link: "/projects/p1/issues/3", projectName: "Kruger Lodge", createdAt: at(12) },
    { title: "#1 assigned to you", body: "Ann assigned it", link: "/projects/p1/issues/1", projectName: "Kruger Lodge", createdAt: at(8) },
    { title: "Review #2 needs your decision", body: "Step 1", link: null, projectName: "Zanzibar Villas", createdAt: at(9) },
  ];
  it("groups by project, oldest first, with full links", () => {
    const { subject, text } = digestEmail("Thabo", items, "https://app.bushbim.test");
    expect(subject).toBe("BushBIM: your daily digest (3 updates)");
    expect(text).toContain("Hello Thabo,");
    expect(text.indexOf("Kruger Lodge")).toBeLessThan(text.indexOf("Zanzibar Villas"));
    expect(text.indexOf("#1 assigned")).toBeLessThan(text.indexOf("#3 is now"));
    expect(text).toContain("https://app.bushbim.test/projects/p1/issues/1");
    expect(text).toContain("(27 Nov, 10:00)"); // 08:00 UTC in Johannesburg
    expect(text).toContain("https://app.bushbim.test/account/notifications");
  });
  it("caps the list and counts the rest", () => {
    const many = Array.from({ length: MAX_DIGEST_ITEMS + 5 }, (_, i) => ({ ...items[0], title: `Item ${i}`, createdAt: new Date(at(0).getTime() + i * 60_000) }));
    const { subject, text } = digestEmail("A", many, null);
    expect(subject).toContain(`(${MAX_DIGEST_ITEMS + 5} updates)`);
    expect(text).toContain("…and 5 more");
    expect(text).not.toContain(`Item ${MAX_DIGEST_ITEMS}\n`);
    expect(digestEmail("A", [items[0]], null).subject).toContain("(1 update)");
  });
});

describe("inviteEmail", () => {
  it("names the inviter and the projects and ends with the link", () => {
    const m = inviteEmail({ inviterName: "Ann Admin", organisation: "Savanna Resorts", projectNames: ["Kruger Lodge", "Zanzibar Villas", "Okavango Camp"], url: "https://x.test/invite/abc" });
    expect(m.subject).toBe("Ann Admin invited you to Kruger Lodge, Zanzibar Villas and Okavango Camp on BushBIM");
    expect(m.text).toContain("Ann Admin (Savanna Resorts) invited you");
    expect(m.text.endsWith("https://x.test/invite/abc")).toBe(true);
  });
  it("handles a single project", () => {
    expect(inviteEmail({ inviterName: "A", organisation: "O", projectNames: ["Kruger Lodge"], url: "" }).subject).toBe("A invited you to Kruger Lodge on BushBIM");
  });
});

describe("transmittalEmail", () => {
  it("lists the files, the link and the expiry", () => {
    const m = transmittalEmail({
      label: "T-4",
      subject: "IFC drawings",
      message: "Please use these for pricing.",
      senderName: "Ann",
      projectName: "Kruger Lodge",
      files: [{ name: "A-101.pdf", version: 2 }, { name: "A-102.pdf", version: 1 }],
      url: "https://x.test/t/abc.def",
      expiresAt: new Date(Date.UTC(2026, 11, 11, 23, 30)),
    });
    expect(m.subject).toBe("T-4: IFC drawings (Kruger Lodge)");
    expect(m.text).toContain("Ann sent you 2 files from Kruger Lodge");
    expect(m.text).toContain("• A-101.pdf (V2)");
    expect(m.text).toContain("Please use these for pricing.");
    expect(m.text).toContain("until 12 December 2026"); // 01:30 on the 12th in Johannesburg
    expect(m.text).toContain("https://x.test/t/abc.def");
  });
});
