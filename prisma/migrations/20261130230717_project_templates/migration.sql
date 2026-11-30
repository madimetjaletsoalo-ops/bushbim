-- AlterTable
ALTER TABLE "bushbim"."Project" ADD COLUMN     "isTemplate" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "templateId" TEXT;

-- CreateIndex
CREATE INDEX "Project_accountId_isTemplate_idx" ON "bushbim"."Project"("accountId", "isTemplate");

-- AddForeignKey
ALTER TABLE "bushbim"."Project" ADD CONSTRAINT "Project_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "bushbim"."Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
