import { prisma } from "./prisma";
import { unstable_cache } from "next/cache";

export const DEFAULT_SETTINGS = {
  companyName: "WE Ice Cream Truck",
  companyAddress: "38 Woodland Rd, Georgetown, MA 01833",
  companyPhone: "781-824-7000",
  companyEmail: "info@weicecreamtruck.com",
  logoUrl: "/images/we-icecream.jpg",
  faviconUrl: "/favicon.ico",
  businessHours: "Available 24 hours by reservation, 7 days a week",
  serviceRadius: "0",
  travelFeePerMile: "2.00",
  taxRate: "0",
  seoTitle: "WE Ice Cream Truck - Premium Ice Cream Catering in Massachusetts",
  seoDescription:
    "Massachusetts' most trusted premium ice cream truck catering service starting at $210.",
  facebookUrl: "",
  instagramUrl: "",
  bookingAutoApprove: "true",
  aiAssistantName: "WE Ice Cream Truck AI Concierge",
  aiAssistantSystemPrompt:
    "You are the WE Ice Cream Truck AI Concierge — helpful, warm, and professional. Packages start at $210 (Quick Scoop Van) and $270 (Sweet Start Truck). Travel is $2.00 per actual driving mile from our Boston dispatch (ZIP 02108) with 0 free miles. Direct customers to /book.",
};

/**
 * Get all settings combined with defaults (cached for 1 hour).
 */
export const getSettings = unstable_cache(
  async (): Promise<typeof DEFAULT_SETTINGS> => {
    try {
      const records = await prisma.setting.findMany();
      const dict = records.reduce(
        (acc, curr) => {
          acc[curr.key] = curr.value;
          return acc;
        },
        {} as Record<string, string>,
      );

      return {
        ...DEFAULT_SETTINGS,
        ...dict,
      };
    } catch (error) {
      console.error("Failed to get settings:", error);
      return DEFAULT_SETTINGS;
    }
  },
  ["site-settings"],
  { revalidate: 3600, tags: ["settings"] },
);

/**
 * Get a specific setting value by key.
 */
export async function getSetting<K extends keyof typeof DEFAULT_SETTINGS>(
  key: K,
): Promise<string> {
  try {
    const record = await prisma.setting.findUnique({
      where: { key: key as string },
    });
    return record?.value ?? DEFAULT_SETTINGS[key];
  } catch (error) {
    console.error(`Failed to get setting ${key}:`, error);
    return DEFAULT_SETTINGS[key];
  }
}
