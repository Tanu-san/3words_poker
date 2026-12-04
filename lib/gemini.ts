import type { AiScoreEntry } from "./game";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const MODEL_CACHE_TTL_MS = 10 * 60 * 1000;

interface GeminiModelItem {
  name?: string;
  supportedGenerationMethods?: string[];
}

interface CachedModelList {
  models: string[];
  fetchedAt: number;
}

let modelCache: CachedModelList | null = null;
let lastWorkingModel: string | null = null;

export class GeminiNotConfiguredError extends Error {
  constructor() {
    super("GEMINI_API_KEY is not configured");
    this.name = "GeminiNotConfiguredError";
  }
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new GeminiNotConfiguredError();
  }
  return key;
}

function extractVersionScore(name: string): number {
  const verMatch = name.match(/gemini-(\d+(?:\.\d+)?)/);
  return verMatch ? parseFloat(verMatch[1]) * 10 : 10;
}

function isSuitableTextModel(rawName: string): boolean {
  const name = rawName.toLowerCase();
  if (!name.includes("gemini")) return false;

  const disallowed = [
    "embedding",
    "imagen",
    "veo",
    "tts",
    "audio",
    "image",
    "live",
    "robotics",
    "computer-use",
    "deep-research",
    "aqa",
    "vision",
    "transcribe",
    "omni",
    "banana",
    "customtools",
  ];
  return !disallowed.some((token) => name.includes(token));
}

function rankDiscoveredModels(rawNames: string[]): string[] {
  const eligible = rawNames.filter(isSuitableTextModel);

  const flashStandard: string[] = [];
  const flashLite: string[] = [];
  const otherGemini: string[] = [];

  for (const name of eligible) {
    const lower = name.toLowerCase();
    if (lower.includes("flash") && lower.includes("lite")) {
      flashLite.push(name);
    } else if (lower.includes("flash")) {
      flashStandard.push(name);
    } else {
      otherGemini.push(name);
    }
  }

  const sortGroup = (group: string[]) =>
    group.sort((a, b) => {
      const aLower = a.toLowerCase();
      const bLower = b.toLowerCase();
      const aLatest = aLower.includes("latest") ? 1 : 0;
      const bLatest = bLower.includes("latest") ? 1 : 0;
      const aPreview = aLower.includes("preview") || aLower.includes("exp") ? -1 : 1;
      const bPreview = bLower.includes("preview") || bLower.includes("exp") ? -1 : 1;

      const aScore = extractVersionScore(aLower) + aPreview * 2 + aLatest * 15;
      const bScore = extractVersionScore(bLower) + bPreview * 2 + bLatest * 15;
      return bScore - aScore;
    });

  sortGroup(flashStandard);
  sortGroup(flashLite);
  sortGroup(otherGemini);

  // Interleave standard Flash and Flash-Lite so high-demand spikes on one family
  // quickly fall back to the other Flash family before trying Pro/other models.
  const interleaved: string[] = [];
  const maxFlashLen = Math.max(flashStandard.length, flashLite.length);
  for (let i = 0; i < maxFlashLen; i++) {
    if (i < flashStandard.length) interleaved.push(flashStandard[i]);
    if (i < flashLite.length) interleaved.push(flashLite[i]);
  }
  interleaved.push(...otherGemini);

  return interleaved;
}

async function discoverCandidateModels(apiKey: string): Promise<string[]> {
  if (modelCache && Date.now() - modelCache.fetchedAt < MODEL_CACHE_TTL_MS) {
    return modelCache.models;
  }

  const res = await fetch(`${GEMINI_API_BASE}/models?pageSize=100`, {
    method: "GET",
    headers: {
      "x-goog-api-key": apiKey,
    },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Failed to list Gemini models (HTTP ${res.status})`);
  }

  const payload = (await res.json()) as { models?: GeminiModelItem[] };
  const items = Array.isArray(payload.models) ? payload.models : [];

  const supportedNames = items
    .filter(
      (m): m is { name: string; supportedGenerationMethods: string[] } =>
        typeof m.name === "string" &&
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes("generateContent"),
    )
    .map((m) => m.name);

  const ranked = rankDiscoveredModels(supportedNames);

  if (ranked.length === 0) {
    throw new Error("No suitable Gemini generateContent models found");
  }

  modelCache = {
    models: ranked,
    fetchedAt: Date.now(),
  };

  return ranked;
}

function parseJsonRobust(rawText: string): unknown {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fence if present
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fenceMatch?.[1]) {
      try {
        return JSON.parse(fenceMatch[1].trim());
      } catch {
        // continue
      }
    }
    // Extract outermost JSON object
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Unable to parse JSON from Gemini response");
  }
}

async function callGeminiJson<T>(
  prompt: string,
  validate: (value: unknown) => T | null,
): Promise<T> {
  const apiKey = getApiKey();
  const discovered = await discoverCandidateModels(apiKey);

  // If a previously discovered model worked recently, prioritize it first
  const ordered =
    lastWorkingModel && discovered.includes(lastWorkingModel)
      ? [
          lastWorkingModel,
          ...discovered.filter((m) => m !== lastWorkingModel),
        ]
      : discovered;

  const candidates = ordered.slice(0, 10);
  const deadline = Date.now() + 50000;
  let lastError: Error = new Error("All candidate Gemini models failed");

  for (const modelName of candidates) {
    const remainingMs = deadline - Date.now();
    if (remainingMs < 3000) {
      break;
    }

    const endpoint = `${GEMINI_API_BASE}/${modelName}:generateContent`;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.7,
          },
        }),
        signal: AbortSignal.timeout(Math.min(12000, remainingMs)),
        cache: "no-store",
      });

      if (!res.ok) {
        lastError = new Error(`Model ${modelName} returned HTTP ${res.status}`);
        continue;
      }

      const body = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string }>;
          };
        }>;
      };

      const text =
        body.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("") ?? "";

      if (!text.trim()) {
        lastError = new Error(`Model ${modelName} returned empty text`);
        continue;
      }

      const parsed = parseJsonRobust(text);
      const validated = validate(parsed);
      if (validated !== null) {
        lastWorkingModel = modelName;
        return validated;
      }
      lastError = new Error(`Model ${modelName} returned unexpected JSON shape`);
    } catch (err) {
      lastError =
        err instanceof Error ? err : new Error(`Model ${modelName} request failed`);
    }
  }

  throw lastError;
}

export interface SubmissionForAi {
  participantId: string;
  word: string;
  meaning: string;
  cards: string[];
}

export interface ThreePlayerAiJudgeResult {
  aiPickParticipantId: string;
  comment: string;
}

export interface TwoPlayerAiJudgeResult {
  scores: AiScoreEntry[];
  overallComment: string;
}

const ENTRY_LABELS = ["A", "B", "C", "D"] as const;

export async function judgeThreePlayerPick(
  submissions: SubmissionForAi[],
): Promise<ThreePlayerAiJudgeResult> {
  const labeled = submissions.map((s, idx) => ({
    label: ENTRY_LABELS[idx] ?? `E${idx + 1}`,
    ...s,
  }));

  const labelToId = new Map<string, string>(
    labeled.map((item) => [item.label, item.participantId]),
  );

  const worksDescription = labeled
    .map(
      (item) =>
        `- ID: "${item.label}"\n  造語: 「${item.word}」\n  意味: ${item.meaning.trim() ? `「${item.meaning.trim()}」` : "（未入力）"}\n  使った札3枚: [${item.cards.join(" / ")}]`,
    )
    .join("\n\n");

  const prompt = `あなたは言葉遊びゲーム「ことばポーカー」のAI審査員です。
参加者がそれぞれ3枚の言葉札を組み合わせて作った「造語」と「意味」を審査し、最も面白い1作品を選んで1票（AI票）を投じてください。

【評価の観点】
1. 言葉の意外性（ハッとする発想・語感の良さ）
2. 組み合わせの面白さ（3枚の札の掛け合わせ方・化学反応）
3. 意味の納得感（思わず「なるほど！」と感じる説明力や情景の浮かびやすさ）

【作品一覧】
${worksDescription}

【出力形式（必ずJSONオブジェクトのみ）】
{
  "pickLabel": "${labeled.map((x) => x.label).join('" または "')}",
  "comment": "選んだ理由を日本語で60〜110文字程度で簡潔かつ楽しく講評する"
}`;

  const result = await callGeminiJson(prompt, (raw) => {
    if (!raw || typeof raw !== "object") return null;
    const obj = raw as Record<string, unknown>;
    const pickLabel =
      typeof obj.pickLabel === "string"
        ? obj.pickLabel.trim().toUpperCase()
        : typeof obj.pick === "string"
          ? obj.pick.trim().toUpperCase()
          : "";
    const participantId = labelToId.get(pickLabel);
    if (!participantId) return null;
    const comment =
      typeof obj.comment === "string" && obj.comment.trim()
        ? obj.comment.trim()
        : "3枚の札の意外な掛け合わせと語感の妙が光っていました。";
    return {
      aiPickParticipantId: participantId,
      comment,
    };
  });

  return result;
}

export async function judgeTwoPlayerScores(
  submissions: SubmissionForAi[],
): Promise<TwoPlayerAiJudgeResult> {
  const labeled = submissions.map((s, idx) => ({
    label: ENTRY_LABELS[idx] ?? `E${idx + 1}`,
    ...s,
  }));

  const labelToId = new Map<string, string>(
    labeled.map((item) => [item.label, item.participantId]),
  );

  const worksDescription = labeled
    .map(
      (item) =>
        `- ID: "${item.label}"\n  造語: 「${item.word}」\n  意味: ${item.meaning.trim() ? `「${item.meaning.trim()}」` : "（未入力）"}\n  使った札3枚: [${item.cards.join(" / ")}]`,
    )
    .join("\n\n");

  const prompt = `あなたは言葉遊びゲーム「ことばポーカー」のAI審査員です。
2人対戦モードのため、各作品を100点満点（0〜100の整数）で採点し、それぞれの講評と総評を日本語で出力してください。
なるべく勝敗がはっきりつくよう、同点は避けて僅差でも優劣をつけてください。

【評価の観点】
1. 言葉の意外性（ハッとする発想・語感の良さ）
2. 組み合わせの面白さ（3枚の札の掛け合わせ方・化学反応）
3. 意味の納得感（思わず「なるほど！」と感じる説明力や情景の浮かびやすさ）

【作品一覧】
${worksDescription}

【出力形式（必ずJSONオブジェクトのみ）】
{
  "scores": [
    {
      "label": "${labeled[0]?.label ?? "A"}",
      "score": 85,
      "comment": "この作品への講評（40〜90文字程度の日本語）"
    },
    {
      "label": "${labeled[1]?.label ?? "B"}",
      "score": 78,
      "comment": "この作品への講評（40〜90文字程度の日本語）"
    }
  ],
  "overallComment": "対決全体の短い総評（40〜90文字程度の日本語）"
}`;

  const result = await callGeminiJson(prompt, (raw) => {
    if (!raw || typeof raw !== "object") return null;
    const obj = raw as Record<string, unknown>;
    if (!Array.isArray(obj.scores)) return null;

    const mapped = new Map<string, AiScoreEntry>();
    for (const entry of obj.scores) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const label =
        typeof item.label === "string"
          ? item.label.trim().toUpperCase()
          : typeof item.id === "string"
            ? item.id.trim().toUpperCase()
            : "";
      const participantId = labelToId.get(label);
      if (!participantId) continue;

      const rawScore = Number(item.score);
      if (!Number.isFinite(rawScore)) continue;
      const clampedScore = Math.max(0, Math.min(100, Math.round(rawScore)));
      const comment =
        typeof item.comment === "string" && item.comment.trim()
          ? item.comment.trim()
          : "発想と札の組み合わせに個性が出ていました。";

      mapped.set(participantId, {
        participantId,
        score: clampedScore,
        comment,
      });
    }

    if (mapped.size !== labeled.length) {
      return null;
    }

    const overallComment =
      typeof obj.overallComment === "string" && obj.overallComment.trim()
        ? obj.overallComment.trim()
        : "どちらも札の個性を活かした面白い勝負でした。";

    return {
      scores: labeled.map((item) => mapped.get(item.participantId)!),
      overallComment,
    };
  });

  return result;
}
