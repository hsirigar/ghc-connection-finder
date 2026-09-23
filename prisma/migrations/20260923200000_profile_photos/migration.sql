-- Profile photos for attendees (in discovery) and speakers (on claim).
--
-- Attendees already had a photo; it only ever appeared on their QR card, which
-- they hand to someone deliberately. Showing the same face in the directory
-- and in match results reaches a much wider audience, so it is opt-in rather
-- than automatic for everyone who happens to have uploaded one.
ALTER TABLE "Attendee" ADD COLUMN "photo_in_directory" BOOLEAN NOT NULL DEFAULT false;

-- Speakers had no photo at all. Uploaded at claim time and parked in
-- pending_photo_file_id until a moderator approves it, the same path
-- pending_linkedin already takes: nothing a claimant supplies reaches a public
-- listing before a human has looked at it. Photos are never imported from the
-- catalog or anywhere else; a person uploads their own or there is none.
ALTER TABLE "Speaker" ADD COLUMN "photo_file_id" TEXT;
ALTER TABLE "Speaker" ADD COLUMN "pending_photo_file_id" TEXT;

-- StoredFile can now belong to a speaker instead of an attendee. Exactly one
-- owner is set; both cascade so deleting an account removes its files.
ALTER TABLE "StoredFile" ALTER COLUMN "attendee_id" DROP NOT NULL;
ALTER TABLE "StoredFile" ADD COLUMN "speaker_id" TEXT;
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_speaker_id_fkey"
  FOREIGN KEY ("speaker_id") REFERENCES "Speaker"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "StoredFile_speaker_id_idx" ON "StoredFile"("speaker_id");
