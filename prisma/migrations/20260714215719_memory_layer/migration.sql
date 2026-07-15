-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "attendee_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "company" TEXT,
    "role_label" TEXT,
    "linkedin_url" TEXT,
    "other_links" TEXT NOT NULL DEFAULT '[]',
    "event_name" TEXT NOT NULL DEFAULT 'GHC 26',
    "bio" TEXT,
    "linked_attendee_id" TEXT,
    "linked_speaker_id" TEXT,
    "linked_company_id" TEXT,
    "recall_summary" TEXT,
    "embedding" BYTEA,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Interaction" (
    "id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'note',
    "event_name" TEXT NOT NULL DEFAULT 'GHC 26',
    "raw_text" TEXT NOT NULL,
    "structured" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Interaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUp" (
    "id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "attendee_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "channel" TEXT NOT NULL DEFAULT '',
    "draft_message" TEXT NOT NULL DEFAULT '',
    "due_at" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Contact_attendee_id_event_name_idx" ON "Contact"("attendee_id", "event_name");

-- CreateIndex
CREATE INDEX "Interaction_contact_id_created_at_idx" ON "Interaction"("contact_id", "created_at");

-- CreateIndex
CREATE INDEX "FollowUp_attendee_id_status_idx" ON "FollowUp"("attendee_id", "status");

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_attendee_id_fkey" FOREIGN KEY ("attendee_id") REFERENCES "Attendee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Interaction" ADD CONSTRAINT "Interaction_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_attendee_id_fkey" FOREIGN KEY ("attendee_id") REFERENCES "Attendee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

