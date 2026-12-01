import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { BASE_LOCATION, routingProvider, isValidMACoordinate } from "@/lib/maps";
import zipcodes from "zipcodes";

export interface CalculatePriceParams {
  packageSlug: string;
  guestCount: number;
  eventZipCode: string;
  extraHours: number;
}

export const PricingService = {
  async calculatePrice(params: CalculatePriceParams) {
    try {
      const pkg = await prisma.package.findUnique({
        where: { slug: params.packageSlug },
      });
      if (!pkg) throw new Error("Package not found");

      const settings = await getSettings();
      const FREE_MILES = 0; // No free miles: $2.00 per driving mile from dispatch
      const COST_PER_MILE = parseFloat(settings.travelFeePerMile || "2.00") || 2.0;

      let distanceMiles = 0;
      const lookup = zipcodes.lookup(params.eventZipCode);
      if (lookup && isValidMACoordinate(lookup.latitude, lookup.longitude)) {
        distanceMiles = await routingProvider.getDrivingDistanceMiles(
          BASE_LOCATION.lat,
          BASE_LOCATION.lng,
          lookup.latitude,
          lookup.longitude,
        );
      }

      const basePrice = pkg.price;
      const extraGuestsCost =
        params.guestCount > pkg.servings
          ? (params.guestCount - pkg.servings) * pkg.extraGuestPrice
          : 0;

      const safeMiles = Math.round(Math.min(distanceMiles, 200) * 10) / 10;
      const travelFee =
        safeMiles > FREE_MILES ? (safeMiles - FREE_MILES) * COST_PER_MILE : 0;

      // $35 per 30-minute block ($70/hr) consistent with platform pricing
      const overtimeFee = Math.max(0, params.extraHours) * 70;
      const subtotal = basePrice + extraGuestsCost + travelFee + overtimeFee;

      return {
        success: true,
        breakdown: {
          basePrice,
          extraGuestsCost,
          travelFee: Math.round(travelFee * 100) / 100,
          overtimeFee,
          subtotal: Math.round(subtotal * 100) / 100,
          distanceMiles: safeMiles,
          freeMiles: FREE_MILES,
          costPerMile: COST_PER_MILE,
        },
      };
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Pricing failed";
      console.error("[PricingService] Error:", error);
      return { success: false, error: msg };
    }
  },
};
