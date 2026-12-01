-- CreateEnum
CREATE TYPE "bushbim"."LocationKind" AS ENUM ('SITE', 'ZONE', 'VILLA', 'SUITE', 'ROOM', 'AREA');

-- AlterTable
ALTER TABLE "bushbim"."Location" ADD COLUMN     "kind" "bushbim"."LocationKind";

-- AlterTable
ALTER TABLE "bushbim"."Photo" ADD COLUMN     "locationId" TEXT;

-- CreateIndex
CREATE INDEX "Photo_locationId_idx" ON "bushbim"."Photo"("locationId");

-- AddForeignKey
ALTER TABLE "bushbim"."Photo" ADD CONSTRAINT "Photo_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "bushbim"."Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;
