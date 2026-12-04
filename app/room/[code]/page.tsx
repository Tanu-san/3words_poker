import { RoomClient } from "@/components/RoomClient";
import { UnavailableBanner } from "@/components/UnavailableBanner";
import { isDatabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return (
      <UnavailableBanner
        title="対戦モードは現在準備中です"
        description="データベース接続（DATABASE_URL）が未設定のため、対戦ルーム機能は現在準備中です。一人用モードはそのまま遊べます。"
      />
    );
  }

  const { code } = await params;
  return <RoomClient code={code} />;
}
