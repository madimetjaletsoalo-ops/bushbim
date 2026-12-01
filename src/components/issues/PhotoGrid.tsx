import Link from "next/link";
import { ConfirmButton } from "@/components/docs/ConfirmButton";
import { checklistLabel } from "@/modules/checklists/logic";
import { issueLabel } from "@/modules/issues/logic";
import { deletePhoto, setPhotoLocation } from "@/modules/issues/media-actions";

export type GridPhoto = {
  id: string;
  fileName: string;
  width: number;
  height: number;
  caption: string | null;
  createdAt: Date;
  uploadedBy: { name: string } | null;
  issue?: { id: string; number: number; title: string } | null;
  checklist?: { id: string; number: number; title: string } | null;
  /** "YYYY-MM-DD" of the daily log the photo is on */
  dailyLogDay?: string | null;
  /** "Site › Zone › Villa 3": the photo's own place, or its issue's or checklist's */
  locationPath?: string | null;
  /** a project photo whose place this member may change: the link that opens the picker for it */
  setLocationHref?: string | null;
  /** show the picker on this photo (one at a time keeps the page small) */
  editLocation?: { current: string | null; done: string } | null;
  canDelete: boolean;
};

/** Thumbnail grid; each opens the full photo. Thumbnails are ~320 px JPEGs and load lazily. */
export function PhotoGrid({
  projectId,
  photos,
  timezone,
  showIssue,
  locations,
}: {
  projectId: string;
  photos: GridPhoto[];
  timezone: string;
  showIssue?: boolean;
  /** the project's places, for changing a project photo's location */
  locations?: { id: string; path: string }[];
}) {
  const day = new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeZone: timezone });
  const src = (id: string, thumb = false) => `/api/projects/${projectId}/photos/${id}${thumb ? "?size=thumb" : ""}`;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="photo-grid">
      {photos.map((p) => (
        <li key={p.id} id={`photo-${p.id}`} className="min-w-0 overflow-hidden rounded-md border border-line bg-surface" data-testid="photo">
          <a href={src(p.id)} target="_blank" rel="noopener" className="block aspect-[4/3] bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src(p.id, true)}
              alt={p.caption ?? p.fileName}
              loading="lazy"
              decoding="async"
              width={320}
              height={Math.round((320 * p.height) / Math.max(1, p.width))}
              className="h-full w-full object-cover"
            />
          </a>
          <div className="space-y-0.5 p-2 text-xs">
            {p.caption && <p className="line-clamp-2 text-sm text-ink break-words">{p.caption}</p>}
            {showIssue &&
              (p.issue ? (
                <Link href={`/projects/${projectId}/issues/${p.issue.id}`} className="block truncate font-medium text-brand hover:underline" data-testid="photo-issue">
                  {issueLabel(p.issue.number)} {p.issue.title}
                </Link>
              ) : p.checklist ? (
                <Link href={`/projects/${projectId}/checklists/${p.checklist.id}`} className="block truncate font-medium text-brand hover:underline" data-testid="photo-checklist">
                  {checklistLabel(p.checklist.number)} {p.checklist.title}
                </Link>
              ) : p.dailyLogDay ? (
                <Link href={`/projects/${projectId}/daily-logs/${p.dailyLogDay}`} className="block truncate font-medium text-brand hover:underline" data-testid="photo-daily-log">
                  Daily log {p.dailyLogDay}
                </Link>
              ) : (
                <p className="text-ink-soft">Project photo</p>
              ))}
            {p.locationPath && <p className="truncate text-ink-soft" title={p.locationPath} data-testid="photo-location">📍 {p.locationPath}</p>}
            <p className="truncate text-ink-soft">
              {p.uploadedBy?.name ?? "Former member"} · {day.format(p.createdAt)}
            </p>
            {p.editLocation && !!locations?.length ? (
              <form action={setPhotoLocation.bind(null, projectId, p.id)} className="flex flex-wrap gap-1" data-testid="photo-location-form">
                <select name="locationId" defaultValue={p.editLocation.current ?? ""} aria-label="Photo location" className="min-w-0 flex-1 rounded border border-line bg-surface px-1 py-1 text-xs">
                  <option value="">No location</option>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.path}</option>)}
                </select>
                <input type="hidden" name="back" value={p.editLocation.done} />
                <button type="submit" className="rounded border border-line px-2 py-1 font-medium hover:bg-muted">Save</button>
                <Link href={p.editLocation.done} className="px-1 py-1 text-ink-soft hover:underline">Cancel</Link>
              </form>
            ) : (
              p.setLocationHref && (
                <Link href={p.setLocationHref} className="font-medium text-brand hover:underline" scroll={false}>
                  {p.locationPath ? "Change location" : "Set location"}
                </Link>
              )
            )}
            <div className="flex gap-3">
              <a href={`${src(p.id)}?download=1`} className="font-medium text-brand hover:underline">Download</a>
              {p.canDelete && (
                <form action={deletePhoto.bind(null, projectId, p.id)}>
                  <ConfirmButton message="Delete this photo?" className="font-medium text-red-700 hover:underline">Delete</ConfirmButton>
                </form>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
