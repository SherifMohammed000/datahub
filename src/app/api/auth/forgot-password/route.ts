import { NextRequest, NextResponse } from "next/server";
import { findUserByEmail } from "@/lib/firestore";
import { getActiveAdminAuthConfig, issueSmsResetOtp } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { email } = await req.json();
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!cleanEmail || !cleanEmail.includes("@")) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const adminConfig = await getActiveAdminAuthConfig();
    if (cleanEmail === adminConfig.email) {
      const issuedAdmin = await issueSmsResetOtp({
        scope: "admin",
        targetId: "admin",
        email: adminConfig.email,
        phone: adminConfig.recoveryPhone,
      });

      if (!issuedAdmin.ok) {
        return NextResponse.json(
          { success: false, error: issuedAdmin.error },
          { status: issuedAdmin.status }
        );
      }

      return NextResponse.json({
        success: true,
        maskedPhone: issuedAdmin.maskedPhone,
        message: `A 6-digit verification code was sent via SMS to ${issuedAdmin.maskedPhone}.`,
      });
    }

    const user = await findUserByEmail(cleanEmail);
    if (!user) {
      return NextResponse.json(
        { success: false, error: "No account found with that email address." },
        { status: 404 }
      );
    }

    const issued = await issueSmsResetOtp({
      scope: "customer",
      targetId: user.id,
      email: user.email,
      phone: user.phone,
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
      message: `A 6-digit verification code was sent via SMS to ${issued.maskedPhone}.`,
    });
  } catch (err) {
    console.error("[api/auth/forgot-password]", err);
    return NextResponse.json(
      { success: false, error: "Could not process password reset request." },
      { status: 500 }
    );
  }
}
