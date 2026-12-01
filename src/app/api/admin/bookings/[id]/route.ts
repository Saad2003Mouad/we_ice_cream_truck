import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getSessionUser,
  hasPermission,
  unauthenticated,
  unauthorized,
} from "@/lib/rbac";
import { googleCalendarService } from "@/lib/google-calendar";
import { extractDateYMD } from "@/lib/event-time";
import { z } from "zod";

export const dynamic = "force-dynamic";

const AdminBookingPatchSchema = z.object({
  eventDate: z.string().optional(),
  startTime: z.string().trim().min(1).max(30).optional(),
  guests: z.union([z.number(), z.string()]).optional(),
  durationMins: z.union([z.number(), z.string()]).optional(),
  address: z.string().trim().min(1).max(300).optional(),
  city: z.string().trim().min(1).max(100).optional(),
  zip: z.string().trim().max(20).optional(),
  notes: z.string().max(2000).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getSessionUser(req);
    if (!user) return unauthenticated();

    const canViewAll = hasPermission(user.role, "bookings.view", user.permissions);
    const canViewAssigned = hasPermission(
      user.role,
      "bookings.view.assignedOnly",
      user.permissions,
    );

    if (!canViewAll && !canViewAssigned) {
      return unauthorized();
    }

    const { id } = await params;
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        customer: true,
        package: true,
        vehicle: true,
        quote: true,
        stops: { orderBy: { stopOrder: "asc" } },
        assignment: {
          include: { vehicle: true, driver: { include: { user: true } } },
        },
      },
    });

    if (!booking) {
      return NextResponse.json(
        { success: false, error: "Booking not found" },
        { status: 404 },
      );
    }

    if (user.role === "DRIVER" || (!canViewAll && canViewAssigned)) {
      const isAssigned = booking.assignment?.driver?.userId === user.id;
      if (!isAssigned) {
        return unauthorized();
      }
    }

    return NextResponse.json({ success: true, data: booking });
  } catch (error) {
    console.error("Booking fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch booking" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getSessionUser(req);
    if (!user) return unauthenticated();

    if (!hasPermission(user.role, "bookings.update", user.permissions)) {
      return unauthorized();
    }

    const { id } = await params;
    const rawUpdates = await req.json();
    const parsed = AdminBookingPatchSchema.safeParse(rawUpdates);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid booking details" },
        { status: 400 },
      );
    }

    const dataToUpdate: Record<string, unknown> = {};
    const updates = parsed.data;
    if (updates.eventDate !== undefined) {
      const d = new Date(updates.eventDate);
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json(
          { success: false, error: "Invalid event date" },
          { status: 400 },
        );
      }
      dataToUpdate.eventDate = new Date(
        `${extractDateYMD(updates.eventDate)}T12:00:00.000Z`,
      );
    }
    if (updates.startTime !== undefined) dataToUpdate.startTime = updates.startTime;
    if (updates.address !== undefined) dataToUpdate.address = updates.address;
    if (updates.city !== undefined) dataToUpdate.city = updates.city;
    if (updates.zip !== undefined) dataToUpdate.zip = updates.zip;
    if (updates.notes !== undefined) dataToUpdate.notes = updates.notes;
    if (updates.guests !== undefined) {
      const n =
        typeof updates.guests === "number"
          ? updates.guests
          : parseInt(updates.guests, 10);
      if (Number.isNaN(n) || n < 1 || n > 10000) {
        return NextResponse.json(
          { success: false, error: "Invalid guest count" },
          { status: 400 },
        );
      }
      dataToUpdate.guests = n;
    }
    if (updates.durationMins !== undefined) {
      const n =
        typeof updates.durationMins === "number"
          ? updates.durationMins
          : parseInt(updates.durationMins, 10);
      if (Number.isNaN(n) || n < 15 || n > 1440) {
        return NextResponse.json(
          { success: false, error: "Invalid duration" },
          { status: 400 },
        );
      }
      dataToUpdate.durationMins = n;
    }

    if (Object.keys(dataToUpdate).length === 0) {
      return NextResponse.json(
        { success: false, error: "No valid fields to update" },
        { status: 400 },
      );
    }

    const updatedBooking = await prisma.booking.update({
      where: { id },
      data: dataToUpdate,
      include: { customer: true, package: true },
    });

    await prisma.auditLog.create({
      data: {
        entityType: "BOOKING",
        entityId: updatedBooking.id,
        bookingId: updatedBooking.id,
        action: "BOOKING_DETAILS_UPDATED",
        metadataJson: JSON.stringify(dataToUpdate),
        actorId: user.id,
      },
    });

    // Keep Google Calendar synced if booking is already on Calendar
    if (updatedBooking.status === "CONFIRMED") {
      try {
        if (updatedBooking.googleEventId) {
          await googleCalendarService.updateBookingEvent(updatedBooking as any);
        } else {
          await googleCalendarService.createBookingEvent(updatedBooking as any);
        }
      } catch (calErr) {
        console.error("[Google Calendar] Update after booking edit failed:", calErr);
      }
    }

    return NextResponse.json({ success: true, data: updatedBooking });
  } catch (error) {
    console.error("Booking update error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update booking details" },
      { status: 500 },
    );
  }
}
