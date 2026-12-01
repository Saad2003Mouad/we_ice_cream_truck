import type { Metadata, Viewport } from "next";
import { Playfair_Display, Outfit } from "next/font/google";
import "./globals.css";
import "leaflet/dist/leaflet.css";

import { getSettings } from "@/lib/settings";
import { constructMetadata } from "@/lib/seo";
import {
  getLocalBusinessSchema,
  getWebSiteSchema,
  safeJsonLd,
} from "@/lib/schema";
import { Providers } from "./providers";
import PublicLayout from "@/components/layout/PublicLayout";
import { PwaRegistrar } from "@/components/shared/PwaInstallControl";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/react";

// ─── FONTS ──────────────────────────────────────────────────────────

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  weight: ["400", "500", "600", "700", "800", "900"],
  style: ["normal", "italic"],
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

// ─── METADATA ───────────────────────────────────────────────────────

export const metadata: Metadata = constructMetadata();

export const viewport: Viewport = {
  themeColor: "#0A1128",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

// ─── LAYOUT ─────────────────────────────────────────────────────────

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Fetch settings safely
  let settings = {};
  try {
    settings = await getSettings();
  } catch (e) {
    console.warn("Failed to fetch layout settings", e);
  }

  const footerConfig = {
    companyName: (settings as any).companyName,
    companyPhone: (settings as any).companyPhone,
    companyEmail: (settings as any).companyEmail,
    companyAddress: (settings as any).companyAddress,
    facebookUrl: (settings as any).facebookUrl,
    instagramUrl: (settings as any).instagramUrl,
  };

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [getLocalBusinessSchema(), getWebSiteSchema()],
  };

  return (
    <html lang="en">
      <head>
        {/* Preload LCP hero image for faster rendering */}
        <link
          rel="preload"
          as="image"
          href="/images/fundraise.jpg"
          fetchPriority="high"
        />
      </head>
      <body
        className={`${playfair.variable} ${outfit.variable} font-sans bg-cream text-charcoal antialiased min-h-screen flex flex-col relative`}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
        />
        <PwaRegistrar />
        <Providers>
          <PublicLayout footerConfig={footerConfig}>{children}</PublicLayout>
        </Providers>
        <SpeedInsights />
        <Analytics />
      </body>
    </html>
  );
}
