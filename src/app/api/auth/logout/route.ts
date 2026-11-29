import { NextResponse } from "next/server";
import { clearUserSession } from "@/lib/user-auth";

export const dynamic = "force-dynamic";

export async function POST() {
  await clearUserSession();
  return NextResponse.json({ success: true, message: "Signed out successfully." });
}
