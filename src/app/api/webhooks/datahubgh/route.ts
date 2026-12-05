import { NextRequest } from "next/server";
import { handleDatahubWebhookGet, handleDatahubWebhookPost } from "@/lib/datahub-webhook";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleDatahubWebhookGet(req);
}

export async function POST(req: NextRequest) {
  return handleDatahubWebhookPost(req);
}
