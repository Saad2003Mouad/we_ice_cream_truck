/**
 * Seed the Settings table with real WE Ice Cream Truck business data (idempotent CLI script).
 * Run with: npx tsx scripts/seed-settings.ts
 */

import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

import { prisma } from "../src/lib/prisma";

const SETTINGS: Record<string, string> = {
  companyName: "WE Ice Cream Truck",
  businessHours: "Available 24 hours by reservation, 7 days a week",
  companyPhone: "781-824-7000",
  companyEmail: "info@weicecreamtruck.com",
  companyAddress: "38 Woodland Rd, Georgetown, MA 01833",

  // Pricing Rules: $2.00 per actual driving mile from Boston dispatch (ZIP 02108), 0 free miles
  serviceRadius: "0",
  travelFeePerMile: "2.00",
  taxRate: "0",

  // Booking
  bookingAutoApprove: "true",
  COMPANY_ZIP_CODE: "02108",

  // Brand
  logoUrl: "/images/we-icecream.jpg",
  faviconUrl: "/favicon.ico",

  // SEO
  seoTitle: "WE Ice Cream Truck - Premium Ice Cream Catering in Massachusetts",
  seoDescription:
    "Massachusetts' most trusted premium ice cream truck catering service. Available for birthdays, corporate events, weddings, and every celebration across all of Massachusetts starting at $210.",

  facebookUrl: "",
  instagramUrl: "",

  // AI Concierge
  aiAssistantName: "WE Ice Cream Truck AI Concierge",
  aiAssistantSystemPrompt:
    "You are the WE Ice Cream Truck AI Concierge — helpful, warm, and professional. Help customers choose between Truck and Sprinter Van packages (starting at $210 for Quick Scoop and $270 for Sweet Start), explain that travel is $2.00 per actual driving mile from our Boston dispatch (ZIP 02108) with 0 free miles, and guide them to /book. Phone: 781-824-7000. Email: info@weicecreamtruck.com.",
};

async function seedSettings() {
  console.log("Syncing WE Ice Cream Truck settings...");
  let upserted = 0;
  for (const [key, value] of Object.entries(SETTINGS)) {
    await prisma.setting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
    upserted++;
  }
  console.log(`Synced ${upserted} settings successfully.`);
}

seedSettings()
  .catch((err) => {
    console.error("Failed to seed settings:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
