"use client";

/** Header checkbox that ticks or clears every `name` checkbox in its form. */
export function SelectAll({ name, label }: { name: string; label: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      className="h-4 w-4 accent-brand"
      onChange={(e) => {
        const form = e.currentTarget.form;
        if (!form) return;
        for (const el of form.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name="${name}"]`)) el.checked = e.currentTarget.checked;
      }}
    />
  );
}
