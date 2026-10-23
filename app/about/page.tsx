import Link from "next/link";

export const metadata = {
  title: "About, privacy, and how AI is used",
  description:
    "What this independent conference companion does, what happens to your data, how AI is used, and the rules of use.",
};

// About / privacy / AI disclosure. Kept in plain language on purpose: someone
// deciding whether to type their resume and their notes about real people into
// a stranger's website should be able to read this in two minutes.
//
// Rewritten when the app stopped being a Grace Hopper Celebration tool (devlog
// Phase 45): the matching, directory, and catalog sections went with it.
export default function AboutPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1>About this site</h1>
        <p className="text-sm text-stone-600 mt-1">
          An independent, community-built tool, not affiliated with or endorsed by any conference or organizer.
        </p>
      </div>

      <section className="space-y-3">
        <h2>What this is</h2>
        <p className="text-sm text-stone-700 leading-relaxed">
          At a conference you meet more people in two days than you can remember in two weeks. This site is for the
          moment you meet someone and for everything after.
        </p>
        <ul className="space-y-2 text-sm text-stone-700">
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            <strong>When you meet:</strong> a QR intro card that shares your links in one scan, with documents like a
            resume kept off the public card and shared only through a separate code you control. Its link never changes,
            so you can print it. It works offline, because venue Wi-Fi does not.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            <strong>After:</strong> a private list of the people you met, tagged by event. Dictate a note after a
            conversation and it becomes a summary, the commitments you made, and a drafted follow-up with a due date.
            Ask questions about anyone you met. All of it is private to you.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2>How AI is used, and what leaves this site</h2>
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
          </ul>
          <p>
            Your notes may describe other people who never agreed to any of this, so keep them factual and professional,
            and delete anything you would not want that person to read. Your data is not used to train any model, and
            nothing here is sold or shared with advertisers.
          </p>
        </div>
      </section>

      <section className="space-y-3">
        <h2>Privacy</h2>
        <ul className="space-y-2 text-sm text-stone-700">
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            Your <strong>email</strong> is used only for verification, for sending you your own link, and for
            follow-up reminders you can turn off. It is never shown to anyone.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            Your <strong>profile is private</strong>. People who scan your card see only what you put on the card:
            your name, photo, school or company, LinkedIn, and the links you added.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            Your <strong>notes, contacts, and follow-ups are yours alone</strong>. They are reachable only from your own
            link, never appear on your card or to the people they are about, and they are deleted with your account.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            <strong>Documents you upload</strong> (a resume, for example) are not public. They appear only on your
            separate documents QR, which you show to the people you choose and can reset at any time to cut off every
            old copy. Photos on your card are public, because the card is.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            <strong>The link is the key.</strong> Anyone holding your personal link can see those pages, so treat it
            like a password: do not post it or hand your unlocked phone around.
          </li>
          <li className="rounded-lg border border-stone-200 bg-white px-4 py-3">
            You can <strong>delete everything</strong> at any time, from My profile or via{" "}
            <Link href="/delete-my-data" className="text-accent-800 underline">
              delete my data
            </Link>
            . Deletion is immediate and cascades to your notes, files, and card.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2>Rules of use</h2>
        <ul className="list-disc pl-5 space-y-1 text-sm text-stone-700">
          <li>
            <strong>No impersonation.</strong> A card made in someone else&apos;s name is removed and the account banned.
          </li>
          <li>Use contact details shared here for networking only, not for marketing lists.</li>
          <li>Do not record live conversations. Dictate afterwards, in your own words.</li>
        </ul>
      </section>
    </div>
  );
}
