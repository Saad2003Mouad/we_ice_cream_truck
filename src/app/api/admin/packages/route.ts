import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requirePermission(req, "packages.view");
    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      );
    }

    const packages = await prisma.package.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
    });

    return NextResponse.json({ success: true, data: packages });
  } catch (error: any) {
    console.error("Fetch admin packages error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requirePermission(req, "packages.create");
    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      );
    }

    const data = await req.json();

    // Auto increment sortOrder if not provided
    if (!data.sortOrder) {
      const maxSort = await prisma.package.aggregate({
        _max: { sortOrder: true },
      });
      data.sortOrder = (maxSort._max.sortOrder || 0) + 1;
    }

    const slug =
      data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Date.now();

    const newPkg = await prisma.package.create({
      data: {
        name: data.name,
        slug: slug,
        description: data.description || "",
        serviceType: data.serviceType || "TRUCK",
        price: parseFloat(data.price || "0"),
        servings: parseInt(data.servings || "0", 10),
        durationMins: parseInt(data.durationMins || "45", 10),
        extraGuestPrice: parseFloat(data.extraGuestPrice || "5"),
        extraPiecePrice: parseFloat(data.extraPiecePrice || "0"),
        features: JSON.stringify(Array.isArray(data.features) ? data.features : []),
        imageUrl: data.image || data.imageUrl || "/images/classic-truck.jpg",
        isActive: data.isActive !== false,
        sortOrder: data.sortOrder,
      },
    });

    revalidatePath("/");
    revalidatePath("/packages");
    revalidatePath("/book");
    revalidatePath("/cities/[slug]", "page");

    return NextResponse.json({ success: true, data: newPkg });
  } catch (error: any) {
    console.error("Create package error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}
