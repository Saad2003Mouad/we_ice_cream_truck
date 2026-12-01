import { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { constructMetadata } from "@/lib/seo";
import { getFAQSchema, getOfferCatalogSchema, safeJsonLd } from "@/lib/schema";
import FAQSection from "@/components/shared/FAQSection";
import PackagesClient from "./PackagesClient";

export const revalidate = 300;

export const metadata: Metadata = constructMetadata({
  title: "Ice Cream Truck Packages & Transparent Pricing",
  description:
    "Compare WE Ice Cream Truck packages in Massachusetts: Sprinter Vans starting at $210 and Classic Ice Cream Trucks starting at $270, plus $2.00 per actual driving mile.",
  url: "/packages",
});

const PACKAGE_FAQS = [
  {
    question: "What is the difference between Ice Cream Truck and Sprinter Van packages?",
    answer:
      "Classic Ice Cream Truck packages ($270–$970) deliver the nostalgic full-size truck window service with music and 45–90 minute service durations. Sprinter Van packages ($210–$845) provide agile neighborhood and tight-driveway access across Greater Boston and all of Massachusetts.",
  },
  {
    question: "How is travel calculated on the quote calculator?",
    answer:
      "Every booking calculates real turn-by-turn road driving distance from Boston (ZIP 02108) to your venue at $2.00 per mile starting from mile 1 (0 free miles). Optional extras include a $25 weekend fee, $35 per additional 30 minutes, $50 for Sequential 2-stop routing, or $200 for Simultaneous 2-vehicle service.",
  },
  {
    question: "What happens if we have more guests than the package servings?",
    answer:
      "You can add extra guests during checkout or at your event at $5 per guest on most packages ($4 per guest on Big Smile and Signature Experience van tiers). For 200+ guests, select Custom Events for a tailored quote.",
  },
];

export default async function PackagesPage() {
  let dbPackages: any[] = [];
  try {
    dbPackages = await prisma.package.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
    });
  } catch (err) {
    console.error("[Packages] Failed to fetch packages:", err);
  }

  const formattedPackages = dbPackages.map((pkg) => {
    let featuresList: string[] = [];
    try {
      featuresList = pkg.features ? JSON.parse(pkg.features) : [];
    } catch {
      // fallback
    }

    const durationHrs = Math.floor(pkg.durationMins / 60);
    const durationMinsRem = pkg.durationMins % 60;
    const durationLabel =
      pkg.durationMins === 0
        ? "Custom Duration"
        : (durationHrs > 0 ? `${durationHrs}h ` : "") +
        (durationMinsRem > 0 ? `${durationMinsRem}m` : "") +
        " Service";

    return {
      id: pkg.id,
      slug: pkg.slug,
      name: pkg.name,
      tagline: pkg.description || "The perfect ice cream experience",
      description: pkg.description || "",
      imageUrl: pkg.imageUrl,
      vehicleType: pkg.serviceType,
      vehicleLabel:
        pkg.serviceType === "TRUCK"
          ? "Ice Cream Truck"
          : pkg.serviceType === "VAN"
            ? "Premium Van"
            : "Custom",
      servings: pkg.servings,
      price: pkg.price,
      extraGuestPrice: pkg.extraGuestPrice ?? 5,
      durationMins: pkg.durationMins,
      durationLabel: durationLabel.trim(),
      badge: pkg.badge,
      badgeVariant:
        pkg.badge === "Most Popular" || pkg.badge?.includes("Value")
          ? "coral"
          : pkg.badge === "Corporate Choice" || pkg.badge?.includes("Luxury")
            ? "gold"
            : "mint",
      features: featuresList,
      isPopular: pkg.badge === "Most Popular",
      isCustom: pkg.serviceType === "CUSTOM",
      sortOrder: pkg.sortOrder,
    };
  });

  const truckPackages = formattedPackages.filter(
    (p) => p.vehicleType === "TRUCK",
  );
  const vanPackages = formattedPackages.filter((p) => p.vehicleType === "VAN");
  const customPackages = formattedPackages.filter(
    (p) => p.vehicleType === "CUSTOM",
  );

  const catalogSchema = getOfferCatalogSchema(formattedPackages);
  const faqSchema = getFAQSchema(PACKAGE_FAQS);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(catalogSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqSchema) }}
      />
      <PackagesClient
        truckPackages={truckPackages}
        vanPackages={vanPackages}
        customPackages={customPackages}
      />
      <FAQSection
        title="Package & Pricing Questions"
        subtitle="Everything included in our Ice Cream Truck and Sprinter Van catering tiers."
        items={PACKAGE_FAQS}
        className="pt-8 pb-24"
      />
    </>
  );
}
