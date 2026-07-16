"use client";

// Mandatory "what are you at the event" selector: attendee / speaker / other
// (with a specify field). Value passed to the API: "attendee" | "speaker" |
// the free text typed for other.

import { Field, RadioGroup, TextInput } from "@/components/forms";

export type EventRoleChoice = "attendee" | "speaker" | "other";

export function eventRoleValue(choice: EventRoleChoice | null, otherText: string): string | null {
  if (!choice) return null;
  if (choice === "other") return otherText.trim() || null;
  return choice;
}

/** Map a stored eventRole string back to picker state (for edit forms). */
export function eventRoleToState(stored: string | null | undefined): { choice: EventRoleChoice | null; other: string } {
  if (!stored) return { choice: null, other: "" };
  if (stored === "attendee" || stored === "speaker") return { choice: stored, other: "" };
  return { choice: "other", other: stored };
}

export function EventRolePicker({
  choice,
  otherText,
  onChoice,
  onOtherText,
}: {
  choice: EventRoleChoice | null;
  otherText: string;
  onChoice: (c: EventRoleChoice) => void;
  onOtherText: (t: string) => void;
}) {
  return (
    <Field label="At GHC, you are…" required>
      <div className="space-y-2">
        <RadioGroup
          options={["attendee", "speaker", "other"] as const}
          value={choice}
          onChange={onChoice}
          labels={{ attendee: "an attendee", speaker: "a speaker", other: "other" }}
        />
        {choice === "other" && (
          <TextInput
            value={otherText}
            onChange={(e) => onOtherText(e.target.value)}
            placeholder="e.g. volunteer, exhibitor staff, press"
            maxLength={80}
            required
          />
        )}
      </div>
    </Field>
  );
}
