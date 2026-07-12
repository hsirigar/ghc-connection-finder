import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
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
  title: "GHC Connection Finder",
  description:
    "Find the speakers, sessions, companies, and people worth your time at the Grace Hopper Celebration. Independent community project, not affiliated with AnitaB.org.",
  manifest: "/manifest.webmanifest",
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
          <nav className="mx-auto max-w-5xl px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/" className="font-semibold text-lg text-purple-800">
              GHC Connection Finder
            </Link>
            {/* Directory is primary navigation, not buried behind matches (spec §11) */}
            <Link href="/directory/speakers" className="text-sm text-stone-700 hover:text-purple-800">
              Browse directory
            </Link>
            <Link href="/attend" className="text-sm text-stone-700 hover:text-purple-800">
              Get matches
            </Link>
            <Link href="/about" className="text-sm text-stone-700 hover:text-purple-800">
              About
            </Link>
            <Link href="/login" className="text-sm text-stone-700 hover:text-purple-800 ml-auto">
              Log in
            </Link>
          </nav>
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
