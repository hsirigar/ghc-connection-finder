// Shared visibility rules (spec §5/§6), used by matching, search, and the
// directory so they can't drift apart.
//
// Judgment call: §6's "verify before going live" applies to *self-added*
// entries (someone claiming to be a person). Entries scraped from the official
// GHC session catalog are already-public program data, so they're shown
// without email verification — otherwise the directory would be empty until
// every speaker found this site and claimed their listing.

export const visibleSpeakerWhere = {
  flagged: false,
  OR: [{ emailVerified: true }, { source: "scraped" }, { source: "manual_entry" }],
};

export const visibleCompanyWhere = {
  flagged: false,
  OR: [{ emailVerified: true }, { source: "scraped" }, { source: "manual_entry" }],
};

// Attendees are people who typed themselves in, so they always need email
// verification; the directory additionally respects contact_visible (spec §11).
export const visibleAttendeeWhere = {
  flagged: false,
  emailVerified: true,
  contactVisible: true,
} as const;
