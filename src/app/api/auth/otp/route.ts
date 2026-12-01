import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendOtpEmail } from "@/lib/email";
import { OtpSchema } from "@/lib/validations";
import {
  checkIpRateLimit,
  getClientIp,
  issueOtpCode,
} from "@/lib/otp-guard";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = checkIpRateLimit(`otp:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many verification requests. Please try again shortly." },
        { status: 429 },
      );
    }

    const body = await req.json();
    const result = OtpSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid email address", details: result.error.format() },
        { status: 400 },
      );
    }

    const { email, purpose = "BOOKING_VERIFICATION" } = result.data as {
      email: string;
      purpose?: string;
    };
    const allowedPurposes = new Set([
      "BOOKING",
      "BOOKING_VERIFICATION",
      "PORTAL",
      "GENERAL",
    ]);
    const safePurpose = allowedPurposes.has(purpose)
      ? purpose
      : "BOOKING_VERIFICATION";

    const emailPurpose: "BOOKING" | "PORTAL" | "GENERAL" =
      safePurpose === "PORTAL"
        ? "PORTAL"
        : safePurpose === "GENERAL"
          ? "GENERAL"
          : "BOOKING";

    const issued = await issueOtpCode(email, safePurpose);
    if (!issued.ok) {
      return NextResponse.json(
        { error: issued.error },
        { status: issued.status },
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: issued.email },
      select: { name: true },
    });
    const firstName = user?.name ? user.name.split(" ")[0] : undefined;

    const emailSent = await sendOtpEmail(
      issued.email,
      issued.code,
      firstName,
      emailPurpose,
    );

    if (!emailSent) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Unable to deliver verification email right now. Please try again or call 781-824-7000.",
        },
        { status: 503 },
      );
    }

    return NextResponse.json({ success: true, message: "OTP Sent" });
  } catch (error) {
    console.error("OTP Error:", error);
    return NextResponse.json(
      { error: "Failed to generate OTP" },
      { status: 500 },
    );
  }
}
