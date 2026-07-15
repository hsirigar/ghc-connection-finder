import Link from "next/link";

// Landing page: three entry points (spec §2) + directory access (spec §11).
export default function Home() {
  return (
    <div className="space-y-10">
      <section className="text-center space-y-4 pt-6">
        <h1 className="text-4xl font-bold tracking-tight">
          Make GHC count <span className="text-purple-700">before you get there</span>
        </h1>
        <p className="mx-auto max-w-2xl text-stone-600">
          Answer a short questionnaire and get a personal shortlist of the speakers, sessions, recruiting companies,
          and fellow attendees most worth your limited time at the Grace Hopper Celebration.
        </p>
        <p className="text-sm text-stone-500">
          <Link href="/event" className="text-purple-800 underline">
            Anaheim Convention Center · October 27–30, 2026 →
          </Link>
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <Link
          href="/attend"
          className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm hover:border-purple-400 hover:shadow transition"
        >
          <h2 className="font-semibold text-lg mb-1">I&apos;m attending</h2>
          <p className="text-sm text-stone-600">
            Tell us your goals and interests; get matched to sessions, companies, and people.
          </p>
        </Link>
        <Link
          href="/speak"
          className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm hover:border-purple-400 hover:shadow transition"
        >
          <h2 className="font-semibold text-lg mb-1">I&apos;m speaking or leading a workshop</h2>
          <p className="text-sm text-stone-600">Claim your listing or add yourself so attendees can find you.</p>
        </Link>
        <Link
          href="/company"
          className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm hover:border-purple-400 hover:shadow transition"
        >
          <h2 className="font-semibold text-lg mb-1">My company is recruiting at GHC</h2>
          <p className="text-sm text-stone-600">List your roles so the right candidates come prepared.</p>
        </Link>
      </section>

      <section className="text-center">
        <p className="text-sm text-stone-600">
          In a hurry? Skip the questionnaire and{" "}
          <Link href="/card" className="font-medium text-purple-800 underline">
            create a shareable QR intro card
          </Link>{" "}
          , add your LinkedIn, GitHub, and resume to share the moment you meet someone.
        </p>
      </section>

      <section className="rounded-xl bg-purple-50 border border-purple-100 p-6 text-center">
        <p className="text-sm text-stone-700">
          Just want to look around? Browse the full directories of{" "}
          <Link href="/directory/speakers" className="font-medium text-purple-800 underline">
            speakers &amp; sessions
          </Link>
          ,{" "}
          <Link href="/directory/companies" className="font-medium text-purple-800 underline">
            recruiting companies
          </Link>
          , and{" "}
          <Link href="/directory/attendees" className="font-medium text-purple-800 underline">
            attendees
          </Link>{" "}
          , no signup needed.
        </p>
      </section>
    </div>
  );
}
