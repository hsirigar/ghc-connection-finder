import Link from "next/link";

// Shared layout primitives for the three profile detail pages.

export function ProfileShell({
  backHref,
  backLabel,
  title,
  subtitle,
  badge,
  children,
}: {
  backHref: string;
  backLabel: string;
  title: string;
  subtitle?: string;
  badge?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href={backHref} className="text-sm text-accent-800 underline">
        ← {backLabel}
      </Link>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          {subtitle && <p className="text-sm text-stone-600 mt-1">{subtitle}</p>}
        </div>
        {badge && <span className="shrink-0 rounded-full bg-stone-100 text-stone-600 text-xs px-2.5 py-1">{badge}</span>}
      </div>
      {children}
    </div>
  );
}

export function ProfileSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>
      {children}
    </section>
  );
}

export function TagRow({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((t) => (
        <span key={t} className="rounded-full bg-accent-50 border border-accent-100 text-accent-900 text-xs px-2.5 py-1">
          {t}
        </span>
      ))}
    </div>
  );
}

export function ExternalLinks({ links }: { links: { label: string; href: string }[] }) {
  const real = links.filter((l) => l.href);
  if (real.length === 0) return null;
  return (
    <div className="flex gap-4 text-sm">
      {real.map((l) => (
        <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="text-accent-800 underline">
          {l.label} ↗
        </a>
      ))}
    </div>
  );
}
