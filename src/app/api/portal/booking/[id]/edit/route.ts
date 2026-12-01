import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendPushNotification } from "@/lib/services/pushNotify";
import { sendOwnerRequiresApprovalEmail } from "@/lib/email";
import { googleCalendarService } from "@/lib/google-calendar";
import {
  extractDateYMD,
  getEventStartUtc,
  isWeekendDate,
} from "@/lib/event-time";
import { z } from "zod";

const EditBookingSchema = z.object({
  eventDate: z.string().optional(),
  startTime: z.string().trim().min(1).max(30).optional(),
  notes: z.string().max(1000).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const rawBody = await req.json();
    const parsed = EditBookingSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload" },
        { status: 400 },
      );
    }

    const booking = await prisma.booking.findUnique({
      where: { id },
      include: { customer: true, package: true },
    });

    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    if (booking.customerId !== (session.user as { id?: string }).id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const allowedStatuses = ["PENDING", "PENDING_REVIEW", "CONFIRMED"];
    if (!allowedStatuses.includes(booking.status)) {
      return NextResponse.json(
        { error: "This booking cannot be edited at this stage." },
        { status: 400 },
      );
    }

    // Check 48 hour rule using true Eastern Time event start
    const now = new Date();
    const currentStartUtc = getEventStartUtc(
      booking.eventDate,
      booking.startTime,
    );
    const hoursUntilEvent =
      (currentStartUtc.getTime() - now.getTime()) / (1000 * 60 * 60);

    if (hoursUntilEvent <= 48) {
      return NextResponse.json(
        {
          error:
            "Bookings cannot be edited less than 48 hours before the event.",
        },
        { status: 400 },
      );
    }

    const dataToUpdate: Record<string, unknown> = {};
    if (parsed.data.eventDate !== undefined) {
      const dCheck = new Date(parsed.data.eventDate);
      if (Number.isNaN(dCheck.getTime())) {
        return NextResponse.json(
          { error: "Invalid event date format." },
          { status: 400 },
        );
      }
      const newYmd = extractDateYMD(parsed.data.eventDate);
      dataToUpdate.eventDate = new Date(`${newYmd}T12:00:00.000Z`);
    }
    if (parsed.data.startTime !== undefined) {
      dataToUpdate.startTime = parsed.data.startTime;
    }
    if (parsed.data.notes !== undefined) {
      dataToUpdate.notes = parsed.data.notes;
    }

    if (Object.keys(dataToUpdate).length === 0) {
      return NextResponse.json(
        { success: false, error: "No valid fields to update" },
        { status: 400 },
      );
    }

    // Validate resulting date+time is not in the past or < 24h away
    const targetDate =
      (dataToUpdate.eventDate as Date | undefined) || booking.eventDate;
    const targetTime =
      (dataToUpdate.startTime as string | undefined) || booking.startTime;
    const newStartUtc = getEventStartUtc(targetDate, targetTime);
    if ((newStartUtc.getTime() - now.getTime()) / (1000 * 60 * 60) <= 24) {
      return NextResponse.json(
        {
          error:
            "Rescheduled event must be at least 24 hours in the future.",
        },
        { status: 400 },
      );
    }

    // Moving date requires review if weekday <-> weekend fee or schedule changed
    const movedWeekendStatus =
      dataToUpdate.eventDate !== undefined &&
      isWeekendDate(dataToUpdate.eventDate as Date) !==
        isWeekendDate(booking.eventDate);

    if (dataToUpdate.eventDate || dataToUpdate.startTime || movedWeekendStatus) {
      dataToUpdate.status = "PENDING_REVIEW";
    }

    const updatedBooking = await prisma.booking.update({
      where: { id },
      data: dataToUpdate,
      include: { customer: true, package: true },
    });

    await prisma.auditLog.create({
      data: {
        entityType: "BOOKING",
        entityId: id,
        bookingId: id,
        action: "EDITED_BY_CUSTOMER",
        metadataJson: JSON.stringify(dataToUpdate),
        actorId: (session.user as { id?: string }).id,
      },
    });

    // Keep Google Calendar in sync
    try {
      if (updatedBooking.status === "PENDING_REVIEW" && updatedBooking.googleEventId) {
        await googleCalendarService.deleteBookingEvent(updatedBooking.googleEventId);
        await prisma.booking.update({
          where: { id },
          data: { googleEventId: null },
        });
      } else if (updatedBooking.status === "CONFIRMED") {
        if (updatedBooking.googleEventId) {
          await googleCalendarService.updateBookingEvent(updatedBooking as any);
        }
      }
    } catch (calErr) {
      console.error("[Calendar] Failed during customer edit:", calErr);
    }

    await sendPushNotification({
      title: "Booking Edited by Customer",
      body: `${booking.customer.firstName} updated booking #${booking.bookingNumber}.`,
      url: `/admin/bookings/${booking.id}`,
    });

    if (updatedBooking.status === "PENDING_REVIEW") {
      await sendOwnerRequiresApprovalEmail(updatedBooking).catch(console.error);
    }

    return NextResponse.json({ success: true, data: updatedBooking });
  } catch (error) {
    console.error("Booking edit error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update booking details" },
      { status: 500 },
    );
  }
}
