"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireProjectAdmin } from "@/lib/auth";
import type { ActionState } from "@/modules/admin/types";

const schema = z.object({ isTemplate: z.enum(["on", "off"]) });

/**
 * Marks a project as a template (or stops it being one). Only account admins: templates are
 * offered to everyone who creates projects in the account.
 */
export async function setProjectTemplate(projectId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const { user, project } = await requireProjectAdmin(projectId);
  if (user.accountRole !== "ACCOUNT_ADMIN") return { ok: false, error: "Only account admins can change templates." };
  const parsed = schema.safeParse({ isTemplate: form.get("isTemplate") === "on" ? "on" : "off" });
  if (!parsed.success) return { ok: false, error: "Choose whether this project is a template." };
  const isTemplate = parsed.data.isTemplate === "on";
  if (project.isTemplate === isTemplate) return { ok: true, message: "No change" };
  await db.$transaction([
    db.project.update({ where: { id: project.id }, data: { isTemplate } }),
    db.auditEvent.create({ data: { actorId: user.id, projectId, action: isTemplate ? "project.template_on" : "project.template_off", details: { name: project.name } } }),
  ]);
  revalidatePath(`/projects/${projectId}/admin/template`);
  revalidatePath("/projects");
  return { ok: true, message: isTemplate ? "This project is now a template" : "This project is no longer a template" };
}
