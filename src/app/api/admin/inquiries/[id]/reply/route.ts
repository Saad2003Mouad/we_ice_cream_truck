export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import { sendEmail, escapeHtml } from "@/lib/email";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requirePermission(req, "bookings.update");
    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      );
    }

    const { subject, body } = await req.json();
    if (!body || typeof body !== "string" || !body.trim()) {
      return NextResponse.json(
        { success: false, error: "Reply message body is required" },
        { status: 400 },
      );
    }

    const { id } = await params;
    const inquiry = await prisma.inquiry.findUnique({ where: { id } });
    if (!inquiry) {
      return NextResponse.json(
        { success: false, error: "Inquiry not found" },
        { status: 404 },
      );
    }

    if (!inquiry.email || inquiry.email === "Not provided") {
      return NextResponse.json(
        {
          success: false,
          error:
            "No valid email address found for this inquiry. The customer did not provide an email.",
        },
        { status: 400 },
      );
    }

    const replySubject =
      typeof subject === "string" && subject.trim()
        ? subject.replace(/[\r\n]+/g, " ").trim().slice(0, 200)
        : "WE Ice Cream Truck Support Response";
    const siteUrl = (
      process.env.NEXT_PUBLIC_SITE_URL || "https://weicecreamtruck.com"
    ).replace(/\/+$/, "");

    const emailSent = await sendEmail({
      to: inquiry.email,
      subject: replySubject,
      html: `
        <h2 style="margin:0 0 8px;color:#0A1128;font-size:24px;font-weight:900;">Hi ${escapeHtml(inquiry.name)},</h2>
        <p style="margin:0 0 24px;color:#4B5563;font-size:16px;line-height:1.6;font-weight:600;">
          Thank you for reaching out to WE Ice Cream Truck. Here is our response to your inquiry:
        </p>

        <div style="background:#F8F9FC;border-left:4px solid #FF6B6B;border-radius:4px 12px 12px 4px;padding:20px 24px;margin-bottom:28px;">
          <p style="margin:0;color:#1F2937;font-size:16px;font-weight:600;white-space:pre-wrap;line-height:1.7;">${escapeHtml(body)}</p>
        </div>

        <div style="background:#FFFBEB;border:1px solid #F59E0B;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
          <p style="margin:0;color:#92400E;font-size:14px;font-weight:700;">
            Need more help? Reply to this email or call us directly at
            <a href="tel:7818247000" style="color:#0A1128;font-weight:900;">781-824-7000</a>.
          </p>
        </div>

        <div style="text-align:center;">
          <a href="${siteUrl}/packages" style="display:inline-block;background:#0A1128;color:#FF6B6B;padding:14px 28px;border-radius:12px;text-decoration:none;font-weight:900;font-size:15px;">
            View Our Packages &rarr;
          </a>
        </div>

        <p style="margin:24px 0 0;color:#9CA3AF;font-size:13px;font-weight:700;text-align:center;">
          WE Ice Cream Truck Concierge Team
        </p>
      `,
      title: replySubject,
    });

    if (!emailSent) {
      return NextResponse.json(
        {
          success: false,
          error: "Failed to send email. SMTP transporter returned failure.",
        },
        { status: 500 },
      );
    }

    await prisma.auditLog.create({
      data: {
        entityType: "INQUIRY",
        entityId: inquiry.id,
        action: "REPLY_SENT_VIA_EMAIL",
        actorId: auth.user?.id,
        metadataJson: JSON.stringify({
          subject: replySubject,
          bodyLength: body.length,
        }),
      },
    });

    const updatedInquiry = await prisma.inquiry.update({
      where: { id: inquiry.id },
      data: { status: "IN_PROGRESS" },
    });

    return NextResponse.json({
      success: true,
      message: "Email sent successfully",
      data: updatedInquiry,
    });
  } catch (error) {
    console.error("Failed to send email reply", error);
    return NextResponse.json(
      { success: false, error: "Failed to send email" },
      { status: 500 },
    );
  }
}
