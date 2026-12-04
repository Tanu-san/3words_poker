import { YesterdayView } from "@/components/YesterdayView";
import { getYesterdayJstDateKey } from "@/lib/date";

export const dynamic = "force-dynamic";

export default function YesterdayPage() {
  const yesterdayKey = getYesterdayJstDateKey();
  return <YesterdayView yesterdayKey={yesterdayKey} />;
}
