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
          href="/other"
          className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm hover:border-purple-400 hover:shadow transition"
        >
          <h2 className="font-semibold text-lg mb-1">I&apos;m something else</h2>
          <p className="text-sm text-stone-600">
            Volunteer, booth staff, press, faculty… get a QR card and keep track of everyone you meet.
          </p>
        </Link>
      </section>

      <p className="text-center text-xs text-stone-500">
        Recruiting at GHC?{" "}
        <Link href="/company" className="text-purple-800 underline">
          List your company&apos;s roles
        </Link>{" "}
        so matched candidates come prepared.
      </p>

      <section className="rounded-2xl bg-gradient-to-r from-purple-700 to-fuchsia-600 p-8 text-center text-white shadow-lg">
        <h2 className="text-2xl font-bold">In a hurry? Skip the questionnaire.</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-purple-100">
          Get a QR intro card in 60 seconds: your LinkedIn, GitHub, resume, and anything else, shared with one scan the
          moment you meet someone.
        </p>
        <Link
          href="/card"
          className="mt-4 inline-block rounded-xl bg-white px-8 py-3 text-base font-semibold text-purple-800 shadow hover:bg-purple-50"
        >
          ⚡ Create my QR card
        </Link>
      </section>

      <section className="rounded-xl bg-purple-50 border border-purple-100 p-6 text-center">
        <p className="text-sm text-stone-700">
          Just want to look around? Browse the full directories of{" "}
          <Link href="/directory/speakers" className="font-medium text-purple-800 underline">
            speakers &amp; sessions
          </Link>{" "}
          and{" "}
          <Link href="/directory/companies" className="font-medium text-purple-800 underline">
            recruiting companies
          </Link>{" "}
          , no signup needed. (The attendee list unlocks once you sign up.)
        </p>
      </section>
    </div>
  );
}
