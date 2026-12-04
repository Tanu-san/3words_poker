import { NextRequest, NextResponse } from "next/server";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { isDatabaseConfigured } from "@/lib/db";
import { createRoom, getRoomSnapshot } from "@/lib/room-service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isDatabaseConfigured()) {
    return apiError(
      503,
      "DATABASE_NOT_CONFIGURED",
      "対戦モードは現在準備中です（データベース未設定）",
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const deviceId =
      typeof body.deviceId === "string" ? body.deviceId.trim() : "";

    if (!name || name.length > 20) {
      return apiError(
        400,
        "INVALID_NAME",
        "表示名は1〜20文字で入力してください",
      );
    }
    if (!deviceId || deviceId.length < 4 || deviceId.length > 128) {
      return apiError(400, "INVALID_DEVICE_ID", "端末IDが不正です");
    }

    const created = await createRoom({ name, deviceId });
    const snapshot = await getRoomSnapshot(created.code, deviceId);

    return NextResponse.json(
      {
        code: created.code,
        roomId: created.roomId,
        participantId: created.participantId,
        sharePath: `/room/${created.code}`,
        snapshot,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
