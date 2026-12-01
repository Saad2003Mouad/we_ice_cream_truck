import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { sendOtpEmail, sendWelcomeEmail } from "@/lib/email";
import {
  checkIpRateLimit,
  getClientIp,
  issueOtpCode,
  verifyAndConsumeOtp,
} from "@/lib/otp-guard";

const SendOtpSchema = z.object({
  action: z.literal("SEND_OTP"),
  email: z.string().trim().email(),
  firstName: z.string().trim().min(1).max(80).optional(),
});

const VerifyAndCreateSchema = z.object({
  action: z.literal("VERIFY_AND_CREATE"),
  email: z.string().trim().email(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(7).max(25),
  otp: z.string().trim().regex(/^\d{6}$/, "Verification code must be 6 digits"),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = checkIpRateLimit(`register:${ip}`, 15, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again later." },
        { status: 429 },
      );
    }

    const body = await req.json();

    if (body?.action === "SEND_OTP") {
      const parsed = SendOtpSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "Invalid email" },
          { status: 400 },
        );
      }

      const normalizedEmail = parsed.data.email.toLowerCase();
      const [existingCustomer, existingUser] = await Promise.all([
        prisma.customer.findUnique({ where: { email: normalizedEmail } }),
        prisma.user.findUnique({ where: { email: normalizedEmail } }),
      ]);

      if (existingCustomer || existingUser) {
        return NextResponse.json(
          { error: "An account with this email already exists." },
          { status: 400 },
        );
      }

      const issued = await issueOtpCode(normalizedEmail, "REGISTRATION");
      if (!issued.ok) {
        return NextResponse.json(
          { error: issued.error },
          { status: issued.status },
        );
      }

      const emailSent = await sendOtpEmail(
        issued.email,
        issued.code,
        parsed.data.firstName,
        "GENERAL",
      );

      if (!emailSent) {
        return NextResponse.json(
          { error: "Failed to send verification code. Please try again." },
          { status: 503 },
        );
      }

      return NextResponse.json({ success: true, message: "OTP sent to email" });
    }

    if (body?.action === "VERIFY_AND_CREATE") {
      const parsed = VerifyAndCreateSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "Invalid registration details" },
          { status: 400 },
        );
      }

      const normalizedEmail = parsed.data.email.toLowerCase();
      const [existingCustomer, existingUser] = await Promise.all([
        prisma.customer.findUnique({ where: { email: normalizedEmail } }),
        prisma.user.findUnique({ where: { email: normalizedEmail } }),
      ]);
      if (existingCustomer || existingUser) {
        return NextResponse.json(
          { error: "An account with this email already exists." },
          { status: 400 },
        );
      }

      const verification = await verifyAndConsumeOtp(
        normalizedEmail,
        parsed.data.otp,
        ["REGISTRATION"],
      );
      if (!verification.ok) {
        return NextResponse.json(
          { error: verification.error },
          { status: verification.status },
        );
      }

      const passwordHash = await bcrypt.hash(parsed.data.password, 12);

      await prisma.customer.create({
        data: {
          firstName: parsed.data.firstName,
          lastName: parsed.data.lastName,
          email: normalizedEmail,
          phone: parsed.data.phone,
          passwordHash,
        },
      });

      sendWelcomeEmail(normalizedEmail, parsed.data.firstName).catch(console.error);

      return NextResponse.json({
        success: true,
        message: "Account created successfully",
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Register API error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
