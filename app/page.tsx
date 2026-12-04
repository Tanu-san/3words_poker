import { SoloGame } from "@/components/SoloGame";
import { getJstDateKey } from "@/lib/date";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const todayKey = getJstDateKey();
  return <SoloGame dateKey={todayKey} />;
}
