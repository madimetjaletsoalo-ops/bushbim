import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { getProjectContext } from "@/lib/auth";
import { isAnswered } from "@/modules/checklists/logic";
import { accessFor as checklistAccessFor, getChecklistsContext } from "@/modules/checklists/server";
import { dateToDay, dayToDate, shiftDay, weatherSummary } from "@/modules/daily-logs/logic";
import { getDailyLogsContext } from "@/modules/daily-logs/server";
import { getDocsContext } from "@/modules/docs/access";
import { isOverdue, statusLabel, todayIn, zonedDayStart } from "@/modules/issues/logic";
import { accessFor as issueAccessFor, getIssuesContext } from "@/modules/issues/server";
import { canSeeReview, toStepDef } from "@/modules/reviews/server";
import { canSeeTransmittal, managesTransmittals } from "@/modules/transmittals/server";
import {
  assigneeCompany,
  parseRange,
  summarizeChecklists,
  summarizeDailyLogs,
  summarizeIssues,
  type DayRange,
  type ReportKind,
} from "./logic";

/** The most rows one report reads; projects are far below this. */
const MAX_ROWS = 50_000;

/** Which reports the current member may open (each needs view on its module). */
export async function getReportsContext(projectId: string) {
  const ctx = await getProjectContext(projectId);
  const allowed: Record<ReportKind, boolean> = {
    issues: can(ctx.member, "ISSUES", "view", ctx.grants),
    checklists: can(ctx.member, "CHECKLISTS", "view", ctx.grants),
    "daily-logs": can(ctx.member, "DAILY_LOGS", "view", ctx.grants),
  };
  const docs = can(ctx.member, "DOCS", "view", ctx.grants);
  return { ...ctx, allowed, docs, any: docs || Object.values(allowed).some(Boolean), today: todayIn(ctx.project.timezone) };
}

/** createdAt filter for a day range in the project's time zone. */
function createdIn(range: DayRange, timeZone: string): Prisma.DateTimeFilter | undefined {
  if (!range.from && !range.to) return undefined;
  return {
    ...(range.from ? { gte: zonedDayStart(range.from, timeZone) } : {}),
    ...(range.to ? { lt: zonedDayStart(shiftDay(range.to, 1), timeZone) } : {}),
  };
}

/** Company name lookups shared by the issue and checklist reports. */
function companyLookup(companies: { id: string; name: string }[], members: { userId: string; companyId: string | null }[]) {
  const company = new Map(companies.map((c) => [c.id, c.name]));
  const userCompany = new Map(members.map((m) => [m.userId, m.companyId ? (company.get(m.companyId) ?? null) : null]));
  return { company: (id: string) => company.get(id), userCompany: (id: string) => userCompany.get(id) };
}

export async function loadIssueReport(projectId: string, sp: Record<string, unknown>) {
  const ctx = await getIssuesContext(projectId);
  if (!ctx.canView) return null;
  const range = parseRange(sp, { today: todayIn(ctx.project.timezone) });
  const created = createdIn(range, ctx.project.timezone);
  const issues = await db.issue.findMany({
    where: { projectId, ...(created ? { createdAt: created } : {}) },
    select: { statusId: true, dueDate: true, locationId: true, createdById: true, assigneeType: true, assigneeId: true, status: { select: { draft: true, closed: true } } },
    take: MAX_ROWS,
  });
  const lookup = companyLookup(ctx.companies, ctx.members);
  const loc = new Map(ctx.locationPaths.map((l) => [l.id, l.path]));
  const now = new Date();
  const facts = issues
    .filter((i) => issueAccessFor(ctx, i).see)
    .map((i) => ({
      statusId: i.statusId,
      closed: i.status.closed,
      overdue: isOverdue(i.dueDate, i.status.closed, ctx.project.timezone, now),
      company: assigneeCompany(i.assigneeType, i.assigneeId, lookup),
      location: i.locationId ? (loc.get(i.locationId) ?? null) : null,
    }));
  const statuses = ctx.statuses.map((s) => ({ id: s.id, label: statusLabel(s, ctx.statuses), color: s.color, closed: s.closed }));
  return { report: "issues" as const, ctx, range, summary: summarizeIssues(facts, statuses) };
}

export async function loadChecklistReport(projectId: string, sp: Record<string, unknown>) {
  const ctx = await getChecklistsContext(projectId);
  if (!ctx.canView) return null;
  const today = todayIn(ctx.project.timezone);
  const range = parseRange(sp, { today });
  const created = createdIn(range, ctx.project.timezone);
  const rows = await db.checklist.findMany({
    where: { projectId, ...(created ? { createdAt: created } : {}) },
    select: {
      status: true,
      templateName: true,
      dueDate: true,
      locationId: true,
      createdById: true,
      assigneeType: true,
      assigneeId: true,
      items: { select: { kind: true, value: true, required: true, _count: { select: { photos: true } } } },
    },
    take: MAX_ROWS,
  });
  const lookup = companyLookup(ctx.companies, ctx.members);
  const loc = new Map(ctx.locationPaths.map((l) => [l.id, l.path]));
  const facts = rows
    .filter((c) => checklistAccessFor(ctx, c).see)
    .map((c) => ({
      status: c.status,
      overdue: !!c.dueDate && c.status !== "COMPLETED" && dateToDay(c.dueDate) < today,
      template: c.templateName,
      company: assigneeCompany(c.assigneeType, c.assigneeId, lookup),
      location: c.locationId ? (loc.get(c.locationId) ?? null) : null,
      items: c.items.length,
      answered: c.items.filter((i) => isAnswered({ kind: i.kind, value: i.value, required: i.required, photoCount: i._count.photos })).length,
    }));
  return { report: "checklists" as const, ctx, range, summary: summarizeChecklists(facts) };
}

export async function loadDailyLogReport(projectId: string, sp: Record<string, unknown>) {
  const ctx = await getDailyLogsContext(projectId);
  if (!ctx.canView) return null;
  const r = parseRange(sp, { today: ctx.today, required: true });
  const range = { from: r.from!, to: r.to! };
  const logs = await db.dailyLog.findMany({
    where: { projectId, date: { gte: dayToDate(range.from), lte: dayToDate(range.to) } },
    orderBy: { date: "asc" },
    select: {
      date: true,
      status: true,
      conditions: true,
      tempMin: true,
      tempMax: true,
      precipitation: true,
      windMax: true,
      workSummary: true,
      labour: { select: { companyName: true, headcount: true, hours: true } },
      _count: { select: { equipment: true, visitors: true, photos: true } },
    },
  });
  const facts = logs.map((l) => ({
    day: dateToDay(l.date),
    status: l.status,
    weather: weatherSummary(l),
    labour: l.labour.map((x) => ({ company: x.companyName, headcount: x.headcount, hours: x.hours })),
    equipment: l._count.equipment,
    visitors: l._count.visitors,
    photos: l._count.photos,
    work: l.workSummary,
  }));
  return { report: "daily-logs" as const, ctx, range, summary: summarizeDailyLogs(facts, range, ctx.today) };
}

/** Counts for the project dashboard, for the modules the member can view. Respects the same visibility rules as each module. */
export async function loadDashboard(projectId: string) {
  const rc = await getReportsContext(projectId);
  const [issues, checklists, dailyLogs, docs] = await Promise.all([
    rc.allowed.issues ? loadIssueReport(projectId, {}) : null,
    rc.allowed.checklists ? loadChecklistReport(projectId, {}) : null,
    rc.allowed["daily-logs"] ? loadDailyLogReport(projectId, { from: shiftDay(rc.today, -6), to: rc.today }) : null,
    rc.docs ? docsCounts(projectId) : null,
  ]);
  let todayLog: "DRAFT" | "PUBLISHED" | null = null;
  let monthLogs = 0;
  if (dailyLogs) {
    const [t, m] = await Promise.all([
      db.dailyLog.findUnique({ where: { projectId_date: { projectId, date: dayToDate(rc.today) } }, select: { status: true } }),
      db.dailyLog.count({ where: { projectId, date: { gte: dayToDate(`${rc.today.slice(0, 7)}-01`), lte: dayToDate(rc.today) } } }),
    ]);
    todayLog = t?.status ?? null;
    monthLogs = m;
  }
  return {
    rc,
    issues: issues?.summary ?? null,
    checklists: checklists?.summary ?? null,
    dailyLogs: dailyLogs ? { week: dailyLogs.summary, today: todayLog, month: monthLogs } : null,
    docs,
  };
}

async function docsCounts(projectId: string) {
  const ctx = await getDocsContext(projectId);
  const { openable } = ctx.visible();
  const folderIds = [...openable];
  const now = new Date();
  const [documents, reviews, transmittals] = await Promise.all([
    db.document.count({ where: { projectId, folderId: { in: folderIds } } }),
    db.review.findMany({
      where: { projectId, status: "OPEN" },
      select: {
        initiatorId: true,
        workflow: { select: { steps: { orderBy: { order: "asc" } } } },
        documents: { select: { version: { select: { document: { select: { folderId: true } } } } } },
      },
      take: 2000,
    }),
    db.transmittal.findMany({
      where: managesTransmittals(ctx) ? { projectId } : { projectId, OR: [{ senderId: ctx.user.id }, { recipients: { some: { userId: ctx.user.id } } }] },
      select: { senderId: true, revokedAt: true, expiresAt: true, recipients: { select: { userId: true } } },
      take: 5000,
    }),
  ]);
  const seen = transmittals.filter((t) => canSeeTransmittal(ctx, t));
  return {
    documents,
    openReviews: reviews.filter((r) => canSeeReview(ctx, r.initiatorId, r.workflow.steps.map(toStepDef), r.documents.map((d) => d.version.document.folderId))).length,
    transmittals: seen.length,
    activeTransmittals: seen.filter((t) => !t.revokedAt && t.expiresAt > now).length,
  };
}
