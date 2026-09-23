-- Selective document sharing + crypto-random bearer tokens.
--
-- Three things happen here:
--   1. StoredFile.purpose makes "photo" (public, rides the QR card) and
--      "document" (never public) explicit instead of inferred from the name.
--   2. FileGrant: time-boxed, use-capped unlock codes for the card items the
--      owner marked "unlock", so a resume can be released to three people at
--      a career fair without ever sitting on a public URL.
--   3. Existing cuid() bearer credentials are rotated to crypto-random values.
--      cuids embed a timestamp + counter, so their real entropy is far below
--      their length, and in this app the access token IS the account.
--      Consequence, accepted deliberately: previously emailed match/plan links
--      and any printed card QR stop working. Affected users recover through
--      /login (password) or the "email me my link" recovery flow.

-- 1. Explicit file purpose -----------------------------------------------
ALTER TABLE "StoredFile" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'document';

-- Backfill: uploads were stored with the literal name "photo" or "document.pdf",
-- and a photo is additionally pointed at by Attendee.photo_file_id.
UPDATE "StoredFile" SET "purpose" = 'photo'
 WHERE "name" = 'photo'
    OR "mime_type" LIKE 'image/%'
    OR "id" IN (SELECT "photo_file_id" FROM "Attendee" WHERE "photo_file_id" IS NOT NULL);

-- 2. Unlock grants -------------------------------------------------------
CREATE TABLE "FileGrant" (
    "id" TEXT NOT NULL,
    "attendee_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT,
    "contact_id" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "max_uses" INTEGER NOT NULL DEFAULT 3,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FileGrant_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FileGrant_expires_at_idx" ON "FileGrant"("expires_at");
CREATE UNIQUE INDEX "FileGrant_attendee_id_code_key" ON "FileGrant"("attendee_id", "code");

ALTER TABLE "FileGrant" ADD CONSTRAINT "FileGrant_attendee_id_fkey"
  FOREIGN KEY ("attendee_id") REFERENCES "Attendee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. Rotate weak credentials --------------------------------------------
-- gen_random_uuid() is core PostgreSQL (13+) and cryptographically random;
-- two concatenated hex UUIDs give 256 bits for tokens, one gives 128 for the
-- card slug (shorter keeps the QR coarse and scannable).
UPDATE "Attendee" SET
  "access_token" = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  "card_slug"    = replace(gen_random_uuid()::text, '-', '');

UPDATE "Speaker" SET
  "access_token" = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

UPDATE "Company" SET
  "access_token" = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

-- Verification tokens live 10 minutes; expiring the outstanding ones is
-- simpler and safer than rotating links already sitting in inboxes.
DELETE FROM "VerificationToken" WHERE "used_at" IS NULL;
