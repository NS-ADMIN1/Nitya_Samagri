// apps/panditji_DashBoard/app/layout.tsx
// Pandit Partner Portal — Nitya Samagri

import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets:  ["latin"],
  variable: "--font-inter",
  display:  "swap",
});

// Headings and the brand name only (page titles, the welcome banner, the QR card).
const playfair = Playfair_Display({
  subsets:  ["latin"],
  weight:   ["600", "700"],
  variable: "--font-playfair",
  display:  "swap",
});

export const metadata: Metadata = {
  title:       "Nitya Samagri — Pandit Partner Portal",
  description: "Your commissions, earnings, referrals and QR code with Nitya Samagri",
  robots:      { index: false, follow: false }, // private portal, never indexed
  icons: {
    icon:     "/favicon.ico",
    shortcut: "/favicon-16x16.png",
    apple:    "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor:   "#071C42",
  width:        "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable}`}>
      <body className="min-h-screen font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
