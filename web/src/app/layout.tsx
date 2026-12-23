import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { APP_NAME } from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description: `${APP_NAME}: your school's own student-run social network.`,
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FBF7F0" },
    { media: "(prefers-color-scheme: dark)", color: "#0E1411" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen flex flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:bg-card focus:px-3 focus:py-2 focus:rounded-lg">Skip to content</a>
        <header className="border-b border-line bg-cream">
          <nav aria-label="Main" className="mx-auto max-w-6xl px-5 min-h-16 py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
            <Link href="/" className="font-display text-xl font-bold text-evergreen mr-auto">{APP_NAME}</Link>
            <Link href="/terms/" className="text-muted hover:text-ink">Terms</Link>
            <Link href="/privacy/" className="text-muted hover:text-ink">Privacy</Link>
            <Link href="/contact/" className="text-muted hover:text-ink">Contact</Link>
          </nav>
        </header>
        <main id="main" className="flex-1">{children}</main>
        <footer className="text-center text-[13px] text-muted py-10 px-5">
          {APP_NAME} is run by students and is not affiliated with any school.
        </footer>
      </body>
    </html>
  );
}
