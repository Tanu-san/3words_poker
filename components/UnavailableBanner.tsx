import Link from "next/link";

interface UnavailableBannerProps {
  title: string;
  description: string;
  showSoloLink?: boolean;
}

export function UnavailableBanner({
  title,
  description,
  showSoloLink = true,
}: UnavailableBannerProps) {
  return (
    <section className="relative border-[3px] border-[#0d0d0d] bg-[#ffffff] p-5 shadow-[7px_7px_0_0_#0d0d0d]">
      <div className="decon-stripes -mx-5 -mt-5 mb-4 h-3 border-b-[3px] border-[#0d0d0d]" />
      <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#ffd400] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#0d0d0d]">
        UNDER CONSTRUCTION // 準備中
      </span>
      <h2 className="mt-3 text-[22px] font-black leading-snug text-[#0d0d0d]">
        {title}
      </h2>
      <p className="mt-2 text-[14px] font-bold leading-relaxed text-[#0d0d0d]/80">
        {description}
      </p>
      {showSoloLink && (
        <div className="mt-5">
          <Link
            href="/"
            className="decon-btn inline-block bg-[#0047ff] px-4 py-2.5 text-[14px] text-[#ffffff] no-underline shadow-[4px_4px_0_0_#0d0d0d]"
          >
            一人用モード（きょうの5枚）で遊ぶ →
          </Link>
        </div>
      )}
    </section>
  );
}
