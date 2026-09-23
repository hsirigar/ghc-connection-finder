import Link from "next/link";

export const metadata = {
  title: "About, privacy, and how AI is used",
  description:
    "What this independent GHC companion does across the whole conference, what happens to your data, how AI is used, and the rules of use.",
};

// About / privacy / AI disclosure. Kept in plain language on purpose: someone
// deciding whether to type their resume and their notes about real people into
// a stranger's website should be able to read this in two minutes.
export default function AboutPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold">About this site</h1>
        <p className="text-sm text-stone-600 mt-1">
          This is an independent, community-built tool and is not affiliated with or endorsed by AnitaB.org or the
          Grace Hopper Celebration.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">What this is</h2>
        <p className="text-sm text-stone-700 leading-relaxed">
          GHC is huge, and most people only work out who they should have met on the flight home. This site covers the
          whole arc of the conference.
        </p>
        <ul className="space-y-2 text-sm text-stone-700">
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            <strong>Before:</strong> answer a questionnaire about your goals and interests and get a personal shortlist
            of speakers, sessions, recruiting companies, and fellow attendees, plus a planner you can export to your
            calendar. You can also browse the full directories without filling anything out.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            <strong>During:</strong> a QR intro card that shares your links in one scan, with documents like a resume
            kept off the public card and released only to the people you choose, plus one-tap capture of everyone you
            meet. It works offline, because venue Wi-Fi does not.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            <strong>After:</strong> a private memory layer. Dictate a note after a conversation and it becomes a
            summary, the commitments you made, and a drafted follow-up with a due date. Ask questions about anyone you
            met. All of it is private to you.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">How AI is used, and what leaves this site</h2>
        <div className="rounded-xl border border-accent-200 bg-accent-50 p-4 space-y-3 text-sm text-stone-800">
          <p>
            Some features send text or audio to a third-party AI provider to do their work. This is the honest list of
            when that happens:
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Voice notes.</strong> Your recording is sent for transcription and then discarded. It is never
              stored here, and the app only ever asks you to dictate <em>after</em> a conversation. It does not record
              live conversations, and you should not use it to.
            </li>
            <li>
              <strong>Your notes about people you met.</strong> Summaries, recall, reports, the per-person question
              box, and search over your own notes all send the relevant notes to the AI provider to produce an answer.
            </li>
            <li>
              <strong>Uploaded PDFs.</strong> Text is extracted from the file and the file itself is discarded;
              the extracted text may be sent to the AI provider to suggest profile fields you review before saving.
            </li>
            <li>
              <strong>Match explanations.</strong> A short blurb for your top matches is polished by the AI provider.
              Everything still works without it; explanations simply stay in their plain templated form.
            </li>
          </ul>
          <p>
            Matching itself runs entirely on this server. Your questionnaire answers are not sent anywhere for that.
          </p>
          <p>
            Your notes may describe other people who never agreed to any of this, so keep them factual and professional,
            and delete anything you would not want that person to read. Your data is not used to train any model, and
            nothing here is sold or shared with advertisers.
          </p>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Privacy</h2>
        <ul className="space-y-2 text-sm text-stone-700">
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            Your <strong>email</strong> is used only for verification and for sending you your own link. It is never
            shown to other users or included in any listing.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            Your <strong>questionnaire answers are private</strong>. Other people see only your name, role, and
            LinkedIn; answers feed the matching engine, and an explanation can only mention interests you and the other
            person share.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            Your <strong>LinkedIn URL</strong> is the public contact method on every listing; that is the tradeoff for
            being findable. Attendee-to-attendee matching is strictly mutual: you appear to someone else only if both
            of you opted in.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            Your <strong>notes, contacts, and follow-ups are yours alone</strong>. They are reachable only from your own
            link, never appear in any directory, on your card, or to the people they are about, and they are deleted
            with your account.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            <strong>Documents you upload</strong> (a resume, for example) are not public. They stay off your QR card
            unless you mark them otherwise, and you release them per conversation with a code that expires. Photos on
            your card are public, because the card is.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            Speaker and company listings are public by design, but self-added ones must be email-verified before going
            live, and speaker identities are reviewed by hand.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            <strong>The link is the key.</strong> Anyone holding your personal link can see those pages, so treat it
            like a password: do not post it or hand your unlocked phone around.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            You can <strong>delete everything</strong> at any time, from your match page or via{" "}
            <Link href="/delete-my-data" className="text-accent-800 underline">
              delete my data
            </Link>
            . Deletion is immediate and cascades to your notes, files, plan, and card.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Rules of use</h2>
        <ul className="list-disc pl-5 space-y-1 text-sm text-stone-700">
          <li>
            <strong>No impersonation.</strong> Claiming or creating a listing as someone you are not leads to immediate
            removal, a ban, and a report to the event organizers.
          </li>
          <li>No scraping or bulk-harvesting of attendee contact information.</li>
          <li>Use contact details shared here for event networking only, not for marketing lists.</li>
          <li>Do not record live conversations. Dictate afterwards, in your own words.</li>
          <li>Listings are moderated; anything misleading or abusive is removed.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Where the data comes from</h2>
        <p className="text-sm text-stone-700 leading-relaxed">
          Speaker and session listings are imported weekly from the public GHC session catalog and merged with
          self-registered entries. Companies and attendees add themselves. If a listing about you is wrong or you want
          it removed, use the deletion page or claim the listing to correct it.
        </p>
      </section>
    </div>
  );
}
