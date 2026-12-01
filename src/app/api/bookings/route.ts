import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BookingSchema } from "@/lib/validations";
import {
  sendBookingConfirmedEmail,
  sendBookingPendingReviewEmail,
  sendOwnerNewBookingEmail,
  sendOwnerRequiresApprovalEmail,
  sendCustomQuoteEmail,
} from "@/lib/email";
import { googleCalendarService } from "@/lib/google-calendar";
import {
  checkIpRateLimit,
  getClientIp,
  verifyAndConsumeOtp,
} from "@/lib/otp-guard";
import {
  BASE_LOCATION,
  geocodeAddress,
  isValidMACoordinate,
  routingProvider,
} from "@/lib/maps";
import { getSettings } from "@/lib/settings";
import {
  extractDateYMD,
  getEventStartUtc,
  isWeekendDate,
} from "@/lib/event-time";
import { checkAvailability } from "@/lib/availability";
import zipcodes from "zipcodes";

async function resolveCoordinates(
  lat?: number,
  lng?: number,
  zip?: string,
  address?: string,
  city?: string,
): Promise<{ lat: number; lng: number } | null> {
  if (
    typeof lat === "number" &&
    typeof lng === "number" &&
    isValidMACoordinate(lat, lng)
  ) {
    return { lat, lng };
  }
  if (zip && /^\d{5}$/.test(zip.trim())) {
    const lookup = zipcodes.lookup(zip.trim());
    if (lookup && isValidMACoordinate(lookup.latitude, lookup.longitude)) {
      return { lat: lookup.latitude, lng: lookup.longitude };
    }
  }
  const query = [address, city, "MA", zip].filter(Boolean).join(", ");
  if (query.trim().length >= 5) {
    const geo = await geocodeAddress(query);
    if (geo && isValidMACoordinate(geo.lat, geo.lng)) {
      return { lat: geo.lat, lng: geo.lng };
    }
  }
  return null;
}

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = checkIpRateLimit(`booking:${ip}`, 15, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many booking requests. Please try again shortly." },
        { status: 429 },
      );
    }

    const body = await req.json();
    const result = BookingSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid booking data", details: result.error.format() },
        { status: 400 },
      );
    }

    const {
      email,
      otp,
      name,
      phone,
      date,
      time,
      eventType,
      address,
      city,
      zip,
      packageId,
      extraGuests,
      extraTimeHalfHours,
      routingMode,
      address2,
      city2,
      zip2,
      lat,
      lng,
      lat2,
      lng2,
      totalAmount: clientQuotedAmount,
    } = result.data;

    // ─── 1. Validate Date & 24h Advance Policy BEFORE consuming OTP ───
    const ymd = extractDateYMD(date);
    const eventDateObj = new Date(`${ymd}T12:00:00.000Z`);
    const eventStartUtc = getEventStartUtc(ymd, time);
    const hoursUntilEvent =
      (eventStartUtc.getTime() - Date.now()) / (1000 * 60 * 60);

    if (hoursUntilEvent <= 24) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Sorry, online bookings must be placed at least 24 hours before the event start time. Please call 781-824-7000 for urgent requests.",
        },
        { status: 400 },
      );
    }

    // ─── 2. Lookup Package Strictly from Database ──────────────────
    const dbPackage = packageId
      ? await prisma.package.findFirst({
          where: {
            OR: [{ id: packageId }, { slug: packageId }],
            deletedAt: null,
            isActive: true,
          },
        })
      : null;

    if (packageId && !dbPackage) {
      return NextResponse.json(
        { error: "Selected package is invalid or no longer available." },
        { status: 400 },
      );
    }

    // ─── 3. Verify & Consume OTP Atomically (Zero bypasses) ─────────
    const otpVerification = await verifyAndConsumeOtp(email, otp, [
      "BOOKING_VERIFICATION",
      "BOOKING",
    ]);
    if (!otpVerification.ok) {
      return NextResponse.json(
        { error: otpVerification.error },
        { status: otpVerification.status },
      );
    }

    // ─── 4. Server-Side Driving Distance & Pricing Computation ─────
    const settings = await getSettings();
    const ratePerMile = parseFloat(settings.travelFeePerMile || "2.00") || 2.0;

    const coords1 = await resolveCoordinates(lat, lng, zip, address, city);
    const serverDistance = coords1
      ? Math.round(
          Math.min(
            await routingProvider.getDrivingDistanceMiles(
              BASE_LOCATION.lat,
              BASE_LOCATION.lng,
              coords1.lat,
              coords1.lng,
            ),
            200,
          ) * 10,
        ) / 10
      : 0;
    const serverDistanceFee = Math.round(serverDistance * ratePerMile * 100) / 100;

    const mode = routingMode || "SINGLE";
    let serverDistance2 = 0;
    let serverDistanceFee2 = 0;
    let serverRoutingFee = 0;
    let coords2: { lat: number; lng: number } | null = null;

    if (mode === "SEQUENTIAL" || mode === "SIMULTANEOUS") {
      serverRoutingFee = mode === "SEQUENTIAL" ? 50 : 200;
      coords2 = await resolveCoordinates(lat2, lng2, zip2, address2, city2);
      if (coords2) {
        const origin2Lat =
          mode === "SEQUENTIAL" && coords1 ? coords1.lat : BASE_LOCATION.lat;
        const origin2Lng =
          mode === "SEQUENTIAL" && coords1 ? coords1.lng : BASE_LOCATION.lng;
        serverDistance2 =
          Math.round(
            Math.min(
              await routingProvider.getDrivingDistanceMiles(
                origin2Lat,
                origin2Lng,
                coords2.lat,
                coords2.lng,
              ),
              200,
            ) * 10,
          ) / 10;
        serverDistanceFee2 = Math.round(serverDistance2 * ratePerMile * 100) / 100;
      }
    }

    const safeExtraGuests = Math.max(0, Math.floor(extraGuests || 0));
    const safeExtraHalfHours = Math.max(0, Math.floor(extraTimeHalfHours || 0));
    const durationMins =
      (dbPackage?.durationMins ?? 60) + safeExtraHalfHours * 30;
    const totalGuests = (dbPackage?.servings ?? 0) + safeExtraGuests;
    const pkgName = dbPackage?.name ?? "Custom Package";
    const isCustom = dbPackage?.serviceType === "CUSTOM";

    const serverBasePrice = dbPackage?.price ?? 0;
    const serverWeekendFee = isWeekendDate(ymd) ? 25 : 0;
    const serverExtraGuestFee =
      safeExtraGuests * (dbPackage?.extraGuestPrice ?? 5);
    const serverExtraTimeFee = safeExtraHalfHours * 35;

    const serverTotalAmount = isCustom
      ? 0
      : Math.round(
          (serverBasePrice +
            serverWeekendFee +
            serverExtraGuestFee +
            serverExtraTimeFee +
            serverDistanceFee +
            serverDistanceFee2 +
            serverRoutingFee) *
            100,
        ) / 100;

    const totalDistance =
      Math.round((serverDistance + serverDistance2) * 10) / 10;

    // ─── 5. Check Vehicle Availability & Auto-Approval Policy ──────
    const availability = await checkAvailability(
      ymd,
      time,
      durationMins,
      dbPackage?.serviceType || "TRUCK",
    );

    if (availability.blocked) {
      return NextResponse.json(
        {
          success: false,
          error:
            "That date/time window is currently unavailable for booking. Please select another time or call 781-824-7000.",
        },
        { status: 409 },
      );
    }

    let status = "CONFIRMED";
    let reviewReason = "";
    if (isCustom) {
      status = "PENDING_REVIEW";
      reviewReason = "Custom event package requires tailored coordinator review.";
    } else if (settings.bookingAutoApprove === "false") {
      status = "PENDING_REVIEW";
      reviewReason = "Bookings require manual review by our team.";
    } else if (!availability.available) {
      status = "PENDING_REVIEW";
      reviewReason =
        "Vehicle availability for this time slot requires dispatcher confirmation.";
    } else if (serverTotalAmount <= 500 && totalDistance > 30) {
      status = "PENDING_REVIEW";
      reviewReason =
        "Event distance exceeds 30 miles for orders under $500 and requires route review.";
    } else if (hoursUntilEvent <= 48) {
      status = "PENDING_REVIEW";
      reviewReason =
        "Short-notice booking (within 48 hours of event) requires quick team confirmation.";
    }

    // ─── 6. Create or Find Customer ────────────────────────────────
    const [firstName, ...lastNames] = name.trim().split(/\s+/);
    const lastName = lastNames.join(" ") || "Guest";
    const normalizedEmail = email.trim().toLowerCase();

    let customer = await prisma.customer.findFirst({
      where: { email: normalizedEmail },
    });

    if (!customer) {
      customer = await prisma.customer.create({
        data: {
          firstName,
          lastName,
          email: normalizedEmail,
          phone,
          address: address || null,
          city: city || null,
          zip: zip || null,
        },
      });
    } else {
      customer = await prisma.customer.update({
        where: { id: customer.id },
        data: {
          phone: customer.phone || phone,
          address: customer.address || address || null,
          city: customer.city || city || null,
          zip: customer.zip || zip || null,
        },
      });
    }

    // ─── 7. Create Booking, Optional Second Stop & Quote Snapshot ──
    const bookingNumber = `BK-${Math.floor(100000 + Math.random() * 900000)}`;
    const normalizedLocationMode =
      mode === "SEQUENTIAL"
        ? "SEQUENTIAL_STOPS"
        : mode === "SIMULTANEOUS"
          ? "SIMULTANEOUS_MULTI_VEHICLE"
          : "SINGLE_LOCATION";

    const booking = await prisma.booking.create({
      data: {
        bookingNumber,
        customerId: customer.id,
        packageId: dbPackage?.id || null,
        status,
        eventDate: eventDateObj,
        startTime: time,
        durationMins,
        address,
        city: city || "Selected Location",
        zip: zip || "",
        guests: totalGuests,
        eventType,
        notes: `Package: ${pkgName} | Routing: ${normalizedLocationMode}`,
        totalAmount: serverTotalAmount,
        additionalStops: coords2 || address2 ? 1 : 0,
        additionalStopsFee: serverRoutingFee,
        stops:
          coords2 || address2 || zip2
            ? {
                create: {
                  stopOrder: 2,
                  label: "Stop 2",
                  street: address2 || (zip2 ? `ZIP: ${zip2}` : "Secondary Stop"),
                  city: city2 || "Massachusetts",
                  state: "MA",
                  zipCode: zip2 || "",
                  latitude: coords2?.lat ?? null,
                  longitude: coords2?.lng ?? null,
                },
              }
            : undefined,
      },
      include: {
        customer: true,
        package: true,
        vehicle: true,
        stops: { orderBy: { stopOrder: "asc" } },
      },
    });

    await prisma.quote.create({
      data: {
        bookingId: booking.id,
        basePrice: serverBasePrice,
        distanceMiles: totalDistance,
        travelFee: serverDistanceFee + serverDistanceFee2,
        overtimeFee: serverExtraTimeFee,
        totalAmount: serverTotalAmount,
        snapshotJson: JSON.stringify({
          packageId: dbPackage?.id ?? packageId,
          packageName: pkgName,
          packagePrice: serverBasePrice,
          includedGuests: dbPackage?.servings ?? 0,
          includedServiceMins: dbPackage?.durationMins ?? 0,
          distanceMiles: serverDistance,
          distanceMiles2: serverDistance2,
          totalDistanceMiles: totalDistance,
          travelFee: serverDistanceFee,
          distanceFee2: serverDistanceFee2,
          weekendFee: serverWeekendFee,
          additionalGuests: safeExtraGuests,
          additionalGuestsFee: serverExtraGuestFee,
          extraGuestPrice: dbPackage?.extraGuestPrice ?? 5,
          extraGuestFee: serverExtraGuestFee,
          extraTimeFee: serverExtraTimeFee,
          additionalServiceMins: safeExtraHalfHours * 30,
          routingFee: serverRoutingFee,
          additionalStopsFee: serverRoutingFee,
          routingMode: mode,
          estimatedTotal: serverTotalAmount,
          clientQuotedAmount,
        }),
      },
    });

    // ─── 8. Sync Google Calendar Immediately When Confirmed ─────────
    if (status === "CONFIRMED") {
      try {
        await googleCalendarService.createBookingEvent(booking as any);
      } catch (calErr) {
        console.error(
          "[Google Calendar] Failed to create event during booking checkout:",
          calErr,
        );
      }
    }

    // ─── 9. Send Notification Emails ───────────────────────────────
    try {
      if (isCustom) {
        await sendCustomQuoteEmail(
          normalizedEmail,
          firstName,
          bookingNumber,
          booking.id,
        );
      } else if (status === "PENDING_REVIEW") {
        await sendBookingPendingReviewEmail(
          normalizedEmail,
          firstName,
          bookingNumber,
          reviewReason,
          booking.id,
        );
      } else {
        await sendBookingConfirmedEmail(
          normalizedEmail,
          firstName,
          bookingNumber,
          { packageName: pkgName, totalAmount: serverTotalAmount },
          booking.id,
        );
      }
    } catch (customerEmailError) {
      console.error(
        "[BOOKING] Customer notification email failed:",
        customerEmailError,
      );
    }

    try {
      if (isCustom || status === "PENDING_REVIEW") {
        await sendOwnerRequiresApprovalEmail(booking);
      } else {
        await sendOwnerNewBookingEmail(booking);
      }
    } catch (ownerEmailError) {
      console.error(
        "[BOOKING] Owner notification email failed:",
        ownerEmailError,
      );
    }

    return NextResponse.json({
      success: true,
      bookingNumber,
      status,
      totalAmount: serverTotalAmount,
    });
  } catch (error) {
    console.error("[BOOKING] Error:", error);
    return NextResponse.json(
      { error: "Failed to create booking" },
      { status: 500 },
    );
  }
}
