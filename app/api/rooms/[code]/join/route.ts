import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { ensureSchema, getSql, isDatabaseConfigured } from "@/lib/db";
import { getRoomByCode, getRoomSnapshot } from "@/lib/room-service";

export const dynamic = "force-dynamic";

const MAX_PARTICIPANTS = 3;

export async function POST(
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
    await ensureSchema();
    const sql = getSql();
    const { code } = await context.params;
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

    const room = await getRoomByCode(code);
    if (!room) {
      return apiError(404, "ROOM_NOT_FOUND", "ルームが見つかりませんでした");
    }

    const existingRows = await sql`
      SELECT id, device_id, name
      FROM participants
      WHERE room_id = ${room.id}
      ORDER BY created_at ASC
    `;

    const existingMe = existingRows.find(
      (r) => String(r.device_id) === deviceId,
    );
    if (existingMe) {
      if (room.phase === "waiting" && String(existingMe.name) !== name) {
        await sql`
          UPDATE participants
          SET name = ${name}
          WHERE id = ${String(existingMe.id)}
        `;
      }
      const snapshot = await getRoomSnapshot(room.code, deviceId);
      return NextResponse.json({
        participantId: String(existingMe.id),
        rejoined: true,
        snapshot,
      });
    }

    if (room.phase !== "waiting") {
      return apiError(
        409,
        "ROOM_CLOSED",
        "このルームの参加受付はすでに終了しています",
      );
    }

    if (existingRows.length >= MAX_PARTICIPANTS) {
      return apiError(
        409,
        "ROOM_FULL",
        "このルームは満員（最大3人）です",
      );
    }

    const participantId = crypto.randomUUID();
    await sql`
      INSERT INTO participants (id, room_id, device_id, name, is_host)
      VALUES (${participantId}, ${room.id}, ${deviceId}, ${name}, FALSE)
    `;

    const countRows = await sql`
      SELECT COUNT(*)::int AS cnt
      FROM participants
      WHERE room_id = ${room.id}
    `;
    const totalCount = Number(countRows[0]?.cnt ?? 0);

    // Auto-advance to submitting once all 3 seats are filled
    if (totalCount >= MAX_PARTICIPANTS) {
      await sql`
        UPDATE rooms
        SET phase = 'submitting'
        WHERE id = ${room.id} AND phase = 'waiting'
      `;
    }

    const snapshot = await getRoomSnapshot(room.code, deviceId);
    return NextResponse.json(
      {
        participantId,
        rejoined: false,
        snapshot,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
