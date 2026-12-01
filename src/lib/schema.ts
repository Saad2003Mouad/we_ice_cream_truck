import { BUSINESS_CONFIG } from "./config";
import type { CityData } from "./cities-data";
import type { Package } from "./packages-data";

/**
 * Safely serialize JSON-LD for <script type="application/ld+json">
 * Escapes "<" to prevent premature closing-script injection.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * Global Organization and LocalBusiness schema
 * Applied to every page for max local SEO authority
 */
export function getLocalBusinessSchema() {
  return {
    "@context": "https://schema.org",
    "@type": ["LocalBusiness", "FoodEstablishment", "IceCreamShop"],
    "@id": `${BUSINESS_CONFIG.domain}/#organization`,
    name: BUSINESS_CONFIG.legalName,
    alternateName: BUSINESS_CONFIG.name,
    url: BUSINESS_CONFIG.domain,
    logo: {
      "@type": "ImageObject",
      url: `${BUSINESS_CONFIG.domain}/android-chrome-512x512.png`,
      width: 512,
      height: 512,
    },
    image: `${BUSINESS_CONFIG.domain}/images/hero-cinematic.jpg`,
    description: BUSINESS_CONFIG.description,
    telephone: BUSINESS_CONFIG.contact.phone1Formatted,
    email: BUSINESS_CONFIG.contact.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: BUSINESS_CONFIG.address.street,
      addressLocality: BUSINESS_CONFIG.address.city,
      addressRegion: BUSINESS_CONFIG.address.state,
      postalCode: BUSINESS_CONFIG.address.zip,
      addressCountry: BUSINESS_CONFIG.address.country,
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: BUSINESS_CONFIG.geo.lat,
      longitude: BUSINESS_CONFIG.geo.lng,
    },
    areaServed: {
      "@type": "State",
      name: "Massachusetts",
    },
    paymentAccepted: BUSINESS_CONFIG.paymentMethods.join(", "),
    availableLanguage: BUSINESS_CONFIG.languages,
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: BUSINESS_CONFIG.stats.rating,
      reviewCount: BUSINESS_CONFIG.stats.reviewCount,
      bestRating: "5",
      worstRating: "1",
    },
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: BUSINESS_CONFIG.hours.days,
        opens: BUSINESS_CONFIG.hours.opens,
        closes: BUSINESS_CONFIG.hours.closes,
      },
    ],
    priceRange: BUSINESS_CONFIG.priceRange,
    servesCuisine: BUSINESS_CONFIG.cuisine,
    sameAs: [
      BUSINESS_CONFIG.social.instagram,
      BUSINESS_CONFIG.social.facebook,
      BUSINESS_CONFIG.social.tiktok,
    ].filter(Boolean),
  };
}

/**
 * WebSite Schema with potentialAction search/quote entry point
 */
export function getWebSiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${BUSINESS_CONFIG.domain}/#website`,
    url: BUSINESS_CONFIG.domain,
    name: BUSINESS_CONFIG.name,
    description: BUSINESS_CONFIG.description,
    publisher: {
      "@id": `${BUSINESS_CONFIG.domain}/#organization`,
    },
    inLanguage: "en-US",
  };
}

/**
 * FAQ Schema generator
 */
export function getFAQSchema(faqs: { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

/**
 * City Page Specific Schema
 */
export function getCityPageSchema(city: CityData) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: `Ice Cream Truck Rental in ${city.name}, MA`,
    provider: {
      "@id": `${BUSINESS_CONFIG.domain}/#organization`,
    },
    areaServed: {
      "@type": "City",
      name: city.name,
      containedInPlace: {
        "@type": "State",
        name: "Massachusetts",
      },
    },
    serviceType: "Ice Cream Catering",
    description: city.localIntro,
  };
}

/**
 * Package / Product Schema
 */
export function getPackageSchema(pkg: Package) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: pkg.name,
    description: pkg.description,
    provider: {
      "@id": `${BUSINESS_CONFIG.domain}/#organization`,
    },
    offers: {
      "@type": "Offer",
      price: pkg.price,
      priceCurrency: BUSINESS_CONFIG.currency,
      availability: "https://schema.org/InStock",
      url: `${BUSINESS_CONFIG.domain}/packages#${pkg.slug}`,
    },
  };
}

/**
 * Breadcrumb Schema
 */
export function getBreadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url.startsWith("http")
        ? item.url
        : `${BUSINESS_CONFIG.domain}${item.url}`,
    })),
  };
}

/**
 * OfferCatalog Schema for the live packages page (GEO & AEO pricing extraction)
 */
export function getOfferCatalogSchema(
  packages: {
    name: string;
    slug: string;
    description: string;
    price: number;
    servings: number;
    vehicleLabel?: string;
    isCustom?: boolean;
  }[],
) {
  return {
    "@context": "https://schema.org",
    "@type": "OfferCatalog",
    name: "WE Ice Cream Truck Event Catering Packages",
    url: `${BUSINESS_CONFIG.domain}/packages`,
    provider: {
      "@id": `${BUSINESS_CONFIG.domain}/#organization`,
    },
    itemListElement: packages.map((pkg, index) => ({
      "@type": "Offer",
      position: index + 1,
      name: `${pkg.name}${pkg.vehicleLabel ? ` (${pkg.vehicleLabel})` : ""}`,
      description: pkg.description,
      url: `${BUSINESS_CONFIG.domain}/packages#${pkg.slug}`,
      availability: "https://schema.org/InStock",
      priceCurrency: BUSINESS_CONFIG.currency,
      ...(pkg.isCustom || pkg.price <= 0
        ? {}
        : {
            price: String(pkg.price),
          }),
      itemOffered: {
        "@type": "Service",
        name: pkg.name,
        serviceType: "Ice Cream Truck Catering",
        areaServed: { "@type": "State", name: "Massachusetts" },
      },
    })),
  };
}

/**
 * BlogPosting Schema for individual event stories / guides
 */
export function getBlogPostSchema(post: {
  title: string;
  slug: string;
  excerpt?: string | null;
  seoDesc?: string | null;
  featuredImage?: string | null;
  publishedAt?: Date | string | null;
  updatedAt?: Date | string | null;
  authorName?: string | null;
  categoryName?: string | null;
}) {
  const imageUrl = post.featuredImage
    ? post.featuredImage.startsWith("http")
      ? post.featuredImage
      : `${BUSINESS_CONFIG.domain}${post.featuredImage}`
    : `${BUSINESS_CONFIG.domain}/images/hero-cinematic.jpg`;

  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.seoDesc || post.excerpt || BUSINESS_CONFIG.description,
    url: `${BUSINESS_CONFIG.domain}/blog/${post.slug}`,
    mainEntityOfPage: `${BUSINESS_CONFIG.domain}/blog/${post.slug}`,
    image: [imageUrl],
    datePublished: post.publishedAt
      ? new Date(post.publishedAt).toISOString()
      : undefined,
    dateModified: post.updatedAt
      ? new Date(post.updatedAt).toISOString()
      : post.publishedAt
        ? new Date(post.publishedAt).toISOString()
        : undefined,
    author: {
      "@type": "Organization",
      name: post.authorName || BUSINESS_CONFIG.name,
      url: BUSINESS_CONFIG.domain,
    },
    publisher: {
      "@id": `${BUSINESS_CONFIG.domain}/#organization`,
    },
    articleSection: post.categoryName || "Event Stories",
    inLanguage: "en-US",
  };
}
