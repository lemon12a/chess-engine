import { db } from "@/db/client";
import { moves, games } from "@/db/schema";
import {
  activeSide,
  applyMoveToClock,
  settleClock,
  otherSide,
} from "@/lib/chess/clock";
import { replay, positionOutcome } from "@/lib/chess/rules";
import { eq } from "drizzle-orm";
import { GameError } from "../errors";
import { dbNowMs } from "../time";
import { finishGame } from "./finish";
import { mutateOngoing } from "./mutate";
import {
  clockStateOf,
  clockColumns,
  seenColumn,
  assertGameId,
  lockGame,
  sideOfUser,
  touchRow,
} from "./shared";

export interface MoveInput {
  from: string;
  to: string;
  promotion?: string;
  expectedPly: number;
}

export async function makeMove(
  gameId: string,
  userId: string,
  input: MoveInput,
): Promise<void> {
  await mutateOngoing(gameId, userId, async ({ tx, game, side, sans, now }) => {
    const plyCount = sans.length;
    if (activeSide(plyCount) !== side) {
      throw new GameError("not_your_turn", "It is not your turn.", 409);
    }
    if (input.expectedPly !== plyCount) {
      throw new GameError(
        "out_of_sync",
        "The position changed. Please try again.",
        409,
      );
    }

    const chess = replay(sans);
    let san: string;
    try {
      san = chess.move({
        from: input.from,
        to: input.to,
        promotion: input.promotion,
      }).san;
    } catch {
      throw new GameError("illegal_move", "Illegal move.");
    }

    const clock = applyMoveToClock(
      clockStateOf(game, plyCount),
      side,
      now,
      game.incrementMs,
    );
    await tx.insert(moves).values({
      gameId: game.id,
      ply: plyCount,
      san,
      fenAfter: chess.fen(),
      playedAtMs: now,
      whiteMsAfter: Math.max(0, Math.round(clock.remainingMs.w)),
      blackMsAfter: Math.max(0, Math.round(clock.remainingMs.b)),
    });

    const allSans = [...sans, san];
    const outcome = positionOutcome(chess);
    if (outcome) {
      await finishGame(tx, game, allSans, outcome, now, clock);
      return;
    }
    // Đi quân tức là từ chối lời xin hòa của đối thủ.
    const drawOfferedBy =
      game.drawOfferedBy && game.drawOfferedBy !== side
        ? null
        : game.drawOfferedBy;
    await tx
      .update(games)
      .set({
        plyCount: allSans.length,
        drawOfferedBy,
        ...clockColumns(clock),
        ...seenColumn(side, now),
      })
      .where(eq(games.id, game.id));
  });
}

/** Xin thua; với thách đấu chưa có đối thủ thì là huỷ thách đấu. */
export async function resignGame(
  gameId: string,
  userId: string,
): Promise<void> {
  assertGameId(gameId);
  const cancelled = await db.transaction(async (tx) => {
    const game = await lockGame(tx, gameId);
    if (!game) throw new GameError("not_found", "Game not found.", 404);
    if (game.status !== "waiting") return false;
    if (!sideOfUser(game, userId)) {
      throw new GameError(
        "forbidden",
        "You are not a player in this game.",
        403,
      );
    }
    const now = await dbNowMs(tx);
    await finishGame(
      tx,
      game,
      [],
      { result: "aborted", reason: "aborted" },
      now,
      clockStateOf(game),
    );
    return true;
  });
  if (cancelled) return;

  await mutateOngoing(gameId, userId, async ({ tx, game, side, sans, now }) => {
    const clock = settleClock(clockStateOf(game, sans.length), now);
    await finishGame(
      tx,
      game,
      sans,
      { result: side === "w" ? "black" : "white", reason: "resign" },
      now,
      clock,
    );
  });
}

export type DrawAction = "offer" | "accept" | "decline";

export async function respondDraw(
  gameId: string,
  userId: string,
  action: DrawAction,
): Promise<void> {
  await mutateOngoing(gameId, userId, async ({ tx, game, side, sans, now }) => {
    const opponent = otherSide(side);
    const offered = game.drawOfferedBy;

    const acceptDraw = async () => {
      const clock = settleClock(clockStateOf(game, sans.length), now);
      await finishGame(
        tx,
        game,
        sans,
        { result: "draw", reason: "agreement" },
        now,
        clock,
      );
    };

    if (action === "accept") {
      if (offered !== opponent) {
        throw new GameError("invalid_state", "The opponent has not offered a draw.", 409);
      }
      await acceptDraw();
      return;
    }
    if (action === "decline") {
      if (offered !== opponent) {
        throw new GameError("invalid_state", "The opponent has not offered a draw.", 409);
      }
      await tx
        .update(games)
        .set({ drawOfferedBy: null })
        .where(eq(games.id, game.id));
      await touchRow(tx, game, side, sans.length, now);
      return;
    }
    // offer
    if (offered === opponent) {
      await acceptDraw(); // hai bên cùng muốn hòa
      return;
    }
    if (offered === side) return;
    await tx
      .update(games)
      .set({ drawOfferedBy: side })
      .where(eq(games.id, game.id));
    await touchRow(tx, game, side, sans.length, now);
  });
}
