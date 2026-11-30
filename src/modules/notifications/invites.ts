import "server-only";
import { db } from "@/lib/db";
import { inviteEmail } from "./logic";
import { notify } from "./server";

// Invite emails (item 13). Someone added to a project who hasn't joined yet gets an email with
// their one-time invite link; someone who already has an account hears they were added.
// The invite is recorded as a Notification (kind "invite"), so its delivery status shows on the
// members page, and it is always sent at once (never held for the digest or turned off).

type Actor = { id: string; name: string; organisation: string };

/** Emails the invite link to a user who hasn't accepted yet. Returns false if they already joined. */
export async function sendInvite(actor: Actor, userId: string, projectIds?: string[]): Promise<boolean> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true, inviteToken: true, memberships: { select: { project: { select: { id: true, name: true } } } } },
  });
  if (!user || user.passwordHash || !user.inviteToken) return false;
  const projects = user.memberships.map((m) => m.project).filter((p) => !projectIds || projectIds.includes(p.id));
  const link = `/invite/${user.inviteToken}`;
  const mail = inviteEmail({ inviterName: actor.name, organisation: actor.organisation, projectNames: projects.map((p) => p.name), url: "" });
  await notify({
    projectId: projects.length === 1 ? projects[0].id : null,
    actorId: actor.id,
    userIds: [user.id],
    force: ["EMAIL"],
    includeInvited: true,
    kind: "invite",
    title: mail.subject,
    // the link is appended when the email is sent (it needs the app's address)
    body: mail.text.trimEnd(),
    link,
  });
  await db.user.update({ where: { id: user.id }, data: { inviteSentAt: new Date() } });
  return true;
}

/**
 * After someone is added to projects: an invite email if they haven't joined yet,
 * otherwise a normal "added to project" notification (which follows their preferences).
 */
export async function announceMembership(actor: Actor, userId: string, projects: { id: string; name: string }[]) {
  if (!projects.length) return;
  try {
    if (await sendInvite(actor, userId, projects.map((p) => p.id))) return;
    for (const p of projects)
      await notify({
        projectId: p.id,
        actorId: actor.id,
        userIds: [userId],
        kind: "member.added",
        title: `You were added to ${p.name}`,
        body: `${actor.name} added you to ${p.name} on BushBIM.`,
        link: `/projects/${p.id}`,
      });
  } catch (e) {
    console.error("invites: could not send", e);
  }
}
