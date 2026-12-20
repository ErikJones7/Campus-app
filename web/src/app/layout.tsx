import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description: `${APP_NAME}: your school's own student-run social network.`,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen flex flex-col">
        <header className="border-b border-gray-200 bg-white">
          <nav className="mx-auto max-w-5xl px-5 py-4 flex items-center gap-6 text-sm">
            <Link href="/" className="text-lg font-extrabold text-[#1F4D3A]">{APP_NAME}</Link>
            <Link href="/terms/" className="text-gray-600 hover:text-gray-900">Terms</Link>
            <Link href="/privacy/" className="text-gray-600 hover:text-gray-900">Privacy</Link>
            <Link href="/contact/" className="text-gray-600 hover:text-gray-900">Contact</Link>
          </nav>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="text-center text-xs text-gray-500 py-8">
          {APP_NAME} is run by students and is not affiliated with any school.
        </footer>
      </body>
    </html>
  );
}
