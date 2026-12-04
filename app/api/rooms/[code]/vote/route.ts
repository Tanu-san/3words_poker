import crypto from "node:crypto";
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
    const targetParticipantId =
      typeof body.targetParticipantId === "string"
        ? body.targetParticipantId.trim()
        : "";

    if (!deviceId || !targetParticipantId) {
      return apiError(400, "INVALID_PARAMS", "投票対象を指定してください");
    }

    const room = await getRoomByCode(code);
    if (!room) {
      return apiError(404, "ROOM_NOT_FOUND", "ルームが見つかりませんでした");
    }

    if (room.phase !== "voting") {
      return apiError(409, "VOTING_CLOSED", "現在は投票フェーズではありません");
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

    const meId = String(me.id);
    if (meId === targetParticipantId) {
      return apiError(
        400,
        "SELF_VOTE_FORBIDDEN",
        "自分の作品には投票できません",
      );
    }

    const submissions = await sql`
      SELECT participant_id
      FROM submissions
      WHERE room_id = ${room.id}
    `;
    const submittedIds = new Set(
      submissions.map((s) => String(s.participant_id)),
    );

    if (!submittedIds.has(meId)) {
      return apiError(
        403,
        "NOT_SUBMITTER",
        "作品を提出した参加者のみ投票できます",
      );
    }
    if (!submittedIds.has(targetParticipantId)) {
      return apiError(400, "INVALID_TARGET", "投票対象の作品が見つかりません");
    }

    const existingVote = await sql`
      SELECT id, target_participant_id
      FROM votes
      WHERE room_id = ${room.id} AND voter_participant_id = ${meId}
      LIMIT 1
    `;

    if (existingVote.length > 0) {
      if (String(existingVote[0].target_participant_id) !== targetParticipantId) {
        return apiError(409, "ALREADY_VOTED", "すでに投票済みです");
      }
    } else {
      const voteId = crypto.randomUUID();
      await sql`
        INSERT INTO votes (id, room_id, voter_participant_id, target_participant_id)
        VALUES (${voteId}, ${room.id}, ${meId}, ${targetParticipantId})
      `;
    }

    const voteCountRows = await sql`
      SELECT COUNT(*)::int AS cnt
      FROM votes
      WHERE room_id = ${room.id}
    `;
    const voteCount = Number(voteCountRows[0]?.cnt ?? 0);

    let aiError: string | undefined;
    if (voteCount >= submittedIds.size) {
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
