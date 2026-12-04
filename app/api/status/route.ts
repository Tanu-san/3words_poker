import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { isGeminiConfigured } from "@/lib/gemini";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    multiplayerReady: isDatabaseConfigured(),
    aiReady: isGeminiConfigured(),
  });
}
