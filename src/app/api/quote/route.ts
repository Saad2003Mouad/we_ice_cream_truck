import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { sendQuoteRequestNotification } from "@/lib/email";
import { checkIpRateLimit, getClientIp } from "@/lib/otp-guard";
import { z } from "zod";

const QuoteSchema = z.object({
  firstName: z.string().trim().min(1, "First name required").max(80),
  lastName: z.string().trim().max(80).optional().default(""),
  email: z.string().trim().email("Valid email required"),
  phone: z.string().trim().min(7, "Phone required").max(25),
  eventType: z.string().trim().min(1, "Event type required").max(80),
  date: z.string().optional(),
  guestCount: z.union([z.number(), z.string()]).optional(),
  notes: z.string().max(2000).optional(),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkIpRateLimit(`quote:${ip}`, 5, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 },
      );
    }

    const rawBody = await request.json();
    const parsed = QuoteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request data" },
        { status: 400 },
      );
    }

    const { firstName, lastName, email, phone, eventType, date, guestCount, notes } =
      parsed.data;

    let parsedDate: Date | null = null;
    if (date) {
      const d = new Date(date);
      if (!Number.isNaN(d.getTime())) parsedDate = d;
    }

    let parsedGuests: number | null = null;
    if (guestCount !== undefined && guestCount !== "") {
      const g =
        typeof guestCount === "number"
          ? guestCount
          : parseInt(String(guestCount), 10);
      if (!Number.isNaN(g) && g > 0 && g <= 10000) parsedGuests = g;
    }

    const inquiry = await prisma.inquiry.create({
      data: {
        name: `${firstName} ${lastName}`.trim(),
        email: email.toLowerCase(),
        phone,
        eventType,
        eventDate: parsedDate,
        guestCount: parsedGuests,
        notes: notes || null,
        source: "QUOTE_FORM",
        status: "NEW",
      },
    });

    try {
      await sendQuoteRequestNotification(inquiry);
    } catch (e) {
      console.error("Failed to send quote notification", e);
    }

    return NextResponse.json({ success: true, quoteId: inquiry.id });
  } catch (error) {
    console.error("Error processing quote request:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
