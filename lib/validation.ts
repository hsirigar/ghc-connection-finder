import { z } from "zod";

// All required-field and format validation lives here and is applied
// server-side in every API route (spec §2/§7: client-side checks are UX only,
// the server is the enforcement point).

const email = z.string().trim().toLowerCase().email().max(254);

// Accept linkedin.com/in/..., /company/..., /school/... URLs; normalize to https.
const linkedinUrl = z
  .string()
  .trim()
  .max(300)
  .transform((v) => (v.startsWith("http") ? v : `https://${v}`))
  .refine((v) => {
    try {
      const u = new URL(v);
      return /(^|\.)linkedin\.com$/.test(u.hostname);
    } catch {
      return false;
    }
  }, "Must be a valid LinkedIn URL");

const websiteUrl = z
  .string()
  .trim()
  .max(300)
  .transform((v) => (v.startsWith("http") ? v : `https://${v}`))
  .refine((v) => {
    try {
      new URL(v);
      return true;
    } catch {
      return false;
    }
  }, "Must be a valid URL");

// Free text is stored as-is and rendered through React (auto-escaped), so
// sanitization here is length-capping and control-character stripping only.
const freeText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""));

const tagArray = z
  .array(freeText(60))
  .max(25)
  .transform((a) => [...new Set(a.map((t) => t.trim()).filter(Boolean))]);

export const roleTypes = ["student", "early_career", "experienced", "career_switcher"] as const;
export const goalOptions = ["mentorship", "job", "networking", "cofounder", "learning", "other"] as const;
export const sessionTypes = ["talk", "workshop", "panel"] as const;
export const rolesSeekingOptions = ["internship", "new_grad", "other"] as const;
export const seniorityOptions = ["intern", "new_grad", "1-3_yrs", "senior", "other"] as const;

const attendeeEditableFields = {
  name: freeText(120).pipe(z.string().min(1, "Name is required")),
  linkedinUrl,
  contactVisible: z.boolean().default(false),
  // Career stage (drives the student matching branch). Optional at signup:
  // card-first users provide it later on their profile.
  roleType: z.enum(roleTypes).optional(),
  // What they are at the event: "attendee" | "speaker" | free text for other.
  // Mandatory on new submissions; forms enforce non-empty for "other".
  eventRole: freeText(80).pipe(z.string().min(1, "Tell us if you're an attendee, speaker, or other")),
  careerStage: freeText(120).optional(),
  topicsOfInterest: tagArray.default([]),
  goals: z.array(z.enum(goalOptions)).max(6).default([]),
  freeTextGoal: freeText(2000).default(""),
  // Student / career-switcher branch (spec §3)
  rolesSeeking: z.array(z.enum(rolesSeekingOptions)).max(3).optional(),
  skillsToHighlight: tagArray.optional(),
  targetSeniority: freeText(120).optional(),
  freeTextExtra: freeText(2000).optional(),
};

// Branch fields only apply to students/career-switchers; drop them silently
// for other role types rather than erroring.
function clearBranchFields<T extends { roleType?: string; rolesSeeking?: unknown; skillsToHighlight?: unknown; targetSeniority?: unknown; freeTextExtra?: unknown }>(a: T): T {
  if (a.roleType !== "student" && a.roleType !== "career_switcher") {
    return { ...a, rolesSeeking: undefined, skillsToHighlight: undefined, targetSeniority: undefined, freeTextExtra: undefined };
  }
  return a;
}

export const attendeeSchema = z.object({ ...attendeeEditableFields, realEmail: email }).transform(clearBranchFields);

// Answer edits after signup: everything except the email, which is the
// verified identity anchor (changing it means a fresh signup).
export const attendeeEditSchema = z.object(attendeeEditableFields).transform(clearBranchFields);

export const speakerSchema = z.object({
  name: freeText(120).pipe(z.string().min(1, "Name is required")),
  title: freeText(120).optional(),
  company: freeText(120).optional(),
  linkedinUrl,
  realEmail: email,
  sessionTitle: freeText(200).pipe(z.string().min(1, "Session title is required")),
  sessionType: z.enum(sessionTypes),
  sessionAbstract: freeText(4000).pipe(z.string().min(1, "Session abstract is required")),
  track: freeText(120).optional(),
  topics: tagArray.default([]),
  sessionTime: freeText(120).optional(),
  sessionLocation: freeText(120).optional(),
});

export const companySchema = z.object({
  name: freeText(120).pipe(z.string().min(1, "Company name is required")),
  companyLinkedin: linkedinUrl,
  companyWebsite: websiteUrl,
  boothLocation: freeText(120).optional(),
  rolesHiring: tagArray.default([]),
  seniorityLevels: z.array(z.enum(seniorityOptions)).max(5).default([]),
  focusAreas: tagArray.default([]),
  skillsSought: tagArray.default([]),
  prepNotes: freeText(2000).optional(),
  contactName: freeText(120).pipe(z.string().min(1, "Contact name is required")),
  realEmail: email,
});

export type AttendeeInput = z.infer<typeof attendeeSchema>;
export type SpeakerInput = z.infer<typeof speakerSchema>;
export type CompanyInput = z.infer<typeof companySchema>;
