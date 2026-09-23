import type { Attendee, Company, Session, Speaker } from "@prisma/client";
import { fromJson } from "./serialize";

// Server-side privacy enforcement (spec §5): every object that leaves the
// server for another user's consumption passes through one of these shapers.
// realEmail and accessToken are simply never copied onto the output type, so
// a leak requires bypassing this module - auditable in one place.

// Questionnaire answers (topics, goals, free text, skills) are the attendee's
// private input to the matching engine - they are NEVER exposed to other
// users. Public identity is name + role type + LinkedIn only (spec §5 makes
// LinkedIn the public contact channel). Match explanations may reference only
// *shared* interests, computed server-side in lib/explanations.ts.
export function publicAttendee(a: Attendee) {
  return {
    id: a.id,
    name: a.name,
    linkedinUrl: a.linkedinUrl,
    roleType: a.roleType,
    // Only when they opted in. A photo exists on most accounts because it
    // rides the QR card, which is handed to one person at a time; appearing
    // in the directory and in other people's match results is a wider
    // audience and therefore a separate choice. The photo is never an input
    // to matching, only something rendered next to a result.
    photoUrl: a.photoInDirectory && a.photoFileId ? `/api/files/${a.photoFileId}` : null,
  };
}

export function publicSession(s: Session) {
  return {
    id: s.id,
    speakerId: s.speakerId,
    sessionTitle: s.sessionTitle,
    sessionType: s.sessionType,
    sessionAbstract: s.sessionAbstract,
    track: s.track,
    topics: fromJson(s.topics),
    sessionTime: s.sessionTime,
    sessionLocation: s.sessionLocation,
  };
}

export function publicSpeaker(sp: Speaker & { sessions?: Session[] }) {
  return {
    id: sp.id,
    name: sp.name,
    title: sp.title,
    company: sp.company,
    linkedinUrl: sp.linkedinUrl,
    // Approved photos only: pendingPhotoFileId is deliberately not read here,
    // so an unreviewed upload can never reach a public listing.
    photoUrl: sp.photoFileId ? `/api/files/${sp.photoFileId}` : null,
    sessions: (sp.sessions ?? []).map(publicSession),
  };
}

export function publicCompany(c: Company) {
  return {
    id: c.id,
    name: c.name,
    companyLinkedin: c.companyLinkedin,
    companyWebsite: c.companyWebsite,
    boothLocation: c.boothLocation,
    rolesHiring: fromJson(c.rolesHiring),
    seniorityLevels: fromJson(c.seniorityLevels),
    focusAreas: fromJson(c.focusAreas),
    skillsSought: fromJson(c.skillsSought),
    prepNotes: c.prepNotes,
  };
}

export type PublicAttendee = ReturnType<typeof publicAttendee>;
export type PublicSpeaker = ReturnType<typeof publicSpeaker>;
export type PublicSession = ReturnType<typeof publicSession>;
export type PublicCompany = ReturnType<typeof publicCompany>;
