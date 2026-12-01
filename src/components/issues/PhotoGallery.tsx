import Link from "next/link";
import { btnGhost, card, input, label } from "@/components/ui";
import { locationFilterIds } from "@/modules/locations/server";
import { canDeletePhoto } from "@/modules/issues/media";
import { canAddProjectPhotos, galleryPage, type GalleryFilter } from "@/modules/issues/media-server";
import type { IssuesContext } from "@/modules/issues/server";
import { PhotoGrid } from "./PhotoGrid";
import { PhotoUploader } from "./PhotoUploader";

const FILTERS: { id: GalleryFilter; label: string }[] = [
  { id: "all", label: "All photos" },
  { id: "issues", label: "On issues" },
  { id: "project", label: "Project photos" },
  { id: "checklists", label: "On checklists" },
  { id: "daily-logs", label: "On daily logs" },
];

/** ⭐ The project photo gallery, shown under both Issues and Document Control. */
export async function PhotoGallery({
  ctx,
  basePath,
  filter,
  page,
  location = "",
  place = "",
}: {
  ctx: IssuesContext;
  basePath: string;
  filter: GalleryFilter;
  page: number;
  location?: string;
  /** the photo whose location picker is open */
  place?: string;
}) {
  // a place includes everything inside it; a deleted place matches nothing
  const locationIds = location ? (locationFilterIds(ctx.locations, location) ?? [location]) : null;
  const { photos, more } = await galleryPage(ctx, filter, page, locationIds);
  const path = new Map(ctx.locationPaths.map((l) => [l.id, l.path]));
  const href = (f: GalleryFilter, p = 1, extra: Record<string, string> = {}) =>
    `${basePath}?${new URLSearchParams({ ...(f !== "all" ? { filter: f } : {}), ...(location ? { location } : {}), ...(p > 1 ? { page: String(p) } : {}), ...extra })}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Photos</h2>
          <p className="text-sm text-ink-soft">Site photos from issues, checklists, daily logs and the project, newest first.</p>
        </div>
        <nav aria-label="Photo filter" className="flex max-w-full overflow-x-auto rounded-md border border-line">
          {FILTERS.map((f) => (
            <Link
              key={f.id}
              href={href(f.id)}
              aria-current={filter === f.id ? "page" : undefined}
              className={`whitespace-nowrap px-3 py-1.5 text-sm font-medium ${filter === f.id ? "bg-brand text-white" : "bg-surface hover:bg-muted"}`}
            >
              {f.label}
            </Link>
          ))}
        </nav>
      </div>
      {ctx.locationPaths.length > 0 && (
        <form key={`l-${location}`} action={basePath} className="flex w-full flex-wrap items-end gap-2 sm:max-w-md" data-testid="photo-location-filter">
          {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
          <div className="min-w-0 flex-1">
            <label className={label} htmlFor="ph-location">Location</label>
            <select className={input} id="ph-location" name="location" defaultValue={location}>
              <option value="">Anywhere</option>
              {ctx.locationPaths.map((l) => <option key={l.id} value={l.id}>{l.path}</option>)}
            </select>
          </div>
          <button className={btnGhost} type="submit">Show</button>
        </form>
      )}
      {canAddProjectPhotos(ctx) && (
        <section className={`${card} p-4`}>
          <h3 className="mb-2 text-sm font-semibold">Add project photos</h3>
          <PhotoUploader projectId={ctx.project.id} issueId={null} locations={ctx.locationPaths} />
        </section>
      )}
      {photos.length === 0 ? (
        <p className={`${card} p-6 text-sm text-ink-soft`} data-testid="no-photos">{page > 1 ? "No more photos." : location ? "No photos at this location." : "No photos yet."}</p>
      ) : (
        <PhotoGrid
          projectId={ctx.project.id}
          timezone={ctx.project.timezone}
          showIssue
          locations={ctx.locationPaths}
          photos={photos.map((p) => {
            const at = p.locationId ?? p.issue?.locationId ?? p.checklistItem?.checklist.locationId ?? null;
            const canDelete = !p.checklistItem && !p.dailyLog && canDeletePhoto(p, ctx.user.id, ctx.canManage || (!p.issueId && ctx.isAdmin));
            return {
              ...p,
              checklist: p.checklistItem?.checklist ?? null,
              dailyLogDay: p.dailyLog ? p.dailyLog.date.toISOString().slice(0, 10) : null,
              canDelete,
              locationPath: at ? (path.get(at) ?? null) : null,
              // project photos carry their own place; others follow their issue or checklist
              setLocationHref: canDelete && !p.issueId && path.size ? `${href(filter, page, { place: p.id })}#photo-${p.id}` : null,
              editLocation: canDelete && !p.issueId && place === p.id ? { current: p.locationId, done: href(filter, page) } : null,
            };
          })}
        />
      )}
      <div className="flex gap-2">
        {page > 1 && <Link href={href(filter, page - 1)} className="text-sm font-medium text-brand hover:underline">← Newer</Link>}
        {more && <Link href={href(filter, page + 1)} className="text-sm font-medium text-brand hover:underline">Older photos →</Link>}
      </div>
    </div>
  );
}

export function parseGalleryParams(sp: { filter?: string; page?: string; location?: string; place?: string }) {
  const filter: GalleryFilter = sp.filter === "issues" || sp.filter === "project" || sp.filter === "checklists" || sp.filter === "daily-logs" ? sp.filter : "all";
  const page = Math.min(1000, Math.max(1, parseInt(sp.page ?? "1", 10) || 1));
  const location = typeof sp.location === "string" ? sp.location.slice(0, 64) : "";
  const place = typeof sp.place === "string" ? sp.place.slice(0, 64) : "";
  return { filter, page, location, place };
}
