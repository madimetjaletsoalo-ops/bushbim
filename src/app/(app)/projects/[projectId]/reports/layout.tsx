import { notFound } from "next/navigation";
import { NavLink } from "@/components/NavLink";
import { REPORT_KINDS, REPORT_TITLES } from "@/modules/reports/logic";
import { getReportsContext } from "@/modules/reports/server";

export default async function ReportsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const rc = await getReportsContext(projectId);
  if (!rc.any) notFound();
  const base = `/projects/${projectId}/reports`;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 md:flex-row md:gap-6 md:py-6">
      <nav aria-label="Reports" className="flex gap-1 overflow-x-auto md:w-48 md:shrink-0 md:flex-col md:overflow-visible">
        <NavLink variant="side" href={base} exact>Dashboard</NavLink>
        {REPORT_KINDS.filter((k) => rc.allowed[k]).map((k) => (
          <NavLink key={k} variant="side" href={`${base}/${k}`}>{REPORT_TITLES[k]}</NavLink>
        ))}
      </nav>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
