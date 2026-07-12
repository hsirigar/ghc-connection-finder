-- AlterTable
ALTER TABLE "Attendee" ADD COLUMN     "card_items" TEXT NOT NULL DEFAULT '[]',
ADD COLUMN     "card_slug" TEXT,
ADD COLUMN     "photo_file_id" TEXT;

-- Backfill pre-existing rows before NOT NULL (new rows get client cuids)
UPDATE "Attendee" SET "card_slug" = 'c' || md5(random()::text || clock_timestamp()::text) WHERE "card_slug" IS NULL;

ALTER TABLE "Attendee" ALTER COLUMN "card_slug" SET NOT NULL;

-- CreateTable
CREATE TABLE "StoredFile" (
    "id" TEXT NOT NULL,
    "attendee_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoredFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Attendee_card_slug_key" ON "Attendee"("card_slug");

-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_attendee_id_fkey" FOREIGN KEY ("attendee_id") REFERENCES "Attendee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

