import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendPushNotification } from "@/lib/services/pushNotify";
import { sendOwnerEventReminderEmail } from "@/lib/email";
import { getEventStartUtc } from "@/lib/event-time";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    // Query broad date window (+/- 1 day UTC) then filter exact NY startTime in code
    const windowStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const windowEnd = new Date(tomorrow.getTime() + 24 * 60 * 60 * 1000);

    const candidateBookings = await prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        eventDate: {
          gte: windowStart,
          lte: windowEnd,
        },
      },
      include: {
        customer: true,
        package: true,
        assignment: { include: { driver: { include: { user: true } } } },
      },
    });

    let reminderCount = 0;

    for (const b of candidateBookings) {
      const startUtc = getEventStartUtc(b.eventDate, b.startTime);
      if (startUtc < now || startUtc > tomorrow) continue;

      const hasReminder = await prisma.auditLog.findFirst({
        where: { bookingId: b.id, action: "REMINDER_24H_SENT" },
      });

      if (!hasReminder) {
        await sendPushNotification(
          {
            title: `Upcoming Event: #${b.bookingNumber}`,
            body: `Event for ${b.customer.firstName} is in less than 24 hours.`,
            url: `/admin/bookings/${b.id}`,
          },
          ["OWNER", "ADMIN"],
        );

        if (b.assignment?.driver?.user) {
          await sendPushNotification(
            {
              title: `Your next gig: #${b.bookingNumber}`,
              body: `You are assigned to an event in less than 24 hours at ${b.city}.`,
              url: `/admin/bookings/${b.id}`,
            },
            [],
            [b.assignment.driver.user.id],
          );
        }

        await sendOwnerEventReminderEmail(b).catch((err) =>
          console.error("[Reminder Email Error]", err),
        );

        await prisma.auditLog.create({
          data: {
            entityType: "BOOKING",
            entityId: b.id,
            bookingId: b.id,
            action: "REMINDER_24H_SENT",
            metadataJson: JSON.stringify({ sentAt: new Date().toISOString() }),
          },
        });

        reminderCount++;
      }
    }

    return NextResponse.json({ success: true, processed: reminderCount });
  } catch (error) {
    console.error("Reminder cron error:", error);
    return NextResponse.json(
      { success: false, error: "Cron failed" },
      { status: 500 },
    );
  }
}
