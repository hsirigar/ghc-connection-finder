// The event you're currently at, remembered on this device so every contact
// you add (by hand or by scanning a card) gets tagged with it without
// retyping. Replaces the hardcoded "GHC 26" the app used to stamp on
// everything. Per-device convenience only: the source of truth is each
// contact's own eventName.

const KEY = "notecard_last_event";

export function getLastEvent(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function setLastEvent(name: string): void {
  try {
    const v = name.trim();
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode or blocked storage: the field just won't prefill.
  }
}
