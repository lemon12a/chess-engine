import { respond } from "@/lib/server/http";
import { listLiveGames } from "@/lib/server/games";

export const dynamic = "force-dynamic";

export async function GET() {
  return respond(async () => ({ games: await listLiveGames() }));
}
