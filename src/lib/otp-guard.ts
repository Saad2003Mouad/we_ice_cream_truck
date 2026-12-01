import { prisma } from "@/lib/prisma";
import crypto from "crypto";
import { generateOtp } from "@/lib/otp";

// Lightweight per-instance sliding window limiter (defense-in-depth alongside DB checks)
const ipBuckets = new Map<string, number[]>();

export function checkIpRateLimit(
  key: string,
  maxRequests = 15,
  windowMs = 15 * 60 * 1000,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (ipBuckets.get(key) || []).filter((t) => t > cutoff);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] || now;
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
    };
  }

  timestamps.push(now);
  ipBuckets.set(key, timestamps);

  // Prevent unbounded growth across long-lived processes
  if (ipBuckets.size > 5000) {
    for (const [k, list] of ipBuckets.entries()) {
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length === 0) ipBuckets.delete(k);
      else ipBuckets.set(k, fresh);
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

export async function issueOtpCode(email: string, purpose: string, ttlMinutes = 10) {
  const normalizedEmail = email.trim().toLowerCase();

  // Enforce 45-second resend cooldown per email+purpose using persisted timestamp
  const recent = await prisma.otpCode.findFirst({
    where: { email: normalizedEmail, purpose },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (recent && Date.now() - recent.createdAt.getTime() < 45 * 1000) {
    return {
      ok: false as const,
      status: 429,
      error: "Please wait 45 seconds before requesting another verification code.",
    };
  }

  const code = generateOtp();
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

  await prisma.otpCode.deleteMany({
    where: { email: normalizedEmail, purpose },
  });

  await prisma.otpCode.create({
    data: {
      email: normalizedEmail,
      code,
      expiresAt,
      purpose,
    },
  });

  return { ok: true as const, code, email: normalizedEmail };
}

export async function verifyAndConsumeOtp(
  email: string,
  code: string,
  purposes: string[],
) {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedCode = code.trim();
  if (!/^\d{6}$/.test(trimmedCode)) {
    return {
      ok: false as const,
      status: 400,
      error: "Verification code must be 6 digits.",
    };
  }

  const latest = await prisma.otpCode.findFirst({
    where: {
      email: normalizedEmail,
      purpose: { in: purposes },
      verified: false,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!latest) {
    return {
      ok: false as const,
      status: 400,
      error: "Invalid or expired verification code.",
    };
  }

  const now = new Date();
  if (latest.lockedUntil && latest.lockedUntil > now) {
    return {
      ok: false as const,
      status: 429,
      error: "Too many incorrect attempts. Please request a new code later.",
    };
  }

  if (latest.expiresAt <= now) {
    return {
      ok: false as const,
      status: 400,
      error: "Verification code has expired. Please request a new one.",
    };
  }

  const expectedBuf = Buffer.from(latest.code.padEnd(6, "\0"), "utf8");
  const actualBuf = Buffer.from(trimmedCode.padEnd(6, "\0"), "utf8");
  const isMatch =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!isMatch) {
    const nextAttempts = latest.attempts + 1;
    await prisma.otpCode.update({
      where: { id: latest.id },
      data: {
        attempts: nextAttempts,
        lockedUntil:
          nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null,
      },
    });
    return {
      ok: false as const,
      status: nextAttempts >= 5 ? 429 : 400,
      error:
        nextAttempts >= 5
          ? "Too many incorrect attempts. Verification locked for 15 minutes."
          : "Invalid verification code.",
    };
  }

  // Atomic consumption to prevent concurrent replay
  const updated = await prisma.otpCode.updateMany({
    where: { id: latest.id, verified: false },
    data: { verified: true },
  });

  if (updated.count === 0) {
    return {
      ok: false as const,
      status: 400,
      error: "Verification code has already been used.",
    };
  }

  return { ok: true as const, otpId: latest.id };
}
