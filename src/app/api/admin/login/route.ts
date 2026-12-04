import { NextRequest, NextResponse } from "next/server";
import { setAdminSession } from "@/lib/admin-auth";
import { verifyPassword } from "@/lib/user-auth";
import { getActiveAdminAuthConfig } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();

    const submittedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const submittedPass = typeof password === "string" ? password : "";

    const config = await getActiveAdminAuthConfig();
    const emailMatches = Boolean(submittedEmail) && submittedEmail === config.email;
    const passwordMatches = config.storedPasswordHash
      ? verifyPassword(submittedPass, config.storedPasswordHash)
      : submittedPass === config.envPass;

    if (!emailMatches || !passwordMatches) {
      console.warn("[api/admin/login] rejected", {
        emailMatches,
        passwordMatches,
        hasStoredCredentials: Boolean(config.storedPasswordHash),
        submittedEmailLen: submittedEmail.length,
        expectedEmailLen: config.email.length,
        submittedPassLen: submittedPass.length,
      });
      return NextResponse.json(
        { success: false, error: "Invalid admin credentials" },
        { status: 401 }
      );
    }

    await setAdminSession();

    return NextResponse.json({ success: true, message: "Logged in successfully" });
  } catch {
    return NextResponse.json(
      { success: false, error: "Server error during authentication" },
      { status: 500 }
    );
  }
}
