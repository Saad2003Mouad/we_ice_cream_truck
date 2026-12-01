import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEventStartUtc } from "@/lib/event-time";
import { sendGoogleReviewRequestEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = new Date();

    // 1. Auto-complete any CONFIRMED booking whose true Eastern Time end has passed
    const confirmedBookings = await prisma.booking.findMany({
      where: { status: "CONFIRMED" },
      select: {
        id: true,
        eventDate: true,
        startTime: true,
        durationMins: true,
        bookingNumber: true,
      },
    });

    let completedCount = 0;
    for (const b of confirmedBookings) {
      const startUtc = getEventStartUtc(b.eventDate, b.startTime);
      const eventEndTime = new Date(
        startUtc.getTime() + (b.durationMins || 60) * 60 * 1000,
      );
      if (eventEndTime < now) {
        await prisma.booking.update({
          where: { id: b.id },
          data: { status: "COMPLETED" },
        });

        await prisma.auditLog.create({
          data: {
            entityType: "BOOKING",
            entityId: b.id,
            bookingId: b.id,
            action: "AUTO_COMPLETED",
            metadataJson: JSON.stringify({
              eventEndTime: eventEndTime.toISOString(),
              trigger: "CRON",
            }),
          },
        });
        completedCount++;
      }
    }

    // 2. Send post-event Google Review request 24h+ after COMPLETED events (idempotent via AuditLog)
    const completedBookings = await prisma.booking.findMany({
      where: { status: "COMPLETED" },
      include: {
        customer: true,
        package: { select: { name: true } },
      },
    });

    let reviewEmailsSent = 0;
    for (const b of completedBookings) {
      if (!b.customer?.email) continue;
      const startUtc = getEventStartUtc(b.eventDate, b.startTime);
      const reviewWindowStart = new Date(
        startUtc.getTime() +
          (b.durationMins || 60) * 60 * 1000 +
          24 * 60 * 60 * 1000,
      );
      if (reviewWindowStart > now) continue;

      const alreadySent = await prisma.auditLog.findFirst({
        where: { bookingId: b.id, action: "REVIEW_REQUEST_SENT" },
      });
      if (alreadySent) continue;

      const sent = await sendGoogleReviewRequestEmail({
        id: b.id,
        bookingNumber: b.bookingNumber,
        eventDate: b.eventDate,
        eventType: b.eventType,
        customer: {
          firstName: b.customer.firstName,
          lastName: b.customer.lastName,
          email: b.customer.email,
        },
        package: b.package ? { name: b.package.name } : null,
      });

      if (sent) {
        await prisma.auditLog.create({
          data: {
            entityType: "BOOKING",
            entityId: b.id,
            bookingId: b.id,
            action: "REVIEW_REQUEST_SENT",
            metadataJson: JSON.stringify({
              sentAt: new Date().toISOString(),
              trigger: "CRON",
              customerEmail: b.customer.email,
            }),
          },
        });
        reviewEmailsSent++;
      }
    }

    return NextResponse.json({
      success: true,
      processed: completedCount,
      reviewEmailsSent,
    });
  } catch (error) {
    console.error("Auto-complete cron error:", error);
    return NextResponse.json(
      { success: false, error: "Cron failed" },
      { status: 500 },
    );
  }
}
