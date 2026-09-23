-- Second QR code per attendee: the "documents" card.
--
-- Replaces the unlock-code model. That model was wrong for the actual
-- situation it was built for: a recruiter scans a card at a booth and opens it
-- three days later, by which time a 15-minute, 3-use code is long dead. Codes
-- also meant typing six characters in a noisy hall.
--
-- Instead every attendee now has two permanent QRs. The existing card_slug is
-- the open card (no documents). This new one additionally carries whatever the
-- owner marked as documents-only. No expiry, no use cap, no code.
--
-- Expiry protected against a leaked link; rotation replaces it. Regenerating
-- docs_card_slug instantly kills every copy of the old one without breaking
-- anything for someone who scans the new card tomorrow.
ALTER TABLE "Attendee" ADD COLUMN "docs_card_slug" TEXT;

-- Backfill: crypto-random, same shape as card_slug (16 random bytes as hex).
UPDATE "Attendee"
   SET "docs_card_slug" = replace(gen_random_uuid()::text, '-', '')
 WHERE "docs_card_slug" IS NULL;

ALTER TABLE "Attendee" ALTER COLUMN "docs_card_slug" SET NOT NULL;
CREATE UNIQUE INDEX "Attendee_docs_card_slug_key" ON "Attendee"("docs_card_slug");
