// Canonical questionnaire options, shared by the forms (chips) and the
// matching/validation code. Design rules: chips over typing, every question
// must feed matching or explanations, no near-duplicate questions.

export const CURRENT_STATUS = [
  "Undergrad student",
  "Master's student",
  "PhD student",
  "New grad",
  "Early career (1-3 yrs)",
  "Mid-level (3-8 yrs)",
  "Senior (8+ yrs)",
  "Manager / Director",
  "Founder",
  "Career switcher",
  "Recruiter",
  "Professor / Academic",
  "Other",
] as const;

export const DISCIPLINES = [
  "Software Engineering",
  "Data Science",
  "ML Engineering",
  "AI Engineering",
  "Research Science",
  "Data Engineering",
  "Product Management",
  "Design (UX/HCI)",
  "Security",
  "Hardware / Embedded",
  "IT / Cloud",
  "Academia / Teaching",
] as const;

export const GRAD_DATES = ["Fall 2026", "Spring 2027", "Summer 2027", "Fall 2027", "Spring 2028", "2029 or later"] as const;

export const EXPERIENCE_LEVELS = [
  "Looking for my first internship",
  "One internship done",
  "Multiple internships",
  "Some full-time experience",
  "5+ years experience",
] as const;

export const LOOKING_FOR = [
  "Internship",
  "Full-time role",
  "Research collaboration",
  "A mentor",
  "To mentor others",
  "Startup opportunities",
  "A co-founder",
  "Friends & community",
  "Networking",
  "Speaking opportunities",
  "Grad school / PhD advice",
  "Open-source collaborators",
  "Hiring / recruiting",
] as const;
export const LOOKING_FOR_MAX = 5;

export const SUCCESS_LOOKS = [
  "An internship or job offer",
  "New friends in tech",
  "Finding a mentor",
  "A research collaboration",
  "A startup idea or co-founder",
  "Deep technical learning",
  "Meeting my role models",
  "A speaking opportunity",
  "Great candidates for my team",
] as const;
export const SUCCESS_MAX = 3;

export const DREAM_HOUR = [
  "A recruiter",
  "A senior engineer",
  "A founder",
  "A professor / researcher",
  "A product leader",
  "A student like me",
  "A role-model speaker",
] as const;

export const INTERESTS = [
  "Machine Learning",
  "Deep Learning",
  "Generative AI & LLMs",
  "AI Agents",
  "RAG & Search",
  "NLP",
  "Computer Vision",
  "Robotics",
  "Data Science",
  "Data Engineering",
  "MLOps",
  "Cloud & Infrastructure",
  "Distributed Systems",
  "Security & Privacy",
  "Healthcare & Biotech",
  "FinTech",
  "Climate Tech",
  "Gaming",
  "AR / VR",
  "HCI & Design",
  "Accessibility",
  "EdTech",
  "Quantum Computing",
  "Product",
  "Entrepreneurship",
  "Open Source",
  "Research",
] as const;

export const SKILLS = [
  "Python",
  "SQL",
  "Java / C++",
  "JavaScript / TypeScript",
  "PyTorch",
  "TensorFlow",
  "LangChain / LLM APIs",
  "Vector DBs / RAG",
  "AWS",
  "GCP",
  "Azure",
  "Docker / Kubernetes",
  "Spark / Databricks",
  "Pandas / NumPy",
  "Tableau / Power BI",
  "React / Frontend",
  "iOS / Android",
  "Figma / Design",
] as const;

export const CONVO_TOPICS = [
  "Projects we're building",
  "Interview prep",
  "Research",
  "Career paths",
  "Startups",
  "AI trends",
  "Life after graduation",
  "Open source",
  "Grad school",
  "Product thinking",
  "Work-life balance",
  "Salary & negotiation",
] as const;

// One list for both "what can people ask you for" and "what do you want help
// with" — the overlap between one person's offers and another's asks is the
// strongest people-matching signal in the app.
export const HELP_TOPICS = [
  "Resume review",
  "Interview prep",
  "Internship advice",
  "Career advice",
  "Research guidance",
  "Coding & debugging",
  "ML / AI guidance",
  "Product advice",
  "Startup advice",
  "Leadership",
  "Grad school applications",
  "Intros & connections",
] as const;

export const AVAILABILITY = ["Morning coffee", "Lunch", "Afternoon", "Evening", "No preference"] as const;

export const PERSONALITY_AXES = [
  { key: "tp", left: "Technical", right: "Product" },
  { key: "ri", left: "Research", right: "Industry" },
  { key: "ss", left: "Structured", right: "Spontaneous" },
  { key: "ie", left: "Introvert", right: "Extrovert" },
] as const;
export type Personality = Partial<Record<"tp" | "ri" | "ss" | "ie", number>>; // 0-100 per axis

// "Other" entry flow (volunteers, press, exhibitor staff…)
export const OTHER_ROLES = [
  "Volunteer",
  "Exhibitor booth staff",
  "Press / media",
  "Event organizer",
  "Community partner",
  "Faculty / chaperone",
] as const;

// --- Server-side derivations (keep legacy matching logic working) ----------

/** Map the rich current status onto the legacy career-stage used by matching. */
export function deriveRoleType(currentStatus: string | null | undefined): string | null {
  if (!currentStatus) return null;
  const s = currentStatus.toLowerCase();
  if (s.includes("undergrad") || s.includes("master") || s.includes("phd")) return "student";
  if (s.includes("new grad") || s.includes("early career")) return "early_career";
  if (s.includes("switcher")) return "career_switcher";
  return "experienced";
}

/** Derive the company-seniority filter input from what they're looking for. */
export function deriveRolesSeeking(lookingFor: string[], roleType: string | null): string[] {
  const out: string[] = [];
  const lf = lookingFor.map((x) => x.toLowerCase());
  if (lf.some((x) => x.includes("internship"))) out.push("internship");
  if (lf.some((x) => x.includes("full-time"))) out.push(roleType === "student" || roleType === "early_career" ? "new_grad" : "other");
  return out;
}

/** Whether this person should get company/role matches at all. */
export function seekingJob(lookingFor: string[]): boolean {
  const lf = lookingFor.map((x) => x.toLowerCase());
  return lf.some((x) => x.includes("internship") || x.includes("full-time"));
}
