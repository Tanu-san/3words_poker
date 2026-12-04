import { NextRequest, NextResponse } from "next/server";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { ensureSchema, getSql, isDatabaseConfigured } from "@/lib/db";
import {
  finalizeRoomToResult,
  getRoomByCode,
  getRoomSnapshot,
} from "@/lib/room-service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const preferredRegion = "hnd1";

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
    const deviceId =
      typeof body.deviceId === "string" ? body.deviceId.trim() : "";

    if (!deviceId) {
      return apiError(400, "INVALID_DEVICE_ID", "端末IDが必要です");
    }

    const room = await getRoomByCode(code);
    if (!room) {
      return apiError(404, "ROOM_NOT_FOUND", "ルームが見つかりませんでした");
    }

    const participants = await sql`
      SELECT id, device_id, is_host
      FROM participants
      WHERE room_id = ${room.id}
      ORDER BY created_at ASC, id ASC
    `;

    const hasExplicitHost = participants.some((p) => Boolean(p.is_host));
    const hostRow = hasExplicitHost
      ? participants.find((p) => Boolean(p.is_host))
      : participants[0];

    if (!hostRow || String(hostRow.device_id) !== deviceId) {
      return apiError(
        403,
        "HOST_ONLY",
        "この操作はルーム作成者（ホスト）のみ実行できます",
      );
    }

    let aiError: string | undefined;

    if (room.phase === "waiting") {
      if (participants.length < 2) {
        return apiError(
          409,
          "NOT_ENOUGH_PLAYERS",
          "対戦を始めるには2人以上の参加者が必要です",
        );
      }
      await sql`
        UPDATE rooms
        SET phase = 'submitting'
        WHERE id = ${room.id} AND phase = 'waiting'
      `;
    } else if (room.phase === "submitting") {
      const subRows = await sql`
        SELECT COUNT(*)::int AS cnt
        FROM submissions
        WHERE room_id = ${room.id}
      `;
      const subCount = Number(subRows[0]?.cnt ?? 0);
      if (subCount < 2) {
        return apiError(
          409,
          "NOT_ENOUGH_SUBMISSIONS",
          "締め切るには2人以上の提出が必要です",
        );
      }
      if (subCount === 2) {
        const finalized = await finalizeRoomToResult(room.id);
        aiError = finalized.aiError;
      } else {
        await sql`
          UPDATE rooms
          SET phase = 'voting'
          WHERE id = ${room.id} AND phase = 'submitting'
        `;
      }
    } else if (room.phase === "voting") {
      const finalized = await finalizeRoomToResult(room.id);
      aiError = finalized.aiError;
    } else if (room.phase === "result") {
      // Allow host to retry AI judging if AI failed previously
      const finalized = await finalizeRoomToResult(room.id);
      aiError = finalized.aiError;
    }

    const snapshot = await getRoomSnapshot(room.code, deviceId);
    return NextResponse.json({
      snapshot,
      ...(aiError ? { aiError } : {}),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
