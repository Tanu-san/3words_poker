import { MultiplayerLobby } from "@/components/MultiplayerLobby";
import { isDatabaseConfigured } from "@/lib/db";
import { isGeminiConfigured } from "@/lib/gemini";

export const dynamic = "force-dynamic";

export default function RoomLobbyPage() {
  return (
    <MultiplayerLobby
      multiplayerReady={isDatabaseConfigured()}
      aiReady={isGeminiConfigured()}
    />
  );
}
