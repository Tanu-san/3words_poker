import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { ensureSchema, getSql, isDatabaseConfigured } from "@/lib/db";
import { validateSelectedCards } from "@/lib/game";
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
    const word = typeof body.word === "string" ? body.word.trim() : "";
    const meaning =
      typeof body.meaning === "string" ? body.meaning.trim() : "";
    const cards = Array.isArray(body.cards)
      ? body.cards.map((c) => String(c))
      : [];

    if (!deviceId) {
      return apiError(400, "INVALID_DEVICE_ID", "端末IDが必要です");
    }
    if (!word || word.length > 50) {
      return apiError(
        400,
        "INVALID_WORD",
        "造語は1〜50文字で入力してください",
      );
    }
    if (meaning.length > 120) {
      return apiError(
        400,
        "INVALID_MEANING",
        "意味は120文字以内で入力してください",
      );
    }

    const room = await getRoomByCode(code);
    if (!room) {
      return apiError(404, "ROOM_NOT_FOUND", "ルームが見つかりませんでした");
    }

    if (!validateSelectedCards(room.cards, cards)) {
      return apiError(
        400,
        "INVALID_CARDS",
        "配られた5枚からちょうど3枚の札を選んでください",
      );
    }

    const participants = await sql`
      SELECT id, device_id
      FROM participants
      WHERE room_id = ${room.id}
    `;

    const me = participants.find((p) => String(p.device_id) === deviceId);
    if (!me) {
      return apiError(
        403,
        "NOT_PARTICIPANT",
        "このルームの参加者ではありません",
      );
    }

    if (room.phase === "waiting") {
      if (participants.length < 2) {
        return apiError(
          409,
          "NOT_ENOUGH_PLAYERS",
          "2人以上の参加者が揃ってから提出できます",
        );
      }
      await sql`
        UPDATE rooms
        SET phase = 'submitting'
        WHERE id = ${room.id} AND phase = 'waiting'
      `;
    } else if (room.phase !== "submitting") {
      return apiError(
        409,
        "SUBMISSION_CLOSED",
        "提出フェーズはすでに終了しています",
      );
    }

    const submissionId = crypto.randomUUID();
    await sql`
      INSERT INTO submissions (id, room_id, participant_id, word, meaning, cards)
      VALUES (
        ${submissionId},
        ${room.id},
        ${String(me.id)},
        ${word},
        ${meaning},
        ${JSON.stringify(cards)}::jsonb
      )
      ON CONFLICT (room_id, participant_id)
      DO UPDATE SET
        word = EXCLUDED.word,
        meaning = EXCLUDED.meaning,
        cards = EXCLUDED.cards,
        created_at = NOW()
    `;

    const subCountRows = await sql`
      SELECT COUNT(*)::int AS cnt
      FROM submissions
      WHERE room_id = ${room.id}
    `;
    const submissionCount = Number(subCountRows[0]?.cnt ?? 0);

    let aiError: string | undefined;

    if (participants.length >= 2 && submissionCount >= participants.length) {
      if (submissionCount === 2) {
        // 2-player mode skips human voting and goes straight to AI scoring
        const finalized = await finalizeRoomToResult(room.id);
        aiError = finalized.aiError;
      } else {
        await sql`
          UPDATE rooms
          SET phase = 'voting'
          WHERE id = ${room.id} AND phase = 'submitting'
        `;
      }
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
