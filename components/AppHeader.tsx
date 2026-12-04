"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  { href: "/", label: "きょうの5枚", tag: "SOLO" },
  { href: "/yesterday", label: "きのうの札", tag: "LOG" },
  { href: "/room", label: "対戦ルーム", tag: "VS 2-3P" },
] as const;

export function AppHeader() {
  const pathname = usePathname();

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  return (
    <header className="relative">
      {/* Fractured Deconstructivist Masthead */}
      <div className="relative flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-block -rotate-1 border-2 border-[#0d0d0d] bg-[#0d0d0d] px-2.5 py-0.5 font-mono text-[10px] font-black tracking-widest text-[#ffd400]">
            WORDPLAY SERIES // 5→3
          </span>
          <span className="inline-block rotate-1 border-2 border-[#0d0d0d] bg-[#ffffff] px-2 py-0.5 font-mono text-[10px] font-black text-[#0d0d0d]">
            ◆ ● ▲
          </span>
        </div>

        <Link
          href="/"
          className="group relative mt-1 inline-flex flex-wrap items-end gap-x-1 gap-y-1 no-underline"
        >
          <span className="inline-block -rotate-[1.6deg] border-[3px] border-[#0d0d0d] bg-[#0d0d0d] px-3 py-1 text-[26px] font-black leading-none tracking-tight text-[#ffffff] shadow-[4px_4px_0_0_#ffd400]">
            ことば
          </span>
          <span className="inline-block rotate-[1.4deg] border-[3px] border-[#0d0d0d] bg-[#ffffff] px-3 py-1 text-[26px] font-black leading-none tracking-tight text-[#0d0d0d] shadow-[5px_5px_0_0_#e62325]">
            ポーカー
          </span>
          <span className="inline-block -translate-y-0.5 -rotate-3 border-2 border-[#0d0d0d] bg-[#0047ff] px-1.5 py-0.5 text-[11px] font-black leading-none text-[#ffffff] shadow-[2px_2px_0_0_#0d0d0d]">
            （仮）
          </span>
        </Link>
      </div>

      {/* Asymmetric Navigation Tabs */}
      <nav
        aria-label="メインメニュー"
        className="mt-4 grid grid-cols-3 gap-2"
      >
        {NAV_ITEMS.map((item, idx) => {
          const active = isActive(item.href);
          const tiltClass =
            idx === 0
              ? "-rotate-[0.8deg]"
              : idx === 1
                ? "rotate-[0.7deg]"
                : "-rotate-[0.6deg]";
          const activeColors =
            idx === 0
              ? "bg-[#ffd400] text-[#0d0d0d] shadow-[4px_4px_0_0_#e62325] -translate-y-0.5"
              : idx === 1
                ? "bg-[#0d0d0d] text-[#ffffff] shadow-[4px_4px_0_0_#0047ff] -translate-y-0.5"
                : "bg-[#e62325] text-[#ffffff] shadow-[4px_4px_0_0_#ffd400] -translate-y-0.5";

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center border-[3px] border-[#0d0d0d] px-1.5 py-2 text-center no-underline transition-transform ${tiltClass} ${
                active
                  ? activeColors
                  : "bg-[#ffffff] text-[#0d0d0d] shadow-[3px_3px_0_0_#0d0d0d] hover:-translate-y-0.5"
              }`}
            >
              <span className="font-mono text-[9px] font-black tracking-widest opacity-80">
                {item.tag}
              </span>
              <span className="mt-0.5 text-[12px] font-black leading-tight sm:text-[13px]">
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
