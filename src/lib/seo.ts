import { Metadata } from "next";
import { BUSINESS_CONFIG } from "./config";

type SEOProps = {
  title?: string;
  description?: string;
  image?: string;
  url?: string;
  noIndex?: boolean;
  keywords?: string[];
};

export function constructMetadata({
  title,
  description,
  image = "/images/hero-cinematic.jpg",
  url = "",
  noIndex = false,
  keywords = [],
}: SEOProps = {}): Metadata {
  const fullTitle = title
    ? `${title} | ${BUSINESS_CONFIG.name}`
    : `${BUSINESS_CONFIG.name} | ${BUSINESS_CONFIG.tagline}`;

  const fullDescription = description || BUSINESS_CONFIG.description;
  const fullUrl = `${BUSINESS_CONFIG.domain}${url}`;

  const allKeywords = [...BUSINESS_CONFIG.keywords, ...keywords];

  return {
    title: fullTitle,
    description: fullDescription,
    applicationName: BUSINESS_CONFIG.name,
    authors: [{ name: BUSINESS_CONFIG.name }],
    creator: BUSINESS_CONFIG.name,
    publisher: BUSINESS_CONFIG.legalName,
    keywords: allKeywords,
    metadataBase: new URL(BUSINESS_CONFIG.domain),
    alternates: {
      canonical: fullUrl,
    },
    openGraph: {
      title: fullTitle,
      description: fullDescription,
      url: fullUrl,
      siteName: BUSINESS_CONFIG.name,
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: fullTitle,
        },
      ],
      locale: "en_US",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description: fullDescription,
      images: [image],
    },
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
        { url: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
      ],
      shortcut: "/favicon.ico",
      apple: "/apple-touch-icon.png",
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "WE Ice Cream",
    },
    robots: {
      index: !noIndex,
      follow: !noIndex,
      googleBot: {
        index: !noIndex,
        follow: !noIndex,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    manifest: "/site.webmanifest",
  };
}
