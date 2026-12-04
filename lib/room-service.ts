import crypto from "node:crypto";
import { ensureSchema, getSql } from "./db";
import { drawRandomCards } from "./date";
import {
  evaluateTwoPlayerScores,
  tallyThreePlayerVotes,
  type AiScoreEntry,
  type RoomPhase,
  type ThreePlayerTallyResult,
  type TwoPlayerScoreResult,
} from "./game";
import {
  isGeminiConfigured,
  judgeThreePlayerPick,
  judgeTwoPlayerScores,
} from "./gemini";

export interface PublicParticipant {
  id: string;
  name: string;
  isHost: boolean;
  createdAt: string;
}

export interface PublicSubmission {
  id: string;
  participantId: string;
  participantName: string;
  word: string;
  meaning: string;
  cards: string[];
  createdAt: string;
}

export interface PublicVote {
  voterParticipantId: string;
  targetParticipantId: string;
}

export interface PublicAiResult {
  aiPickParticipantId: string | null;
  scores: AiScoreEntry[] | null;
  comment: string | null;
}

export interface RoomSnapshot {
  room: {
    id: string;
    code: string;
    cards: string[];
    phase: RoomPhase;
    createdAt: string;
  };
  participants: PublicParticipant[];
  me: PublicParticipant | null;
  submittedParticipantIds: string[];
  votedParticipantIds: string[];
  mySubmission: {
    word: string;
    meaning: string;
    cards: string[];
  } | null;
  myVoteTargetId: string | null;
  submissions: PublicSubmission[];
  votes: PublicVote[];
  aiResult: PublicAiResult | null;
  aiConfigured: boolean;
  battleMode: "two-player" | "three-player";
  threePlayerTally: ThreePlayerTallyResult | null;
  twoPlayerScoreResult: TwoPlayerScoreResult | null;
}

function parseJsonArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().replace(/\s+/g, "");
}

function generateSixDigitCode(): string {
  const num = crypto.randomInt(100000, 1000000);
  return String(num);
}

export async function createRoom(params: {
  name: string;
  deviceId: string;
}): Promise<{ code: string; roomId: string; participantId: string }> {
  await ensureSchema();
  const sql = getSql();

  const roomId = crypto.randomUUID();
  const participantId = crypto.randomUUID();
  const cards = drawRandomCards();

  let code = "";
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generateSixDigitCode();
    try {
      await sql`
        INSERT INTO rooms (id, code, cards, phase)
        VALUES (${roomId}, ${candidate}, ${JSON.stringify(cards)}::jsonb, 'waiting')
      `;
      code = candidate;
      break;
    } catch (err: unknown) {
      const pgErr = err as { code?: string };
      if (pgErr?.code === "23505") {
        continue;
      }
      throw err;
    }
  }

  if (!code) {
    throw new Error("ルームコードの生成に失敗しました");
  }

  await sql`
    INSERT INTO participants (id, room_id, device_id, name, is_host)
    VALUES (${participantId}, ${roomId}, ${params.deviceId}, ${params.name}, TRUE)
  `;

  return { code, roomId, participantId };
}

export async function getRoomByCode(code: string) {
  await ensureSchema();
  const sql = getSql();
  const normalized = normalizeRoomCode(code);

  const rows = await sql`
    SELECT id, code, cards, phase, created_at
    FROM rooms
    WHERE code = ${normalized}
    LIMIT 1
  `;

  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    id: String(row.id),
    code: String(row.code),
    cards: parseJsonArray<string>(row.cards),
    phase: String(row.phase) as RoomPhase,
    created_at: String(row.created_at),
  };
}

export async function finalizeRoomToResult(roomId: string): Promise<{
  aiError?: string;
}> {
  await ensureSchema();
  const sql = getSql();

  const existingAi = await sql`
    SELECT room_id, ai_pick_participant_id, scores, comment
    FROM ai_results
    WHERE room_id = ${roomId}
    LIMIT 1
  `;

  let aiError: string | undefined;

  if (existingAi.length === 0 && isGeminiConfigured()) {
    const submissionRows = await sql`
      SELECT participant_id, word, meaning, cards
      FROM submissions
      WHERE room_id = ${roomId}
      ORDER BY created_at ASC
    `;

    const entries = submissionRows.map((row) => ({
      participantId: String(row.participant_id),
      word: String(row.word),
      meaning: String(row.meaning ?? ""),
      cards: parseJsonArray<string>(row.cards),
    }));

    try {
      if (entries.length === 2) {
        const judged = await judgeTwoPlayerScores(entries);
        await sql`
          INSERT INTO ai_results (room_id, ai_pick_participant_id, scores, comment)
          VALUES (
            ${roomId},
            NULL,
            ${JSON.stringify(judged.scores)}::jsonb,
            ${judged.overallComment}
          )
          ON CONFLICT (room_id) DO NOTHING
        `;
      } else if (entries.length >= 3) {
        const judged = await judgeThreePlayerPick(entries);
        await sql`
          INSERT INTO ai_results (room_id, ai_pick_participant_id, scores, comment)
          VALUES (
            ${roomId},
            ${judged.aiPickParticipantId},
            NULL,
            ${judged.comment}
          )
          ON CONFLICT (room_id) DO NOTHING
        `;
      }
    } catch (err) {
      aiError =
        err instanceof Error ? err.message : "AI審査の実行に失敗しました";
    }
  }

  await sql`
    UPDATE rooms
    SET phase = 'result'
    WHERE id = ${roomId}
  `;

  return { aiError };
}

export async function getRoomSnapshot(
  code: string,
  deviceId?: string | null,
): Promise<RoomSnapshot | null> {
  await ensureSchema();
  const sql = getSql();
  const room = await getRoomByCode(code);
  if (!room) return null;

  const [participantRows, submissionRows, voteRows, aiRows] = await Promise.all([
    sql`
      SELECT id, device_id, name, is_host, created_at
      FROM participants
      WHERE room_id = ${room.id}
      ORDER BY created_at ASC, id ASC
    `,
    sql`
      SELECT id, participant_id, word, meaning, cards, created_at
      FROM submissions
      WHERE room_id = ${room.id}
      ORDER BY created_at ASC, id ASC
    `,
    sql`
      SELECT voter_participant_id, target_participant_id
      FROM votes
      WHERE room_id = ${room.id}
      ORDER BY created_at ASC
    `,
    sql`
      SELECT ai_pick_participant_id, scores, comment
      FROM ai_results
      WHERE room_id = ${room.id}
      LIMIT 1
    `,
  ]);

  // Fallback host determination in case an older row didn't set is_host
  const hasExplicitHost = participantRows.some((r) => Boolean(r.is_host));
  const participants: PublicParticipant[] = participantRows.map((row, idx) => ({
    id: String(row.id),
    name: String(row.name),
    isHost: hasExplicitHost ? Boolean(row.is_host) : idx === 0,
    createdAt: String(row.created_at),
  }));

  const nameById = new Map(participants.map((p) => [p.id, p.name]));

  const meRow = deviceId
    ? participantRows.find((r) => String(r.device_id) === deviceId)
    : undefined;
  const me = meRow
    ? participants.find((p) => p.id === String(meRow.id)) ?? null
    : null;

  const submittedParticipantIds = submissionRows.map((r) =>
    String(r.participant_id),
  );
  const votedParticipantIds = voteRows.map((r) =>
    String(r.voter_participant_id),
  );

  const mySubRow = me
    ? submissionRows.find((r) => String(r.participant_id) === me.id)
    : undefined;
  const mySubmission = mySubRow
    ? {
        word: String(mySubRow.word),
        meaning: String(mySubRow.meaning ?? ""),
        cards: parseJsonArray<string>(mySubRow.cards),
      }
    : null;

  const myVoteRow = me
    ? voteRows.find((r) => String(r.voter_participant_id) === me.id)
    : undefined;
  const myVoteTargetId = myVoteRow
    ? String(myVoteRow.target_participant_id)
    : null;

  const revealSubmissions = room.phase === "voting" || room.phase === "result";
  const submissions: PublicSubmission[] = revealSubmissions
    ? submissionRows.map((row) => {
        const pid = String(row.participant_id);
        return {
          id: String(row.id),
          participantId: pid,
          participantName: nameById.get(pid) ?? "プレイヤー",
          word: String(row.word),
          meaning: String(row.meaning ?? ""),
          cards: parseJsonArray<string>(row.cards),
          createdAt: String(row.created_at),
        };
      })
    : [];

  const votes: PublicVote[] =
    room.phase === "result"
      ? voteRows.map((row) => ({
          voterParticipantId: String(row.voter_participant_id),
          targetParticipantId: String(row.target_participant_id),
        }))
      : [];

  const aiRow = aiRows[0];
  const aiResult: PublicAiResult | null =
    room.phase === "result" && aiRow
      ? {
          aiPickParticipantId: aiRow.ai_pick_participant_id
            ? String(aiRow.ai_pick_participant_id)
            : null,
          scores: aiRow.scores ? parseJsonArray<AiScoreEntry>(aiRow.scores) : null,
          comment: aiRow.comment ? String(aiRow.comment) : null,
        }
      : null;

  const effectivePlayerCount =
    room.phase === "voting" || room.phase === "result"
      ? submissionRows.length
      : participants.length;
  const battleMode: "two-player" | "three-player" =
    effectivePlayerCount === 2 ? "two-player" : "three-player";

  let threePlayerTally: ThreePlayerTallyResult | null = null;
  let twoPlayerScoreResult: TwoPlayerScoreResult | null = null;

  if (room.phase === "result") {
    if (submissionRows.length >= 3) {
      threePlayerTally = tallyThreePlayerVotes({
        participantIds: submissionRows.map((r) => String(r.participant_id)),
        votes: voteRows.map((r) => ({
          target_participant_id: String(r.target_participant_id),
        })),
        aiPickParticipantId: aiResult?.aiPickParticipantId ?? null,
      });
    } else if (submissionRows.length === 2 && aiResult?.scores) {
      twoPlayerScoreResult = evaluateTwoPlayerScores(aiResult.scores);
    }
  }

  return {
    room: {
      id: room.id,
      code: room.code,
      cards: room.cards,
      phase: room.phase,
      createdAt: room.created_at,
    },
    participants,
    me,
    submittedParticipantIds,
    votedParticipantIds,
    mySubmission,
    myVoteTargetId,
    submissions,
    votes,
    aiResult,
    aiConfigured: isGeminiConfigured(),
    battleMode,
    threePlayerTally,
    twoPlayerScoreResult,
  };
}
