import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { sendContactMessageNotification } from "@/lib/email";
import { isHuman } from "@/lib/recaptcha";
import { checkIpRateLimit, getClientIp } from "@/lib/otp-guard";
import { z } from "zod";

const ContactSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().max(80).optional().default(""),
  email: z.string().trim().email("Valid email is required"),
  phone: z.string().trim().max(25).optional(),
  message: z.string().trim().min(2, "Message is required").max(3000),
  _gotcha: z.string().optional(),
  recaptchaToken: z.string().optional(),
});

function looksLikeRealName(name: string): boolean {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 60) return false;
  if (!trimmed.includes(" ") && trimmed.length > 16 && /^[a-zA-Z]+$/.test(trimmed)) {
    return false;
  }
  if (/\d/.test(name) && /[a-z]/i.test(name) && name.length > 12) return false;
  return true;
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkIpRateLimit(`contact:${ip}`, 8, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many messages. Please try again later." },
        { status: 429 },
      );
    }

    const body = await request.json();

    if (body?._gotcha) {
      return NextResponse.json({
        success: true,
        messageId: "msg-" + Date.now(),
      });
    }

    const recaptchaToken = body?.recaptchaToken;
    const human = await isHuman(recaptchaToken || "", "CONTACT_FORM");
    if (!human) {
      return NextResponse.json(
        { error: "Security check failed. Please try again." },
        { status: 400 },
      );
    }

    const parsed = ContactSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Missing required fields" },
        { status: 400 },
      );
    }

    const { firstName, lastName, email, phone, message } = parsed.data;
    const normalizedEmail = email.toLowerCase();
    const fullName = `${firstName} ${lastName}`.trim();

    if (!looksLikeRealName(firstName)) {
      return NextResponse.json({
        success: true,
        messageId: "msg-" + Date.now(),
      });
    }

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentCount = await prisma.inquiry.count({
      where: {
        email: normalizedEmail,
        createdAt: { gte: oneHourAgo },
        source: "CONTACT_FORM",
      },
    });
    if (recentCount >= 3) {
      return NextResponse.json(
        { error: "Too many messages. Please try again later." },
        { status: 429 },
      );
    }

    await prisma.inquiry.create({
      data: {
        name: fullName,
        email: normalizedEmail,
        phone: phone || null,
        eventType: "General Inquiry",
        notes: message,
        source: "CONTACT_FORM",
        status: "OPEN",
      },
    });

    await sendContactMessageNotification({
      name: fullName,
      email: normalizedEmail,
      message,
    });

    return NextResponse.json({ success: true, messageId: "msg-" + Date.now() });
  } catch (error) {
    console.error("Error processing contact message:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
