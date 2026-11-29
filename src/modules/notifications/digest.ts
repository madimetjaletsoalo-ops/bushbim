import "server-only";
import { db } from "@/lib/db";
import { digestEmail } from "./logic";
import { sendMail } from "./mailer";

// ⭐ Daily digest: emails held for users who chose "one email a day" (NotificationDelivery.digest)
// go out as a single message each morning. Run by the scheduler (vercel.json, 04:00 UTC = 06:00 SAST).

/** A digest isn't sent twice within this window, so an overlapping or repeated run is harmless. */
const MIN_GAP_MS = 12 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const MAX_PER_USER = 200;

export async function sendDigests(opts: { origin: string | null; now?: Date; limitUsers?: number }) {
  const now = opts.now ?? new Date();
  const pending = await db.notificationDelivery.findMany({
    where: { channel: "EMAIL", digest: true, status: "QUEUED" },
    select: { notification: { select: { userId: true } } },
    distinct: ["notificationId"],
    take: 5000,
  });
  const userIds = [...new Set(pending.map((p) => p.notification.userId))].slice(0, opts.limitUsers ?? 500);
  const result = { sent: 0, skipped: 0, failed: 0, users: userIds.length };

  for (const userId of userIds) {
    const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, emailNotifications: true, digestSentAt: true } });
    if (!user) continue;
    if (user.digestSentAt && now.getTime() - user.digestSentAt.getTime() < MIN_GAP_MS) continue;
    const rows = await db.notificationDelivery.findMany({
      where: { channel: "EMAIL", digest: true, status: "QUEUED", notification: { userId } },
      include: { notification: { include: { project: { select: { name: true } } } } },
      orderBy: { createdAt: "asc" },
      take: MAX_PER_USER,
    });
    if (!rows.length) continue;
    const ids = rows.map((r) => r.id);
    if (!user.emailNotifications) {
      await db.notificationDelivery.updateMany({ where: { id: { in: ids } }, data: { status: "SKIPPED", error: "The user turned email off." } });
      result.skipped++;
      continue;
    }
    // claim the rows first: a parallel run that loses this race sends nothing
    const claim = await db.user.updateMany({
      where: { id: userId, OR: [{ digestSentAt: null }, { digestSentAt: { lt: new Date(now.getTime() - MIN_GAP_MS) } }] },
      data: { digestSentAt: now },
    });
    if (!claim.count) continue;
    const mail = digestEmail(
      user.name,
      rows.map((r) => ({ title: r.notification.title, body: r.notification.body, link: r.notification.link, projectName: r.notification.project?.name ?? null, createdAt: r.notification.createdAt })),
      opts.origin,
    );
    const r = await sendMail(user.email, mail.subject, mail.text);
    if (r.ok) {
      await db.notificationDelivery.updateMany({
        where: { id: { in: ids } },
        data: { status: "SENT", providerId: r.id, error: null, sentAt: new Date(), attempts: { increment: 1 } },
      });
      result.sent++;
      continue;
    }
    // let the next run try again, up to MAX_ATTEMPTS
    await db.user.update({ where: { id: userId }, data: { digestSentAt: user.digestSentAt } });
    await db.notificationDelivery.updateMany({ where: { id: { in: ids } }, data: { attempts: { increment: 1 }, error: r.error } });
    await db.notificationDelivery.updateMany({
      where: { id: { in: ids }, attempts: { gte: MAX_ATTEMPTS } },
      data: { status: r.skipped ? "SKIPPED" : "FAILED" },
    });
    if (r.skipped) result.skipped++;
    else result.failed++;
  }
  return result;
}
