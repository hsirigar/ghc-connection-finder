import Link from "next/link";

// One-stop event info: where GHC 26 is, how to get there, and how location
// data flows through the app. Facts verified against ghc.anitab.org (July
// 2026); update here if AnitaB changes anything.

const MAPS_URL = "https://www.google.com/maps/search/?api=1&query=Anaheim+Convention+Center%2C+800+W+Katella+Ave%2C+Anaheim%2C+CA";

export default function EventInfoPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold">GHC 26: when &amp; where</h1>
        <p className="text-sm text-stone-600 mt-1">The practical facts, all in one place.</p>
      </div>

      <section className="rounded-xl border border-purple-200 bg-purple-50 p-6 space-y-2">
        <p className="text-lg font-semibold">Anaheim Convention Center</p>
        <p className="text-sm text-stone-700">800 W Katella Ave, Anaheim, California</p>
        <p className="text-sm text-stone-700">
          <strong>Tuesday, October 27 – Friday, October 30, 2026</strong>
        </p>
        <a
          href={MAPS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block rounded-lg bg-purple-700 px-4 py-2 text-sm font-medium text-white hover:bg-purple-800"
        >
          Open in Google Maps ↗
        </a>
      </section>

      <section className="space-y-2 text-sm text-stone-700 leading-relaxed">
        <h2 className="text-lg font-semibold text-stone-900">Getting there</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <strong>Nearest airports:</strong> John Wayne/Orange County (SNA, ~15 min) is closest; Los Angeles (LAX,
            ~45-90 min depending on traffic) and Long Beach (LGB) have more flight options.
          </li>
          <li>
            The convention center sits in the Anaheim resort district (next to Disneyland), surrounded by walkable
            hotels and dining.
          </li>
          <li>
            Book housing early: official hotel blocks and travel guidance are on{" "}
            <a href="https://ghc.anitab.org" target="_blank" rel="noopener noreferrer" className="text-purple-800 underline">
              ghc.anitab.org ↗
            </a>{" "}
            and sell out well before October.
          </li>
        </ul>
      </section>

      <section className="space-y-2 text-sm text-stone-700 leading-relaxed">
        <h2 className="text-lg font-semibold text-stone-900">Where to find room &amp; booth locations in this app</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <strong>Session rooms</strong> appear on every session card, your{" "}
            <span className="whitespace-nowrap">match page</span>, your plan, and the calendar export, automatically,
            as soon as AnitaB publishes the room assignments (usually close to the event). Until then sessions show
            &quot;time TBA&quot; or &quot;TBD&quot;.
          </li>
          <li>
            <strong>Company booth numbers</strong> appear on company pages and your booth-visit plan the same way, once
            the expo floor plan is published.
          </li>
          <li>
            Our data syncs from the official GHC catalog every Monday, so you never need to re-check manually. Your
            plan updates itself.
          </li>
        </ul>
      </section>

      <section className="space-y-2 text-sm text-stone-700 leading-relaxed">
        <h2 className="text-lg font-semibold text-stone-900">Day-of tips</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <strong>Install this app on your phone</strong> (browser menu → &quot;Add to Home Screen&quot;): your
            matches, plan, and QR card work offline when the venue Wi-Fi gives up.
          </li>
          <li>
            Set up your <strong>QR intro card</strong> before you arrive; exchanging contacts takes two seconds
            instead of a fumbled spelling of your LinkedIn.
          </li>
          <li>Write your talking points into your plan the night before, and comfortable shoes. Seriously.</li>
          <li>Popular workshops fill up; arrive early for anything marked as a workshop in your plan.</li>
        </ul>
      </section>

      <section className="space-y-2 text-sm text-stone-700">
        <h2 className="text-lg font-semibold text-stone-900">Official resources</h2>
        <p>
          Registration, FAQs, accessibility info, and policies live on{" "}
          <a href="https://ghc.anitab.org" target="_blank" rel="noopener noreferrer" className="text-purple-800 underline">
            the official GHC site ↗
          </a>
          . This is an independent community tool;{" "}
          <Link href="/about" className="text-purple-800 underline">
            about us
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
