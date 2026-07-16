import { deriveRolesSeeking, deriveRoleType } from "./questionnaire";
import { toJson } from "./serialize";
import type { AttendeeInput } from "./validation";

// Maps validated questionnaire input onto Attendee columns, applying the
// server-side derivations (legacy roleType/rolesSeeking are computed from the
// rich fields so existing matching logic keeps working). Used by both the
// signup POST and the profile PUT so they can't drift.
export function attendeeColumnsFromInput(a: Omit<AttendeeInput, "realEmail">) {
  const roleType = a.currentStatus ? deriveRoleType(a.currentStatus) : (a.roleType ?? null);
  const rolesSeeking = a.goals.length > 0 ? deriveRolesSeeking(a.goals, roleType) : null;
  return {
    name: a.name,
    linkedinUrl: a.linkedinUrl,
    contactVisible: a.contactVisible,
    roleType,
    eventRole: a.eventRole,
    careerStage: a.careerStage ?? null,
    topicsOfInterest: toJson(a.topicsOfInterest),
    goals: toJson(a.goals),
    freeTextGoal: a.freeTextGoal,
    rolesSeeking: rolesSeeking && rolesSeeking.length > 0 ? toJson(rolesSeeking) : (a.rolesSeeking ? toJson(a.rolesSeeking) : null),
    skillsToHighlight: a.skillsToHighlight ? toJson(a.skillsToHighlight) : null,
    targetSeniority: a.targetSeniority ?? null,
    freeTextExtra: a.freeTextExtra ?? null,
    currentStatus: a.currentStatus ?? null,
    disciplines: toJson(a.disciplines ?? []),
    organization: a.organization ?? null,
    gradDate: a.gradDate ?? null,
    experienceLevel: a.experienceLevel ?? null,
    successLooks: toJson(a.successLooks ?? []),
    dreamHour: a.dreamHour ?? null,
    targetCompanies: toJson(a.targetCompanies ?? []),
    convoTopics: toJson(a.convoTopics ?? []),
    offerHelp: toJson(a.offerHelp ?? []),
    wantHelp: toJson(a.wantHelp ?? []),
    conversationStarter: a.conversationStarter ?? null,
    availability: a.availability ?? null,
    personality: a.personality ? JSON.stringify(a.personality) : null,
    // Profile text changed (or is new) -> embedding must be recomputed.
    embedding: null,
  };
}
