import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextRequest } from "next/server";
import { sendPushNotification } from "@/lib/services/pushNotify";
import { sendBookingCancelledEmail } from "@/lib/email";
import { googleCalendarService } from "@/lib/google-calendar";
import { getEventStartUtc } from "@/lib/event-time";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const booking = await prisma.booking.findUnique({
    where: { id },
    include: { customer: true },
  });

  if (!booking) {
    return Response.json({ error: "Booking not found" }, { status: 404 });
  }

  if (booking.customerId !== (session.user as { id?: string }).id) {
    return Response.json({ error: "Unauthorized" }, { status: 403 });
  }

  const allowedStatuses = ["PENDING", "PENDING_REVIEW", "CONFIRMED"];
  if (!allowedStatuses.includes(booking.status)) {
    return Response.json(
      { error: "This booking cannot be cancelled." },
      { status: 400 },
    );
  }

  // Check 48 hour rule using true Eastern Time event start
  const now = new Date();
  const eventStartUtc = getEventStartUtc(booking.eventDate, booking.startTime);
  const hoursUntilEvent =
    (eventStartUtc.getTime() - now.getTime()) / (1000 * 60 * 60);

  if (hoursUntilEvent <= 48) {
    return Response.json(
      {
        error:
          "Bookings cannot be cancelled less than 48 hours before the event.",
      },
      { status: 400 },
    );
  }

  await prisma.booking.update({
    where: { id },
    data: {
      status: "CANCELLED",
      googleEventId: null,
    },
  });

  if (booking.googleEventId) {
    try {
      await googleCalendarService.deleteBookingEvent(booking.googleEventId);
    } catch (calErr) {
      console.error("[Google Calendar] Cancel delete error:", calErr);
    }
  }

  await prisma.auditLog.create({
    data: {
      entityType: "BOOKING",
      entityId: id,
      bookingId: id,
      action: "CANCELLED_BY_CUSTOMER",
      metadataJson: JSON.stringify({
        reason: "Customer initiated cancellation",
      }),
      actorId: (session.user as { id?: string }).id,
    },
  });

  if (booking.customer?.email) {
    await sendBookingCancelledEmail(
      booking.customer.email,
      booking.customer.firstName,
      booking.bookingNumber,
      booking.id,
    ).catch(console.error);
  }

  await sendPushNotification({
    title: "Booking Cancelled by Customer",
    body: `Booking #${booking.bookingNumber} was cancelled by ${booking.customer.firstName}.`,
    url: `/admin/bookings/${booking.id}`,
  });

  return Response.json({ success: true });
}
