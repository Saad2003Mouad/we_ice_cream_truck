import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  sendBookingApprovedEmail,
  sendBookingRejectedEmail,
  sendBookingPendingReviewEmail,
  sendBookingCancelledEmail,
  sendGoogleReviewRequestEmail,
} from "@/lib/email";
import {
  getSessionUser,
  hasPermission,
  unauthenticated,
  unauthorized,
} from "@/lib/rbac";
import { googleCalendarService } from "@/lib/google-calendar";
import { getEventStartUtc } from "@/lib/event-time";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = [
  "PENDING",
  "PENDING_PAYMENT",
  "PENDING_REVIEW",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "REJECTED",
] as const;

const StatusPatchSchema = z.object({
  status: z.enum(ALLOWED_STATUSES),
  internalNote: z.string().max(2000).optional(),
  customPrice: z.union([z.number(), z.string()]).optional(),
  customerNotes: z.string().max(2000).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getSessionUser(req);
    if (!user) return unauthenticated();

    const { id } = await params;
    const rawBody = await req.json();
    const parsed = StatusPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid status payload" },
        { status: 400 },
      );
    }

    const { status, internalNote, customPrice, customerNotes } = parsed.data;

    if (status === "CONFIRMED") {
      if (!hasPermission(user.role, "bookings.approve", user.permissions)) {
        return unauthorized();
      }
    } else if (status === "REJECTED") {
      if (!hasPermission(user.role, "bookings.reject", user.permissions)) {
        return unauthorized();
      }
    } else {
      if (!hasPermission(user.role, "bookings.update", user.permissions)) {
        return unauthorized();
      }
    }

    const existingBooking = await prisma.booking.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!existingBooking) {
      return NextResponse.json(
        { success: false, error: "Booking not found" },
        { status: 404 },
      );
    }

    const updateData: Record<string, unknown> = { status };
    if (internalNote !== undefined) updateData.internalNote = internalNote;
    if (customerNotes !== undefined) updateData.notes = customerNotes;

    if (customPrice !== undefined && status === "CONFIRMED") {
      const priceNum =
        typeof customPrice === "number" ? customPrice : parseFloat(customPrice);
      if (Number.isNaN(priceNum) || priceNum < 0) {
        return NextResponse.json(
          { success: false, error: "Invalid custom price" },
          { status: 400 },
        );
      }
      updateData.totalAmount = priceNum;

      await prisma.bookingItem.updateMany({
        where: { bookingId: id, lineType: "PACKAGE" },
        data: { unitPrice: priceNum, totalPrice: priceNum },
      });

      const existingQuote = await prisma.quote.findUnique({
        where: { bookingId: id },
      });
      if (existingQuote) {
        let snap: Record<string, unknown> = {};
        try {
          snap = JSON.parse(existingQuote.snapshotJson);
        } catch {}
        snap.packagePrice = priceNum;
        snap.estimatedTotal = priceNum;

        await prisma.quote.update({
          where: { bookingId: id },
          data: {
            basePrice: priceNum,
            totalAmount: priceNum,
            snapshotJson: JSON.stringify(snap),
          },
        });
      }
    }

    const booking = await prisma.booking.update({
      where: { id },
      data: updateData,
      include: {
        customer: true,
        package: true,
        quote: true,
        stops: { orderBy: { stopOrder: "asc" } },
      },
    });

    await prisma.auditLog.create({
      data: {
        entityType: "BOOKING",
        entityId: booking.id,
        bookingId: booking.id,
        action: `STATUS_CHANGED_TO_${status}`,
        metadataJson: JSON.stringify({
          previousStatus: existingBooking.status,
          newStatus: status,
          internalNote,
        }),
        actorId: user.id,
      },
    });

    const siteUrl = (
      process.env.NEXT_PUBLIC_SITE_URL || "https://weicecreamtruck.com"
    ).replace(/\/+$/, "");

    try {
      if (status === "CONFIRMED" && booking.customer?.email) {
        const portalUrl = `${siteUrl}/portal/booking/${booking.id}`;
        await sendBookingApprovedEmail(
          booking.customer.email,
          booking.customer.firstName,
          booking.bookingNumber,
          portalUrl,
          booking.totalAmount.toFixed(2),
          booking.id,
        );
      } else if (status === "REJECTED" && booking.customer?.email) {
        await sendBookingRejectedEmail(
          booking.customer.email,
          booking.customer.firstName,
          booking.bookingNumber,
          internalNote ||
            "Unfortunately, we're unable to approve this request as submitted.",
          booking.id,
        );
      } else if (status === "CANCELLED" && booking.customer?.email) {
        await sendBookingCancelledEmail(
          booking.customer.email,
          booking.customer.firstName,
          booking.bookingNumber,
          booking.id,
        );
      } else if (
        (status === "PENDING_REVIEW" || status === "PENDING") &&
        booking.customer?.email
      ) {
        await sendBookingPendingReviewEmail(
          booking.customer.email,
          booking.customer.firstName,
          booking.bookingNumber,
          internalNote ||
            "Your request is under review by our team and needs a quick confirmation before we finalize it.",
          booking.id,
        );
      } else if (status === "COMPLETED") {
        // Send immediately ONLY if event ended >= 24h ago; future ones handled by /api/cron/auto-complete
        const hasReviewLog = await prisma.auditLog.findFirst({
          where: { bookingId: booking.id, action: "REVIEW_REQUEST_SENT" },
        });
        if (!hasReviewLog && booking.customer?.email) {
          const startUtc = getEventStartUtc(booking.eventDate, booking.startTime);
          const reviewReadyAt =
            startUtc.getTime() +
            (booking.durationMins || 60) * 60 * 1000 +
            24 * 60 * 60 * 1000;
          if (Date.now() >= reviewReadyAt) {
            const sent = await sendGoogleReviewRequestEmail({
              id: booking.id,
              bookingNumber: booking.bookingNumber,
              eventDate: booking.eventDate,
              eventType: booking.eventType,
              customer: {
                firstName: booking.customer.firstName,
                lastName: booking.customer.lastName,
                email: booking.customer.email,
              },
              package: booking.package ? { name: booking.package.name } : null,
            });
            if (sent) {
              await prisma.auditLog.create({
                data: {
                  entityType: "BOOKING",
                  entityId: booking.id,
                  bookingId: booking.id,
                  action: "REVIEW_REQUEST_SENT",
                  metadataJson: JSON.stringify({
                    sentAt: new Date().toISOString(),
                    trigger: "STATUS_COMPLETED",
                    customerEmail: booking.customer.email,
                  }),
                },
              });
            }
          }
        }
      }
    } catch (emailErr) {
      console.error("[Email Dispatch Error inside Status Update]", emailErr);
    }

    // Google Calendar Sync
    try {
      if (status === "CONFIRMED") {
        const bookingForCal = await prisma.booking.findUnique({
          where: { id },
          include: { customer: true, package: true },
        });
        if (bookingForCal) {
          if (bookingForCal.googleEventId) {
            await googleCalendarService.updateBookingEvent(bookingForCal as any);
          } else {
            await googleCalendarService.createBookingEvent(bookingForCal as any);
          }
        }
      } else if (status === "CANCELLED" || status === "REJECTED") {
        if (booking.googleEventId) {
          await googleCalendarService.deleteBookingEvent(booking.googleEventId);
          await prisma.booking.update({
            where: { id },
            data: { googleEventId: null },
          });
        }
      }
    } catch (gcalErr) {
      console.error("[Google Calendar Sync Error]", gcalErr);
    }

    return NextResponse.json({ success: true, data: booking });
  } catch (error) {
    console.error("Booking status update error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update status" },
      { status: 500 },
    );
  }
}
