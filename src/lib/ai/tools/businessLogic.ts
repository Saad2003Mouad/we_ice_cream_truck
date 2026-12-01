import { prisma } from "@/lib/prisma";
import { menuItems } from "@/data/menu";

export async function getPackages() {
  return await prisma.package.findMany({
    where: { isActive: true, deletedAt: null },
    orderBy: { sortOrder: "asc" },
  });
}

export async function getAvailableSlots(date: string) {
  const targetDate = new Date(`${date.split("T")[0]}T00:00:00.000Z`);
  const endOfDay = new Date(`${date.split("T")[0]}T23:59:59.999Z`);

  const bookings = await prisma.booking.count({
    where: {
      eventDate: { gte: targetDate, lte: endOfDay },
      status: { in: ["CONFIRMED", "APPROVED", "PENDING", "PENDING_REVIEW"] },
    },
  });

  const totalVehicles = await prisma.vehicle.count({
    where: { status: { not: "MAINTENANCE" }, deletedAt: null },
  });

  return {
    date,
    bookedCount: bookings,
    availableSlots: Math.max(0, totalVehicles - bookings),
    isAvailable: bookings < totalVehicles,
  };
}

export const checkAvailability = getAvailableSlots;

export async function checkConflicts(date: string) {
  const targetDate = new Date(`${date.split("T")[0]}T00:00:00.000Z`);
  const endOfDay = new Date(`${date.split("T")[0]}T23:59:59.999Z`);
  const conflicts = await prisma.booking.findMany({
    where: {
      eventDate: { gte: targetDate, lte: endOfDay },
      status: { in: ["CONFIRMED", "APPROVED", "PENDING", "PENDING_REVIEW"] },
    },
  });

  return conflicts.map((c) => ({
    bookingId: c.id,
    startTime: c.startTime,
    durationMins: c.durationMins,
  }));
}

export const detectScheduleConflicts = checkConflicts;

export function getMenu(category?: string) {
  if (!category) return menuItems;
  const q = category.toLowerCase();
  return menuItems.filter(
    (item) =>
      item.category.toLowerCase().includes(q) ||
      item.brand.toLowerCase().includes(q) ||
      item.dietary.some((d) => d.toLowerCase().includes(q)) ||
      item.name.toLowerCase().includes(q),
  );
}

export async function estimatePrice(guests: number, packageId: string) {
  const pkg = await prisma.package.findFirst({
    where: { OR: [{ id: packageId }, { slug: packageId }], deletedAt: null },
  });
  if (!pkg) return { error: "Package not found" };

  const extraGuests = Math.max(0, guests - pkg.servings);
  const perExtraGuest = pkg.extraGuestPrice ?? 5;
  const totalPrice = pkg.price + extraGuests * perExtraGuest;

  return {
    packageName: pkg.name,
    basePrice: pkg.price,
    includedGuests: pkg.servings,
    extraGuests,
    extraFee: extraGuests * perExtraGuest,
    totalEstimate: totalPrice,
    note: "Excludes $2.00/mi driving travel fee from Boston 02108 and optional $25 weekend surcharge.",
  };
}
