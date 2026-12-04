"use client";

const CARD_SUITS = ["◆", "●", "▲", "■", "★"] as const;
const CARD_TILTS = [
  "-rotate-[1.8deg]",
  "rotate-[1.5deg]",
  "rotate-[1.1deg]",
  "-rotate-[1.3deg]",
  "rotate-[1.4deg]",
] as const;

const PICK_BADGE_LABELS = ["PICK 1", "PICK 2", "PICK 3"] as const;

interface WordCardDeckProps {
  cards: readonly string[];
  selectedIndices: readonly number[];
  onToggle?: (index: number) => void;
  disabled?: boolean;
  readOnly?: boolean;
  maxSelect?: number;
}

export function WordCardDeck({
  cards,
  selectedIndices,
  onToggle,
  disabled = false,
  readOnly = false,
  maxSelect = 3,
}: WordCardDeckProps) {
  const isFull = selectedIndices.length >= maxSelect;

  return (
    <div className="space-y-3">
      {/* 5-card staggered poker hand grid */}
      <div className="grid grid-cols-2 gap-3.5 pt-2">
        {cards.map((word, index) => {
          const pickOrder = selectedIndices.indexOf(index);
          const isSelected = pickOrder !== -1;
          const isDimmed = !readOnly && !isSelected && isFull;
          const tilt = CARD_TILTS[index % CARD_TILTS.length];
          const suit = CARD_SUITS[index % CARD_SUITS.length];
          const numLabel = String(index + 1).padStart(2, "0");

          // 5th card sits slightly wider and centered on mobile so the hand feels like a real 5-card spread
          const fifthSpanClass =
            cards.length === 5 && index === 4
              ? "col-span-2 mx-auto w-[72%] sm:w-[58%]"
              : "";

          const stateClass = isSelected
            ? pickOrder === 0
              ? "poker-card-pick-0"
              : pickOrder === 1
                ? "poker-card-pick-1"
                : "poker-card-pick-2"
            : "poker-card-unselected";

          const textSizeClass =
            word.length >= 10
              ? "text-[14px] leading-snug"
              : word.length >= 7
                ? "text-[16px] leading-snug"
                : "text-[20px] leading-tight";

          return (
            <button
              key={`${index}-${word}`}
              type="button"
              disabled={disabled || readOnly || (!isSelected && isFull)}
              onClick={() => onToggle?.(index)}
              aria-pressed={isSelected}
              data-card-index={index}
              data-selected={isSelected ? "true" : "false"}
              className={`poker-card ${stateClass} ${tilt} ${fifthSpanClass} flex min-h-[112px] flex-col justify-between p-2.5 text-left ${
                isDimmed ? "opacity-55" : "opacity-100"
              } ${readOnly ? "cursor-default" : "cursor-pointer"}`}
            >
              {/* Top corner index & selected pill */}
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[11px] font-black tracking-tighter">
                  {numLabel} {suit}
                </span>
                {isSelected ? (
                  <span className="border-2 border-[#0d0d0d] bg-[#0d0d0d] px-1.5 py-0.5 font-mono text-[10px] font-black leading-none text-[#ffd400]">
                    {PICK_BADGE_LABELS[pickOrder] ?? `PICK ${pickOrder + 1}`}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] font-bold opacity-35">
                    CARD
                  </span>
                )}
              </div>

              {/* Center word */}
              <div className="my-2 flex flex-1 items-center justify-center px-1 text-center">
                <span className={`break-words font-black ${textSizeClass}`}>
                  {word}
                </span>
              </div>

              {/* Bottom corner mirrored index */}
              <div className="flex items-center justify-between">
                <span className="h-[3px] w-6 bg-current opacity-35" />
                <span className="rotate-180 font-mono text-[11px] font-black tracking-tighter">
                  {numLabel} {suit}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected 3-slot tray */}
      {!readOnly && (
        <div className="border-[3px] border-[#0d0d0d] bg-[#0d0d0d] p-2.5 text-[#ffffff] shadow-[4px_4px_0_0_#ffd400]">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[11px] font-black tracking-wider text-[#ffd400]">
              HAND // 選んだ札 ({selectedIndices.length}/{maxSelect})
            </span>
            <span className="text-[11px] font-bold">
              {selectedIndices.length === maxSelect
                ? "3枚揃いました！"
                : `あと${maxSelect - selectedIndices.length}枚選択`}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((slot) => {
              const cardIdx = selectedIndices[slot];
              const chosenWord =
                cardIdx !== undefined ? cards[cardIdx] : undefined;
              const slotAccent =
                slot === 0
                  ? "bg-[#ffd400] text-[#0d0d0d]"
                  : slot === 1
                    ? "bg-[#0047ff] text-[#ffffff]"
                    : "bg-[#e62325] text-[#ffffff]";

              return (
                <div
                  key={slot}
                  className={`flex min-h-[38px] items-center justify-center border-2 px-1.5 py-1 text-center text-[12px] font-black leading-tight ${
                    chosenWord
                      ? `border-[#ffffff] ${slotAccent}`
                      : "border-dashed border-[#ffffff]/45 bg-transparent text-[#ffffff]/45"
                  }`}
                >
                  <span className="line-clamp-2 break-words">
                    {chosenWord ?? `札 ${slot + 1}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
