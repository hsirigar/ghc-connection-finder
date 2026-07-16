-- AlterTable
ALTER TABLE "Attendee" ADD COLUMN     "availability" TEXT,
ADD COLUMN     "conversation_starter" TEXT,
ADD COLUMN     "convo_topics" TEXT NOT NULL DEFAULT '[]',
ADD COLUMN     "current_status" TEXT,
ADD COLUMN     "disciplines" TEXT NOT NULL DEFAULT '[]',
ADD COLUMN     "dream_hour" TEXT,
ADD COLUMN     "experience_level" TEXT,
ADD COLUMN     "grad_date" TEXT,
ADD COLUMN     "offer_help" TEXT NOT NULL DEFAULT '[]',
ADD COLUMN     "organization" TEXT,
ADD COLUMN     "personality" TEXT,
ADD COLUMN     "success_looks" TEXT NOT NULL DEFAULT '[]',
ADD COLUMN     "target_companies" TEXT NOT NULL DEFAULT '[]',
ADD COLUMN     "want_help" TEXT NOT NULL DEFAULT '[]';

