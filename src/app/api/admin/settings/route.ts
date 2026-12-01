export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";

const ALLOWED_SETTING_KEYS = new Set([
  "companyName",
  "companyAddress",
  "companyPhone",
  "companyEmail",
  "logoUrl",
  "faviconUrl",
  "businessHours",
  "serviceRadius",
  "travelFeePerMile",
  "taxRate",
  "seoTitle",
  "seoDescription",
  "facebookUrl",
  "instagramUrl",
  "bookingAutoApprove",
  "aiAssistantName",
  "aiAssistantSystemPrompt",
  "COMPANY_ZIP_CODE",
]);

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw lastError;
}

export async function GET(req: Request) {
  try {
    const auth = await requirePermission(req, "settings.view");
    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      );
    }

    const settings = await withRetry(() => prisma.setting.findMany());
    const dict = settings.reduce(
      (acc: Record<string, string>, s) => {
        // Never expose OAuth secrets/tokens via general settings endpoint
        if (
          s.key.startsWith("google_calendar_") ||
          s.key.toLowerCase().includes("token") ||
          s.key.toLowerCase().includes("secret")
        ) {
          return acc;
        }
        acc[s.key] = s.value;
        return acc;
      },
      {} as Record<string, string>,
    );
    return NextResponse.json(dict);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("Settings API GET error:", msg);
    return NextResponse.json(
      { error: "Failed to fetch settings" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requirePermission(req, "settings.update");
    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      );
    }

    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid settings payload" },
        { status: 400 },
      );
    }

    const entries = Object.entries(body).filter(
      ([key, value]) =>
        ALLOWED_SETTING_KEYS.has(key) &&
        (typeof value === "string" || typeof value === "number" || typeof value === "boolean"),
    );

    if (entries.length === 0) {
      return NextResponse.json(
        { error: "No valid setting keys provided" },
        { status: 400 },
      );
    }

    await withRetry(async () => {
      for (const [key, value] of entries) {
        await prisma.setting.upsert({
          where: { key },
          update: { value: String(value) },
          create: { key, value: String(value) },
        });
      }
    });

    try {
      revalidateTag("settings", "max");
    } catch {}

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("Settings API POST error:", msg);
    return NextResponse.json(
      { error: "Failed to update settings" },
      { status: 500 },
    );
  }
}
