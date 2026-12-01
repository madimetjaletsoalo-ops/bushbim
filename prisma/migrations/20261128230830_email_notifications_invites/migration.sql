-- AlterTable
ALTER TABLE "bushbim"."NotificationDelivery" ADD COLUMN     "digest" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "bushbim"."TransmittalRecipient" ADD COLUMN     "emailError" TEXT,
ADD COLUMN     "emailStatus" "bushbim"."DeliveryStatus",
ADD COLUMN     "emailedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "bushbim"."User" ADD COLUMN     "digestSentAt" TIMESTAMP(3),
ADD COLUMN     "emailDigest" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "inviteSentAt" TIMESTAMP(3);
