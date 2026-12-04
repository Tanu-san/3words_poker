import type { SoloAnswer } from "./game";

const SOLO_PREFIX = "kotoba-poker:solo:";
const DEVICE_ID_KEY = "kotoba-poker:device-id";
const PLAYER_NAME_KEY = "kotoba-poker:player-name";

export function loadSoloAnswer(dateKey: string): SoloAnswer | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${SOLO_PREFIX}${dateKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SoloAnswer>;
    if (
      !parsed ||
      typeof parsed.word !== "string" ||
      !Array.isArray(parsed.usedCards) ||
      parsed.usedCards.length !== 3
    ) {
      return null;
    }
    return {
      dateKey: typeof parsed.dateKey === "string" ? parsed.dateKey : dateKey,
      word: parsed.word,
      meaning: typeof parsed.meaning === "string" ? parsed.meaning : "",
      usedCards: [
        String(parsed.usedCards[0]),
        String(parsed.usedCards[1]),
        String(parsed.usedCards[2]),
      ],
      allCards: Array.isArray(parsed.allCards)
        ? parsed.allCards.map(String)
        : [],
      savedAt:
        typeof parsed.savedAt === "string"
          ? parsed.savedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveSoloAnswer(answer: SoloAnswer): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${SOLO_PREFIX}${answer.dateKey}`,
      JSON.stringify(answer),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const created =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function loadSavedPlayerName(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(PLAYER_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function savePlayerName(name: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PLAYER_NAME_KEY, name.trim());
  } catch {
    // Ignore
  }
}
