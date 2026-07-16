import type { Attendee, Company, Session, Speaker } from "@prisma/client";
import { fromJson } from "./serialize";

// Builders for the text that gets embedded per entity (spec §4 step 2).
// Kept in one module so the "what does similarity mean" definition is auditable.
//
// Two rules learned from tuning on real catalog data:
//  - No shared boilerplate (event name, etc.): identical phrases in every
//    profile inflate cosine similarity uniformly and drown the signal.
//  - A labeled segment ("Skills: …") is only included when it has content;
//    empty labels are boilerplate too.

const ROLE_LABELS: Record<string, string> = {
  student: "student",
  early_career: "early-career professional",
  experienced: "experienced professional",
  career_switcher: "career switcher",
};

function labeled(label: string, values: string[]): string {
  return values.length > 0 ? `${label}: ${values.join(", ")}` : "";
}

export function attendeeEmbeddingText(a: Attendee): string {
  const parts = [
    a.currentStatus ?? (a.roleType ? (ROLE_LABELS[a.roleType] ?? a.roleType) : ""),
    labeled("Works on", fromJson(a.disciplines)),
    a.organization ? `At ${a.organization}` : "",
    a.careerStage ?? "",
    a.experienceLevel ?? "",
    labeled("Looking for", fromJson(a.goals).map((g) => g.replace(/_/g, " "))),
    labeled("Success would be", fromJson(a.successLooks)),
    labeled("Interested in", fromJson(a.topicsOfInterest)),
    labeled("Skills", fromJson(a.skillsToHighlight)),
    labeled("Companies of interest", fromJson(a.targetCompanies)),
    labeled("Wants to talk about", fromJson(a.convoTopics)),
    labeled("Can help others with", fromJson(a.offerHelp)),
    labeled("Wants help with", fromJson(a.wantHelp)),
    a.conversationStarter ? `Happy to talk about ${a.conversationStarter}` : "",
    a.freeTextGoal,
    a.freeTextExtra ?? "",
  ];
  return parts.filter(Boolean).join(". ");
}

export function sessionEmbeddingText(s: Session): string {
  return [
    `${s.sessionType}: ${s.sessionTitle}`,
    s.track ? `Track: ${s.track}` : "",
    labeled("Topics", fromJson(s.topics)),
    s.sessionAbstract,
  ]
    .filter(Boolean)
    .join(". ");
}

/** Speaker-level text = profile + all of their sessions (spec §12: speaker vs session matches are distinct). */
export function speakerEmbeddingText(sp: Speaker & { sessions: Session[] }): string {
  return [
    [sp.name, sp.title, sp.company].filter(Boolean).join(", "),
    ...sp.sessions.map(sessionEmbeddingText),
  ]
    .filter(Boolean)
    .join(". ");
}

export function companyEmbeddingText(c: Company): string {
  return [
    c.name,
    labeled("Hiring", fromJson(c.rolesHiring)),
    labeled("Levels", fromJson(c.seniorityLevels).map((l) => l.replace(/_/g, " "))),
    labeled("Focus areas", fromJson(c.focusAreas)),
    labeled("Skills sought", fromJson(c.skillsSought)),
    c.prepNotes ?? "",
  ]
    .filter(Boolean)
    .join(". ");
}
