import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import bcrypt from "bcryptjs";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePermission(req, "drivers.assign");
  if (!auth.success) {
    return NextResponse.json(
      { success: false, error: auth.error },
      { status: auth.status },
    );
  }

  const { id } = await params;
  const targetUser = await prisma.user.findUnique({ where: { id } });
  if (!targetUser || targetUser.deletedAt || targetUser.role !== "DRIVER") {
    return NextResponse.json(
      { success: false, error: "Driver account not found" },
      { status: 404 },
    );
  }

  const { name, email, password, phone, active } = await req.json();

  if (password && (typeof password !== "string" || password.length < 8)) {
    return NextResponse.json(
      { success: false, error: "Password must be at least 8 characters" },
      { status: 400 },
    );
  }

  const userUpdate: Record<string, unknown> = {};
  if (typeof email === "string" && email.trim()) {
    userUpdate.email = email.trim().toLowerCase();
  }
  if (typeof name === "string" && name.trim()) {
    userUpdate.name = name.trim();
  }
  if (password) {
    userUpdate.passwordHash = await bcrypt.hash(password, 12);
  }
  if (typeof active === "boolean") {
    userUpdate.active = active;
  }

  if (Object.keys(userUpdate).length > 0) {
    await prisma.user.update({
      where: { id },
      data: userUpdate,
    });
  }

  const driverUpdate: Record<string, unknown> = {};
  if (typeof active === "boolean") driverUpdate.active = active;
  if (phone !== undefined) driverUpdate.phone = phone;
  if (typeof name === "string" && name.trim()) {
    driverUpdate.displayName = name.trim();
  }
  if (Object.keys(driverUpdate).length > 0) {
    await prisma.driver.updateMany({
      where: { userId: id },
      data: driverUpdate,
    });
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePermission(req, "drivers.assign");
  if (!auth.success) {
    return NextResponse.json(
      { success: false, error: auth.error },
      { status: auth.status },
    );
  }

  const { id } = await params;
  const targetUser = await prisma.user.findUnique({ where: { id } });
  if (!targetUser || targetUser.role !== "DRIVER") {
    return NextResponse.json(
      { success: false, error: "Driver account not found" },
      { status: 404 },
    );
  }

  await prisma.driver.deleteMany({ where: { userId: id } });
  await prisma.user.update({
    where: { id },
    data: { deletedAt: new Date(), active: false },
  });
  return NextResponse.json({ success: true });
}
