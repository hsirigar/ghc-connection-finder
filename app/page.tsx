import Link from "next/link";

// Landing page. The app used to be a Grace Hopper Celebration prep tool with
// three entry points (attendee, speaker, other); GHC 26 was cancelled and it
// is now a general conference companion: a QR card to hand out, and a private
// record of the people you meet and what you owe them.
export default function Home() {
  return (
    <div className="space-y-10">
      <section className="max-w-3xl space-y-5 pt-6">
        <h1>
          Remember everyone you meet <span className="text-accent-700">at every conference</span>
        </h1>
        <p className="max-w-2xl text-stone-600">
          Share your LinkedIn, GitHub, and resume with one QR scan. Afterward, keep a private list of who you met, what
          you talked about, and who you promised to follow up with.
        </p>
      </section>

      {/* One account gives you both, so these describe rather than link; the
          single call to action below is the way in. */}
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-accent-300 bg-accent-50 p-6">
          <h2 className="mb-1">Your QR card</h2>
          <p className="text-sm text-stone-600">
            One scan gives someone your links and documents. You choose what is on it, and the link never changes, so
            it is safe to print.
          </p>
        </div>
        <div className="rounded-lg border border-stone-200 bg-white p-6">
          <h2 className="mb-1">My people</h2>
          <p className="text-sm text-stone-600">
            Add someone right after you meet them, dictate a quick note, and get a list of follow-ups with drafted
            messages. Private to you.
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-accent-800 bg-accent-800 p-8 text-center text-white">
        <h2 className="text-2xl font-bold">Ready in 60 seconds</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-accent-100">
          Name, email, LinkedIn. Verify your email and your card is live.
        </p>
        <Link
          href="/card"
          className="mt-4 inline-block rounded-xl bg-white px-8 py-3 text-base font-semibold text-accent-800 shadow hover:bg-accent-50"
        >
          Create my QR card
        </Link>
      </section>
    </div>
  );
}
