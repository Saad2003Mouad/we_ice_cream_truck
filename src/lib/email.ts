import nodemailer from "nodemailer";
import { prisma } from "./prisma";
import { BUSINESS_CONFIG } from "./config";

const BRAND_NAVY = "#0A1128";
const BRAND_CORAL = "#FF6B6B";
const SITE_URL =
  (process.env.NEXT_PUBLIC_SITE_URL || "https://weicecreamtruck.com").replace(
    /\/+$/,
    "",
  );
const LOGO_URL = `${SITE_URL}/images/we-icecream.jpg`;

const SENDER_EMAIL = "info@weicecreamtruck.com";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "info@weicecreamtruck.com";
const REPLY_TO = "info@weicecreamtruck.com";
const GOOGLE_REVIEW_URL =
  process.env.GOOGLE_REVIEW_URL || "https://g.page/r/CW93SjQLeL63EAI/review";

const smtpPort = parseInt(process.env.SMTP_PORT || "587", 10);
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: smtpPort,
  secure: smtpPort === 465,
  requireTLS: smtpPort !== 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export function escapeHtml(input: unknown): string {
  if (input === null || input === undefined) return "";
  return String(input)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getAdminRecipients() {
  const recipients = new Set(["info@weicecreamtruck.com"]);
  if (process.env.ADMIN_EMAIL) {
    recipients.add(process.env.ADMIN_EMAIL);
  }
  return Array.from(recipients);
}

// ─── BASE TEMPLATE ────────────────────────────────────────────────
function baseTemplate(content: string, title: string) {
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <meta http-equiv="X-UA-Compatible" content="IE=edge"/>
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body, table, td, p, a { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
    img { border:0; display:block; line-height:100%; outline:none; text-decoration:none; }
    a { color: inherit; }
    @media only screen and (max-width: 600px) {
      .wrapper  { padding: 12px 8px !important; }
      .card     { border-radius: 16px !important; }
      .hdr      { padding: 24px 16px !important; }
      .body     { padding: 20px 16px !important; }
      .ftr      { padding: 16px !important; }
      h2.title  { font-size: 20px !important; }
      .otp-code { font-size: 28px !important; letter-spacing: 6px !important; }
      .btn      { padding: 14px 20px !important; font-size: 14px !important; }
      .data-table td { font-size: 13px !important; padding: 8px 6px !important; }
      .total-row td  { font-size: 16px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#F4F2EE;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" class="wrapper" style="padding:24px 12px;background:#F4F2EE;">
    <tr><td align="center">

      <!-- Card -->
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" class="card" style="max-width:580px;width:100%;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 2px 16px rgba(10,17,40,0.08);">

        <!-- Header -->
        <tr>
          <td class="hdr" style="background:#ffffff;padding:32px 24px 24px;text-align:center;border-bottom:3px solid ${BRAND_CORAL};">
            <img src="${LOGO_URL}" alt="WE Ice Cream Truck" width="80" height="80" style="width:80px;height:80px;border-radius:50%;object-fit:cover;margin:0 auto 12px;border:3px solid #F4F2EE;"/>
            <p style="margin:0;font-size:13px;font-weight:700;color:#9CA3AF;letter-spacing:2px;text-transform:uppercase;">WE Ice Cream Truck</p>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td class="body" style="padding:28px 28px 20px;">
            ${content}
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td class="ftr" style="background:#F8F7F5;padding:20px 28px;text-align:center;border-top:1px solid #EDE9E4;">
            <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:${BRAND_NAVY};">WE Ice Cream Truck</p>
            <p style="margin:0 0 4px;font-size:12px;color:#9CA3AF;">Greater Boston, MA &middot; <a href="tel:7818247000" style="color:${BRAND_CORAL};font-weight:600;text-decoration:none;">781-824-7000</a></p>
            <p style="margin:0;font-size:11px;color:#C4BFB8;">&copy; ${new Date().getFullYear()} WE Ice Cream Truck LLC. All rights reserved.</p>
          </td>
        </tr>

      </table>

    </td></tr>
  </table>
</body>
</html>`;
}

// ─── CORE SEND WITH RETRY ──────────────────────────────────────
export async function sendEmail({
  to,
  subject,
  html,
  title,
  replyTo,
}: {
  to: string | string[];
  subject: string;
  html: string;
  title?: string;
  replyTo?: string;
}) {
  const MAX_RETRIES = 2;
  const RETRY_DELAY_MS = 1500;

  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.warn(
      `[Email] SMTP credentials not set. Skipped sending "${subject}".`,
    );
    return false;
  }

  const recipients = Array.from(
    new Set((Array.isArray(to) ? to : [to]).filter(Boolean)),
  );
  if (recipients.length === 0) return false;

  const cleanSubject = subject.replace(/[\r\n]+/g, " ").trim();

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const info = await transporter.sendMail({
        from: `"WE Ice Cream Truck" <${SENDER_EMAIL}>`,
        replyTo: replyTo || REPLY_TO,
        to: recipients,
        subject: cleanSubject,
        html: baseTemplate(html, title || cleanSubject),
      });

      console.log(
        `[Email] Sent "${cleanSubject}" -> ${recipients.join(",")} (${info.messageId})`,
      );
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "SMTP error";
      console.error(
        `[Email] Attempt ${attempt}/${MAX_RETRIES} failed for "${cleanSubject}":`,
        msg,
      );
      if (attempt < MAX_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      }
    }
  }
  console.error(`[Email] All ${MAX_RETRIES} attempts exhausted for "${cleanSubject}".`);
  return false;
}

// ─── OTP EMAIL ───────────────────────────────────────────────────
export async function sendOtpEmail(
  to: string,
  otp: string,
  firstName?: string,
  purpose:
    | "BOOKING"
    | "PORTAL"
    | "PASSWORD_RESET"
    | "EMAIL_CHANGE"
    | "SETTINGS"
    | "STAFF_INVITE"
    | "GENERAL" = "GENERAL",
) {
  const purposeLabels: Record<string, string> = {
    BOOKING: "Booking Verification",
    PORTAL: "Booking Portal Access",
    PASSWORD_RESET: "Password Reset",
    EMAIL_CHANGE: "Email Change Verification",
    SETTINGS: "Sensitive Action Verification",
    STAFF_INVITE: "Staff Account Setup",
    GENERAL: "Verification",
  };
  const label = purposeLabels[purpose] || "Verification";
  const safeName = firstName ? escapeHtml(firstName) : "there";
  const TTL = 10;

  const html = `
    <h2 style="margin:0 0 16px;color:${BRAND_NAVY};font-size:26px;font-weight:900;">Hey ${safeName}!</h2>
    <p style="margin:0 0 32px;color:#4B5563;font-size:16px;line-height:1.6;font-weight:600;">
      Use the code below to complete your <strong>${escapeHtml(label)}</strong>.
    </p>

    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:20px;padding:24px;text-align:center;margin-bottom:32px;">
      <p style="margin:0 0 8px;color:#9CA3AF;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:2px;">${escapeHtml(label)} Code</p>
      <p class="otp-code" style="margin:0 0 8px;font-size:32px;font-weight:900;letter-spacing:10px;color:${BRAND_NAVY};font-family:monospace;">${escapeHtml(otp)}</p>
      <p style="margin:0;color:#9CA3AF;font-size:12px;font-weight:700;">Expires in ${TTL} minutes</p>
    </div>

    <div style="background:#F8F9FC;border-radius:12px;padding:20px;">
      <p style="margin:0;color:#9CA3AF;font-size:13px;line-height:1.6;font-weight:500;">
        <strong>Security notice:</strong> We will never ask for this code by phone or chat. If you didn't request this, you can safely ignore this email.
      </p>
    </div>
  `;

  return sendEmail({
    to,
    subject: `${otp} — Your WE Ice Cream Truck ${label} Code`,
    html,
    title: `WE Ice Cream Truck ${label}`,
  });
}

// ─── WELCOME EMAIL ────────────────────────────────────────────────
export async function sendWelcomeEmail(to: string, firstName: string) {
  const html = `
    <h2 class="title" style="margin:0 0 8px;color:${BRAND_NAVY};font-size:24px;font-weight:900;">Welcome, ${escapeHtml(firstName)}!</h2>
    <p style="margin:0 0 20px;color:#6B7280;font-size:15px;line-height:1.6;">Greater Boston's premium ice cream truck catering service.</p>

    <div style="background:#F9FAFB;border-radius:12px;padding:16px 20px;margin:0 0 20px;">
      <p style="margin:0;color:${BRAND_NAVY};font-size:14px;font-weight:700;">Your email is verified. Your account is now active.</p>
    </div>

    <p style="color:#6B7280;font-size:14px;line-height:1.7;margin:0 0 24px;">
      Thank you for joining WE Ice Cream Truck! Browse our packages and book your sweet event today.
    </p>

    <table cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:20px;">
      <tr><td align="center">
        <a href="${SITE_URL}/packages" class="btn" style="display:inline-block;background:${BRAND_CORAL};color:#ffffff;padding:16px 36px;border-radius:50px;text-decoration:none;font-weight:800;font-size:15px;">Browse Our Packages &rarr;</a>
      </td></tr>
    </table>

    <p style="text-align:center;font-size:13px;color:#9CA3AF;margin:0;">Questions? <a href="tel:7818247000" style="color:${BRAND_NAVY};font-weight:700;text-decoration:none;">781-824-7000</a></p>
  `;
  return sendEmail({
    to,
    subject: "Welcome to WE Ice Cream Truck!",
    html,
    title: "Welcome to WE Ice Cream Truck",
  });
}

// ─── FORGOT PASSWORD EMAIL ────────────────────────────────────────
export async function sendForgotPasswordEmail(
  to: string,
  otp: string,
  firstName?: string,
) {
  const TTL = 10;
  const html = `
    <h2 style="margin:0 0 12px;color:${BRAND_NAVY};font-size:26px;font-weight:900;">Password Reset Request</h2>
    <p style="margin:0 0 24px;color:#4B5563;font-size:16px;line-height:1.6;font-weight:600;">
      Hi ${escapeHtml(firstName || "there")}, we received a request to reset your WE Ice Cream Truck account password.
    </p>

    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:20px;padding:24px;text-align:center;margin-bottom:24px;">
      <p style="margin:0 0 8px;color:#9CA3AF;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:2px;">Reset Code</p>
      <p class="otp-code" style="margin:0 0 8px;font-size:32px;font-weight:900;letter-spacing:10px;color:${BRAND_NAVY};font-family:monospace;">${escapeHtml(otp)}</p>
      <p style="margin:0;color:#9CA3AF;font-size:12px;font-weight:700;">Expires in ${TTL} minutes</p>
    </div>

    <div style="background:#FFF5F5;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
      <p style="margin:0;color:#6B7280;font-size:13px;line-height:1.6;font-weight:500;">
        If you didn't request a password reset, ignore this email. Your password will not change.
      </p>
    </div>

    <p style="color:#6B7280;font-size:13px;font-weight:600;text-align:center;">
      Need help? Call us at <a href="tel:7818247000" style="color:${BRAND_NAVY};font-weight:800;">781-824-7000</a>
    </p>
  `;
  return sendEmail({
    to,
    subject: `${otp} — WE Ice Cream Truck Password Reset Code`,
    html,
    title: "Password Reset",
  });
}

// ─── STAFF INVITE EMAIL ──────────────────────────────────────────
export async function sendStaffInviteEmail(
  to: string,
  inviterName: string,
  inviteToken: string,
  role: string,
) {
  const acceptUrl = `${SITE_URL}/admin/accept-invite?token=${encodeURIComponent(inviteToken)}`;
  const EXPIRES_HOURS = 48;

  const html = `
    <div style="text-align:center;padding:16px 0 20px;">
      <h2 style="margin:0 0 8px;color:${BRAND_NAVY};font-size:26px;font-weight:900;">You're Invited to Join Our Team!</h2>
      <p style="margin:0;color:#4B5563;font-size:15px;font-weight:600;">
        <strong>${escapeHtml(inviterName)}</strong> invited you to join WE Ice Cream Truck Admin as <strong>${escapeHtml(role)}</strong>.
      </p>
    </div>

    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:16px;padding:24px;text-align:center;margin:20px 0;">
      <p style="margin:0 0 18px;color:#4B5563;font-size:14px;font-weight:600;">
        Click below to set your password and activate your staff account. This invitation expires in ${EXPIRES_HOURS} hours.
      </p>
      <a href="${acceptUrl}" style="display:inline-block;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:16px 32px;border-radius:12px;text-decoration:none;font-weight:900;font-size:15px;text-transform:uppercase;">Accept Invitation</a>
    </div>

    <div style="padding-top:12px;">
      <p style="margin:0;color:#9CA3AF;font-size:12px;font-weight:600;">
        If the button doesn't work, copy and paste this link: <br/>
        <span style="color:${BRAND_NAVY};word-break:break-all;">${escapeHtml(acceptUrl)}</span>
      </p>
    </div>
  `;
  return sendEmail({
    to,
    subject: "You've been invited to join WE Ice Cream Truck Staff",
    html,
    title: "Staff Invitation",
  });
}

// ─── SENSITIVE ACTION OTP EMAIL ──────────────────────────────────
export async function sendSensitiveActionOtpEmail(
  to: string,
  otp: string,
  action: string,
  userName?: string,
) {
  const TTL = 5;
  const html = `
    <div style="text-align:center;padding:24px 0 20px;">
      <h2 style="margin:0 0 8px;color:${BRAND_NAVY};font-size:26px;font-weight:900;">Security Verification Required</h2>
      <p style="margin:0;color:#6B7280;font-size:15px;font-weight:600;">Hi ${escapeHtml(userName ?? "Admin")} — a sensitive action requires your verification.</p>
    </div>

    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:16px;padding:16px 20px;margin:20px 0;">
      <p style="margin:0 0 4px;font-size:12px;font-weight:900;text-transform:uppercase;color:#6B7280;">Action Requested</p>
      <p style="margin:0;color:${BRAND_NAVY};font-size:15px;font-weight:700;">${escapeHtml(action)}</p>
    </div>

    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:20px;padding:24px;text-align:center;margin:24px 0;">
      <p style="margin:0 0 8px;color:#9CA3AF;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:2px;">Verification Code</p>
      <p style="margin:0 0 8px;font-size:32px;font-weight:900;letter-spacing:10px;color:${BRAND_NAVY};font-family:monospace;">${escapeHtml(otp)}</p>
      <p style="margin:0;color:#9CA3AF;font-size:12px;font-weight:700;">Expires in ${TTL} minutes — single use only</p>
    </div>

    <div style="background:#FFF5F5;border:1px solid #FFBABA;border-radius:12px;padding:16px 20px;">
      <p style="margin:0;color:${BRAND_CORAL};font-size:13px;font-weight:700;">
        If you did NOT initiate this action, your account may be compromised. Change your password immediately.
      </p>
    </div>
  `;
  return sendEmail({
    to,
    subject: `${otp} — WE Ice Cream Truck Admin Security Code`,
    html,
    title: "Security Verification",
  });
}

// ─── BOOKING DETAIL FORMATTER ─────────────────────────────────────
function isCustomPackageRecord(booking: any): boolean {
  const slug = booking?.package?.slug || "";
  const serviceType = booking?.package?.serviceType || "";
  const name = booking?.package?.name || "";
  return (
    serviceType === "CUSTOM" ||
    slug === "custom-events" ||
    slug === "custom-event-package" ||
    /custom\s+event/i.test(name)
  );
}

function formatBookingDetailsHtml(booking: any) {
  if (!booking) return "";

  const formatEnDate = (d: Date) => {
    if (!d) return "";
    try {
      const dateObj = new Date(d);
      return dateObj.toLocaleDateString("en-US", {
        timeZone: "UTC",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
    } catch {
      return String(d);
    }
  };

  const quote = booking.quote;
  const pkg = booking.package;

  let breakdown: any = {};
  try {
    if (quote?.snapshotJson) {
      breakdown = JSON.parse(quote.snapshotJson);
    }
  } catch (e) {
    console.error("Failed to parse quote snapshot JSON in email:", e);
  }

  const pkgDurationMins =
    breakdown.includedServiceMins ??
    pkg?.durationMins ??
    booking.durationMins ??
    45;
  const pkgServings = breakdown.includedGuests ?? pkg?.servings ?? 30;
  const extraPiecePrice =
    breakdown.extraGuestPrice ?? pkg?.extraGuestPrice ?? 5;
  const extraGuestsCount =
    breakdown.additionalGuests ?? Math.max(0, (booking.guests || 0) - pkgServings);
  const extraGuestsFee =
    breakdown.additionalGuestsFee ?? extraGuestsCount * extraPiecePrice;
  const distanceMiles = breakdown.distanceMiles ?? quote?.distanceMiles ?? 0;
  const travelFee = breakdown.travelFee ?? quote?.travelFee ?? 0;
  const overtimeFee = quote?.overtimeFee ?? 0;
  const extraServiceFee =
    breakdown.additionalServiceFee ??
    quote?.additionalServiceFee ??
    booking.extraServiceFee ??
    0;
  const extraServiceMins =
    breakdown.additionalServiceMins ??
    quote?.extraServiceMins ??
    booking.extraServiceMins ??
    0;
  const basePrice =
    breakdown.packagePrice ??
    quote?.basePrice ??
    Math.max(
      0,
      (booking.totalAmount || 0) -
        travelFee -
        overtimeFee -
        extraServiceFee -
        extraGuestsFee,
    );
  const additionalStopsFee =
    breakdown.additionalStopsFee ?? booking.additionalStopsFee ?? 0;
  const estimatedTotal = breakdown.estimatedTotal ?? booking.totalAmount ?? 0;
  const additionalVehicleSetupFee = breakdown.additionalVehicleSetupFee ?? 0;
  const weekendFee = breakdown.weekendFee ?? 0;

  return `
    <!-- Event Summary -->
    <h3 style="margin:24px 0 12px;color:${BRAND_NAVY};font-size:20px;font-weight:900;border-bottom:2px solid #F3F4F6;padding-bottom:8px;">Event Summary</h3>
    <table width="100%" cellpadding="10" cellspacing="0" style="margin-bottom:24px;font-size:16px;color:#4B5563;">
      <tr><td width="40%" style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #F3F4F6;">Event Type</td><td style="border-bottom:1px solid #F3F4F6;font-weight:600;">${escapeHtml(booking.eventType)}</td></tr>
      <tr><td style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #F3F4F6;">Package</td><td style="border-bottom:1px solid #F3F4F6;font-weight:600;">${escapeHtml(pkg?.name || "Custom Package")}</td></tr>
      <tr><td style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #F3F4F6;">Date &amp; Time</td><td style="border-bottom:1px solid #F3F4F6;font-weight:600;">${escapeHtml(formatEnDate(booking.eventDate))} at ${escapeHtml(booking.startTime)}</td></tr>
      <tr><td style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #F3F4F6;">Included Service Time</td><td style="border-bottom:1px solid #F3F4F6;font-weight:600;">${escapeHtml(pkgDurationMins)} minutes</td></tr>
      ${extraServiceMins > 0 ? `<tr><td style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #F3F4F6;">Additional Service Time</td><td style="border-bottom:1px solid #F3F4F6;font-weight:600;">+${escapeHtml(extraServiceMins)} minutes</td></tr>` : ""}
      <tr><td style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #F3F4F6;">Included Guests</td><td style="border-bottom:1px solid #F3F4F6;font-weight:600;">${escapeHtml(pkgServings)} guests</td></tr>
      <tr>
        <td style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #F3F4F6;">Location</td>
        <td style="border-bottom:1px solid #F3F4F6;font-weight:600;">
          ${escapeHtml(booking.address)}, ${escapeHtml(booking.city)} ${escapeHtml(booking.zip)}
          ${
            booking.stops && booking.stops.length > 0
              ? `<br/><br/>
            <strong style="color:${BRAND_CORAL}">Additional Stops:</strong><br/>
            ${booking.stops.map((s: any, i: number) => `Stop ${i + 1}: ${escapeHtml(s.street)}, ${escapeHtml(s.city)} ${escapeHtml(s.state)} ${escapeHtml(s.zipCode)}`).join("<br/>")}
          `
              : ""
          }
        </td>
      </tr>
      <tr><td style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #F3F4F6;">Dispatch Origin</td><td style="border-bottom:1px solid #F3F4F6;font-weight:600;">Boston, MA (ZIP 02108)</td></tr>
      <tr><td style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #F3F4F6;">Driving Distance</td><td style="border-bottom:1px solid #F3F4F6;font-weight:600;">${Number(distanceMiles).toFixed(1)} miles</td></tr>
    </table>

    <!-- Pricing Breakdown -->
    <h3 style="margin:0 0 12px;color:${BRAND_NAVY};font-size:20px;font-weight:900;border-bottom:2px solid #F3F4F6;padding-bottom:8px;">Pricing &amp; Travel Fee</h3>
    ${
      isCustomPackageRecord(booking)
        ? `
    <div style="background:#FFF9F0;border:1px dashed #FFA000;border-radius:12px;padding:16px 20px;margin-bottom:24px;font-size:16px;color:${BRAND_NAVY};font-weight:700;">
      Custom Quote Pending — our team will review your guest count, vehicle needs, route, timing, and event details before preparing your final quote.
    </div>
    `
        : `
    <table width="100%" cellpadding="10" cellspacing="0" style="margin-bottom:24px;font-size:16px;color:#4B5563;background:#F8F9FC;border-radius:12px;">
      <tr><td width="65%" style="font-weight:600;">Base Package Price</td><td width="35%" align="right" style="font-weight:800;color:${BRAND_NAVY};">$${Number(basePrice).toFixed(2)}</td></tr>
      <tr><td style="font-weight:600;color:#6B7280;font-size:14px;">Included: ${escapeHtml(pkgServings)} guests, ${escapeHtml(pkgDurationMins)} min</td><td></td></tr>
      ${extraGuestsFee > 0 ? `<tr><td style="font-weight:600;">Extra Guests Fee (${escapeHtml(extraGuestsCount)} &times; $${escapeHtml(extraPiecePrice)})</td><td align="right" style="font-weight:800;color:${BRAND_NAVY};">+$${Number(extraGuestsFee).toFixed(2)}</td></tr>` : ""}
      ${breakdown.extraTimeFee > 0 ? `<tr><td style="font-weight:600;">Extra Service Time (+${(Number(breakdown.extraTimeFee) / 35) * 30} mins)</td><td align="right" style="font-weight:800;color:${BRAND_NAVY};">+$${Number(breakdown.extraTimeFee).toFixed(2)}</td></tr>` : ""}
      ${additionalStopsFee > 0 ? `<tr><td style="font-weight:600;">Multi-Location Fee (${escapeHtml(breakdown.routingMode ?? "SEQUENTIAL")})</td><td align="right" style="font-weight:800;color:${BRAND_NAVY};">+$${Number(additionalStopsFee).toFixed(2)}</td></tr>` : ""}
      ${breakdown.distanceFee2 > 0 ? `<tr><td style="font-weight:600;">Second Stop Travel Fee</td><td align="right" style="font-weight:800;color:${BRAND_NAVY};">+$${Number(breakdown.distanceFee2).toFixed(2)}</td></tr>` : ""}
      ${extraServiceFee > 0 ? `<tr><td style="font-weight:600;">Additional Service Time (${escapeHtml(extraServiceMins)} min)</td><td align="right" style="font-weight:800;color:${BRAND_NAVY};">+$${Number(extraServiceFee).toFixed(2)}</td></tr>` : ""}
      ${overtimeFee > 0 ? `<tr><td style="font-weight:600;">Overtime Fee</td><td align="right" style="font-weight:800;color:${BRAND_NAVY};">+$${Number(overtimeFee).toFixed(2)}</td></tr>` : ""}
      ${travelFee > 0 ? `<tr><td style="font-weight:600;">Travel Fee (${Number(distanceMiles).toFixed(1)} mi &times; $2.00/mi)</td><td align="right" style="font-weight:800;color:${BRAND_NAVY};">+$${Number(travelFee).toFixed(2)}</td></tr>` : ""}
      ${additionalVehicleSetupFee > 0 ? `<tr><td style="font-weight:600;">Additional Vehicle Setup Fee</td><td align="right" style="font-weight:800;color:${BRAND_NAVY};">+$${Number(additionalVehicleSetupFee).toFixed(2)}</td></tr>` : ""}
      ${weekendFee > 0 ? `<tr><td style="font-weight:600;">Weekend Event Fee</td><td align="right" style="font-weight:800;color:${BRAND_NAVY};">+$${Number(weekendFee).toFixed(2)}</td></tr>` : ""}
      <tr class="total-row"><td style="font-weight:900;color:${BRAND_NAVY};border-top:2px solid #E5E7EB;padding-top:16px;">Total Estimated Price</td><td align="right" style="font-weight:900;color:${BRAND_CORAL};font-size:22px;border-top:2px solid #E5E7EB;padding-top:16px;">$${Number(estimatedTotal).toFixed(2)}</td></tr>
    </table>
    `
    }

    ${
      additionalVehicleSetupFee > 0
        ? `
    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:12px 16px;margin-bottom:20px;font-size:13px;color:${BRAND_NAVY};font-weight:600;">
      Additional Vehicle Setup Fee: If your event requires another truck/van for the same package at the same time, each additional vehicle includes a $200 setup and dispatch fee.
    </div>
    `
        : ""
    }

    ${
      weekendFee > 0
        ? `
    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:12px 16px;margin-bottom:20px;font-size:13px;color:${BRAND_NAVY};font-weight:600;">
      Weekend Event Fee: Saturday and Sunday bookings include an additional $25 weekend event fee.
    </div>
    `
        : ""
    }
  `;
}

// ─── BOOKING APPROVED ────────────────────────────────────────────
export async function sendBookingApprovedEmail(
  to: string,
  firstName: string,
  bookingNumber: string,
  _portalUrl: string,
  amount: string,
  bookingId: string,
) {
  const portalUrl = `${SITE_URL}/portal/booking/${encodeURIComponent(bookingId)}`;
  let bookingDetailsHtml = "";
  let isCustom = false;
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: true,
        package: true,
        quote: true,
        stops: { orderBy: { stopOrder: "asc" } },
      },
    });
    bookingDetailsHtml = formatBookingDetailsHtml(booking);
    isCustom = isCustomPackageRecord(booking);
  } catch (e) {
    console.error("Error formatting booking details for approved email:", e);
  }

  const subject = isCustom
    ? `Approved: Your WE Ice Cream Truck Custom Quote #${bookingNumber}`
    : `Approved: Your WE Ice Cream Truck Booking #${bookingNumber}`;
  const headerText = isCustom
    ? "Your Custom Quote is Approved!"
    : `Great News, ${escapeHtml(firstName)}!`;
  const bodyText = isCustom
    ? `Your custom quote request <strong>#${escapeHtml(bookingNumber)}</strong> has been approved with a finalized price.`
    : `Your reservation <strong>#${escapeHtml(bookingNumber)}</strong> has been officially <strong>APPROVED</strong>. We can't wait to sweeten your event!`;

  const html = `
    <h2 style="margin:0 0 16px;color:${BRAND_NAVY};font-size:28px;font-weight:900;">${headerText}</h2>
    <p style="margin:0 0 24px;color:#4B5563;font-size:16px;line-height:1.6;font-weight:600;">${bodyText}</p>
    <div style="background:#F9FAFB;border:2px solid #E5E7EB;border-radius:16px;padding:24px;margin-bottom:32px;text-align:center;">
      <p style="margin:0 0 4px;color:${BRAND_NAVY};font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:1px;">Approved Price Total</p>
      <p style="margin:0 0 10px;color:${BRAND_NAVY};font-size:36px;font-weight:900;">$${escapeHtml(amount)}</p>
    </div>
    ${bookingDetailsHtml}
    <div style="text-align:center;margin-top:24px;padding:24px 16px;background:#F8F9FC;border-radius:16px;">
      <p style="margin:0 0 16px;font-size:16px;font-weight:800;color:${BRAND_NAVY};">Need to check details or manage your booking?</p>
      <a href="${portalUrl}" style="display:block;width:100%;box-sizing:border-box;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:18px 24px;border-radius:12px;text-decoration:none;font-weight:900;font-size:16px;text-transform:uppercase;">Access Booking Portal</a>
    </div>
  `;
  return sendEmail({ to, subject, html });
}

// ─── BOOKING CONFIRMED (AUTO-APPROVED) ───────────────────────────
export async function sendBookingConfirmedEmail(
  to: string,
  firstName: string,
  bookingNumber: string,
  _details: unknown,
  bookingId: string,
) {
  const portalUrl = `${SITE_URL}/portal/booking/${encodeURIComponent(bookingId)}`;
  let bookingDetailsHtml = "";
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: true,
        package: true,
        quote: true,
        stops: { orderBy: { stopOrder: "asc" } },
      },
    });
    bookingDetailsHtml = formatBookingDetailsHtml(booking);
  } catch (e) {
    console.error("Error formatting booking details for confirmed email:", e);
  }

  const html = `
    <h2 style="margin:0 0 16px;color:${BRAND_NAVY};font-size:24px;font-weight:900;">Booking Confirmed!</h2>
    <p style="margin:0 0 24px;color:#4B5563;font-size:16px;line-height:1.6;font-weight:600;">
      Hello ${escapeHtml(firstName)},<br/><br/>
      Your WE Ice Cream Truck booking has been <strong style="color:#16a34a;">confirmed</strong>! We're excited to bring the sweet celebration to your event.
    </p>
    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:16px;margin-bottom:24px;text-align:center;">
      <p style="margin:0 0 4px;color:${BRAND_NAVY};font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:1px;">Booking Reference</p>
      <p style="margin:0;color:${BRAND_NAVY};font-size:24px;font-weight:900;">#${escapeHtml(bookingNumber)}</p>
    </div>
    ${bookingDetailsHtml}
    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:24px;font-size:13px;line-height:1.6;color:${BRAND_NAVY};text-align:left;">
      <p style="margin:0 0 8px;font-weight:900;text-transform:uppercase;letter-spacing:1px;color:${BRAND_NAVY};">Travel &amp; Distance Policy</p>
      <p style="margin:0 0 12px;font-weight:600;">Travel is calculated at $2.00 per mile based on the actual driving distance from our Boston dispatch location (ZIP 02108) to your event location. There are no free miles — the travel fee applies from mile 1.</p>
      <p style="margin:0 0 8px;font-weight:900;text-transform:uppercase;letter-spacing:1px;color:${BRAND_NAVY};">Payment &amp; Changes Policy</p>
      <p style="margin:0;font-weight:600;">Payment is settled on-site at the event unless otherwise arranged. Bookings may be edited or cancelled at least 48 hours before the scheduled start time.</p>
    </div>
    <div style="text-align:center;margin-bottom:32px;">
      <p style="margin:0 0 20px;color:#4B5563;font-size:16px;font-weight:700;">We can't wait to make your event special!</p>
      <a href="${portalUrl}" style="display:block;width:100%;box-sizing:border-box;background:${BRAND_NAVY};color:white;padding:18px 24px;border-radius:12px;text-decoration:none;font-weight:900;font-size:16px;text-transform:uppercase;">View Booking Details</a>
    </div>
    <div style="background:#F3F4F6;border-radius:12px;padding:20px;text-align:center;">
      <p style="margin:0;color:#6B7280;font-size:13px;font-weight:600;">Questions? Call us directly at <a href="tel:7818247000" style="color:${BRAND_NAVY};text-decoration:none;font-weight:800;">781-824-7000</a>.</p>
    </div>
  `;
  return sendEmail({
    to,
    subject: `Booking Confirmed — #${bookingNumber} | WE Ice Cream Truck`,
    html,
  });
}

// Backwards-compatible alias
export const sendBookingPendingEmail = sendBookingConfirmedEmail;

// ─── BOOKING REJECTED ────────────────────────────────────────────
export async function sendBookingRejectedEmail(
  to: string,
  firstName: string,
  bookingNumber: string,
  reason: string,
  bookingId: string,
) {
  const portalUrl = `${SITE_URL}/portal/booking/${encodeURIComponent(bookingId)}`;
  let bookingDetailsHtml = "";
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: true,
        package: true,
        quote: true,
        stops: { orderBy: { stopOrder: "asc" } },
      },
    });
    bookingDetailsHtml = formatBookingDetailsHtml(booking);
  } catch (e) {
    console.error("Error formatting booking details for rejected email:", e);
  }

  const html = `
    <div style="text-align:center;padding:24px 0 24px;">
      <h2 style="margin:0 0 8px;color:${BRAND_NAVY};font-size:26px;font-weight:900;">Update Needed for Your Request</h2>
      <p style="margin:0;color:#6B7280;font-size:15px;font-weight:600;">Hi ${escapeHtml(firstName)}, we could not confirm your request as submitted.</p>
    </div>
    <div style="background:#F3F4F6;border-radius:16px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-size:12px;font-weight:900;text-transform:uppercase;color:#9CA3AF;">Booking Reference</p>
      <p style="margin:0;font-family:monospace;font-size:20px;font-weight:900;color:${BRAND_NAVY};">#${escapeHtml(bookingNumber)}</p>
    </div>
    <div style="background:#F9FAFB;border-radius:16px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 8px;font-size:13px;font-weight:900;text-transform:uppercase;color:#6B7280;">Details / Reason</p>
      <p style="margin:0;color:${BRAND_NAVY};font-size:15px;font-weight:600;">${escapeHtml(reason)}</p>
    </div>
    ${bookingDetailsHtml}
    <div style="text-align:center;margin-bottom:32px;">
      <a href="${portalUrl}" style="display:block;width:100%;box-sizing:border-box;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:18px 24px;border-radius:12px;text-decoration:none;font-weight:900;font-size:16px;text-transform:uppercase;">View Booking Portal</a>
    </div>
  `;
  return sendEmail({
    to,
    subject: `Booking Update: Your WE Ice Cream Truck Request #${bookingNumber}`,
    html,
  });
}

// ─── BOOKING CANCELLED ───────────────────────────────────────────
export async function sendBookingCancelledEmail(
  to: string,
  firstName: string,
  bookingNumber: string,
  bookingId: string,
) {
  const portalUrl = `${SITE_URL}/portal/booking/${encodeURIComponent(bookingId)}`;
  const html = `
    <div style="text-align:center;padding:20px 0;">
      <h2 style="margin:0 0 8px;color:${BRAND_NAVY};font-size:26px;font-weight:900;">Booking Cancelled</h2>
      <p style="margin:0;color:#6B7280;font-size:15px;font-weight:600;">Hi ${escapeHtml(firstName)}, your booking <strong>#${escapeHtml(bookingNumber)}</strong> has been cancelled as requested.</p>
    </div>
    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:16px;padding:20px 24px;margin-bottom:24px;text-align:center;">
      <p style="margin:0;color:#4B5563;font-size:14px;font-weight:600;">Need to reschedule or book another date? We would love to celebrate with you anytime.</p>
    </div>
    <div style="text-align:center;">
      <a href="${portalUrl}" style="display:inline-block;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:14px 28px;border-radius:12px;text-decoration:none;font-weight:800;font-size:14px;">View Booking Record</a>
    </div>
  `;
  return sendEmail({
    to,
    subject: `Booking Cancelled — #${bookingNumber} | WE Ice Cream Truck`,
    html,
  });
}

// ─── BOOKING PENDING REVIEW ──────────────────────────────────────
export async function sendBookingPendingReviewEmail(
  to: string,
  firstName: string,
  bookingNumber: string,
  reason: string,
  bookingId: string,
) {
  const portalUrl = `${SITE_URL}/portal/booking/${encodeURIComponent(bookingId)}`;
  let bookingDetailsHtml = "";
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: true,
        package: true,
        quote: true,
        stops: { orderBy: { stopOrder: "asc" } },
      },
    });
    bookingDetailsHtml = formatBookingDetailsHtml(booking);
  } catch (e) {
    console.error("Error formatting booking details for pending review email:", e);
  }

  const html = `
    <div style="text-align:center;padding:24px 0 24px;">
      <h2 style="margin:0 0 8px;color:${BRAND_NAVY};font-size:26px;font-weight:900;">Booking Under Review</h2>
      <p style="margin:0;color:#6B7280;font-size:15px;font-weight:600;">Hi ${escapeHtml(firstName)}, your booking request is currently under review by our team.</p>
    </div>
    <div style="background:#F3F4F6;border-radius:16px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-size:12px;font-weight:900;text-transform:uppercase;color:#9CA3AF;">Booking Reference</p>
      <p style="margin:0;font-family:monospace;font-size:20px;font-weight:900;color:${BRAND_NAVY};">#${escapeHtml(bookingNumber)}</p>
    </div>
    <div style="background:#F9FAFB;border-radius:16px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 8px;font-size:13px;font-weight:900;text-transform:uppercase;color:#6B7280;">Review Reason</p>
      <p style="margin:0;color:${BRAND_NAVY};font-size:15px;font-weight:600;">${escapeHtml(reason)}</p>
    </div>
    ${bookingDetailsHtml}
    <div style="text-align:center;margin-bottom:32px;">
      <a href="${portalUrl}" style="display:block;width:100%;box-sizing:border-box;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:18px 24px;border-radius:12px;text-decoration:none;font-weight:900;font-size:16px;text-transform:uppercase;">View or Manage Your Booking</a>
    </div>
  `;
  return sendEmail({
    to,
    subject: `Booking Under Review: Your WE Ice Cream Truck Request #${bookingNumber}`,
    html,
  });
}

// ─── CUSTOM QUOTE ────────────────────────────────────────────────
export async function sendCustomQuoteEmail(
  to: string,
  firstName: string,
  bookingNumber: string,
  bookingId: string,
) {
  const portalUrl = `${SITE_URL}/portal/booking/${encodeURIComponent(bookingId)}`;
  let bookingDetailsHtml = "";
  let bookingDateStr = "";
  let bookingStartTime = "";
  let bookingGuests = "200+";
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: true,
        package: true,
        quote: true,
        stops: { orderBy: { stopOrder: "asc" } },
      },
    });
    bookingDetailsHtml = formatBookingDetailsHtml(booking);
    if (booking) {
      bookingDateStr = booking.eventDate
        ? new Date(booking.eventDate).toLocaleDateString("en-US", {
            timeZone: "UTC",
          })
        : "";
      bookingStartTime = booking.startTime || "";
      bookingGuests = String(booking.guests);
    }
  } catch (e) {
    console.error("Error formatting booking details for custom quote email:", e);
  }

  const msg = `Hello! I just submitted a Custom Quote request (Ref: #${bookingNumber}) for my event on ${bookingDateStr} at ${bookingStartTime} with ${bookingGuests} guests. Please review and provide the custom quote.`;
  const waUrl = `https://wa.me/17818247000?text=${encodeURIComponent(msg)}`;

  const html = `
    <div style="text-align:center;padding:24px 0 24px;">
      <h2 style="margin:0 0 8px;color:${BRAND_NAVY};font-size:26px;font-weight:900;">Custom Quote Request Received</h2>
      <p style="margin:8px 0 0;color:#4B5563;font-size:16px;font-weight:600;line-height:1.5;">Hi ${escapeHtml(firstName)}, thank you for requesting a custom WE Ice Cream Truck event package. Our team will personally review your request and prepare a tailored quote.</p>
    </div>
    <div style="background:#F3F4F6;border-radius:16px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-size:12px;font-weight:900;text-transform:uppercase;color:#9CA3AF;">Booking Reference</p>
      <p style="margin:0;font-family:monospace;font-size:20px;font-weight:900;color:${BRAND_NAVY};">#${escapeHtml(bookingNumber)}</p>
    </div>
    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:16px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 8px;font-size:13px;font-weight:900;text-transform:uppercase;color:${BRAND_NAVY};">Direct Contact</p>
      <p style="margin:0 0 16px;color:${BRAND_NAVY};font-size:15px;font-weight:600;line-height:1.4;">Reach our event coordinator directly at +1 781-824-7000:</p>
      <a href="${waUrl}" style="display:block;background:#25D366;color:#ffffff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:900;font-size:15px;text-align:center;">Message Us on WhatsApp</a>
    </div>
    ${bookingDetailsHtml}
    <div style="text-align:center;margin:32px 0 24px;">
      <a href="${portalUrl}" style="display:block;width:100%;box-sizing:border-box;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:18px 24px;border-radius:12px;text-decoration:none;font-weight:900;font-size:16px;text-transform:uppercase;">View or Manage Your Request</a>
    </div>
  `;
  return sendEmail({
    to,
    subject: `Custom Quote Request Received (#${bookingNumber}) — WE Ice Cream Truck`,
    html,
  });
}

// ─── OWNER NOTIFICATIONS ──────────────────────────────────────────
function formatEventDate(dateObj: Date | string | null | undefined) {
  if (!dateObj) return "";
  try {
    return new Date(dateObj).toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return String(dateObj);
  }
}

export async function sendOwnerNewBookingEmail(booking: any) {
  const to = getAdminRecipients();
  const portalUrl = `${SITE_URL}/admin/bookings/${encodeURIComponent(booking.id)}`;
  const dateStr = formatEventDate(booking.eventDate);
  const subject = `New Booking Received — ${booking.customer?.firstName || "Customer"} ${booking.customer?.lastName || ""} — ${dateStr}`;
  const html = `
    <h2 style="color:${BRAND_NAVY};margin-top:0;">New Booking Received</h2>
    <table width="100%" cellpadding="10" cellspacing="0" style="border-collapse:collapse;font-size:15px;color:#374151;">
      <tr><td width="35%" style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Customer Name</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.customer?.firstName)} ${escapeHtml(booking.customer?.lastName)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Phone Number</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.customer?.phone || "N/A")}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Email Address</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.customer?.email || "N/A")}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Event Date</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(dateStr)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Start Time</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.startTime)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Package Selected</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.package?.name || "Custom Package")}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Location</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.address)}, ${escapeHtml(booking.city)} ${escapeHtml(booking.zip)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Guest Count</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.guests)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Status</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.status)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Special Requests</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.notes || "None")}</td></tr>
    </table>
    <br/>
    <div style="text-align:center;">
      <a href="${portalUrl}" style="display:inline-block;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:14px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">View Booking</a>
    </div>
  `;
  return sendEmail({ to, subject, html, replyTo: booking.customer?.email });
}

export async function sendOwnerRequiresApprovalEmail(booking: any) {
  const to = getAdminRecipients();
  const portalUrl = `${SITE_URL}/admin/bookings/${encodeURIComponent(booking.id)}`;
  const html = `
    <h2 style="color:${BRAND_NAVY};margin-top:0;">Booking Awaiting Approval</h2>
    <p>The following booking requires manual approval:</p>
    <table width="100%" cellpadding="8" cellspacing="0" style="border-collapse:collapse;font-size:15px;color:#374151;">
      <tr><td width="35%" style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Customer Name</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.customer?.firstName)} ${escapeHtml(booking.customer?.lastName)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Date</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(formatEventDate(booking.eventDate))}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Package</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.package?.name || "Custom Package")}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Booking ID</td><td style="border-bottom:1px solid #E5E7EB;">#${escapeHtml(booking.bookingNumber)}</td></tr>
    </table>
    <br/><div style="text-align:center;"><a href="${portalUrl}" style="display:inline-block;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:14px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">Review &amp; Approve Booking</a></div>
  `;
  return sendEmail({
    to,
    subject: `Booking Awaiting Approval — #${booking.bookingNumber}`,
    html,
    replyTo: booking.customer?.email,
  });
}

export async function sendOwnerLateBookingAlert(booking: any) {
  const to = getAdminRecipients();
  const portalUrl = `${SITE_URL}/admin/bookings/${encodeURIComponent(booking.id)}`;
  const html = `
    <h2 style="color:${BRAND_CORAL};margin-top:0;">URGENT — Last Minute Booking</h2>
    <p>A booking was submitted with short lead time before the event:</p>
    <table width="100%" cellpadding="10" cellspacing="0" style="border-collapse:collapse;font-size:15px;color:#374151;">
      <tr><td width="35%" style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Customer Name</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.customer?.firstName)} ${escapeHtml(booking.customer?.lastName)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Event Date</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(formatEventDate(booking.eventDate))}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Start Time</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.startTime)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Location</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.address)}, ${escapeHtml(booking.city)} ${escapeHtml(booking.zip)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Package</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.package?.name || "Custom Package")}</td></tr>
    </table>
    <br/><div style="text-align:center;"><a href="${portalUrl}" style="display:inline-block;background:${BRAND_CORAL};color:#FFFFFF;padding:14px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">View Urgent Booking</a></div>
  `;
  return sendEmail({
    to,
    subject: `URGENT — Short-Notice Booking #${booking.bookingNumber || ""}`,
    html,
    replyTo: booking.customer?.email,
  });
}

export async function sendOwnerEventReminderEmail(booking: any) {
  const to = getAdminRecipients();
  const portalUrl = `${SITE_URL}/admin/bookings/${encodeURIComponent(booking.id)}`;
  const html = `
    <h2 style="color:${BRAND_NAVY};margin-top:0;">Upcoming Event Reminder</h2>
    <p>This is a 24-hour reminder for the following upcoming confirmed event:</p>
    <table width="100%" cellpadding="8" cellspacing="0" style="border-collapse:collapse;font-size:15px;color:#374151;">
      <tr><td width="35%" style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Booking #</td><td style="border-bottom:1px solid #E5E7EB;">#${escapeHtml(booking.bookingNumber)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Customer Name</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.customer?.firstName)} ${escapeHtml(booking.customer?.lastName)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Date</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(formatEventDate(booking.eventDate))}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Time</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.startTime)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Address</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.address)}, ${escapeHtml(booking.city)} ${escapeHtml(booking.zip)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Package</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(booking.package?.name || "Custom Package")}</td></tr>
    </table>
    <br/><div style="text-align:center;"><a href="${portalUrl}" style="display:inline-block;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:14px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">Review Booking Details</a></div>
  `;
  return sendEmail({
    to,
    subject: `Upcoming Event Reminder — #${booking.bookingNumber || ""}`,
    html,
  });
}

// ─── INQUIRY REPLY / ESCALATION ──────────────────────────────────
export async function sendChatEscalationOwnerEmail(inquiry: {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  notes?: string | null;
  pageUrl?: string | null;
  createdAt?: Date | string;
}) {
  const inquiryUrl = `${SITE_URL}/admin/inquiries`;
  const timestamp = inquiry.createdAt
    ? new Date(inquiry.createdAt).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : new Date().toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      });

  const html = `
    <div style="text-align:center;padding:24px 0 20px;">
      <h2 style="margin:0 0 8px;color:${BRAND_NAVY};font-size:26px;font-weight:900;">Human Support Requested</h2>
      <p style="margin:0;color:#6B7280;font-size:15px;font-weight:600;">A customer requested live assistance via the AI Chat Widget.</p>
    </div>
    <table width="100%" cellpadding="12" cellspacing="0" style="font-size:15px;color:#374151;border-collapse:collapse;margin-bottom:24px;background:#F8F9FC;border-radius:12px;">
      <tr><td width="35%" style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #E5E7EB;">Customer Name</td><td style="border-bottom:1px solid #E5E7EB;font-weight:600;">${escapeHtml(inquiry.name)}</td></tr>
      <tr><td style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #E5E7EB;">Email</td><td style="border-bottom:1px solid #E5E7EB;font-weight:600;"><a href="mailto:${escapeHtml(inquiry.email)}" style="color:${BRAND_NAVY};font-weight:700;">${escapeHtml(inquiry.email)}</a></td></tr>
      <tr><td style="font-weight:800;color:${BRAND_NAVY};border-bottom:1px solid #E5E7EB;">Phone</td><td style="border-bottom:1px solid #E5E7EB;font-weight:600;">${escapeHtml(inquiry.phone || "Not provided")}</td></tr>
      <tr><td style="font-weight:800;color:${BRAND_NAVY};">Timestamp</td><td style="font-weight:600;">${escapeHtml(timestamp)}</td></tr>
    </table>
    ${inquiry.notes ? `<div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:16px 20px;margin-bottom:24px;"><p style="margin:0 0 8px;font-size:12px;font-weight:900;text-transform:uppercase;color:${BRAND_NAVY};">Chat Context</p><p style="margin:0;color:#374151;font-size:14px;font-weight:600;white-space:pre-wrap;">${escapeHtml(inquiry.notes)}</p></div>` : ""}
    <div style="text-align:center;margin-top:16px;">
      <a href="${inquiryUrl}" style="display:block;width:100%;box-sizing:border-box;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:18px 24px;border-radius:12px;text-decoration:none;font-weight:900;font-size:16px;text-transform:uppercase;">View Conversation in Admin Inbox</a>
    </div>
  `;
  return sendEmail({
    to: getAdminRecipients(),
    subject: `Human Support Requested — ${inquiry.name}`,
    html,
    title: "Human Support Requested",
    replyTo: inquiry.email,
  });
}

// ─── GOOGLE REVIEW REQUEST ───────────────────────────────────────
export async function sendGoogleReviewRequestEmail(booking: {
  id: string;
  bookingNumber: string;
  eventDate: Date;
  eventType: string;
  customer: { firstName: string; lastName: string; email: string };
  package?: { name: string } | null;
}) {
  const customerName = escapeHtml(booking.customer.firstName);
  const packageName = escapeHtml(booking.package?.name ?? "Ice Cream Truck");
  const eventDate = new Date(booking.eventDate).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const html = `
    <div style="text-align:center;margin-bottom:24px;">
      <h1 style="font-size:26px;font-weight:900;color:${BRAND_NAVY};margin:0 0 8px;">Thank You, ${customerName}!</h1>
      <p style="font-size:15px;color:#6B7280;font-weight:600;margin:0;">We hope your event was absolutely delicious.</p>
    </div>
    <div style="background:#F9FAFB;border:2px solid #FEF3C7;border-radius:16px;padding:24px;margin-bottom:24px;text-align:center;">
      <p style="font-size:15px;color:${BRAND_NAVY};font-weight:700;margin:0 0 4px;">Your recent event</p>
      <p style="font-size:20px;font-weight:900;color:${BRAND_NAVY};margin:0;">${packageName} — ${escapeHtml(eventDate)}</p>
    </div>
    <p style="font-size:16px;color:#374151;font-weight:600;line-height:1.7;margin-bottom:20px;">
      It was a pleasure serving your event! If you enjoyed your WE Ice Cream Truck experience, we'd be incredibly grateful if you could take 30 seconds to leave us a review on Google.
    </p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${GOOGLE_REVIEW_URL}" style="display:inline-block;background:${BRAND_CORAL};color:${BRAND_NAVY};padding:18px 40px;border-radius:50px;text-decoration:none;font-weight:900;font-size:17px;">Leave a Google Review</a>
    </div>
    <p style="font-size:13px;color:#9CA3AF;font-weight:600;text-align:center;margin-top:20px;">Takes less than 30 seconds — thank you for supporting our small business!</p>
    <div style="margin-top:24px;padding:16px;background:#F9FAFB;border-radius:12px;text-align:center;">
      <p style="font-size:13px;color:#6B7280;font-weight:600;margin:0 0 4px;">Planning another celebration?</p>
      <a href="${SITE_URL}/packages" style="color:${BRAND_CORAL};font-weight:800;font-size:14px;">Book your next event &rarr;</a>
    </div>
  `;
  return sendEmail({
    to: booking.customer.email,
    subject: `${booking.customer.firstName}, thank you for choosing WE Ice Cream Truck!`,
    html,
    title: "Thank You — WE Ice Cream Truck",
  });
}

// ─── CONTACT AND QUOTE REQUEST NOTIFICATIONS ──────────────────
export async function sendContactMessageNotification(data: {
  name: string;
  email: string;
  message: string;
}) {
  const html = `
    <h2 style="color:${BRAND_NAVY};margin-top:0;">New Contact Form Message</h2>
    <table width="100%" cellpadding="10" cellspacing="0" style="border-collapse:collapse;font-size:15px;color:#374151;">
      <tr><td width="25%" style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Name</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(data.name)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Email</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(data.email)}</td></tr>
    </table>
    <div style="margin-top:20px;padding:15px;background:#F9FAFB;border-left:4px solid ${BRAND_CORAL};">
      <p style="margin:0;font-weight:600;white-space:pre-wrap;">${escapeHtml(data.message)}</p>
    </div>
  `;
  return sendEmail({
    to: getAdminRecipients(),
    subject: `Contact Form Message from ${data.name}`,
    html,
    replyTo: data.email,
  });
}

export async function sendQuoteRequestNotification(inquiry: any) {
  const portalUrl = `${SITE_URL}/admin/inquiries`;
  const html = `
    <h2 style="color:${BRAND_NAVY};margin-top:0;">New Custom Quote Request</h2>
    <table width="100%" cellpadding="10" cellspacing="0" style="border-collapse:collapse;font-size:15px;color:#374151;">
      <tr><td width="35%" style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Customer Name</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(inquiry.name)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Phone</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(inquiry.phone || "N/A")}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Email</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(inquiry.email)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Event Type</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(inquiry.eventType)}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Event Date</td><td style="border-bottom:1px solid #E5E7EB;">${inquiry.eventDate ? escapeHtml(new Date(inquiry.eventDate).toLocaleDateString("en-US", { timeZone: "UTC" })) : "N/A"}</td></tr>
      <tr><td style="font-weight:bold;border-bottom:1px solid #E5E7EB;">Guest Count</td><td style="border-bottom:1px solid #E5E7EB;">${escapeHtml(inquiry.guestCount || "N/A")}</td></tr>
    </table>
    ${inquiry.notes ? `<div style="margin-top:20px;padding:15px;background:#F9FAFB;border-left:4px solid ${BRAND_CORAL};"><p style="margin:0;font-weight:600;white-space:pre-wrap;">${escapeHtml(inquiry.notes)}</p></div>` : ""}
    <br/><div style="text-align:center;"><a href="${portalUrl}" style="display:inline-block;background:${BRAND_NAVY};color:${BRAND_CORAL};padding:14px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">View in Admin</a></div>
  `;
  return sendEmail({
    to: getAdminRecipients(),
    subject: `Custom Quote Request: ${inquiry.name}`,
    html,
    replyTo: inquiry.email,
  });
}

// Keep unused default export clean if needed
export { BUSINESS_CONFIG, ADMIN_EMAIL };
