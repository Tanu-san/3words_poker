import { NextRequest, NextResponse } from "next/server";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { isDatabaseConfigured } from "@/lib/db";
import { getRoomSnapshot } from "@/lib/room-service";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  if (!isDatabaseConfigured()) {
    return apiError(
      503,
      "DATABASE_NOT_CONFIGURED",
      "対戦モードは現在準備中です（データベース未設定）",
    );
  }

  try {
    const { code } = await context.params;
    const deviceId =
      req.nextUrl.searchParams.get("deviceId") ??
      req.headers.get("x-device-id") ??
      null;

    const snapshot = await getRoomSnapshot(code, deviceId);
    if (!snapshot) {
      return apiError(404, "ROOM_NOT_FOUND", "ルームが見つかりませんでした");
    }

    return NextResponse.json({ snapshot });
  } catch (err) {
    return handleApiError(err);
  }
}
