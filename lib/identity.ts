import { normalizeName } from "./fuzzy";

// Speaker identity heuristic: a verification email whose domain matches the
// speaker's stated company is strong evidence the claimer is who they say
// (jane@rubrik.com claiming "Jane, Rubrik"). Personal or mismatched domains
// aren't rejected; they just route to manual admin approval.

const FREE_MAIL = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
]);

export function emailMatchesCompany(email: string, company: string | null | undefined): boolean {
  if (!company) return false;
  const domain = email.split("@")[1]?.toLowerCase();
  if (!domain || FREE_MAIL.has(domain)) return false;
  const domainCore = domain.split(".").slice(0, -1).join("").replace(/[^a-z0-9]/g, "");
  const companyCore = normalizeName(company).replace(/[^a-z0-9]/g, "");
  if (!domainCore || !companyCore) return false;
  return domainCore.includes(companyCore) || companyCore.includes(domainCore);
}
