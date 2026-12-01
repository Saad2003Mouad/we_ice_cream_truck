export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import { z } from "zod";

const VALID_ROLES = [
  "OWNER",
  "ADMIN",
  "DISPATCHER",
  "DRIVER",
  "SUPPORT",
  "VIEWER",
] as const;

const UpdateUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: z.enum(VALID_ROLES).optional(),
  permissions: z.array(z.string()).optional(),
  active: z.boolean().optional(),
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

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requirePermission(req, "users.update");
    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      );
    }
    const loggedInUser = auth.user!;
    const { id } = await params;

    const targetUser = await prisma.user.findUnique({ where: { id } });
    if (!targetUser || targetUser.deletedAt) {
      return NextResponse.json(
        { success: false, error: "User not found" },
        { status: 404 },
      );
    }
    if (targetUser.role === "OWNER" && loggedInUser.role !== "OWNER") {
      return NextResponse.json(
        { success: false, error: "Only an OWNER can modify OWNER users." },
        { status: 403 },
      );
    }

    const rawBody = await req.json();
    const parsed = UpdateUserSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid update payload" },
        { status: 400 },
      );
    }

    const { name, role, permissions, active } = parsed.data;

    if (
      (role === "OWNER" || role === "ADMIN" || targetUser.role === "OWNER") &&
      loggedInUser.role !== "OWNER"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Only an OWNER can assign or modify OWNER/ADMIN roles.",
        },
        { status: 403 },
      );
    }

    if (id === loggedInUser.id && (active === false || (role && role !== loggedInUser.role))) {
      return NextResponse.json(
        {
          success: false,
          error: "You cannot deactivate or demote your own account.",
        },
        { status: 400 },
      );
    }

    const data: Record<string, unknown> = {};
    if (name !== undefined) data.name = name;
    if (role !== undefined) data.role = role;
    if (permissions !== undefined) data.permissions = JSON.stringify(permissions);
    if (active !== undefined) data.active = active;

    const updatedUser = await prisma.user.update({
      where: { id },
      data,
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
        entityId: updatedUser.id,
        action: "USER_UPDATED",
        metadataJson: JSON.stringify({ updatedFields: Object.keys(data) }),
        actorId: loggedInUser.id,
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        ...updatedUser,
        permissions: parsePermissions(updatedUser.permissions),
      },
    });
  } catch (error) {
    console.error("Failed to update user", error);
    return NextResponse.json(
      { success: false, error: "Failed to update user" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requirePermission(req, "users.delete");
    if (!auth.success)
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      );

    const { id } = await params;
    if (auth.user!.id === id) {
      return NextResponse.json(
        { success: false, error: "You cannot delete your own account." },
        { status: 400 },
      );
    }

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target || target.deletedAt)
      return NextResponse.json(
        { success: false, error: "User not found" },
        { status: 404 },
      );
    if (
      (target.role === "OWNER" || target.role === "ADMIN") &&
      auth.user!.role !== "OWNER"
    ) {
      return NextResponse.json(
        { success: false, error: "Only OWNER can delete OWNER or ADMIN accounts." },
        { status: 403 },
      );
    }

    await prisma.user.update({
      where: { id },
      data: { deletedAt: new Date(), active: false },
    });

    await prisma.auditLog.create({
      data: {
        entityType: "USER",
        entityId: id,
        action: "USER_SOFT_DELETED",
        actorId: auth.user!.id,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete user", error);
    return NextResponse.json(
      { success: false, error: "Failed to delete user" },
      { status: 500 },
    );
  }
}
