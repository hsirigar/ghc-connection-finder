import Link from "next/link";

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 text-sm text-stone-700 leading-relaxed">
      <h1 className="text-2xl font-bold text-stone-900">About</h1>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        This is an independent, community-built tool and is <strong>not affiliated with or endorsed by AnitaB.org or
        the Grace Hopper Celebration</strong>.
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">What this is</h2>
        <p>
          GHC is huge, and most attendees only figure out who they should have met on the flight home. This site takes
          a short questionnaire about your goals and interests and matches you, before the event, with the speakers,
          sessions, recruiting companies, and fellow attendees most relevant to you. You can also browse the full
          directories without filling anything out.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">Privacy</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            Your email is used <strong>only</strong> for verification and sending you your match link. It is never
            shown to other users or included in any listing.
          </li>
          <li>Your LinkedIn URL is the public contact method for every listing; that&apos;s the tradeoff for being findable.</li>
          <li>
            Attendee-to-attendee matching is strictly mutual: you only appear to others (and they to you) if both
            sides opted in.
          </li>
          <li>Speaker and company listings are public by design (that&apos;s the point of the directory) but must be email-verified before going live.</li>
          <li>
            You can <Link href="/delete-my-data" className="underline text-purple-800">delete your data</Link> at any
            time, either from your match page or by requesting a deletion link by email.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">Rules of use</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <strong>No impersonation.</strong> Claiming or creating a listing as someone you are not leads to
            immediate removal, a ban, and a report to the event organizers.
          </li>
          <li>No scraping or bulk-harvesting of attendee contact information.</li>
          <li>Use contact details shared here for event networking only, not for marketing lists.</li>
          <li>Listings are moderated; anything misleading or abusive is removed.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-stone-900">Where the data comes from</h2>
        <p>
          Speaker and session listings are imported weekly from the public GHC session catalog and merged with
          self-registered entries. Companies and attendees add themselves. If a listing about you is wrong or you want
          it removed, use the deletion page or claim the listing to correct it.
        </p>
      </section>
    </div>
  );
}
