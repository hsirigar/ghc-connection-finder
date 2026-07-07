-- CreateTable
CREATE TABLE "Attendee" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "real_email" TEXT NOT NULL,
    "linkedin_url" TEXT NOT NULL,
    "contact_visible" BOOLEAN NOT NULL DEFAULT false,
    "role_type" TEXT NOT NULL,
    "career_stage" TEXT,
    "topics_of_interest" TEXT NOT NULL DEFAULT '[]',
    "goals" TEXT NOT NULL DEFAULT '[]',
    "free_text_goal" TEXT NOT NULL DEFAULT '',
    "roles_seeking" TEXT,
    "skills_to_highlight" TEXT,
    "target_seniority" TEXT,
    "free_text_extra" TEXT,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "access_token" TEXT NOT NULL,
    "embedding" BYTEA,
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attendee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Speaker" (
    "id" TEXT NOT NULL,
    "external_id" TEXT,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "company" TEXT,
    "linkedin_url" TEXT NOT NULL,
    "real_email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'self_added',
    "access_token" TEXT NOT NULL,
    "embedding" BYTEA,
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Speaker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "external_id" TEXT,
    "speaker_id" TEXT NOT NULL,
    "session_title" TEXT NOT NULL,
    "session_type" TEXT NOT NULL,
    "session_abstract" TEXT NOT NULL,
    "track" TEXT,
    "topics" TEXT NOT NULL DEFAULT '[]',
    "session_time" TEXT,
    "session_location" TEXT,
    "embedding" BYTEA,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "company_linkedin" TEXT NOT NULL,
    "company_website" TEXT NOT NULL,
    "booth_location" TEXT,
    "roles_hiring" TEXT NOT NULL DEFAULT '[]',
    "seniority_levels" TEXT NOT NULL DEFAULT '[]',
    "focus_areas" TEXT NOT NULL DEFAULT '[]',
    "skills_sought" TEXT NOT NULL DEFAULT '[]',
    "prep_notes" TEXT,
    "contact_name" TEXT NOT NULL,
    "real_email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'self_added',
    "access_token" TEXT NOT NULL,
    "embedding" BYTEA,
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchResult" (
    "attendee_id" TEXT NOT NULL,
    "top_sessions" TEXT NOT NULL DEFAULT '[]',
    "top_speakers" TEXT NOT NULL DEFAULT '[]',
    "top_people" TEXT NOT NULL DEFAULT '[]',
    "top_companies" TEXT NOT NULL DEFAULT '[]',
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchResult_pkey" PRIMARY KEY ("attendee_id")
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "token" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'verify_email',
    "email" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "used_at" TIMESTAMP(3),

    CONSTRAINT "VerificationToken_pkey" PRIMARY KEY ("token")
);

-- CreateTable
CREATE TABLE "Meta" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "Meta_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "SubmissionLog" (
    "id" TEXT NOT NULL,
    "ip_hash" TEXT NOT NULL,
    "email_hash" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubmissionLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Attendee_access_token_key" ON "Attendee"("access_token");

-- CreateIndex
CREATE UNIQUE INDEX "Speaker_external_id_key" ON "Speaker"("external_id");

-- CreateIndex
CREATE UNIQUE INDEX "Speaker_access_token_key" ON "Speaker"("access_token");

-- CreateIndex
CREATE UNIQUE INDEX "Session_external_id_key" ON "Session"("external_id");

-- CreateIndex
CREATE UNIQUE INDEX "Company_access_token_key" ON "Company"("access_token");

-- CreateIndex
CREATE INDEX "SubmissionLog_ip_hash_created_at_idx" ON "SubmissionLog"("ip_hash", "created_at");

-- CreateIndex
CREATE INDEX "SubmissionLog_email_hash_created_at_idx" ON "SubmissionLog"("email_hash", "created_at");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_speaker_id_fkey" FOREIGN KEY ("speaker_id") REFERENCES "Speaker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchResult" ADD CONSTRAINT "MatchResult_attendee_id_fkey" FOREIGN KEY ("attendee_id") REFERENCES "Attendee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
