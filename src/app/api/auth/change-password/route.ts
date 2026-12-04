import { NextRequest, NextResponse } from "next/server";
import { getUserSession, hashPassword, verifyPassword } from "@/lib/user-auth";
import { findUserById, updateUserPasswordHash } from "@/lib/firestore";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { currentPassword, newPassword } = await req.json();
    const cur = typeof currentPassword === "string" ? currentPassword : "";
    const next = typeof newPassword === "string" ? newPassword : "";

    if (!cur || !next) {
      return NextResponse.json(
        { success: false, error: "Current password and new password are required." },
        { status: 400 }
      );
    }

    if (next.length < 6) {
      return NextResponse.json(
        { success: false, error: "New password must be at least 6 characters long." },
        { status: 400 }
      );
    }

    const user = await findUserById(session.id);
    if (!user) {
      return NextResponse.json({ success: false, error: "Account not found." }, { status: 404 });
    }

    if (!verifyPassword(cur, user.passwordHash)) {
      return NextResponse.json(
        { success: false, error: "Current password is incorrect." },
        { status: 401 }
      );
    }

    await updateUserPasswordHash(user.id, hashPassword(next));

    return NextResponse.json({
      success: true,
      message: "Your password has been updated.",
    });
  } catch (err) {
    console.error("[api/auth/change-password]", err);
    return NextResponse.json(
      { success: false, error: "Failed to update password." },
      { status: 500 }
    );
  }
}
