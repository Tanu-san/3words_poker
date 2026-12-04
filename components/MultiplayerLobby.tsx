"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  getOrCreateDeviceId,
  loadSavedPlayerName,
  savePlayerName,
} from "@/lib/storage";
import { UnavailableBanner } from "./UnavailableBanner";

interface MultiplayerLobbyProps {
  multiplayerReady: boolean;
  aiReady: boolean;
}

export function MultiplayerLobby({
  multiplayerReady,
  aiReady,
}: MultiplayerLobbyProps) {
  const router = useRouter();
  const [deviceId, setDeviceId] = useState("");
  const [createName, setCreateName] = useState("");
  const [joinName, setJoinName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [loadingAction, setLoadingAction] = useState<"create" | "join" | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDeviceId(getOrCreateDeviceId());
    const saved = loadSavedPlayerName();
    if (saved) {
      setCreateName(saved);
      setJoinName(saved);
    }
  }, []);

  if (!multiplayerReady) {
    return (
      <UnavailableBanner
        title="対戦モードは現在準備中です"
        description="データベース接続（DATABASE_URL）が未設定のため、対戦ルームの作成・参加機能は現在準備中です。一人用モード（きょうの5枚・きのうの札）はそのまま遊べます。"
      />
    );
  }

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = createName.trim();
    if (!name) {
      setErrorMsg("表示名を入力してください");
      return;
    }

    setErrorMsg(null);
    setLoadingAction("create");
    try {
      const id = deviceId || getOrCreateDeviceId();
      savePlayerName(name);
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, deviceId: id }),
      });
      const data = (await res.json()) as { code?: string; message?: string };
      if (!res.ok || !data.code) {
        setErrorMsg(data.message ?? "ルームの作成に失敗しました");
        setLoadingAction(null);
        return;
      }
      router.push(`/room/${data.code}`);
    } catch {
      setErrorMsg("通信エラーが発生しました。もう一度お試しください。");
      setLoadingAction(null);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = joinCode.trim().replace(/\s+/g, "");
    const name = joinName.trim();

    if (!cleanCode) {
      setErrorMsg("6桁のルームコードを入力してください");
      return;
    }
    if (!name) {
      setErrorMsg("表示名を入力してください");
      return;
    }

    setErrorMsg(null);
    setLoadingAction("join");
    try {
      const id = deviceId || getOrCreateDeviceId();
      savePlayerName(name);
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(cleanCode)}/join`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, deviceId: id }),
        },
      );
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setErrorMsg(data.message ?? "ルームへの参加に失敗しました");
        setLoadingAction(null);
        return;
      }
      router.push(`/room/${cleanCode}`);
    } catch {
      setErrorMsg("通信エラーが発生しました。もう一度お試しください。");
      setLoadingAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Intro Banner */}
      <section className="border-[3px] border-[#0d0d0d] bg-[#0d0d0d] p-4 text-[#ffffff] shadow-[6px_6px_0_0_#e62325]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-block -rotate-1 border-2 border-[#ffffff] bg-[#e62325] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#ffffff]">
            BATTLE MODE // 最大3人
          </span>
          <span className="font-mono text-[11px] font-black text-[#ffd400]">
            AI審査員つき
          </span>
        </div>
        <p className="mt-2.5 text-[13px] font-bold leading-relaxed text-[#ffffff]/90">
          ルームごとに新しい5枚の言葉札を配布。3人なら「人票3＋AI票1」の投票対決、2人なら「AI 100点採点対決」で勝敗が決まります！
        </p>
      </section>

      {!aiReady && (
        <div
          className="border-[3px] border-[#0d0d0d] bg-[#ffd400] px-4 py-3 text-[13px] font-black text-[#0d0d0d] shadow-[4px_4px_0_0_#0d0d0d]"
          data-testid="ai-unavailable-notice"
        >
          ※ AI審査機能（GEMINI_API_KEY未設定）は現在準備中です。ルーム作成・提出・投票は動作しますが、結果画面のAI票／AI採点は「準備中」表示になります。
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="border-[3px] border-[#0d0d0d] bg-[#e62325] px-4 py-3 text-[13px] font-black text-[#ffffff] shadow-[4px_4px_0_0_#0d0d0d]"
        >
          {errorMsg}
        </div>
      )}

      {/* Create Room Slab */}
      <form
        onSubmit={handleCreateRoom}
        className="border-[3px] border-[#0d0d0d] bg-[#ffffff] p-5 shadow-[7px_7px_0_0_#ffd400]"
      >
        <div className="mb-3 flex items-center justify-between">
          <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#ffd400] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#0d0d0d]">
            CREATE // ルームを作る
          </span>
          <span className="font-mono text-[10px] font-black text-[#0d0d0d]/60">
            HOST
          </span>
        </div>

        <label
          htmlFor="create-name"
          className="mb-1.5 block text-[13px] font-black text-[#0d0d0d]"
        >
          あなたの表示名
        </label>
        <input
          id="create-name"
          type="text"
          maxLength={20}
          value={createName}
          onChange={(e) => setCreateName(e.target.value)}
          placeholder="例：タロウ"
          className="decon-input w-full px-3 py-2.5 text-[15px] font-bold"
        />

        <button
          type="submit"
          disabled={loadingAction !== null || !createName.trim()}
          className="decon-btn mt-4 w-full cursor-pointer bg-[#e62325] px-4 py-3 text-[15px] text-[#ffffff] shadow-[4px_4px_0_0_#0d0d0d]"
        >
          {loadingAction === "create"
            ? "ルームを作成中..."
            : "6桁コードでルームを作成 →"}
        </button>
      </form>

      {/* Join Room Slab */}
      <form
        onSubmit={handleJoinRoom}
        className="border-[3px] border-[#0d0d0d] bg-[#ffffff] p-5 shadow-[7px_7px_0_0_#0047ff]"
      >
        <div className="mb-3 flex items-center justify-between">
          <span className="inline-block rotate-1 border-2 border-[#0d0d0d] bg-[#0047ff] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#ffffff]">
            JOIN // ルームに参加する
          </span>
          <span className="font-mono text-[10px] font-black text-[#0d0d0d]/60">
            GUEST
          </span>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="join-code"
              className="mb-1.5 block text-[13px] font-black text-[#0d0d0d]"
            >
              6桁のルームコード
            </label>
            <input
              id="join-code"
              type="text"
              inputMode="numeric"
              maxLength={10}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="例：482910"
              className="decon-input w-full px-3 py-2.5 font-mono text-[18px] font-black tracking-widest"
            />
          </div>

          <div>
            <label
              htmlFor="join-name"
              className="mb-1.5 block text-[13px] font-black text-[#0d0d0d]"
            >
              あなたの表示名
            </label>
            <input
              id="join-name"
              type="text"
              maxLength={20}
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
              placeholder="例：ハナコ"
              className="decon-input w-full px-3 py-2.5 text-[15px] font-bold"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={
            loadingAction !== null || !joinCode.trim() || !joinName.trim()
          }
          className="decon-btn mt-4 w-full cursor-pointer bg-[#0047ff] px-4 py-3 text-[15px] text-[#ffffff] shadow-[4px_4px_0_0_#0d0d0d]"
        >
          {loadingAction === "join" ? "参加処理中..." : "このルームに参加する →"}
        </button>
      </form>

      {/* Rules Summary */}
      <section className="border-[3px] border-[#0d0d0d] bg-[#f6f4ec] p-4 shadow-[4px_4px_0_0_#0d0d0d]">
        <h2 className="font-mono text-[12px] font-black tracking-wider text-[#0d0d0d]">
          RULES // 勝敗ルール
        </h2>
        <ul className="mt-2 space-y-1.5 text-[12px] font-bold leading-relaxed text-[#0d0d0d]/85">
          <li>
            ・<strong className="text-[#0d0d0d]">3人対戦</strong>：人の票3票＋AI票1票＝計4票で集計。2対2は「人票2票側」の勝ち、1・1・1に割れたら「AI票側」の勝ち。
          </li>
          <li>
            ・<strong className="text-[#0d0d0d]">2人対戦</strong>：投票なしでAI審査員が各作品を100点満点で採点し、高得点の勝ち（講評つき）。
          </li>
        </ul>
      </section>
    </div>
  );
}
