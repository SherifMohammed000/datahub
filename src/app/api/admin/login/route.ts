import { NextRequest, NextResponse } from "next/server";
import { setAdminSession } from "@/lib/admin-auth";
import { verifyAdminCredentials } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();
    const result = await verifyAdminCredentials(email, password);

    if (!result.ok) {
      console.warn("[api/admin/login] rejected", {
        emailMatches: result.emailMatches,
        passwordMatches: result.passwordMatches,
        hasStoredCredentials: Boolean(result.config.storedPasswordHash),
        submittedEmailLen: result.submittedEmail.length,
        expectedEmailLen: result.config.email.length,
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
