import { db } from "@/db/client";
import { games } from "@/db/schema";
import { Side } from "@/lib/chess/clock";
import {
  DEFAULT_SPECTATOR_DELAY_MS,
  WAITING_EXPIRE_MS,
} from "@/lib/chess/constants";
import { ratingCategoryFor } from "@/lib/chess/timeControls";
import { eq } from "drizzle-orm";
import { GameError } from "../errors";
import { dbNowMs } from "../time";
import { finishGame } from "./finish";
import {
  lockUsers,
  findOngoingGameId,
  abortWaitingGamesOf,
  assertGameId,
  lockGame,
  sideOfUser,
  clockStateOf,
} from "./shared";

export interface CreateChallengeOptions {
  baseMs: number;
  incrementMs: number;
  color: Side | "random";
  rated: boolean;
  isPublic: boolean;
  spectatorDelayMs?: number;
  /** Ván thuộc một phòng livestream. */
  streamId?: string;
  /** Chỉ người này được nhận thách đấu. */
  reservedForUserId?: string;
}

export async function createChallenge(
  userId: string,
  options: CreateChallengeOptions,
): Promise<string> {
  return db.transaction(async (tx) => {
    await lockUsers(tx, [userId]);
    const active = await findOngoingGameId(tx, userId);
    if (active) {
      throw new GameError(
        "already_in_game",
        "You already have a game in progress.",
        409,
        {
          gameId: active,
        },
      );
    }
    const now = await dbNowMs(tx);
    await abortWaitingGamesOf(tx, userId, now); // mỗi người chỉ giữ một thách đấu
    const side: Side =
      options.color === "random"
        ? Math.random() < 0.5
          ? "w"
          : "b"
        : options.color;
    const [row] = await tx
      .insert(games)
      .values({
        whitePlayerId: side === "w" ? userId : null,
        blackPlayerId: side === "b" ? userId : null,
        status: "waiting",
        rated: options.rated,
        isPublic: options.isPublic,
        ratingCategory: ratingCategoryFor(),
        timeBaseMs: options.baseMs,
        incrementMs: options.incrementMs,
        whiteMs: options.baseMs,
        blackMs: options.baseMs,
        clockAtMs: now,
        whiteSeenMs: side === "w" ? now : 0,
        blackSeenMs: side === "b" ? now : 0,
        spectatorDelayMs:
          options.spectatorDelayMs ?? DEFAULT_SPECTATOR_DELAY_MS,
        streamId: options.streamId ?? null,
        reservedForUserId: options.reservedForUserId ?? null,
      })
      .returning({ id: games.id });
    return row.id;
  });
}

export async function joinGame(userId: string, gameId: string): Promise<void> {
  assertGameId(gameId);
  const flag = await db.transaction(async (tx) => {
    const game = await lockGame(tx, gameId);
    if (!game) throw new GameError("not_found", "Game not found.", 404);
    if (sideOfUser(game, userId) && game.status === "ongoing")
      return "ok" as const; // đã ở trong ván
    if (game.status !== "waiting") {
      throw new GameError(
        "invalid_state",
        "This game has started or was cancelled.",
        409,
      );
    }
    const creatorId = game.whitePlayerId ?? game.blackPlayerId;
    if (!creatorId)
      throw new GameError("invalid_state", "Invalid challenge.", 409);
    if (creatorId === userId) {
      throw new GameError(
        "bad_request",
        "You cannot play against yourself.",
      );
    }
    if (game.reservedForUserId && game.reservedForUserId !== userId) {
      throw new GameError(
        "forbidden",
        "This game is reserved for the player invited by the host.",
        403,
      );
    }

    await lockUsers(tx, [userId, creatorId]);
    const now = await dbNowMs(tx);
    const creatorSeen = game.whitePlayerId
      ? game.whiteSeenMs
      : game.blackSeenMs;
    const creatorActive = await findOngoingGameId(tx, creatorId);
    if (now - creatorSeen > WAITING_EXPIRE_MS || creatorActive) {
      await finishGame(
        tx,
        game,
        [],
        { result: "aborted", reason: "aborted" },
        now,
        clockStateOf(game),
      );
      // Phải ghi nhận việc huỷ trước khi báo lỗi, nên báo lỗi ở ngoài giao dịch.
      return "expired" as const;
    }
    const joinerActive = await findOngoingGameId(tx, userId);
    if (joinerActive) {
      throw new GameError(
        "already_in_game",
        "You already have a game in progress.",
        409,
        {
          gameId: joinerActive,
        },
      );
    }

    await tx
      .update(games)
      .set({
        whitePlayerId: game.whitePlayerId ?? userId,
        blackPlayerId: game.blackPlayerId ?? userId,
        status: "ongoing",
        startedAtMs: now,
        clockAtMs: now,
        whiteSeenMs: now,
        blackSeenMs: now,
      })
      .where(eq(games.id, gameId));
    return "ok" as const;
  });
  if (flag === "expired") {
    throw new GameError("expired", "This challenge has expired.", 410);
  }
}
