import type { Metadata } from "next";
import Link from "next/link";
import { Fraunces, Public_Sans } from "next/font/google";
import { NavBar } from "@/components/NavBar";
import { PwaRegister } from "@/components/PwaRegister";
import "./globals.css";

// Type is the fastest way a page announces what made it.
//
// This ran on Geist, which is Vercel's typeface and ships in the Next.js
// starter, so it is the house face of every generated app. Nothing else on
// the page signals "template" as loudly or as instantly.
//
// Fraunces is an old-style serif with optical sizing and a deliberate wonk:
// it has a voice, which is the entire point, and it reads as editorial rather
// than product. Used only for headings, where character costs nothing.
//
// Public Sans carries the body. Open, neutral, plainly legible at small
// sizes, and specifically not Inter or Geist, which are the two faces a
// reader has already seen on a hundred generated pages this year.
const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  axes: ["SOFT", "WONK", "opsz"],
  display: "swap",
});

const body = Public_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_BASE_URL ?? "https://ghcconnect.me"),
  title: {
    default: "Notecard - your matches & plan for Grace Hopper Celebration 2026",
    template: "%s | Notecard",
  },
  description:
    "Find the speakers, sessions, recruiting companies, and people worth your time at GHC 26 in Anaheim (Oct 27-30). Personalized matches, a day planner, and a QR intro card. Independent community project, not affiliated with AnitaB.org.",
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "Notecard",
    description:
      "Personalized speaker, session, company, and people matches for Grace Hopper Celebration 2026, plus a planner and QR intro card.",
    url: "/",
    siteName: "Notecard",
    type: "website",
  },
};

export const viewport = {
  themeColor: "#2c4643",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} h-full antialiased`}>
      <body className="min-h-screen flex flex-col">
        <PwaRegister />
        <header className="border-b border-stone-200 bg-white">
          <NavBar />
        </header>
        <main className="mx-auto w-full max-w-5xl px-4 py-8 flex-1">{children}</main>
        <footer className="border-t border-stone-200 bg-white">
          <div className="mx-auto max-w-5xl px-4 py-4 text-xs text-stone-500 space-y-1">
            <p>
              This is an independent, community-built tool and is not affiliated with or endorsed by AnitaB.org or the
              Grace Hopper Celebration.
            </p>
            <p>
              <Link href="/about" className="underline hover:text-accent-800">
                About &amp; privacy
              </Link>{" "}
              ·{" "}
              <Link href="/delete-my-data" className="underline hover:text-accent-800">
                Delete my data
              </Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
