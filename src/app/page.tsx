import { Metadata } from "next";
import { constructMetadata } from "@/lib/seo";

import HeroSection from "@/components/home/HeroSection";
import TrustStats from "@/components/home/TrustStats";
import ServicesMarquee from "@/components/home/ServicesMarquee";
import BrandCarousel from "@/components/shared/BrandCarousel";
import HowItWorks from "@/components/home/HowItWorks";
import BlogSection from "@/components/home/BlogSection";
import PackagesPreview from "@/components/home/PackagesPreview";
import TestimonialsCarousel from "@/components/home/TestimonialsCarousel";
import CityMapSection from "@/components/home/CityMapSection";
import AIConciergeTeaser from "@/components/home/AIConciergeTeaser";
import FAQSection from "@/components/shared/FAQSection";
import FinalCTA from "@/components/home/FinalCTA";
import { getFAQSchema, safeJsonLd } from "@/lib/schema";

import { prisma } from "@/lib/prisma";

const HOME_FAQS = [
  {
    question: "How much does it cost to rent an ice cream truck in Massachusetts?",
    answer:
      "Catering packages start at $210 for our Quick Scoop Sprinter Van (30 servings, 40 minutes) and $270 for our Sweet Star Classic Ice Cream Truck (30 servings, 45 minutes), scaling up to $970 for Platinum Celebration (200 servings, 90 minutes). Extra servings are $4–$5 per guest depending on the package, plus a travel fee of $2.00 per actual driving mile from Boston (ZIP 02108) with 0 free miles.",
  },
  {
    question: "How is the travel fee calculated?",
    answer:
      "Travel is calculated at $2.00 per mile from our Boston dispatch base (ZIP 02108) using real driving road distance rather than straight-line distance, starting from mile 1 (0 free miles). Weekends (Saturday and Sunday) carry a $25 weekend scheduling fee.",
  },
  {
    question: "Do I have to pay online when submitting my booking?",
    answer:
      "No upfront online payment or deposit is required at checkout. After email OTP verification, your quoted total is locked and payment is settled in person at your event (Cash, Credit/Debit Card, or Check) or by invoice for corporate events.",
  },
  {
    question: "How quickly is my reservation confirmed?",
    answer:
      "Most single-location bookings placed at least 24 hours in advance are confirmed automatically when fleet capacity is open and added to our dispatch calendar immediately. Custom events (200+ guests), Simultaneous Multi-Vehicle requests, or high-demand/conflict slots are routed to Pending Review for coordinator confirmation.",
  },
  {
    question: "Can I modify or cancel my booking online?",
    answer:
      "Yes. Customers can sign in to the Customer Portal to update event times, addresses, or cancel reservations up to 48 hours before the scheduled start time. Changes within 48 hours can be handled directly by calling 781-824-7000.",
  },
  {
    question: "Where across Massachusetts does WE Ice Cream Truck operate?",
    answer:
      "We serve Boston and every town and city across Massachusetts—including Cambridge, Somerville, Worcester, Newton, Brookline, Quincy, Lowell, Georgetown, Cape Cod, and surrounding communities—7 days a week by reservation.",
  },
];

export const metadata: Metadata = constructMetadata({
  title: "Premium Ice Cream Truck Rental in Massachusetts",
  description:
    "Massachusetts' most trusted premium ice cream truck catering. Serving weddings, corporate events, and parties across all of MA. Book your unforgettable sweet moment today.",
});

export const revalidate = 300; // Cache for 5 minutes

export default async function HomePage() {
  let dbPackages: any[] = [];
  try {
    dbPackages = await prisma.package.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
    });
  } catch (err) {
    console.error("[Home] Failed to fetch packages:", err);
  }

  const formattedPackages = dbPackages.map((pkg) => {
    let featuresList: string[] = [];
    try {
      featuresList = pkg.features ? JSON.parse(pkg.features) : [];
    } catch { }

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

  const firstTruck = formattedPackages.find((p) => p.vehicleType === "TRUCK");
  const firstVan = formattedPackages.find((p) => p.vehicleType === "VAN");
  const featuredPackages = [firstTruck, firstVan].filter(Boolean);

  let recentPosts: any[] = [];
  try {
    recentPosts = await prisma.post.findMany({
      where: { status: "PUBLISHED", deletedAt: null },
      orderBy: { publishedAt: "desc" },
      take: 3,
      include: { category: true },
    });
  } catch (err) {
    console.error("[Home] Failed to fetch posts:", err);
  }

  const homeFaqSchema = getFAQSchema(HOME_FAQS);

  return (
    <div className="flex flex-col min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(homeFaqSchema) }}
      />
      {/* 
        Phase 4 Roadmap:
        1. Cinematic Hero
        2. Trust Stats Grid
        3. Dark Services Marquee
        4. How It Works Steps
        5. Image Gallery Strip
        6. Packages Preview (Dark)
        7. Testimonials Carousel
        8. Interactive MA Map
        9. AI Concierge Teaser
        10. AEO FAQ Section
        11. Cinematic Final CTA
      */}

      <HeroSection />
      <TrustStats />
      <ServicesMarquee />
      <BrandCarousel />
      <HowItWorks />
      <BlogSection posts={recentPosts} />
      <PackagesPreview featuredPackages={featuredPackages} />
      <TestimonialsCarousel />
      <CityMapSection />
      <AIConciergeTeaser />
      <FAQSection
        title="Frequently Asked Questions"
        subtitle="Clear, transparent answers about pricing, driving mileage, booking confirmation, and Massachusetts coverage."
        items={HOME_FAQS}
      />
      <FinalCTA />
    </div>
  );
}
