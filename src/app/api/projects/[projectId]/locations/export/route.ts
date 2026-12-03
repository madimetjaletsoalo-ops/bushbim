import { NextResponse } from "next/server";
import { toCsv } from "@/modules/issues/logic";
import { locationRows } from "@/modules/locations/logic";
import { getLocationsContext } from "@/modules/locations/server";

/** The location tree as CSV (one row per place, one level per column, plus its type). Imports back unchanged. */
export async function GET(_: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const ctx = await getLocationsContext(projectId);
  if (!ctx.canView) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const slug = ctx.project.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "project";
  return new NextResponse(`﻿${toCsv(locationRows(ctx.locations))}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-locations.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
