import { timingSafeEqual } from "node:crypto";
import { sendDigests } from "@/modules/notifications/digest";
import { appOrigin } from "@/modules/notifications/server";

// ⭐ Daily digest emails, run each morning by the scheduler (vercel.json crons)
// with `Authorization: Bearer $CRON_SECRET`.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return given.length === want.length && timingSafeEqual(given, want);
}

export async function GET(req: Request) {
  if (!authorised(req)) return new Response("Unauthorised", { status: 401 });
  const result = await sendDigests({ origin: await appOrigin() });
  return Response.json(result);
}
