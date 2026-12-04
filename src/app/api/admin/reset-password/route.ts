import { NextRequest, NextResponse } from "next/server";
import { hashPassword } from "@/lib/user-auth";
import { saveAdminCredentials } from "@/lib/firestore";
import { getActiveAdminAuthConfig, verifyAndConsumeResetOtp } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { email, code, newPassword } = await req.json();
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanCode = typeof code === "string" ? code.trim() : "";
    const nextPass = typeof newPassword === "string" ? newPassword : "";

    if (!cleanEmail || !cleanCode || !nextPass) {
      return NextResponse.json(
        { success: false, error: "Email, reset code, and new password are required." },
        { status: 400 }
      );
    }

    if (nextPass.length < 8) {
      return NextResponse.json(
        { success: false, error: "New admin password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const config = await getActiveAdminAuthConfig();
    if (cleanEmail !== config.email) {
      return NextResponse.json(
        { success: false, error: "No admin account matches that email address." },
        { status: 404 }
      );
    }

    const verified = await verifyAndConsumeResetOtp({
      scope: "admin",
      targetId: "admin",
      email: config.email,
      code: cleanCode,
    });

    if (!verified.ok) {
      return NextResponse.json(
        { success: false, error: verified.error },
        { status: verified.status }
      );
    }

    await saveAdminCredentials({
      email: config.email,
      passwordHash: hashPassword(nextPass),
      recoveryPhone: config.recoveryPhone,
    });

    return NextResponse.json({
      success: true,
      message: "Admin password reset successful. You can now sign in with your new password.",
    });
  } catch (err) {
    console.error("[api/admin/reset-password]", err);
    return NextResponse.json(
      { success: false, error: "Failed to reset admin password." },
      { status: 500 }
    );
  }
}
