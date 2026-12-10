import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/app/providers";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Nexora Tutors — Where Tutors Meet Learners.", template: "%s · Nexora Tutors" },
  description: "A marketplace where independent teachers post classes, an AI assistant answers student questions, and affiliates earn for referrals.",
};
export const viewport: Viewport = { themeColor: "#0d1323" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
