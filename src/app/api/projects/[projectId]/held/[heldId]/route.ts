import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { getDocsContext } from "@/modules/docs/access";
import { isController } from "@/modules/docs/holding";

/**
 * Download a file waiting in a holding area: for the document controllers of its folder
 * (Manage) and for the person who uploaded it, while it waits. Redirects to a short-lived signed URL.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ projectId: string; heldId: string }> }) {
  const { projectId, heldId } = await params;
  const ctx = await getDocsContext(projectId); // signed-in project member, or redirect / 404
  const h = await db.heldUpload.findFirst({ where: { id: heldId, projectId, status: "PENDING" } });
  if (!h) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const level = ctx.levelOn(h.folderId);
  const mine = h.uploadedById === ctx.user.id && level !== "NONE";
  if (!isController(level) && !mine) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = await getStorage().presignGet(h.storageKey, h.fileName, h.contentType);
  return new NextResponse(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } });
}
