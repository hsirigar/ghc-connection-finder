import Link from "next/link";

// Directory is a persistent, primary section (spec §11) with three tabs.
export default function DirectoryLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Browse the full directory</h1>
        <p className="text-sm text-stone-600 mt-1">Everything listed, independent of your matches — search and filter freely.</p>
      </div>
      <nav className="flex gap-2 border-b border-stone-200 pb-px">
        {[
          { href: "/directory/speakers", label: "Speakers & sessions" },
          { href: "/directory/companies", label: "Companies" },
          { href: "/directory/attendees", label: "Attendees" },
        ].map((t) => (
          <Link key={t.href} href={t.href} className="rounded-t-lg border border-b-0 border-stone-200 bg-white px-4 py-2 text-sm hover:text-purple-800">
            {t.label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
