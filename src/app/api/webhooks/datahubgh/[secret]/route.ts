import { NextRequest } from "next/server";
import { handleDatahubWebhookGet, handleDatahubWebhookPost } from "@/lib/datahub-webhook";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { secret: string } }
) {
  return handleDatahubWebhookGet(req, params.secret);
}

export async function POST(
  req: NextRequest,
  { params }: { params: { secret: string } }
) {
  return handleDatahubWebhookPost(req, params.secret);
}
