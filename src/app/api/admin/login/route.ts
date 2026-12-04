import { NextRequest, NextResponse } from "next/server";
import { setAdminSession } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

function cleanEnvValue(raw: string | undefined, fallback: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return fallback;
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();

    const submittedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const submittedPass = typeof password === "string" ? password : "";
    const expectedEmail = cleanEnvValue(
      process.env.ADMIN_EMAIL,
      "admin@mashahub.com"
    ).toLowerCase();
    const expectedPass = cleanEnvValue(process.env.ADMIN_PASSWORD, "admin123");

    const emailMatches = Boolean(submittedEmail) && submittedEmail === expectedEmail;
    const passwordMatches = submittedPass === expectedPass;

    if (!emailMatches || !passwordMatches) {
      console.warn("[api/admin/login] rejected", {
        emailMatches,
        passwordMatches,
        submittedEmailLen: submittedEmail.length,
        expectedEmailLen: expectedEmail.length,
        submittedPassLen: submittedPass.length,
        expectedPassLen: expectedPass.length,
      });
      return NextResponse.json(
        { success: false, error: "Invalid admin credentials" },
        { status: 401 }
      );
    }

    // Issue secure session cookie
    await setAdminSession();

    return NextResponse.json({ success: true, message: "Logged in successfully" });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Server error during authentication" },
      { status: 500 }
    );
  }
}
