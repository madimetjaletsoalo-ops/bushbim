import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { card } from "@/components/ui";
import { getDocsContext } from "@/modules/docs/access";
import { setHoldingArea } from "@/modules/docs/holding-actions";
import { HOLDING_SETTINGS, SETTING_LABELS, describeHolding, settingOf } from "@/modules/docs/holding";

/** Folder settings: the holding area (quarantine) for uploads. Shown to Managers only. */
export async function HoldingSettings({ projectId, folderId }: { projectId: string; folderId: string }) {
  const ctx = await getDocsContext(projectId);
  const folder = ctx.folders.find((f) => f.id === folderId);
  const state = ctx.holdingOn(folderId);
  const current = settingOf(folder?.holdUploads);
  return (
    <details className={`${card} group`} data-testid="holding-settings">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold">
        <span>
          Holding area · <span className={state.on ? "text-amber-800" : "font-normal text-ink-soft"} data-testid="holding-state">{state.on ? "On" : "Off"}</span>
        </span>
        <span aria-hidden className="text-ink-soft group-open:rotate-180">▾</span>
      </summary>
      <div className="space-y-3 border-t border-line p-4 text-sm">
        <p className="text-ink-soft">
          When it&apos;s on, files uploaded here (and in subfolders that follow this one) wait for a document controller to approve them before
          anyone else sees them. Document controllers are the people with Manage on the folder; their own uploads publish straight away.
        </p>
        <p data-testid="holding-description">{describeHolding(state)}</p>
        <ActionForm action={setHoldingArea.bind(null, projectId, folderId)} resetOnSuccess={false} className="space-y-3" testId="holding-form">
          <fieldset className="space-y-1">
            <legend className="sr-only">Holding area</legend>
            {HOLDING_SETTINGS.map((s) => (
              <label key={s} className="flex items-center gap-2">
                <input type="radio" name="holding" value={s} defaultChecked={current === s} className="accent-brand" />
                {SETTING_LABELS[s]}
              </label>
            ))}
          </fieldset>
          <SubmitButton>Save holding area</SubmitButton>
        </ActionForm>
      </div>
    </details>
  );
}
