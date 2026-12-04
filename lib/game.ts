export type RoomPhase = "waiting" | "submitting" | "voting" | "result";

export interface SoloAnswer {
  dateKey: string;
  word: string;
  meaning: string;
  usedCards: [string, string, string];
  allCards: string[];
  savedAt: string;
}

export interface RoomParticipant {
  id: string;
  room_id: string;
  device_id: string;
  name: string;
  is_host: boolean;
  created_at: string;
}

export interface RoomSubmission {
  id: string;
  room_id: string;
  participant_id: string;
  word: string;
  meaning: string;
  cards: string[];
  created_at: string;
}

export interface RoomVote {
  id: string;
  room_id: string;
  voter_participant_id: string;
  target_participant_id: string;
  created_at: string;
}

export interface AiScoreEntry {
  participantId: string;
  score: number;
  comment: string;
}

export interface RoomAiResult {
  room_id: string;
  ai_pick_participant_id: string | null;
  scores: AiScoreEntry[] | null;
  comment: string | null;
  created_at: string;
}

export interface TallyEntry {
  participantId: string;
  humanVotes: number;
  aiVotes: number;
  totalVotes: number;
}

export interface ThreePlayerTallyResult {
  entries: TallyEntry[];
  winnerParticipantIds: string[];
  ruleApplied:
    | "two-vs-two-human-priority"
    | "one-one-one-ai-decider"
    | "highest-total"
    | "tie";
}

export interface TwoPlayerScoreResult {
  entries: AiScoreEntry[];
  winnerParticipantIds: string[];
}

/**
 * Formats X share text for solo mode.
 * Format:
 * 「{作った言葉}」（{意味}）／使った札：{札1}・{札2}・{札3} #ことばポーカー #ことば遊び #個人開発
 * If meaning is blank, omits only the parenthesized meaning section while keeping 「{作った言葉}」.
 */
export function formatShareText(params: {
  word: string;
  meaning?: string;
  cards: readonly string[];
}): string {
  const cleanWord = params.word.trim();
  const cleanMeaning = (params.meaning ?? "").trim();
  const cardsJoined = params.cards.join("・");
  const head = cleanMeaning
    ? `「${cleanWord}」（${cleanMeaning}）`
    : `「${cleanWord}」`;
  return `${head}／使った札：${cardsJoined} #ことばポーカー #ことば遊び #個人開発`;
}

/**
 * Validates that selectedCards contains exactly 3 distinct cards from roomCards.
 */
export function validateSelectedCards(
  roomCards: readonly string[],
  selectedCards: readonly string[],
): boolean {
  if (selectedCards.length !== 3) return false;
  const roomSet = new Set(roomCards);
  const selectedSet = new Set(selectedCards);
  if (selectedSet.size !== 3) return false;
  return selectedCards.every((card) => roomSet.has(card));
}

/**
 * Strict 3-player vote tallying rules:
 * - Total = 3 human votes + 1 AI vote = 4 votes.
 * - Rule a: On a 2-2 tie, the entry with 2 human votes wins.
 * - Rule b: When human votes are split 1-1-1, the entry with the AI vote wins.
 * - Rule c: Otherwise, the entry with the highest total votes wins.
 */
export function tallyThreePlayerVotes(params: {
  participantIds: readonly string[];
  votes: ReadonlyArray<{ target_participant_id: string }>;
  aiPickParticipantId: string | null;
}): ThreePlayerTallyResult {
  const humanMap = new Map<string, number>();
  for (const id of params.participantIds) {
    humanMap.set(id, 0);
  }
  for (const v of params.votes) {
    if (humanMap.has(v.target_participant_id)) {
      humanMap.set(v.target_participant_id, (humanMap.get(v.target_participant_id) ?? 0) + 1);
    }
  }

  const entries: TallyEntry[] = params.participantIds.map((participantId) => {
    const humanVotes = humanMap.get(participantId) ?? 0;
    const aiVotes = params.aiPickParticipantId === participantId ? 1 : 0;
    return {
      participantId,
      humanVotes,
      aiVotes,
      totalVotes: humanVotes + aiVotes,
    };
  });

  // Sort by totalVotes DESC, then humanVotes DESC
  entries.sort((a, b) => {
    if (b.totalVotes !== a.totalVotes) return b.totalVotes - a.totalVotes;
    return b.humanVotes - a.humanVotes;
  });

  if (entries.length === 0) {
    return { entries: [], winnerParticipantIds: [], ruleApplied: "tie" };
  }

  // Detect Rule b: human votes are 1-1-1 and AI pick broke the tie
  const isOneOneOne =
    entries.length === 3 &&
    entries.every((e) => e.humanVotes === 1) &&
    params.aiPickParticipantId !== null &&
    entries.some((e) => e.participantId === params.aiPickParticipantId);

  if (isOneOneOne) {
    const aiWinner = entries.find((e) => e.participantId === params.aiPickParticipantId)!;
    return {
      entries,
      winnerParticipantIds: [aiWinner.participantId],
      ruleApplied: "one-one-one-ai-decider",
    };
  }

  // Detect Rule a: 2-2 tie at the top where one has 2 human votes and the other has 1 human + 1 AI
  const topTotal = entries[0].totalVotes;
  const topByTotal = entries.filter((e) => e.totalVotes === topTotal);

  if (topByTotal.length === 2 && topTotal === 2) {
    const twoHuman = topByTotal.find((e) => e.humanVotes === 2);
    if (twoHuman) {
      return {
        entries,
        winnerParticipantIds: [twoHuman.participantId],
        ruleApplied: "two-vs-two-human-priority",
      };
    }
  }

  // Rule c / general tie-breaker (totalVotes DESC, then humanVotes DESC)
  const bestTotal = entries[0].totalVotes;
  const bestHuman = entries[0].humanVotes;
  const winners = entries
    .filter((e) => e.totalVotes === bestTotal && e.humanVotes === bestHuman)
    .map((e) => e.participantId);

  return {
    entries,
    winnerParticipantIds: winners,
    ruleApplied: winners.length === 1 ? "highest-total" : "tie",
  };
}

/**
 * Evaluates 2-player AI scoring results.
 */
export function evaluateTwoPlayerScores(
  scores: readonly AiScoreEntry[],
): TwoPlayerScoreResult {
  if (scores.length === 0) {
    return { entries: [], winnerParticipantIds: [] };
  }
  const sorted = [...scores].sort((a, b) => b.score - a.score);
  const topScore = sorted[0].score;
  const winners = sorted
    .filter((s) => s.score === topScore)
    .map((s) => s.participantId);

  return {
    entries: sorted,
    winnerParticipantIds: winners,
  };
}
