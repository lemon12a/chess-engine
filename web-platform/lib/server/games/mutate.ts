// ---------------------------------------------------------------------------
// Khung chạy cho mọi thao tác của người chơi trong ván đang diễn ra
// ---------------------------------------------------------------------------

import { db } from "@/db/client";
import { Side, detectTermination } from "@/lib/chess/clock";
import { GameError } from "../errors";
import { Tx, dbNowMs } from "../time";
import { endByTermination } from "./finish";
import {
  GameRow,
  assertGameId,
  lockGame,
  sideOfUser,
  loadSans,
  clockStateOf,
} from "./shared";

export interface MutationContext {
  tx: Tx;
  game: GameRow;
  side: Side;
  sans: string[];
  now: number;
}

export async function mutateOngoing(
  gameId: string,
  userId: string,
  action: (context: MutationContext) => Promise<void>,
): Promise<void> {
  assertGameId(gameId);
  const outcome = await db.transaction(async (tx) => {
    const game = await lockGame(tx, gameId);
    if (!game) throw new GameError("not_found", "Không tìm thấy ván cờ.", 404);
    const side = sideOfUser(game, userId);
    if (!side)
      throw new GameError(
        "forbidden",
        "Bạn không phải người chơi của ván này.",
        403,
      );
    if (game.status !== "ongoing") return "over" as const;

    const sans = await loadSans(tx, gameId);
    const now = await dbNowMs(tx);
    // Nếu ván lẽ ra đã kết thúc (hết giờ, bỏ cuộc) thì kết thúc nó trước,
    // rồi báo cho người gọi biết. Không áp thao tác của họ lên ván đã xong.
    const termination = detectTermination(clockStateOf(game, sans.length), now);
    if (termination) {
      await endByTermination(tx, game, sans, termination, now);
      return "over" as const;
    }
    await action({ tx, game, side, sans, now });
    return "done" as const;
  });
  if (outcome === "over") {
    throw new GameError("game_over", "Ván cờ đã kết thúc.", 409);
  }
}
