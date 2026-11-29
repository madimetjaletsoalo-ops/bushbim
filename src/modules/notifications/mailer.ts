import "server-only";
import nodemailer from "nodemailer";
import { emailProvider, smtpOptions } from "./logic";

// Sends one email through SMTP (SMTP_HOST, …) or Resend (RESEND_API_KEY), whichever is configured.
// SMTP wins when both are set. EMAIL_FROM is required either way.

const SEND_TIMEOUT_MS = 10_000;

export type MailResult = { ok: true; id: string | null } | { ok: false; error: string; skipped?: boolean };

export function emailConfig() {
  const provider = emailProvider(process.env);
  if (!provider) return null;
  return { provider, from: process.env.EMAIL_FROM!.trim() };
}

let transport: nodemailer.Transporter | null = null;
let transportKey = "";

function smtpTransport() {
  const opts = smtpOptions(process.env)!;
  const key = JSON.stringify(opts);
  if (!transport || transportKey !== key) {
    transport = nodemailer.createTransport({
      ...opts,
      connectionTimeout: SEND_TIMEOUT_MS,
      greetingTimeout: SEND_TIMEOUT_MS,
      socketTimeout: SEND_TIMEOUT_MS,
    });
    transportKey = key;
  }
  return transport;
}

const clip = (s: string) => s.slice(0, 300);

/** Sends a plain-text email. Never throws. */
export async function sendMail(to: string, subject: string, text: string): Promise<MailResult> {
  const cfg = emailConfig();
  if (!cfg) return { ok: false, error: "Email sending isn't set up on this server.", skipped: true };
  try {
    if (cfg.provider === "smtp") {
      const info = await smtpTransport().sendMail({ from: cfg.from, to, subject, text });
      return { ok: true, id: info.messageId ?? null };
    }
    const base = (process.env.RESEND_API_URL || "https://api.resend.com").replace(/\/$/, "");
    const res = await fetch(`${base}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: cfg.from, to: [to], subject, text }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
    return res.ok ? { ok: true, id: json?.id ?? null } : { ok: false, error: clip(`Email: ${json?.message ?? `HTTP ${res.status}`}`) };
  } catch (e) {
    return { ok: false, error: clip(`Email: ${(e as Error).message}`) };
  }
}
