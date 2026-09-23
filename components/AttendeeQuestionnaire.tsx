"use client";

// The rich attendee questionnaire, shared by signup (/attend) and profile
// editing (/me). Chips over typing everywhere; every question feeds matching
// or explanations (see lib/questionnaire.ts for the option design).

import { useState } from "react";
import {
  AxisSlider,
  CheckboxGroup,
  Field,
  Notice,
  RadioGroup,
  SubmitButton,
  TagInput,
  TextArea,
  TextInput,
} from "@/components/forms";
import { EventRolePicker, eventRoleToState, eventRoleValue, type EventRoleChoice } from "@/components/EventRolePicker";
import {
  CONVO_TOPICS,
  CURRENT_STATUS,
  DISCIPLINES,
  DREAM_HOUR,
  EXPERIENCE_LEVELS,
  GRAD_DATES,
  HELP_TOPICS,
  INTERESTS,
  LOOKING_FOR,
  LOOKING_FOR_MAX,
  PERSONALITY_AXES,
  SKILLS,
  SUCCESS_LOOKS,
  SUCCESS_MAX,
  type Personality,
} from "@/lib/questionnaire";

export type QuestionnairePayload = Record<string, unknown>;

export type QuestionnaireInitial = {
  name?: string;
  linkedinUrl?: string;
  contactVisible?: boolean;
  eventRole?: string;
  currentStatus?: string;
  disciplines?: string[];
  organization?: string;
  gradDate?: string;
  experienceLevel?: string;
  goals?: string[];
  successLooks?: string[];
  dreamHour?: string;
  topicsOfInterest?: string[];
  skillsToHighlight?: string[];
  targetCompanies?: string[];
  convoTopics?: string[];
  offerHelp?: string[];
  wantHelp?: string[];
  conversationStarter?: string;
  availability?: string;
  personality?: Personality;
  freeTextGoal?: string;
};

function SectionHeader({ n, title, hint }: { n: number; title: string; hint?: string }) {
  return (
    <div className="border-b border-stone-200 pb-1 pt-2">
      <h2 className="text-base font-semibold text-accent-900">
        {n}. {title}
      </h2>
      {hint && <p className="text-xs text-stone-500">{hint}</p>}
    </div>
  );
}

export function AttendeeQuestionnaire({
  askEmail,
  initial = {},
  busy,
  submitLabel,
  onSubmit,
  errorMessage,
}: {
  askEmail: boolean;
  initial?: QuestionnaireInitial;
  busy: boolean;
  submitLabel: string;
  onSubmit: (payload: QuestionnairePayload) => void;
  errorMessage?: string | null;
}) {
  // --- identity ---
  const [name, setName] = useState(initial.name ?? "");
  const [realEmail, setRealEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState(initial.linkedinUrl ?? "");
  const [contactVisible, setContactVisible] = useState(initial.contactVisible ?? false);
  const er = eventRoleToState(initial.eventRole);
  const [eventRoleChoice, setEventRoleChoice] = useState<EventRoleChoice | null>(er.choice);
  const [eventRoleOther, setEventRoleOther] = useState(er.other);
  // --- where you are ---
  // Fixed-list fields are filtered against their current options: values from
  // older questionnaire versions otherwise count invisibly toward selection
  // caps (the "can only pick 2" bug).
  const inList = (xs: string[] | undefined, opts: readonly string[]) => (xs ?? []).filter((t) => opts.includes(t));
  const [status, setStatus] = useState<string | null>(initial.currentStatus || null);
  const [statusOther, setStatusOther] = useState("");
  const [disciplines, setDisciplines] = useState<string[]>(() => {
    const known = inList(initial.disciplines, DISCIPLINES);
    const unknown = (initial.disciplines ?? []).filter((t) => !(DISCIPLINES as readonly string[]).includes(t));
    return unknown.length > 0 ? [...known, "Other"] : known;
  });
  const [discOther, setDiscOther] = useState(
    (initial.disciplines ?? []).filter((t) => !(DISCIPLINES as readonly string[]).includes(t)).join(", ")
  );
  const [organization, setOrganization] = useState(initial.organization ?? "");
  const [gradDate, setGradDate] = useState<string | null>(initial.gradDate || null);
  const [experienceLevel, setExperienceLevel] = useState<string | null>(initial.experienceLevel || null);
  // --- what you want ---
  const [lookingFor, setLookingFor] = useState<string[]>(inList(initial.goals, LOOKING_FOR));
  const [successLooks, setSuccessLooks] = useState<string[]>(inList(initial.successLooks, SUCCESS_LOOKS));
  const [dreamHour, setDreamHour] = useState<string | null>(initial.dreamHour || null);
  // --- interests & skills ---
  const [interests, setInterests] = useState<string[]>((initial.topicsOfInterest ?? []).filter((t) => (INTERESTS as readonly string[]).includes(t)));
  const [customInterests, setCustomInterests] = useState<string[]>((initial.topicsOfInterest ?? []).filter((t) => !(INTERESTS as readonly string[]).includes(t)));
  const [skills, setSkills] = useState<string[]>((initial.skillsToHighlight ?? []).filter((t) => (SKILLS as readonly string[]).includes(t)));
  const [customSkills, setCustomSkills] = useState<string[]>((initial.skillsToHighlight ?? []).filter((t) => !(SKILLS as readonly string[]).includes(t)));
  const [targetCompanies, setTargetCompanies] = useState<string[]>(initial.targetCompanies ?? []);
  // --- connecting ---
  const [convoTopics, setConvoTopics] = useState<string[]>(inList(initial.convoTopics, CONVO_TOPICS));
  const [offerHelp, setOfferHelp] = useState<string[]>(inList(initial.offerHelp, HELP_TOPICS));
  const [wantHelp, setWantHelp] = useState<string[]>(inList(initial.wantHelp, HELP_TOPICS));
  const [conversationStarter, setConversationStarter] = useState(initial.conversationStarter ?? "");
  const [personality, setPersonality] = useState<Personality>(initial.personality ?? {});
  const [freeTextGoal, setFreeTextGoal] = useState(initial.freeTextGoal ?? "");
  const [localError, setLocalError] = useState<string | null>(null);

  const isStudent = Boolean(status && /undergrad|master|phd/i.test(status));
  const isEarlyCareer = Boolean(status && /new grad|early career|switcher/i.test(status));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const eventRole = eventRoleValue(eventRoleChoice, eventRoleOther);
    if (!eventRole) return setLocalError("Please tell us if you're an attendee, speaker, or other.");
    const currentStatus = status === "Other" ? (statusOther.trim() ? `Other: ${statusOther.trim()}` : null) : status;
    if (!currentStatus) return setLocalError("Please pick what best describes you right now.");
    if (lookingFor.length === 0) return setLocalError("Pick at least one thing you're looking for at GHC.");

    onSubmit({
      ...(askEmail ? { realEmail } : {}),
      name,
      linkedinUrl,
      contactVisible,
      eventRole,
      currentStatus,
      disciplines: [
        ...disciplines.filter((d) => d !== "Other"),
        ...(disciplines.includes("Other") && discOther.trim() ? [discOther.trim()] : []),
      ],
      organization: organization.trim() || undefined,
      gradDate: isStudent ? (gradDate ?? undefined) : undefined,
      experienceLevel: isStudent || isEarlyCareer ? (experienceLevel ?? undefined) : undefined,
      goals: lookingFor,
      successLooks,
      dreamHour: dreamHour ?? undefined,
      topicsOfInterest: [...interests, ...customInterests],
      skillsToHighlight: [...skills, ...customSkills],
      targetCompanies,
      convoTopics,
      offerHelp,
      wantHelp,
      conversationStarter: conversationStarter.trim() || undefined,
      personality: Object.keys(personality).length > 0 ? personality : undefined,
      freeTextGoal,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <SectionHeader n={1} title="About you" />
      <Field label="Name" required>
        <TextInput value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
      </Field>
      {askEmail && (
        <Field label="Email" required hint="Private. Used only to verify you and send your match link, never shown to anyone.">
          <TextInput type="email" value={realEmail} onChange={(e) => setRealEmail(e.target.value)} required />
        </Field>
      )}
      <Field label="LinkedIn URL" required hint="Public. This is how matches will reach you.">
        <TextInput value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} required placeholder="https://linkedin.com/in/you" />
      </Field>
      <EventRolePicker choice={eventRoleChoice} otherText={eventRoleOther} onChoice={setEventRoleChoice} onOtherText={setEventRoleOther} />
      <Field label="Make my profile visible to other attendees for matching?" hint="Only mutually-visible attendees are matched with each other.">
        <RadioGroup
          options={["yes", "no"] as const}
          value={contactVisible ? "yes" : "no"}
          onChange={(v) => setContactVisible(v === "yes")}
          labels={{ yes: "Yes, make me visible", no: "No, keep me hidden" }}
        />
      </Field>

      <SectionHeader n={2} title="Where you are right now" />
      <Field label="Which best describes you?" required>
        <div className="space-y-2">
          <RadioGroup options={CURRENT_STATUS} value={status as (typeof CURRENT_STATUS)[number] | null} onChange={(v) => setStatus(v)} />
          {status === "Other" && (
            <TextInput value={statusOther} onChange={(e) => setStatusOther(e.target.value)} placeholder="Tell us in a few words" maxLength={60} required />
          )}
        </div>
      </Field>
      <Field label="What do you work on / study?" hint="Pick up to 3.">
        <div className="space-y-2">
          <CheckboxGroup options={[...DISCIPLINES, "Other"] as readonly string[]} value={disciplines} onChange={setDisciplines} max={4} />
          {disciplines.includes("Other") && (
            <TextInput value={discOther} onChange={(e) => setDiscOther(e.target.value)} placeholder="Tell us what you work on" maxLength={80} required />
          )}
        </div>
      </Field>
      <Field label="University or company" hint="Optional.">
        <TextInput value={organization} onChange={(e) => setOrganization(e.target.value)} maxLength={160} placeholder="e.g. UT Dallas, Stripe" />
      </Field>
      {isStudent && (
        <Field label="Expected graduation">
          <RadioGroup options={GRAD_DATES} value={gradDate as (typeof GRAD_DATES)[number] | null} onChange={(v) => setGradDate(v)} />
        </Field>
      )}
      {(isStudent || isEarlyCareer) && (
        <Field label="Experience so far">
          <RadioGroup options={EXPERIENCE_LEVELS} value={experienceLevel as (typeof EXPERIENCE_LEVELS)[number] | null} onChange={(v) => setExperienceLevel(v)} />
        </Field>
      )}

      <SectionHeader n={3} title="What you're looking for" />
      <Field label="At GHC, you're looking for…" required hint={`Pick up to ${LOOKING_FOR_MAX}.`}>
        <CheckboxGroup options={LOOKING_FOR} value={lookingFor} onChange={setLookingFor} max={LOOKING_FOR_MAX} />
      </Field>
      <Field label="GHC will have been a success if you leave with…" hint={`Top ${SUCCESS_MAX}.`}>
        <CheckboxGroup options={SUCCESS_LOOKS} value={successLooks} onChange={setSuccessLooks} max={SUCCESS_MAX} />
      </Field>
      <Field label="If you could have one hour with anyone at GHC, they'd be…" hint="We'll prioritize matching you with them.">
        <RadioGroup options={DREAM_HOUR} value={dreamHour as (typeof DREAM_HOUR)[number] | null} onChange={(v) => setDreamHour(v)} />
      </Field>

      <SectionHeader n={4} title="Interests & skills" />
      <Field label="Topics you care about" hint="Tap everything that applies.">
        <div className="space-y-2">
          <CheckboxGroup options={INTERESTS} value={interests} onChange={setInterests} />
          <TagInput value={customInterests} onChange={setCustomInterests} placeholder="Anything missing? Add your own, comma-separated" />
        </div>
      </Field>
      <Field label="Skills & tools" hint="What you'd bring up in a technical conversation.">
        <div className="space-y-2">
          <CheckboxGroup options={SKILLS} value={skills} onChange={setSkills} />
          <TagInput value={customSkills} onChange={setCustomSkills} placeholder="Add your own, comma-separated" />
        </div>
      </Field>
      <Field label="Companies you'd love to talk to" hint="Optional, comma-separated. Boosts your company matches.">
        <TagInput value={targetCompanies} onChange={setTargetCompanies} placeholder="e.g. NVIDIA, Anthropic, Capital One" />
      </Field>

      <SectionHeader n={5} title="Connecting with people" hint="This powers attendee matching and icebreakers." />
      <Field label="You're up for talking about…">
        <CheckboxGroup options={CONVO_TOPICS} value={convoTopics} onChange={setConvoTopics} />
      </Field>
      <Field label="What can people ask you for?" hint="Shown to your matches, so they know how you can help.">
        <CheckboxGroup options={HELP_TOPICS} value={offerHelp} onChange={setOfferHelp} />
      </Field>
      <Field label="What would you like help with?" hint="Used to pair you with people who offer exactly this.">
        <CheckboxGroup options={HELP_TOPICS} value={wantHelp} onChange={setWantHelp} />
      </Field>
      <Field label={'"I\'m always happy to talk about…"'} hint="Finish the sentence. May be shown to your matches as an icebreaker.">
        <TextInput value={conversationStarter} onChange={(e) => setConversationStarter(e.target.value)} maxLength={200} placeholder="e.g. agent evals, my hackathon disasters, transitioning from bio to CS" />
      </Field>
      <Field label="How you work (optional)" hint="Slide only the ones you have an opinion on; helps match kindred spirits.">
        <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          {PERSONALITY_AXES.map((axis) => (
            <AxisSlider
              key={axis.key}
              left={axis.left}
              right={axis.right}
              value={personality[axis.key]}
              onChange={(v) => setPersonality((p) => ({ ...p, [axis.key]: v }))}
            />
          ))}
        </div>
      </Field>
      <Field label="Anything else, in your own words?" hint="The more specific, the better your matches.">
        <TextArea value={freeTextGoal} onChange={(e) => setFreeTextGoal(e.target.value)} maxLength={2000} placeholder="What are you hoping to get out of GHC this year?" />
      </Field>

      {(localError || errorMessage) && <Notice kind="error">{localError ?? errorMessage}</Notice>}
      <SubmitButton busy={busy}>{submitLabel}</SubmitButton>
    </form>
  );
}
