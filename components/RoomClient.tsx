"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { RoomPhase } from "@/lib/game";
import type { RoomSnapshot } from "@/lib/room-service";
import {
  getOrCreateDeviceId,
  loadSavedPlayerName,
  savePlayerName,
} from "@/lib/storage";
import { UnavailableBanner } from "./UnavailableBanner";
import { WordCardDeck } from "./WordCardDeck";

interface RoomClientProps {
  code: string;
}

const PHASE_STEPS: Array<{ key: RoomPhase; label: string }> = [
  { key: "waiting", label: "参加受付" },
  { key: "submitting", label: "提出待ち" },
  { key: "voting", label: "投票中" },
  { key: "result", label: "結果" },
];

export function RoomClient({ code }: RoomClientProps) {
  const [deviceId, setDeviceId] = useState("");
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [dbUnavailable, setDbUnavailable] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aiErrorBanner, setAiErrorBanner] = useState<string | null>(null);

  // Join form
  const [joinName, setJoinName] = useState("");
  const [joining, setJoining] = useState(false);

  // Submission form
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [word, setWord] = useState("");
  const [meaning, setMeaning] = useState("");
  const [editingSubmission, setEditingSubmission] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Voting form
  const [selectedVoteTarget, setSelectedVoteTarget] = useState<string | null>(
    null,
  );
  const [voting, setVoting] = useState(false);

  // Host action
  const [closingPhase, setClosingPhase] = useState(false);

  // Copy states
  const [copiedTarget, setCopiedTarget] = useState<"url" | "code" | null>(null);

  useEffect(() => {
    const id = getOrCreateDeviceId();
    setDeviceId(id);
    const savedName = loadSavedPlayerName();
    if (savedName) setJoinName(savedName);
  }, []);

  const fetchSnapshot = useCallback(
    async (currentDeviceId: string) => {
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(code)}?deviceId=${encodeURIComponent(currentDeviceId)}`,
          { cache: "no-store" },
        );
        if (res.status === 503) {
          setDbUnavailable(true);
          setLoading(false);
          return;
        }
        if (res.status === 404) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const data = (await res.json()) as {
          snapshot?: RoomSnapshot;
          message?: string;
        };
        if (res.ok && data.snapshot) {
          setSnapshot(data.snapshot);
          setNotFound(false);
          setDbUnavailable(false);
        } else if (data.message) {
          setErrorMsg(data.message);
        }
      } catch {
        // Keep last known snapshot during transient polling failure
      } finally {
        setLoading(false);
      }
    },
    [code],
  );

  useEffect(() => {
    if (!deviceId) return;
    void fetchSnapshot(deviceId);
  }, [deviceId, fetchSnapshot]);

  // Polling every 2.5s until result is finalized
  useEffect(() => {
    if (!deviceId || notFound || dbUnavailable) return;
    const isFinalized =
      snapshot?.room.phase === "result" &&
      (!snapshot.aiConfigured || Boolean(snapshot.aiResult));
    if (isFinalized) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchSnapshot(deviceId);
      }
    }, 2500);

    return () => window.clearInterval(timer);
  }, [
    deviceId,
    notFound,
    dbUnavailable,
    snapshot?.room.phase,
    snapshot?.aiConfigured,
    snapshot?.aiResult,
    fetchSnapshot,
  ]);

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return `/room/${code}`;
    return `${window.location.origin}/room/${code}`;
  }, [code]);

  const handleCopy = async (text: string, kind: "url" | "code") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(kind);
      setTimeout(() => setCopiedTarget(null), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopiedTarget(kind);
      setTimeout(() => setCopiedTarget(null), 2000);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = joinName.trim();
    if (!cleanName || !deviceId) return;

    setErrorMsg(null);
    setJoining(true);
    try {
      savePlayerName(cleanName);
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanName, deviceId }),
      });
      const data = (await res.json()) as {
        snapshot?: RoomSnapshot;
        message?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.message ?? "参加に失敗しました");
      } else if (data.snapshot) {
        setSnapshot(data.snapshot);
      }
    } catch {
      setErrorMsg("通信エラーが発生しました");
    } finally {
      setJoining(false);
    }
  };

  const handleToggleCard = (index: number) => {
    setSelectedIndices((prev) => {
      if (prev.includes(index)) return prev.filter((i) => i !== index);
      if (prev.length >= 3) return prev;
      return [...prev, index];
    });
  };

  const handleSubmitWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || !deviceId) return;
    if (selectedIndices.length !== 3 || !word.trim()) return;

    const chosenCards = selectedIndices.map((idx) => snapshot.room.cards[idx]);
    setErrorMsg(null);
    setAiErrorBanner(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId,
          word: word.trim(),
          meaning: meaning.trim(),
          cards: chosenCards,
        }),
      });
      const data = (await res.json()) as {
        snapshot?: RoomSnapshot;
        message?: string;
        aiError?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.message ?? "提出に失敗しました");
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        if (data.aiError) setAiErrorBanner(data.aiError);
        setEditingSubmission(false);
      }
    } catch {
      setErrorMsg("通信エラーが発生しました");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEditSubmission = () => {
    if (!snapshot?.mySubmission) return;
    const preselected = snapshot.mySubmission.cards
      .map((c) => snapshot.room.cards.indexOf(c))
      .filter((i) => i !== -1);
    setSelectedIndices(preselected.length === 3 ? preselected : []);
    setWord(snapshot.mySubmission.word);
    setMeaning(snapshot.mySubmission.meaning);
    setEditingSubmission(true);
  };

  const handleVote = async () => {
    if (!selectedVoteTarget || !deviceId) return;
    setErrorMsg(null);
    setAiErrorBanner(null);
    setVoting(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId,
          targetParticipantId: selectedVoteTarget,
        }),
      });
      const data = (await res.json()) as {
        snapshot?: RoomSnapshot;
        message?: string;
        aiError?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.message ?? "投票に失敗しました");
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        if (data.aiError) setAiErrorBanner(data.aiError);
      }
    } catch {
      setErrorMsg("通信エラーが発生しました");
    } finally {
      setVoting(false);
    }
  };

  const handleHostClose = async () => {
    if (!deviceId) return;
    setErrorMsg(null);
    setAiErrorBanner(null);
    setClosingPhase(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      const data = (await res.json()) as {
        snapshot?: RoomSnapshot;
        message?: string;
        aiError?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.message ?? "フェーズ進行に失敗しました");
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        if (data.aiError) setAiErrorBanner(data.aiError);
      }
    } catch {
      setErrorMsg("通信エラーが発生しました");
    } finally {
      setClosingPhase(false);
    }
  };

  if (dbUnavailable) {
    return (
      <UnavailableBanner
        title="対戦モードは現在準備中です"
        description="データベース接続が未設定のため、対戦ルーム機能は現在準備中です。"
      />
    );
  }

  if (loading) {
    return (
      <div className="border-[3px] border-[#0d0d0d] bg-[#ffffff] p-6 text-center shadow-[6px_6px_0_0_#0d0d0d]">
        <div className="font-mono text-[12px] font-black text-[#0047ff]">
          LOADING ROOM {code}...
        </div>
        <p className="mt-2 text-[14px] font-bold">ルーム情報を読み込んでいます</p>
      </div>
    );
  }

  if (notFound || !snapshot) {
    return (
      <section className="border-[3px] border-[#0d0d0d] bg-[#ffffff] p-5 shadow-[6px_6px_0_0_#e62325]">
        <span className="inline-block border-2 border-[#0d0d0d] bg-[#e62325] px-2 py-0.5 font-mono text-[11px] font-black text-[#ffffff]">
          404 // NOT FOUND
        </span>
        <h2 className="mt-3 text-[20px] font-black">
          ルーム「{code}」が見つかりません
        </h2>
        <p className="mt-2 text-[13px] font-bold text-[#0d0d0d]/75">
          ルームコードをお確かめのうえ、もう一度入力するか新しいルームを作成してください。
        </p>
        <Link
          href="/room"
          className="decon-btn mt-4 inline-block bg-[#0047ff] px-4 py-2.5 text-[14px] text-[#ffffff] no-underline shadow-[4px_4px_0_0_#0d0d0d]"
        >
          ← 対戦ロビーへ戻る
        </Link>
      </section>
    );
  }

  const { room, participants, me, submittedParticipantIds, votedParticipantIds } =
    snapshot;
  const isHost = Boolean(me?.isHost);
  const nameById = new Map(participants.map((p) => [p.id, p.name]));
  const currentPhaseIdx = PHASE_STEPS.findIndex((s) => s.key === room.phase);

  return (
    <div className="space-y-5">
      {/* Room Header & Share Bar */}
      <section className="border-[3px] border-[#0d0d0d] bg-[#0d0d0d] p-4 text-[#ffffff] shadow-[6px_6px_0_0_#ffd400]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[10px] font-black tracking-widest text-[#ffd400]">
              ROOM CODE
            </div>
            <div className="font-mono text-[28px] font-black leading-none tracking-[0.16em] text-[#ffffff]">
              {room.code}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleCopy(room.code, "code")}
              className="decon-btn cursor-pointer bg-[#ffffff] px-2.5 py-1.5 text-[11px] text-[#0d0d0d] shadow-[3px_3px_0_0_#ffd400]"
            >
              {copiedTarget === "code" ? "✓ コピー済" : "コードコピー"}
            </button>
            <button
              type="button"
              onClick={() => handleCopy(shareUrl, "url")}
              className="decon-btn cursor-pointer bg-[#ffd400] px-2.5 py-1.5 text-[11px] text-[#0d0d0d] shadow-[3px_3px_0_0_#e62325]"
            >
              {copiedTarget === "url" ? "✓ URLコピー済" : "招待URLをコピー"}
            </button>
          </div>
        </div>

        {/* 4-Step Phase Bar */}
        <div className="mt-4 grid grid-cols-4 gap-1.5">
          {PHASE_STEPS.map((step, idx) => {
            const active = step.key === room.phase;
            const passed = idx < currentPhaseIdx;
            return (
              <div
                key={step.key}
                className={`border-2 px-1 py-1.5 text-center text-[11px] font-black ${
                  active
                    ? "border-[#ffd400] bg-[#e62325] text-[#ffffff]"
                    : passed
                      ? "border-[#ffffff]/40 bg-[#ffffff]/20 text-[#ffd400]"
                      : "border-[#ffffff]/25 bg-transparent text-[#ffffff]/45"
                }`}
              >
                {step.label}
              </div>
            );
          })}
        </div>

        {/* Participants Strip */}
        <div className="mt-3 flex flex-wrap gap-2">
          {participants.map((p) => {
            const hasSubmitted = submittedParticipantIds.includes(p.id);
            const hasVoted = votedParticipantIds.includes(p.id);
            return (
              <div
                key={p.id}
                className={`inline-flex items-center gap-1.5 border-2 px-2.5 py-1 text-[12px] font-black ${
                  me?.id === p.id
                    ? "border-[#ffd400] bg-[#ffd400] text-[#0d0d0d]"
                    : "border-[#ffffff] bg-[#1d1d1d] text-[#ffffff]"
                }`}
              >
                <span>{p.name}</span>
                {p.isHost && (
                  <span className="bg-[#0d0d0d] px-1 py-0.5 font-mono text-[9px] text-[#ffd400]">
                    HOST
                  </span>
                )}
                {room.phase === "submitting" && hasSubmitted && (
                  <span className="bg-[#0047ff] px-1 py-0.5 text-[9px] text-[#ffffff]">
                    提出済
                  </span>
                )}
                {room.phase === "voting" && hasVoted && (
                  <span className="bg-[#0047ff] px-1 py-0.5 text-[9px] text-[#ffffff]">
                    投票済
                  </span>
                )}
              </div>
            );
          })}
          {room.phase === "waiting" &&
            Array.from({ length: Math.max(0, 3 - participants.length) }).map(
              (_, i) => (
                <div
                  key={`empty-${i}`}
                  className="inline-flex items-center border-2 border-dashed border-[#ffffff]/40 px-2.5 py-1 text-[12px] font-bold text-[#ffffff]/45"
                >
                  待機中...
                </div>
              ),
            )}
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="border-[3px] border-[#0d0d0d] bg-[#e62325] px-4 py-3 text-[13px] font-black text-[#ffffff] shadow-[4px_4px_0_0_#0d0d0d]"
        >
          {errorMsg}
        </div>
      )}

      {aiErrorBanner && (
        <div className="border-[3px] border-[#0d0d0d] bg-[#ffd400] px-4 py-3 text-[13px] font-black text-[#0d0d0d] shadow-[4px_4px_0_0_#0d0d0d]">
          AI審査で一時的なエラーが発生しました（{aiErrorBanner}）。結果画面から再試行できます。
        </div>
      )}

      {/* Not yet joined -> Join Gate */}
      {!me && room.phase !== "result" ? (
        <section className="border-[3px] border-[#0d0d0d] bg-[#ffffff] p-5 shadow-[7px_7px_0_0_#0047ff]">
          {room.phase === "waiting" && participants.length < 3 ? (
            <form onSubmit={handleJoin} className="space-y-4">
              <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#0047ff] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#ffffff]">
                JOIN ROOM // 参加する
              </span>
              <h2 className="text-[18px] font-black">
                このルームに参加しよう（現在 {participants.length}/3人）
              </h2>
              <div>
                <label
                  htmlFor="direct-join-name"
                  className="mb-1.5 block text-[13px] font-black"
                >
                  あなたの表示名
                </label>
                <input
                  id="direct-join-name"
                  type="text"
                  maxLength={20}
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="例：ケンジ"
                  className="decon-input w-full px-3 py-2.5 text-[15px] font-bold"
                />
              </div>
              <button
                type="submit"
                disabled={joining || !joinName.trim()}
                className="decon-btn w-full cursor-pointer bg-[#e62325] px-4 py-3 text-[15px] text-[#ffffff] shadow-[4px_4px_0_0_#0d0d0d]"
              >
                {joining ? "参加中..." : "ルームに参加する →"}
              </button>
            </form>
          ) : (
            <div>
              <span className="inline-block border-2 border-[#0d0d0d] bg-[#ffd400] px-2 py-0.5 font-mono text-[11px] font-black">
                CLOSED // 参加受付終了
              </span>
              <p className="mt-3 text-[14px] font-bold">
                このルームは{participants.length >= 3 ? "満員（3人）" : "進行中"}のため新しく参加できません。
              </p>
              <Link
                href="/room"
                className="decon-btn mt-4 inline-block bg-[#0047ff] px-4 py-2.5 text-[13px] text-[#ffffff] no-underline shadow-[4px_4px_0_0_#0d0d0d]"
              >
                ← 新しいルームを作る
              </Link>
            </div>
          )}
        </section>
      ) : null}

      {/* PHASE 1: WAITING */}
      {me && room.phase === "waiting" && (
        <section className="space-y-4 border-[3px] border-[#0d0d0d] bg-[#ffffff] p-5 shadow-[7px_7px_0_0_#0047ff]">
          <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#ffd400] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#0d0d0d]">
            PHASE 1 // 参加受付中 ({participants.length}/3人)
          </span>
          <h2 className="text-[19px] font-black leading-snug">
            仲間にコード「{room.code}」または招待URLを送ろう
          </h2>
          <div className="break-all border-2 border-[#0d0d0d] bg-[#f6f4ec] px-3 py-2 font-mono text-[12px] font-bold">
            {shareUrl}
          </div>
          <p className="text-[13px] font-bold leading-relaxed text-[#0d0d0d]/80">
            ・3人揃うと自動で「提出待ち」フェーズに進みます。
            <br />
            ・2人で遊ぶ場合は、2人目が参加したあとホストが「開始」を押すとスタートできます（AI 100点採点対決になります）。
          </p>

          {isHost ? (
            <button
              type="button"
              disabled={participants.length < 2 || closingPhase}
              onClick={handleHostClose}
              className="decon-btn w-full cursor-pointer bg-[#e62325] px-4 py-3.5 text-[15px] text-[#ffffff] shadow-[5px_5px_0_0_#0d0d0d]"
            >
              {closingPhase
                ? "開始処理中..."
                : participants.length < 2
                  ? "あと1人以上参加すると開始できます"
                  : `この人数（${participants.length}人）で開始する →`}
            </button>
          ) : (
            <div className="border-2 border-dashed border-[#0d0d0d]/40 bg-[#f6f4ec] px-3 py-2.5 text-center text-[13px] font-black">
              他の参加者の入室、またはホストの開始を待っています...
            </div>
          )}
        </section>
      )}

      {/* PHASE 2: SUBMITTING */}
      {me && room.phase === "submitting" && (
        <div className="space-y-5">
          <section className="border-[3px] border-[#0d0d0d] bg-[#ffffff] p-4 shadow-[5px_5px_0_0_#0d0d0d]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#0047ff] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#ffffff]">
                PHASE 2 // 提出待ち ({submittedParticipantIds.length}/
                {participants.length}人 提出済)
              </span>
              <span className="font-mono text-[11px] font-black text-[#e62325]">
                {participants.length === 2 ? "2人: AI採点対決" : "3人: 投票＋AI票"}
              </span>
            </div>
            <p className="mt-2 text-[13px] font-bold text-[#0d0d0d]/85">
              このルーム共通の5枚から<strong className="mx-1 bg-[#ffd400] px-1">ちょうど3枚</strong>を選んで造語を提出してください。全員提出で一斉公開されます！
            </p>
          </section>

          {snapshot.mySubmission && !editingSubmission ? (
            <section className="space-y-4 border-[3px] border-[#0d0d0d] bg-[#ffffff] p-5 shadow-[7px_7px_0_0_#ffd400]">
              <div className="flex items-center justify-between">
                <span className="inline-block border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#ffd400]">
                  SUBMITTED // 提出完了
                </span>
                <button
                  type="button"
                  onClick={handleStartEditSubmission}
                  className="cursor-pointer text-[12px] font-black text-[#0047ff] underline"
                >
                  提出内容を修正する
                </button>
              </div>
              <div className="border-[3px] border-[#0d0d0d] bg-[#ffd400] px-4 py-4 text-center shadow-[4px_4px_0_0_#0d0d0d]">
                <div className="text-[24px] font-black text-[#0d0d0d]">
                  {snapshot.mySubmission.word}
                </div>
              </div>
              {snapshot.mySubmission.meaning && (
                <p className="border-l-4 border-[#0047ff] bg-[#f6f4ec] px-3 py-2 text-[14px] font-bold">
                  {snapshot.mySubmission.meaning}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {snapshot.mySubmission.cards.map((c, idx) => (
                  <span
                    key={`${idx}-${c}`}
                    className="border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2.5 py-1 text-[12px] font-black text-[#ffffff]"
                  >
                    {c}
                  </span>
                ))}
              </div>
              <p className="text-center text-[13px] font-black text-[#0047ff]">
                他の参加者の提出を待っています...（自動更新中）
              </p>
            </section>
          ) : (
            <form onSubmit={handleSubmitWord} className="space-y-5">
              <WordCardDeck
                cards={room.cards}
                selectedIndices={selectedIndices}
                onToggle={handleToggleCard}
              />

              <section className="space-y-4 border-[3px] border-[#0d0d0d] bg-[#ffffff] p-4 shadow-[7px_7px_0_0_#e62325]">
                <div>
                  <label
                    htmlFor="room-word-input"
                    className="mb-1.5 flex items-center justify-between text-[13px] font-black"
                  >
                    <span>作った言葉（造語）</span>
                    <span className="bg-[#e62325] px-1.5 py-0.5 text-[10px] text-[#ffffff]">
                      必須
                    </span>
                  </label>
                  <input
                    id="room-word-input"
                    type="text"
                    maxLength={50}
                    value={word}
                    onChange={(e) => setWord(e.target.value)}
                    placeholder="3枚の札を使った造語を入力"
                    className="decon-input w-full px-3 py-3 text-[16px] font-bold"
                  />
                </div>

                <div>
                  <label
                    htmlFor="room-meaning-input"
                    className="mb-1.5 flex items-center justify-between text-[13px] font-black"
                  >
                    <span>意味を一言で</span>
                    <span className="border border-[#0d0d0d] px-1.5 py-0.5 text-[10px] text-[#0d0d0d]/70">
                      任意
                    </span>
                  </label>
                  <input
                    id="room-meaning-input"
                    type="text"
                    maxLength={120}
                    value={meaning}
                    onChange={(e) => setMeaning(e.target.value)}
                    placeholder="どんな意味の言葉？"
                    className="decon-input w-full px-3 py-2.5 text-[14px] font-bold"
                  />
                </div>

                <button
                  type="submit"
                  disabled={
                    submitting || selectedIndices.length !== 3 || !word.trim()
                  }
                  className="decon-btn w-full cursor-pointer bg-[#e62325] px-5 py-3.5 text-[16px] text-[#ffffff] shadow-[5px_5px_0_0_#0d0d0d]"
                >
                  {submitting
                    ? participants.length === 2 &&
                      submittedParticipantIds.length >= 1
                      ? "提出＆AI採点中..."
                      : "提出中..."
                    : "この造語を提出する"}
                </button>
              </section>
            </form>
          )}

          {/* Host early close control */}
          {isHost && (
            <div className="border-[3px] border-[#0d0d0d] bg-[#f6f4ec] p-4 shadow-[4px_4px_0_0_#0d0d0d]">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-[12px] font-bold text-[#0d0d0d]/80">
                  <strong className="text-[#0d0d0d]">ホスト操作：</strong>
                  提出済みの参加者だけで次のフェーズへ進めます（2人以上の提出が必要）
                </div>
                <button
                  type="button"
                  disabled={
                    closingPhase || submittedParticipantIds.length < 2
                  }
                  onClick={handleHostClose}
                  className="decon-btn shrink-0 cursor-pointer bg-[#0d0d0d] px-3.5 py-2 text-[12px] text-[#ffd400] shadow-[3px_3px_0_0_#e62325]"
                >
                  {closingPhase ? "処理中..." : "提出を締め切る"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PHASE 3: VOTING (3-player reveal & vote) */}
      {me && room.phase === "voting" && (
        <div className="space-y-5">
          <section className="border-[3px] border-[#0d0d0d] bg-[#ffd400] p-4 shadow-[6px_6px_0_0_#0d0d0d]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-block border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#ffd400]">
                PHASE 3 // 一斉公開＆投票 ({votedParticipantIds.length}/
                {snapshot.submissions.length}人 投票済)
              </span>
            </div>
            <p className="mt-2 text-[13px] font-black leading-relaxed text-[#0d0d0d]">
              全員の作品が公開されました！<strong className="mx-1 bg-[#ffffff] px-1">自分の作品以外</strong>で一番面白いと思う1作品に投票してください。
            </p>
          </section>

          <div className="space-y-4">
            {snapshot.submissions.map((sub) => {
              const isMine = sub.participantId === me.id;
              const isChosen =
                snapshot.myVoteTargetId === sub.participantId ||
                (!snapshot.myVoteTargetId &&
                  selectedVoteTarget === sub.participantId);

              return (
                <div
                  key={sub.id}
                  onClick={() => {
                    if (!isMine && !snapshot.myVoteTargetId) {
                      setSelectedVoteTarget(sub.participantId);
                    }
                  }}
                  className={`border-[3px] border-[#0d0d0d] p-4 transition-transform ${
                    isMine
                      ? "bg-[#f6f4ec] opacity-90 shadow-[4px_4px_0_0_#0d0d0d]"
                      : isChosen
                        ? "-translate-y-1 cursor-pointer bg-[#0047ff] text-[#ffffff] shadow-[7px_7px_0_0_#ffd400]"
                        : snapshot.myVoteTargetId
                          ? "bg-[#ffffff] shadow-[4px_4px_0_0_#0d0d0d]"
                          : "cursor-pointer bg-[#ffffff] shadow-[5px_5px_0_0_#0d0d0d] hover:-translate-y-0.5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-black">
                      BY {sub.participantName}
                    </span>
                    {isMine ? (
                      <span className="border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2 py-0.5 text-[10px] font-black text-[#ffffff]">
                        自分の作品（投票不可）
                      </span>
                    ) : isChosen ? (
                      <span className="border-2 border-[#0d0d0d] bg-[#ffd400] px-2 py-0.5 text-[10px] font-black text-[#0d0d0d]">
                        {snapshot.myVoteTargetId ? "✓ 投票済み" : "✓ 選択中"}
                      </span>
                    ) : (
                      <span className="border-2 border-[#0d0d0d] bg-[#ffffff] px-2 py-0.5 text-[10px] font-black text-[#0d0d0d]">
                        タップして選択
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 text-[24px] font-black leading-tight">
                    {sub.word}
                  </div>
                  {sub.meaning && (
                    <p
                      className={`mt-1.5 text-[13px] font-bold leading-relaxed ${
                        isChosen ? "text-[#ffffff]/95" : "text-[#0d0d0d]/80"
                      }`}
                    >
                      意味：{sub.meaning}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {sub.cards.map((c, idx) => (
                      <span
                        key={`${idx}-${c}`}
                        className={`border-2 border-[#0d0d0d] px-2 py-0.5 text-[11px] font-black ${
                          isChosen
                            ? "bg-[#ffffff] text-[#0d0d0d]"
                            : "bg-[#ffd400] text-[#0d0d0d]"
                        }`}
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {!snapshot.myVoteTargetId ? (
            <button
              type="button"
              disabled={!selectedVoteTarget || voting}
              onClick={handleVote}
              className="decon-btn w-full cursor-pointer bg-[#e62325] px-5 py-3.5 text-[16px] text-[#ffffff] shadow-[5px_5px_0_0_#0d0d0d]"
            >
              {voting
                ? "投票＆AI審査を集計中..."
                : selectedVoteTarget
                  ? "この作品に1票を投じる！"
                  : "自分の作品以外を1つ選んでください"}
            </button>
          ) : (
            <div className="border-[3px] border-[#0d0d0d] bg-[#0d0d0d] p-4 text-center text-[14px] font-black text-[#ffd400] shadow-[4px_4px_0_0_#0047ff]">
              ✓ 投票完了！全員の投票が終わるとAI審査＆結果発表へ進みます...
            </div>
          )}

          {isHost && (
            <div className="border-[3px] border-[#0d0d0d] bg-[#f6f4ec] p-4 shadow-[4px_4px_0_0_#0d0d0d]">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-[12px] font-bold text-[#0d0d0d]/80">
                  <strong className="text-[#0d0d0d]">ホスト操作：</strong>
                  現在の票だけで締め切ってAI審査・結果発表へ進めます
                </div>
                <button
                  type="button"
                  disabled={closingPhase}
                  onClick={handleHostClose}
                  className="decon-btn shrink-0 cursor-pointer bg-[#0d0d0d] px-3.5 py-2 text-[12px] text-[#ffd400] shadow-[3px_3px_0_0_#e62325]"
                >
                  {closingPhase ? "AI審査中..." : "投票を締め切る"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PHASE 4: RESULT */}
      {room.phase === "result" && (
        <div className="space-y-5" data-testid="room-result">
          {/* 3-PLAYER RESULT */}
          {snapshot.battleMode === "three-player" &&
            snapshot.threePlayerTally && (
              <>
                {/* Winner Banner */}
                <section className="relative border-[3px] border-[#0d0d0d] bg-[#ffd400] p-5 shadow-[8px_8px_0_0_#e62325]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#ffd400]">
                      WINNER // 優勝作品
                    </span>
                    {snapshot.threePlayerTally.ruleApplied ===
                      "two-vs-two-human-priority" && (
                      <span className="border-2 border-[#0d0d0d] bg-[#ffffff] px-2 py-0.5 text-[10px] font-black text-[#e62325]">
                        2対2同点ルール（人票2票の勝ち）
                      </span>
                    )}
                    {snapshot.threePlayerTally.ruleApplied ===
                      "one-one-one-ai-decider" && (
                      <span className="border-2 border-[#0d0d0d] bg-[#0047ff] px-2 py-0.5 text-[10px] font-black text-[#ffffff]">
                        1・1・1割れルール（AI票の勝ち）
                      </span>
                    )}
                  </div>

                  {snapshot.threePlayerTally.winnerParticipantIds.map((wid) => {
                    const sub = snapshot.submissions.find(
                      (s) => s.participantId === wid,
                    );
                    if (!sub) return null;
                    return (
                      <div key={wid} className="mt-3">
                        <div className="text-[13px] font-black text-[#0d0d0d]">
                          🏆 {sub.participantName} さんの勝利！
                        </div>
                        <div className="mt-1.5 border-[3px] border-[#0d0d0d] bg-[#ffffff] px-4 py-3 text-center text-[28px] font-black leading-tight text-[#0d0d0d] shadow-[4px_4px_0_0_#0d0d0d]">
                          {sub.word}
                        </div>
                        {sub.meaning && (
                          <p className="mt-2 text-[14px] font-bold text-[#0d0d0d]">
                            意味：{sub.meaning}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </section>

                {/* AI Pick Callout */}
                <section className="border-[3px] border-[#0d0d0d] bg-[#0d0d0d] p-4 text-[#ffffff] shadow-[6px_6px_0_0_#0047ff]">
                  <div className="font-mono text-[11px] font-black tracking-wider text-[#ffd400]">
                    AI JUDGE VOTE // AI票の行き先
                  </div>
                  {!snapshot.aiConfigured ? (
                    <p
                      className="mt-2 text-[13px] font-bold text-[#ffd400]"
                      data-testid="result-ai-unavailable"
                    >
                      AI審査機能は現在準備中です（GEMINI_API_KEY未設定のため、人の票のみで集計しています）。
                    </p>
                  ) : snapshot.aiResult?.aiPickParticipantId ? (
                    <div className="mt-2 space-y-1.5">
                      <div className="text-[15px] font-black text-[#ffffff]">
                        🤖 AI票 →{" "}
                        <span className="bg-[#0047ff] px-2 py-0.5 text-[#ffffff]">
                          {nameById.get(
                            snapshot.aiResult.aiPickParticipantId,
                          ) ?? "プレイヤー"}
                        </span>{" "}
                        さんの作品
                      </div>
                      {snapshot.aiResult.comment && (
                        <p className="text-[13px] font-bold leading-relaxed text-[#ffffff]/90">
                          「{snapshot.aiResult.comment}」
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <p className="text-[13px] font-bold text-[#ffffff]/85">
                        AI票を取得できませんでした。
                      </p>
                      {isHost && (
                        <button
                          type="button"
                          disabled={closingPhase}
                          onClick={handleHostClose}
                          className="decon-btn cursor-pointer bg-[#ffd400] px-3 py-1.5 text-[12px] text-[#0d0d0d]"
                        >
                          {closingPhase ? "再審査中..." : "AI審査を再試行"}
                        </button>
                      )}
                    </div>
                  )}
                </section>

                {/* Detailed Scoreboard */}
                <section className="space-y-3">
                  <h3 className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#ffffff] px-2.5 py-0.5 font-mono text-[12px] font-black shadow-[3px_3px_0_0_#0d0d0d]">
                    SCOREBOARD // 得票一覧
                  </h3>
                  {snapshot.threePlayerTally.entries.map((entry, idx) => {
                    const sub = snapshot.submissions.find(
                      (s) => s.participantId === entry.participantId,
                    );
                    if (!sub) return null;
                    const isWinner =
                      snapshot.threePlayerTally!.winnerParticipantIds.includes(
                        entry.participantId,
                      );
                    const voters = snapshot.votes
                      .filter(
                        (v) => v.targetParticipantId === entry.participantId,
                      )
                      .map((v) => nameById.get(v.voterParticipantId) ?? "誰か");

                    return (
                      <div
                        key={entry.participantId}
                        className={`border-[3px] border-[#0d0d0d] bg-[#ffffff] p-4 ${
                          isWinner
                            ? "shadow-[6px_6px_0_0_#e62325]"
                            : "shadow-[4px_4px_0_0_#0d0d0d]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2 py-0.5 font-mono text-[11px] font-black text-[#ffd400]">
                              #{idx + 1}
                            </span>
                            <span className="text-[14px] font-black">
                              {sub.participantName}
                            </span>
                            {isWinner && (
                              <span className="bg-[#e62325] px-2 py-0.5 text-[10px] font-black text-[#ffffff]">
                                WIN
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 font-mono text-[12px] font-black">
                            <span className="border-2 border-[#0d0d0d] bg-[#f6f4ec] px-2 py-0.5">
                              人 {entry.humanVotes}票
                            </span>
                            {entry.aiVotes > 0 && (
                              <span className="border-2 border-[#0d0d0d] bg-[#0047ff] px-2 py-0.5 text-[#ffffff]">
                                AI +1
                              </span>
                            )}
                            <span className="border-2 border-[#0d0d0d] bg-[#ffd400] px-2 py-0.5">
                              計 {entry.totalVotes}票
                            </span>
                          </div>
                        </div>

                        <div className="mt-2.5 text-[22px] font-black leading-tight">
                          {sub.word}
                        </div>
                        {sub.meaning && (
                          <p className="mt-1 text-[13px] font-bold text-[#0d0d0d]/80">
                            意味：{sub.meaning}
                          </p>
                        )}
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {sub.cards.map((c, cIdx) => (
                            <span
                              key={`${cIdx}-${c}`}
                              className="border-2 border-[#0d0d0d] bg-[#f6f4ec] px-2 py-0.5 text-[11px] font-black"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                        {voters.length > 0 && (
                          <div className="mt-2 text-[11px] font-bold text-[#0d0d0d]/65">
                            投票した人：{voters.join("、")}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </section>
              </>
            )}

          {/* 2-PLAYER RESULT */}
          {snapshot.battleMode === "two-player" && (
            <>
              {!snapshot.aiConfigured ? (
                <UnavailableBanner
                  title="AI採点機能は現在準備中です"
                  description="GEMINI_API_KEYが未設定のため、2人対戦のAI採点（100点満点）は現在準備中です。提出された2人の作品を下で確認できます。"
                  showSoloLink={false}
                />
              ) : snapshot.twoPlayerScoreResult && snapshot.aiResult?.scores ? (
                <section className="border-[3px] border-[#0d0d0d] bg-[#ffd400] p-5 shadow-[8px_8px_0_0_#0047ff]">
                  <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#ffd400]">
                    2P AI BATTLE // AI 100点採点結果
                  </span>
                  <h2 className="mt-3 text-[22px] font-black text-[#0d0d0d]">
                    {snapshot.twoPlayerScoreResult.winnerParticipantIds
                      .length === 1
                      ? `🏆 ${nameById.get(snapshot.twoPlayerScoreResult.winnerParticipantIds[0]) ?? "プレイヤー"} さんの勝利！`
                      : "🤝 同点引き分け！"}
                  </h2>
                  {snapshot.aiResult.comment && (
                    <p className="mt-2 border-l-4 border-[#0d0d0d] bg-[#ffffff] px-3 py-2 text-[13px] font-bold leading-relaxed text-[#0d0d0d]">
                      AI総評：{snapshot.aiResult.comment}
                    </p>
                  )}
                </section>
              ) : (
                <section className="border-[3px] border-[#0d0d0d] bg-[#ffffff] p-4 shadow-[5px_5px_0_0_#e62325]">
                  <p className="text-[14px] font-black">
                    AI採点結果を取得できませんでした。
                  </p>
                  {isHost && (
                    <button
                      type="button"
                      disabled={closingPhase}
                      onClick={handleHostClose}
                      className="decon-btn mt-3 cursor-pointer bg-[#ffd400] px-4 py-2 text-[13px] text-[#0d0d0d]"
                    >
                      {closingPhase ? "再採点中..." : "AI採点を再試行"}
                    </button>
                  )}
                </section>
              )}

              {/* 2-player Works & AI Scores */}
              <div className="space-y-4">
                {snapshot.submissions.map((sub) => {
                  const scoreEntry = snapshot.aiResult?.scores?.find(
                    (s) => s.participantId === sub.participantId,
                  );
                  const isWinner =
                    snapshot.twoPlayerScoreResult?.winnerParticipantIds.includes(
                      sub.participantId,
                    ) ?? false;

                  return (
                    <div
                      key={sub.id}
                      className={`border-[3px] border-[#0d0d0d] bg-[#ffffff] p-4 ${
                        isWinner
                          ? "shadow-[7px_7px_0_0_#e62325]"
                          : "shadow-[4px_4px_0_0_#0d0d0d]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[14px] font-black">
                            {sub.participantName}
                          </span>
                          {isWinner && (
                            <span className="bg-[#e62325] px-2 py-0.5 text-[10px] font-black text-[#ffffff]">
                              WIN
                            </span>
                          )}
                        </div>
                        {scoreEntry && (
                          <div className="border-2 border-[#0d0d0d] bg-[#0d0d0d] px-3 py-1 font-mono text-[18px] font-black text-[#ffd400]">
                            {scoreEntry.score}
                            <span className="text-[11px] text-[#ffffff]">
                              {" "}
                              / 100
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="mt-2.5 text-[24px] font-black leading-tight">
                        {sub.word}
                      </div>
                      {sub.meaning && (
                        <p className="mt-1 text-[13px] font-bold text-[#0d0d0d]/80">
                          意味：{sub.meaning}
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {sub.cards.map((c, idx) => (
                          <span
                            key={`${idx}-${c}`}
                            className="border-2 border-[#0d0d0d] bg-[#ffd400] px-2 py-0.5 text-[11px] font-black text-[#0d0d0d]"
                          >
                            {c}
                          </span>
                        ))}
                      </div>

                      {scoreEntry && (
                        <div className="mt-3 space-y-2">
                          <div className="h-3 w-full border-2 border-[#0d0d0d] bg-[#f6f4ec]">
                            <div
                              className="h-full bg-[#0047ff]"
                              style={{ width: `${scoreEntry.score}%` }}
                            />
                          </div>
                          <p className="border-l-4 border-[#0047ff] bg-[#f6f4ec] px-3 py-2 text-[13px] font-bold leading-relaxed text-[#0d0d0d]">
                            AI講評：{scoreEntry.comment}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              href="/room"
              className="decon-btn inline-flex items-center justify-center bg-[#e62325] px-4 py-3 text-[14px] text-[#ffffff] no-underline shadow-[4px_4px_0_0_#0d0d0d]"
            >
              もう一戦（新しいルーム）→
            </Link>
            <Link
              href="/"
              className="decon-btn inline-flex items-center justify-center bg-[#ffffff] px-4 py-3 text-[14px] text-[#0d0d0d] no-underline shadow-[4px_4px_0_0_#0d0d0d]"
            >
              一人用モードへ戻る
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
