import { prisma } from "./prisma";
import { extractDateYMD, getEventStartUtc, parseTimeTo24h } from "./event-time";

export async function checkAvailability(
  date: string,
  startTime: string,
  durationMins: number,
  vehicleType: string,
  excludeBookingId?: string,
) {
  const normalizedType =
    vehicleType === "TRUCK" || vehicleType === "VAN" ? vehicleType : undefined;

  const vehicles = await prisma.vehicle.findMany({
    where: {
      ...(normalizedType ? { type: normalizedType } : {}),
      status: { not: "MAINTENANCE" },
      deletedAt: null,
    },
  });

  if (vehicles.length === 0) return { available: false, vehicles: [], blocked: false };

  const ymd = extractDateYMD(date);
  const dayStart = new Date(`${ymd}T00:00:00.000Z`);
  const dayEnd = new Date(`${ymd}T23:59:59.999Z`);
  const reqStartUtc = getEventStartUtc(ymd, startTime);
  const reqEndUtc = new Date(
    reqStartUtc.getTime() + ((durationMins || 60) + 60) * 60 * 1000,
  );

  // Check manual availability blocks
  const blocks = await prisma.availabilityBlock.findMany({
    where: {
      vehicleId: { in: vehicles.map((v) => v.id) },
      startsAt: { lte: reqEndUtc },
      endsAt: { gte: reqStartUtc },
    },
  });

  // Check existing active bookings on that date
  const bookingsOnDate = await prisma.booking.findMany({
    where: {
      id: excludeBookingId ? { not: excludeBookingId } : undefined,
      eventDate: { gte: dayStart, lte: dayEnd },
      status: {
        in: [
          "CONFIRMED",
          "APPROVED",
          "PENDING",
          "PENDING_PAYMENT",
          "PENDING_REVIEW",
        ],
      },
    },
    include: {
      assignment: { select: { vehicleId: true } },
    },
  });

  const { hours: reqH, minutes: reqM } = parseTimeTo24h(startTime);
  const reqStartMins = reqH * 60 + reqM;
  const reqEndMins = reqStartMins + (durationMins || 60) + 60; // 60 min travel/turnaround buffer

  const availableVehicles = vehicles.filter((v) => {
    const hasBlock = blocks.some((bl) => bl.vehicleId === v.id);
    if (hasBlock) return false;

    const vBookings = bookingsOnDate.filter(
      (b) => b.vehicleId === v.id || b.assignment?.vehicleId === v.id,
    );

    for (const b of vBookings) {
      const { hours: bH, minutes: bM } = parseTimeTo24h(b.startTime);
      const bStartMins = bH * 60 + bM;
      const bEndMins = bStartMins + (b.durationMins || 60) + 60;

      if (reqStartMins < bEndMins && reqEndMins > bStartMins) {
        return false;
      }
    }
    return true;
  });

  // If total active bookings across the entire day/slot exceeds total active vehicles
  // even when bookings aren't yet assigned to a specific vehicleId
  const overlappingTotal = bookingsOnDate.filter((b) => {
    const { hours: bH, minutes: bM } = parseTimeTo24h(b.startTime);
    const bStartMins = bH * 60 + bM;
    const bEndMins = bStartMins + (b.durationMins || 60) + 60;
    return reqStartMins < bEndMins && reqEndMins > bStartMins;
  }).length;

  const hasCapacity =
    availableVehicles.length > 0 && overlappingTotal < vehicles.length;

  return {
    available: hasCapacity,
    vehicles: availableVehicles,
    blocked: blocks.length >= vehicles.length,
  };
}
