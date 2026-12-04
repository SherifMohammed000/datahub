import { NextRequest, NextResponse } from "next/server";
import { findUserByEmail, updateUserPasswordHash } from "@/lib/firestore";
import { hashPassword } from "@/lib/user-auth";
import { verifyAndConsumeResetOtp } from "@/lib/password-reset";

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

    if (nextPass.length < 6) {
      return NextResponse.json(
        { success: false, error: "New password must be at least 6 characters long." },
        { status: 400 }
      );
    }

    const user = await findUserByEmail(cleanEmail);
    if (!user) {
      return NextResponse.json(
        { success: false, error: "No account found with that email address." },
        { status: 404 }
      );
    }

    const verified = await verifyAndConsumeResetOtp({
      scope: "customer",
      targetId: user.id,
      email: user.email,
      code: cleanCode,
    });

    if (!verified.ok) {
      return NextResponse.json(
        { success: false, error: verified.error },
        { status: verified.status }
      );
    }

    await updateUserPasswordHash(user.id, hashPassword(nextPass));

    return NextResponse.json({
      success: true,
      message: "Password reset successful. You can now sign in with your new password.",
    });
  } catch (err) {
    console.error("[api/auth/reset-password]", err);
    return NextResponse.json(
      { success: false, error: "Failed to reset password." },
      { status: 500 }
    );
  }
}
