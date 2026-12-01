import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { sendForgotPasswordEmail } from "@/lib/email";
import {
  checkIpRateLimit,
  getClientIp,
  issueOtpCode,
  verifyAndConsumeOtp,
} from "@/lib/otp-guard";

const SendResetSchema = z.object({
  action: z.literal("SEND_RESET_OTP"),
  email: z.string().trim().email(),
});

const VerifyResetSchema = z.object({
  action: z.literal("VERIFY_AND_RESET"),
  email: z.string().trim().email(),
  otp: z.string().trim().regex(/^\d{6}$/, "Verification code must be 6 digits"),
  newPassword: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = checkIpRateLimit(`reset-pw:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many password reset requests. Please try again later." },
        { status: 429 },
      );
    }

    const body = await req.json();

    if (body?.action === "SEND_RESET_OTP") {
      const parsed = SendResetSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Valid email is required" },
          { status: 400 },
        );
      }

      const normalizedEmail = parsed.data.email.toLowerCase();
      const [customer, user] = await Promise.all([
        prisma.customer.findUnique({ where: { email: normalizedEmail } }),
        prisma.user.findUnique({ where: { email: normalizedEmail } }),
      ]);

      const accountName = customer?.firstName || user?.name || "there";

      if (!customer && !user) {
        // Prevent account enumeration
        return NextResponse.json({
          success: true,
          message: "If an account exists, a reset code was sent.",
        });
      }

      const issued = await issueOtpCode(normalizedEmail, "PASSWORD_RESET");
      if (!issued.ok) {
        return NextResponse.json(
          { error: issued.error },
          { status: issued.status },
        );
      }

      await sendForgotPasswordEmail(normalizedEmail, issued.code, accountName);

      return NextResponse.json({
        success: true,
        message: "If an account exists, a reset code was sent.",
      });
    }

    if (body?.action === "VERIFY_AND_RESET") {
      const parsed = VerifyResetSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "Invalid input" },
          { status: 400 },
        );
      }

      const normalizedEmail = parsed.data.email.toLowerCase();
      const verification = await verifyAndConsumeOtp(
        normalizedEmail,
        parsed.data.otp,
        ["PASSWORD_RESET"],
      );
      if (!verification.ok) {
        return NextResponse.json(
          { error: verification.error },
          { status: verification.status },
        );
      }

      const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);

      let updated = false;
      const [customer, user] = await Promise.all([
        prisma.customer.findUnique({ where: { email: normalizedEmail } }),
        prisma.user.findUnique({ where: { email: normalizedEmail } }),
      ]);

      if (customer) {
        await prisma.customer.update({
          where: { id: customer.id },
          data: { passwordHash },
        });
        updated = true;
      }

      if (user) {
        await prisma.user.update({
          where: { id: user.id },
          data: { passwordHash },
        });
        updated = true;
      }

      if (!updated) {
        return NextResponse.json({ error: "Account not found" }, { status: 404 });
      }

      return NextResponse.json({
        success: true,
        message: "Password has been reset successfully",
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Reset Password API error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
