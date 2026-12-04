import { NextRequest, NextResponse } from "next/server";
import { findUserByEmail } from "@/lib/firestore";
import { verifyPassword, setUserSession } from "@/lib/user-auth";
import { setAdminSession } from "@/lib/admin-auth";
import { verifyAdminCredentials } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: "Email and password are required." },
        { status: 400 }
      );
    }

    // Check admin credentials first so admins can also sign in through the main Sign In page
    const adminCheck = await verifyAdminCredentials(email, password);
    if (adminCheck.ok) {
      await setAdminSession();
      return NextResponse.json({
        success: true,
        isAdmin: true,
        redirectTo: "/admin",
      });
    }

    const user = await findUserByEmail(String(email));
    if (!user) {
      return NextResponse.json(
        { success: false, error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const isValid = verifyPassword(String(password), user.passwordHash);
    if (!isValid) {
      return NextResponse.json(
        { success: false, error: "Invalid email or password." },
        { status: 401 }
      );
    }

    await setUserSession(user);

    return NextResponse.json({
      success: true,
      isAdmin: false,
      redirectTo: "/dashboard",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
      },
    });
  } catch (err) {
    console.error("[api/auth/login]", err);
    return NextResponse.json(
      { success: false, error: "Sign in error. Please try again." },
      { status: 500 }
    );
  }
}
