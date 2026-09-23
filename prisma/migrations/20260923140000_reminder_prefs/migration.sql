-- Opt-out for the monthly follow-up reminder emails.
--
-- Every other email this app sends is transactional: the user did something
-- and the mail is the result. Reminders are the first unsolicited mail, which
-- legally and practically means a working unsubscribe before the first send.
-- Defaulting to false opts existing users in, which is the intent (they asked
-- for a follow-up tool), but the link is in every message.
ALTER TABLE "Attendee" ADD COLUMN "reminders_opt_out" BOOLEAN NOT NULL DEFAULT false;
