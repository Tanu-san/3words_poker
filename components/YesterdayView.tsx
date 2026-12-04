"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { drawDailyCards, formatJstDateDisplay } from "@/lib/date";
import { formatShareText, type SoloAnswer } from "@/lib/game";
import { loadSoloAnswer } from "@/lib/storage";
import { WordCardDeck } from "./WordCardDeck";

interface YesterdayViewProps {
  yesterdayKey: string;
}

export function YesterdayView({ yesterdayKey }: YesterdayViewProps) {
  const cards = useMemo(() => drawDailyCards(yesterdayKey), [yesterdayKey]);
  const dateDisplay = useMemo(
    () => formatJstDateDisplay(yesterdayKey),
    [yesterdayKey],
  );
  const [answer, setAnswer] = useState<SoloAnswer | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setAnswer(loadSoloAnswer(yesterdayKey));
    setLoaded(true);
  }, [yesterdayKey]);

  const usedIndices = useMemo(() => {
    if (!answer) return [];
    return answer.usedCards
      .map((card) => cards.indexOf(card))
      .filter((idx) => idx !== -1);
  }, [answer, cards]);

  const shareText = answer
    ? formatShareText({
        word: answer.word,
        meaning: answer.meaning,
        cards: answer.usedCards,
      })
    : "";

  const handleCopy = async () => {
    if (!shareText) return;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <section className="border-[3px] border-[#0d0d0d] bg-[#0d0d0d] p-4 text-[#ffffff] shadow-[6px_6px_0_0_#0047ff]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-block -rotate-1 border-2 border-[#ffffff] bg-[#0047ff] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#ffffff]">
            ARCHIVE // きのうの札
          </span>
          <span className="font-mono text-[12px] font-black text-[#ffd400]">
            JST {dateDisplay}
          </span>
        </div>
        <p className="mt-2.5 text-[13px] font-bold leading-relaxed text-[#ffffff]/85">
          昨日配られた5枚の札と、あなたが作った言葉を振り返れます。
        </p>
      </section>

      {/* Yesterday's 5 cards */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#ffffff] px-2.5 py-0.5 text-[13px] font-black shadow-[3px_3px_0_0_#0d0d0d]">
            きのうの5枚
          </h2>
          {answer && (
            <span className="font-mono text-[11px] font-black text-[#e62325]">
              ※ 色付きの3枚が使用札
            </span>
          )}
        </div>
        <WordCardDeck
          cards={cards}
          selectedIndices={usedIndices}
          readOnly
        />
      </section>

      {/* Yesterday's Answer */}
      <section className="border-[3px] border-[#0d0d0d] bg-[#ffffff] p-5 shadow-[7px_7px_0_0_#0d0d0d]">
        <span className="inline-block rotate-1 border-2 border-[#0d0d0d] bg-[#ffd400] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#0d0d0d]">
          YOUR ANSWER // きのうの答え
        </span>

        {!loaded ? (
          <p className="mt-4 text-[14px] font-bold text-[#0d0d0d]/60">
            記録を読み込んでいます...
          </p>
        ) : answer ? (
          <div className="mt-4 space-y-4" data-testid="yesterday-answer">
            <div className="border-[3px] border-[#0d0d0d] bg-[#f6f4ec] px-4 py-4 text-center shadow-[4px_4px_0_0_#e62325]">
              <div className="break-words text-[26px] font-black leading-tight text-[#0d0d0d]">
                {answer.word}
              </div>
            </div>

            {answer.meaning && (
              <div className="border-l-[5px] border-[#0047ff] bg-[#f6f4ec] px-3 py-2">
                <div className="font-mono text-[10px] font-black text-[#0047ff]">
                  MEANING
                </div>
                <p className="mt-0.5 text-[14px] font-bold text-[#0d0d0d]">
                  {answer.meaning}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {answer.usedCards.map((c, idx) => (
                <span
                  key={`${idx}-${c}`}
                  className="border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2.5 py-1 text-[12px] font-black text-[#ffd400]"
                >
                  {c}
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="decon-btn w-full cursor-pointer bg-[#ffd400] px-4 py-2.5 text-[13px] text-[#0d0d0d] shadow-[4px_4px_0_0_#0d0d0d]"
            >
              {copied ? "✓ コピーしました！" : "きのうの作品をX用にコピー"}
            </button>
          </div>
        ) : (
          <div className="mt-4 border-2 border-dashed border-[#0d0d0d]/40 bg-[#f6f4ec] p-4 text-center">
            <p className="text-[14px] font-black text-[#0d0d0d]">
              きのう（{dateDisplay}）の記録はまだありません
            </p>
            <p className="mt-1 text-[12px] font-bold text-[#0d0d0d]/70">
              一人用モードで毎日遊ぶと、この端末に記録が残ります。
            </p>
          </div>
        )}
      </section>

      <div>
        <Link
          href="/"
          className="decon-btn inline-flex w-full items-center justify-center bg-[#0047ff] px-4 py-3 text-[15px] text-[#ffffff] no-underline shadow-[5px_5px_0_0_#0d0d0d]"
        >
          ← きょうの5枚に挑戦する
        </Link>
      </div>
    </div>
  );
}
