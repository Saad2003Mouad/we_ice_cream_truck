import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export * from "./permissions";
import { hasPermission } from "./permissions";

export async function getSessionUser(req: NextRequest | Request) {
  // Using getServerSession is more robust than getToken in App Router API routes
  const session = await getServerSession(authOptions);

  if (!session?.user) return null;

  const sessionUser = session.user as {
    id?: string;
    email?: string | null;
    role?: string;
    permissions?: string[];
  };

  if (!sessionUser.id || !sessionUser.role) return null;

  // Enforce live DB checks so deactivated/deleted staff or changed roles take effect immediately
  if (sessionUser.role !== "CUSTOMER") {
    const { prisma } = await import("@/lib/prisma");
    const dbUser = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: {
        id: true,
        email: true,
        role: true,
        permissions: true,
        active: true,
        deletedAt: true,
      },
    });
    if (!dbUser || !dbUser.active || dbUser.deletedAt) return null;

    let parsedPermissions: string[] = [];
    try {
      parsedPermissions =
        typeof dbUser.permissions === "string"
          ? JSON.parse(dbUser.permissions)
          : [];
    } catch {
      parsedPermissions = [];
    }

    return {
      id: dbUser.id,
      email: dbUser.email,
      role: dbUser.role,
      permissions: parsedPermissions,
    };
  }

  return {
    id: sessionUser.id,
    email: (sessionUser.email || "") as string,
    role: sessionUser.role,
    permissions: sessionUser.permissions || [],
  };
}

export async function checkPermission(
  req: NextRequest | Request,
  requiredPermission: string,
): Promise<boolean> {
  const user = await getSessionUser(req);
  if (!user) return false;
  return hasPermission(user.role, requiredPermission, user.permissions);
}

export async function requirePermission(
  req: NextRequest | Request,
  permission: string,
) {
  const user = await getSessionUser(req);
  if (!user) {
    return {
      success: false,
      status: 401,
      error: "Unauthenticated access: Please log in." as string,
      user: null,
    };
  }
  if (!hasPermission(user.role, permission, user.permissions)) {
    return {
      success: false,
      status: 403,
      error:
        "Unauthorized access: You lack the required permissions." as string,
      user,
    };
  }
  return { success: true, status: 200, error: null, user };
}

export function unauthenticated() {
  return NextResponse.json(
    { success: false, error: "Unauthenticated access: Please log in." },
    { status: 401 },
  );
}

export function unauthorized() {
  return NextResponse.json(
    {
      success: false,
      error: "Unauthorized access: You lack the required permissions.",
    },
    { status: 403 },
  );
}
