import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { badge, card } from "@/components/ui";
import { db } from "@/lib/db";
import { requireProjectAdmin } from "@/lib/auth";
import { describeTemplate } from "@/modules/templates/logic";
import { templateCounts } from "@/modules/templates/server";
import { setProjectTemplate } from "@/modules/templates/actions";

export default async function TemplatePage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { user, project } = await requireProjectAdmin(projectId);
  const isAccountAdmin = user.accountRole === "ACCOUNT_ADMIN";
  const [counts, source, created] = await Promise.all([
    templateCounts(projectId),
    project.templateId ? db.project.findFirst({ where: { id: project.templateId, accountId: user.accountId }, select: { id: true, name: true } }) : null,
    db.project.findMany({ where: { templateId: projectId, accountId: user.accountId }, select: { id: true, name: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
  ]);
  const fmt = new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeZone: project.timezone });
  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
          Project template
          {project.isTemplate && <span className={`${badge} bg-emerald-100 text-emerald-800`} data-testid="template-badge">Template</span>}
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          A template project is offered under &ldquo;Start from&rdquo; when someone creates a new project. The new project copies its setup:
          no documents, issues, checklists, logs or locations.
        </p>
        {source && (
          <p className="mt-2 text-sm" data-testid="created-from">
            Created from template <Link className="font-medium text-brand hover:underline" href={`/projects/${source.id}/admin/template`}>{source.name}</Link>.
          </p>
        )}
      </div>

      <section className={`${card} p-5`} aria-label="What a new project copies">
        <h3 className="font-semibold">What a new project copies</h3>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm" data-testid="template-contents">
          {describeTemplate(counts).map((l) => <li key={l}>{l}</li>)}
          <li>Title-block regions for sheet numbers and titles</li>
          <li>
            Optionally the {counts.members} member{counts.members === 1 ? "" : "s"} with their company, roles, access and services, plus permissions
            granted to them by name
          </li>
        </ul>
        <p className="mt-3 text-xs text-ink-soft">
          Roles and companies are shared across the organisation, so grants to them carry over as they are. Archived checklist templates and
          review workflows are not copied.
        </p>
      </section>

      <section className={`${card} p-5`} aria-label="Template setting">
        <h3 className="font-semibold">Use as a template</h3>
        {isAccountAdmin ? (
          <ActionForm action={setProjectTemplate.bind(null, projectId)} resetOnSuccess={false} className="mt-3 space-y-3" testId="template-form">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="isTemplate" defaultChecked={project.isTemplate} className="mt-0.5 h-4 w-4" />
              <span>Offer this project as a template for new projects</span>
            </label>
            <SubmitButton>Save</SubmitButton>
          </ActionForm>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">
            {project.isTemplate ? "This project is a template." : "This project is not a template."} Only account admins can change this.
          </p>
        )}
      </section>

      {created.length > 0 && (
        <section aria-label="Projects created from this template">
          <h3 className="mb-2 font-semibold">Projects created from this template</h3>
          <ul className={`${card} divide-y divide-line text-sm`}>
            {created.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <Link className="font-medium text-brand hover:underline" href={`/projects/${p.id}`}>{p.name}</Link>
                <span className="text-xs text-ink-soft">{fmt.format(p.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
