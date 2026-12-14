import { count, eq } from "drizzle-orm";
import { db, games, matchQueue, streams } from "@/db/client";
import { respond } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Số liệu công khai cho trang chủ. */
export async function GET() {
  return respond(async () => {
    const [ongoing] = await db
      .select({ total: count() })
      .from(games)
      .where(eq(games.status, "ongoing"));
    const [queue] = await db.select({ total: count() }).from(matchQueue);
    const [live] = await db
      .select({ total: count() })
      .from(streams)
      .where(eq(streams.status, "live"));

    return {
      games: ongoing.total,
      playing: ongoing.total * 2,
      searching: queue.total,
      streams: live.total,
    };
  });
}
