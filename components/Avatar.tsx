// A face next to a name.
//
// Photos are shown, never used: nothing here feeds matching, which ranks on
// the questionnaire and the notes alone. This is purely so a name in a list
// is recognisable as someone you saw at a booth.
//
// Falls back to initials rather than a generic silhouette, because a grid of
// identical grey avatars is worse than no photos at all.
export function Avatar({
  name,
  photoUrl,
  size = 40,
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  const box = { width: size, height: size };

  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt=""
        aria-hidden
        style={box}
        className="shrink-0 rounded-full border border-stone-200 object-cover"
        loading="lazy"
      />
    );
  }

  return (
    <span
      style={box}
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full border border-accent-200 bg-accent-50 text-xs font-medium text-accent-800"
    >
      {initials || "?"}
    </span>
  );
}
