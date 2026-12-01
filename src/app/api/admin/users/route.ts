export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import bcrypt from "bcryptjs";
import { z } from "zod";

const VALID_ROLES = [
  "OWNER",
  "ADMIN",
  "DISPATCHER",
  "DRIVER",
  "SUPPORT",
  "VIEWER",
] as const;

const CreateUserSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(100),
  email: z.string().trim().email("Valid email required"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  role: z.enum(VALID_ROLES),
  permissions: z.array(z.string()).optional(),
});

function parsePermissions(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePermission(req, "users.view");
    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      );
    }

    const users = await prisma.user.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        permissions: true,
        active: true,
        createdAt: true,
      },
    });

    const formatted = users.map((u) => ({
      ...u,
      permissions: parsePermissions(u.permissions),
    }));

    return NextResponse.json({ success: true, data: formatted });
  } catch (error) {
    console.error("Failed to fetch users", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch users" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requirePermission(req, "users.create");
    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      );
    }
    const loggedInUser = auth.user!;

    const rawBody = await req.json();
    const parsed = CreateUserSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid input fields",
        },
        { status: 400 },
      );
    }

    const { name, email, role, permissions = [], password } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    if (
      (role === "OWNER" || role === "ADMIN") &&
      loggedInUser.role !== "OWNER"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Only an OWNER can create OWNER or ADMIN accounts.",
        },
        { status: 403 },
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        name,
        email: normalizedEmail,
        passwordHash,
        role,
        permissions: JSON.stringify(permissions),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        permissions: true,
        active: true,
        createdAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        entityType: "USER",
        entityId: user.id,
        action: "USER_CREATED",
        metadataJson: JSON.stringify({
          name,
          email: normalizedEmail,
          role,
          permissions,
        }),
        actorId: loggedInUser.id,
      },
    });

    return NextResponse.json({
      success: true,
      data: { ...user, permissions: parsePermissions(user.permissions) },
    });
  } catch (error: unknown) {
    console.error("Failed to create user", error);
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return NextResponse.json(
        { success: false, error: "Email already exists" },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { success: false, error: "Failed to create user" },
      { status: 500 },
    );
  }
}
