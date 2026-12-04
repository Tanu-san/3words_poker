import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppHeader } from "@/components/AppHeader";

export const metadata: Metadata = {
  title: "ことばポーカー（仮）",
  description:
    "5枚の言葉札から3枚を選んで新しい言葉（造語）をつくる言葉遊びゲーム。毎日共通の一人用モードと最大3人のAI審査対戦モードを搭載。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0d0d0d",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>
        <div className="decon-canvas">
          <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[540px] flex-col px-4 pb-12 pt-4">
            <AppHeader />
            <main className="mt-5 flex-1">{children}</main>
            <footer className="mt-10 border-t-[3px] border-[#0d0d0d] pt-3 text-[11px] font-bold tracking-wide text-[#0d0d0d]/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>KOTOBA POKER // 5枚から3枚で造語</span>
                <span className="bg-[#0d0d0d] px-2 py-0.5 text-[#ffd400]">
                  3 WORDS HAND
                </span>
              </div>
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
