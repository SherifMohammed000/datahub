import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/user-auth";
import { findUserById } from "@/lib/firestore";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json({ authenticated: false });
  }

  try {
    const user = await findUserById(session.id);

    if (!user) {
      return NextResponse.json({ authenticated: false });
    }

    return NextResponse.json({
      authenticated: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        createdAt: user.createdAt,
      },
    });
  } catch {
    return NextResponse.json({
      authenticated: true,
      user: {
        id: session.id,
        name: session.name,
        email: session.email,
        phone: session.phone,
      },
    });
  }
}
