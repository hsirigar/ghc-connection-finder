-- AlterTable
ALTER TABLE "Attendee" ADD COLUMN     "event_role" TEXT,
ALTER COLUMN "role_type" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "report" TEXT;

