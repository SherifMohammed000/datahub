import { NextRequest, NextResponse } from "next/server";
import { getActiveAdminAuthConfig, issueSmsResetOtp } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { email } = await req.json();
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!cleanEmail || !cleanEmail.includes("@")) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid admin email address." },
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

    if (!config.recoveryPhone) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Admin recovery phone is not set. Set ADMIN_RECOVERY_PHONE in Vercel Environment Variables (and MNOTIFY_API_KEY) to enable SMS resets.",
        },
        { status: 400 }
      );
    }

    const issued = await issueSmsResetOtp({
      scope: "admin",
      targetId: "admin",
      email: config.email,
      phone: config.recoveryPhone,
    });

    if (!issued.ok) {
      return NextResponse.json(
        { success: false, error: issued.error },
        { status: issued.status }
      );
    }

    return NextResponse.json({
      success: true,
      maskedPhone: issued.maskedPhone,
      message: `A 6-digit admin verification code was sent via SMS to ${issued.maskedPhone}.`,
    });
  } catch (err) {
    console.error("[api/admin/forgot-password]", err);
    return NextResponse.json(
      { success: false, error: "Could not start admin password reset." },
      { status: 500 }
    );
  }
}
