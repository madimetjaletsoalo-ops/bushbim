-- CreateEnum
CREATE TYPE "bushbim"."HeldUploadStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN');

-- AlterTable
ALTER TABLE "bushbim"."Folder" ADD COLUMN     "holdUploads" BOOLEAN;

-- CreateTable
CREATE TABLE "bushbim"."HeldUpload" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "folderId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "contentType" TEXT NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "bushbim"."HeldUploadStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,
    "versionId" TEXT,

    CONSTRAINT "HeldUpload_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HeldUpload_storageKey_key" ON "bushbim"."HeldUpload"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "HeldUpload_versionId_key" ON "bushbim"."HeldUpload"("versionId");

-- CreateIndex
CREATE INDEX "HeldUpload_projectId_status_idx" ON "bushbim"."HeldUpload"("projectId", "status");

-- CreateIndex
CREATE INDEX "HeldUpload_folderId_status_idx" ON "bushbim"."HeldUpload"("folderId", "status");

-- CreateIndex
CREATE INDEX "HeldUpload_uploadedById_status_idx" ON "bushbim"."HeldUpload"("uploadedById", "status");

-- AddForeignKey
ALTER TABLE "bushbim"."HeldUpload" ADD CONSTRAINT "HeldUpload_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "bushbim"."Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bushbim"."HeldUpload" ADD CONSTRAINT "HeldUpload_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "bushbim"."Folder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bushbim"."HeldUpload" ADD CONSTRAINT "HeldUpload_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "bushbim"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bushbim"."HeldUpload" ADD CONSTRAINT "HeldUpload_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "bushbim"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bushbim"."HeldUpload" ADD CONSTRAINT "HeldUpload_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "bushbim"."DocumentVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
