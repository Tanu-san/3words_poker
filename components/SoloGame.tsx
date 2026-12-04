"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { drawDailyCards, formatJstDateDisplay } from "@/lib/date";
import { formatShareText, type SoloAnswer } from "@/lib/game";
import { loadSoloAnswer, saveSoloAnswer } from "@/lib/storage";
import { WordCardDeck } from "./WordCardDeck";

interface SoloGameProps {
  dateKey: string;
}

export function SoloGame({ dateKey }: SoloGameProps) {
  const dailyCards = useMemo(() => drawDailyCards(dateKey), [dateKey]);
  const dateDisplay = useMemo(() => formatJstDateDisplay(dateKey), [dateKey]);

  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [word, setWord] = useState("");
  const [meaning, setMeaning] = useState("");
  const [savedAnswer, setSavedAnswer] = useState<SoloAnswer | null>(null);
  const [isEditing, setIsEditing] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const existing = loadSoloAnswer(dateKey);
    if (existing) {
      setSavedAnswer(existing);
      setIsEditing(false);
    } else {
      setSavedAnswer(null);
      setIsEditing(true);
    }
  }, [dateKey]);

  const handleToggleCard = (index: number) => {
    setSelectedIndices((prev) => {
      if (prev.includes(index)) {
        return prev.filter((i) => i !== index);
      }
      if (prev.length >= 3) {
        return prev;
      }
      return [...prev, index];
    });
  };

  const canSubmit = selectedIndices.length === 3 && word.trim().length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    const usedCards: [string, string, string] = [
      dailyCards[selectedIndices[0]],
      dailyCards[selectedIndices[1]],
      dailyCards[selectedIndices[2]],
    ];

    const answer: SoloAnswer = {
      dateKey,
      word: word.trim(),
      meaning: meaning.trim(),
      usedCards,
      allCards: dailyCards,
      savedAt: new Date().toISOString(),
    };

    saveSoloAnswer(answer);
    setSavedAnswer(answer);
    setIsEditing(false);
    setCopied(false);
  };

  const handleRedo = () => {
    if (savedAnswer) {
      const preselected = savedAnswer.usedCards
        .map((c) => dailyCards.indexOf(c))
        .filter((idx) => idx !== -1);
      setSelectedIndices(preselected.length === 3 ? preselected : []);
      setWord(savedAnswer.word);
      setMeaning(savedAnswer.meaning);
    }
    setIsEditing(true);
    setCopied(false);
  };

  const shareText = savedAnswer
    ? formatShareText({
        word: savedAnswer.word,
        meaning: savedAnswer.meaning,
        cards: savedAnswer.usedCards,
      })
    : "";

  const handleCopyShare = async () => {
    if (!shareText) return;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback for older browsers / non-HTTPS local contexts
      const textarea = document.createElement("textarea");
      textarea.value = shareText;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    }
  };

  const xIntentUrl = shareText
    ? `https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}`
    : "#";

  return (
    <div className="space-y-6">
      {/* Date & Rule Banner */}
      <section className="relative border-[3px] border-[#0d0d0d] bg-[#ffffff] p-4 shadow-[6px_6px_0_0_#0d0d0d]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#ffd400] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#0d0d0d]">
            DAILY SOLO // JST {dateDisplay}
          </span>
          <span className="font-mono text-[11px] font-black text-[#0047ff]">
            全員共通の5枚
          </span>
        </div>
        <p className="mt-2.5 text-[14px] font-extrabold leading-relaxed text-[#0d0d0d]">
          配られた5枚の札から<span className="mx-1 bg-[#0d0d0d] px-1.5 py-0.5 text-[#ffd400]">ちょうど3枚</span>
          を選んで、あたらしい言葉（造語）をつくろう。
        </p>
      </section>

      {!isEditing && savedAnswer ? (
        /* Result Screen */
        <section className="space-y-5" data-testid="solo-result">
          <div className="relative border-[3px] border-[#0d0d0d] bg-[#ffffff] p-5 shadow-[8px_8px_0_0_#e62325]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2.5 py-0.5 font-mono text-[11px] font-black tracking-wider text-[#ffd400]">
                YOUR COINED WORD // 今日の作品
              </span>
              <span className="font-mono text-[11px] font-black text-[#0d0d0d]/60">
                {dateKey}
              </span>
            </div>

            {/* Huge coined word display */}
            <div className="my-5 -rotate-[0.8deg] border-[3px] border-[#0d0d0d] bg-[#ffd400] px-4 py-5 text-center shadow-[5px_5px_0_0_#0d0d0d]">
              <h1
                className="break-words text-[30px] font-black leading-tight tracking-tight text-[#0d0d0d] sm:text-[36px]"
                data-testid="solo-result-word"
              >
                {savedAnswer.word}
              </h1>
            </div>

            {/* Meaning */}
            {savedAnswer.meaning && (
              <div className="mb-4 border-l-[6px] border-[#0047ff] bg-[#f6f4ec] px-3.5 py-2.5">
                <div className="font-mono text-[10px] font-black tracking-wider text-[#0047ff]">
                  MEANING // 意味
                </div>
                <p
                  className="mt-1 break-words text-[15px] font-bold leading-relaxed text-[#0d0d0d]"
                  data-testid="solo-result-meaning"
                >
                  {savedAnswer.meaning}
                </p>
              </div>
            )}

            {/* Used 3 cards */}
            <div>
              <div className="mb-2 font-mono text-[11px] font-black tracking-wider text-[#0d0d0d]/70">
                USED CARDS // 使った札 3枚
              </div>
              <div className="grid grid-cols-3 gap-2">
                {savedAnswer.usedCards.map((card, idx) => {
                  const badgeBg =
                    idx === 0
                      ? "bg-[#ffd400] text-[#0d0d0d]"
                      : idx === 1
                        ? "bg-[#0047ff] text-[#ffffff]"
                        : "bg-[#e62325] text-[#ffffff]";
                  return (
                    <div
                      key={`${idx}-${card}`}
                      className={`border-[3px] border-[#0d0d0d] px-2 py-2.5 text-center shadow-[3px_3px_0_0_#0d0d0d] ${badgeBg}`}
                    >
                      <div className="font-mono text-[9px] font-black opacity-80">
                        CARD 0{idx + 1}
                      </div>
                      <div className="mt-1 break-words text-[13px] font-black leading-tight">
                        {card}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* X Share Card */}
          <div className="border-[3px] border-[#0d0d0d] bg-[#0d0d0d] p-4 text-[#ffffff] shadow-[6px_6px_0_0_#0047ff]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-black tracking-wider text-[#ffd400]">
                SHARE ON X // 投稿テキスト
              </span>
            </div>
            <pre
              className="mt-2.5 whitespace-pre-wrap break-words border-2 border-[#ffffff]/30 bg-[#1a1a1a] p-3 font-sans text-[13px] font-bold leading-relaxed text-[#ffffff]"
              data-testid="solo-share-text"
            >
              {shareText}
            </pre>
            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={handleCopyShare}
                className="decon-btn flex-1 cursor-pointer bg-[#ffd400] px-4 py-3 text-[14px] text-[#0d0d0d] shadow-[4px_4px_0_0_#e62325]"
              >
                {copied ? "✓ コピーしました！" : "X投稿用テキストをコピー"}
              </button>
              <a
                href={xIntentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="decon-btn inline-flex items-center justify-center bg-[#ffffff] px-4 py-3 text-[13px] text-[#0d0d0d] no-underline shadow-[4px_4px_0_0_#0047ff]"
              >
                Xで開く ↗
              </a>
            </div>
          </div>

          {/* Redo & Navigation */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleRedo}
              className="decon-btn cursor-pointer bg-[#ffffff] px-4 py-3 text-[14px] text-[#0d0d0d] shadow-[4px_4px_0_0_#0d0d0d]"
            >
              作り直す（今日の記録を上書き）
            </button>
            <Link
              href="/yesterday"
              className="decon-btn inline-flex items-center justify-center bg-[#0047ff] px-4 py-3 text-[14px] text-[#ffffff] no-underline shadow-[4px_4px_0_0_#0d0d0d]"
            >
              きのうの札と答えを見る →
            </Link>
          </div>
        </section>
      ) : (
        /* Deck + Form */
        <form onSubmit={handleSubmit} className="space-y-5">
          <WordCardDeck
            cards={dailyCards}
            selectedIndices={selectedIndices}
            onToggle={handleToggleCard}
          />

          {/* Coined word input slab */}
          <section className="relative border-[3px] border-[#0d0d0d] bg-[#ffffff] p-4 shadow-[7px_7px_0_0_#0047ff]">
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2 py-0.5 font-mono text-[10px] font-black text-[#ffffff]">
                CRAFT // 造語をつくる
              </span>
              {savedAnswer && (
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="cursor-pointer text-[12px] font-black text-[#0047ff] underline"
                >
                  結果画面に戻る
                </button>
              )}
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="solo-word-input"
                  className="mb-1.5 flex items-center justify-between text-[13px] font-black"
                >
                  <span>作った言葉（造語）</span>
                  <span className="bg-[#e62325] px-1.5 py-0.5 text-[10px] text-[#ffffff]">
                    必須
                  </span>
                </label>
                <input
                  id="solo-word-input"
                  type="text"
                  maxLength={50}
                  value={word}
                  onChange={(e) => setWord(e.target.value)}
                  placeholder="例：深夜回転味噌ロボ"
                  className="decon-input w-full px-3 py-3 text-[16px] font-bold"
                />
              </div>

              <div>
                <label
                  htmlFor="solo-meaning-input"
                  className="mb-1.5 flex items-center justify-between text-[13px] font-black"
                >
                  <span>意味を一言で</span>
                  <span className="border border-[#0d0d0d] px-1.5 py-0.5 text-[10px] text-[#0d0d0d]/70">
                    任意
                  </span>
                </label>
                <input
                  id="solo-meaning-input"
                  type="text"
                  maxLength={120}
                  value={meaning}
                  onChange={(e) => setMeaning(e.target.value)}
                  placeholder="例：午前2時に味噌汁をかき混ぜるためだけに起動する小型機"
                  className="decon-input w-full px-3 py-2.5 text-[14px] font-bold"
                />
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={!canSubmit}
                  data-testid="solo-submit-btn"
                  className="decon-btn w-full cursor-pointer bg-[#e62325] px-5 py-3.5 text-[17px] text-[#ffffff] shadow-[5px_5px_0_0_#0d0d0d]"
                >
                  できた！
                </button>
                <p className="mt-2 text-center text-[12px] font-bold text-[#0d0d0d]/70">
                  {selectedIndices.length !== 3
                    ? `※ 札をちょうど3枚選んでください（現在 ${selectedIndices.length}/3 枚）`
                    : !word.trim()
                      ? "※ 作った言葉（造語）を入力すると「できた！」を押せます"
                      : "※ 同じ日に作り直すと最新の作品に上書きされます"}
                </p>
              </div>
            </div>
          </section>
        </form>
      )}

      {/* Subtle Promo to Multiplayer */}
      <section className="flex items-center justify-between gap-3 border-[3px] border-[#0d0d0d] bg-[#0d0d0d] px-4 py-3 text-[#ffffff] shadow-[5px_5px_0_0_#ffd400]">
        <div>
          <div className="font-mono text-[10px] font-black text-[#ffd400]">
            MULTIPLAYER // 最大3人＋AI審査
          </div>
          <div className="mt-0.5 text-[13px] font-black">
            仲間内でルームを作って対戦しよう
          </div>
        </div>
        <Link
          href="/room"
          className="decon-btn shrink-0 bg-[#ffd400] px-3 py-2 text-[12px] text-[#0d0d0d] no-underline shadow-[3px_3px_0_0_#e62325]"
        >
          対戦へ →
        </Link>
      </section>
    </div>
  );
}
