import { NextRequest, NextResponse } from "next/server";
import { setAdminSession } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();

    const submittedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const expectedEmail = (process.env.ADMIN_EMAIL ?? "admin@mashahub.com")
      .trim()
      .toLowerCase();
    const expectedPass = process.env.ADMIN_PASSWORD ?? "admin123";

    if (!submittedEmail || submittedEmail !== expectedEmail || password !== expectedPass) {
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
