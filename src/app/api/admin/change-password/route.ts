import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { hashPassword, verifyPassword } from "@/lib/user-auth";
import { saveAdminCredentials } from "@/lib/firestore";
import { getActiveAdminAuthConfig } from "@/lib/password-reset";
import { validateGhanaPhone } from "@/lib/phone";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const config = await getActiveAdminAuthConfig();
  return NextResponse.json({
    success: true,
    email: config.email,
    recoveryPhone: config.recoveryPhone ?? "",
    usingCustomPassword: Boolean(config.storedPasswordHash),
  });
}

export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { currentPassword, newPassword, recoveryPhone } = await req.json();
    const cur = typeof currentPassword === "string" ? currentPassword : "";
    const next = typeof newPassword === "string" ? newPassword : "";
    const rawPhone = typeof recoveryPhone === "string" ? recoveryPhone.trim() : "";

    if (!cur || !next) {
      return NextResponse.json(
        { success: false, error: "Current password and new password are required." },
        { status: 400 }
      );
    }

    if (next.length < 8) {
      return NextResponse.json(
        { success: false, error: "New admin password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    let cleanRecoveryPhone: string | null = null;
    if (rawPhone) {
      const validPhone = validateGhanaPhone(rawPhone);
      if (!validPhone.ok) {
        return NextResponse.json(
          { success: false, error: validPhone.error },
          { status: 400 }
        );
      }
      cleanRecoveryPhone = validPhone.clean;
    }

    const config = await getActiveAdminAuthConfig();
    const currentValid = config.storedPasswordHash
      ? verifyPassword(cur, config.storedPasswordHash)
      : cur === config.envPass;

    if (!currentValid) {
      return NextResponse.json(
        { success: false, error: "Current admin password is incorrect." },
        { status: 401 }
      );
    }

    await saveAdminCredentials({
      email: config.email,
      passwordHash: hashPassword(next),
      recoveryPhone: cleanRecoveryPhone ?? config.recoveryPhone,
    });

    return NextResponse.json({
      success: true,
      message: "Admin password updated successfully.",
    });
  } catch (err) {
    console.error("[api/admin/change-password]", err);
    return NextResponse.json(
      { success: false, error: "Failed to update admin password." },
      { status: 500 }
    );
  }
}
