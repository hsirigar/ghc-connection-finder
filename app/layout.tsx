import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { NavBar } from "@/components/NavBar";
import { PwaRegister } from "@/components/PwaRegister";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_BASE_URL ?? "https://ghcconnect.me"),
  title: {
    default: "GHC Connection Finder - your matches & plan for Grace Hopper Celebration 2026",
    template: "%s | GHC Connection Finder",
  },
  description:
    "Find the speakers, sessions, recruiting companies, and people worth your time at GHC 26 in Anaheim (Oct 27-30). Personalized matches, a day planner, and a QR intro card. Independent community project, not affiliated with AnitaB.org.",
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "GHC Connection Finder",
    description:
      "Personalized speaker, session, company, and people matches for Grace Hopper Celebration 2026, plus a planner and QR intro card.",
    url: "/",
    siteName: "GHC Connection Finder",
    type: "website",
  },
};

export const viewport = {
  themeColor: "#7e22ce",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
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
              <Link href="/about" className="underline hover:text-purple-800">
                About &amp; privacy
              </Link>{" "}
              ·{" "}
              <Link href="/delete-my-data" className="underline hover:text-purple-800">
                Delete my data
              </Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
