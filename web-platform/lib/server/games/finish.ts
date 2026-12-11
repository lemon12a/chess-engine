import { user } from "@/auth-schema";
import { ratings, games } from "@/db/schema";
import { ClockState, Termination, settleClock } from "@/lib/chess/clock";
import { computeElo } from "@/lib/chess/elo";
import { displayName } from "@/lib/chess/names";
import {
  Outcome,
  normalizeOutcome,
  buildPgn,
  timeoutOutcome,
  replay,
} from "@/lib/chess/rules";
import { and, inArray, eq, asc, sql } from "drizzle-orm";
import { AnyPgColumn } from "drizzle-orm/pg-core";
import { Tx } from "../time";
import {
  GameRow,
  GamePatch,
  clockColumns,
  ensureRating,
  clockStateOf,
} from "./shared";

export async function finishGame(
  tx: Tx,
  game: GameRow,
  sans: string[],
  rawOutcome: Outcome,
  now: number,
  clock: ClockState,
) {
  const outcome = normalizeOutcome(rawOutcome, sans.length);
  const aborted = outcome.result === "aborted";

  const patch: GamePatch = {
    status: aborted ? "aborted" : "finished",
    result: outcome.result,
    reason: outcome.reason,
    endedAtMs: now,
    finishedAt: new Date(),
    drawOfferedBy: null,
    plyCount: sans.length,
    ...clockColumns(clock),
  };

  const whiteId = game.whitePlayerId;
  const blackId = game.blackPlayerId;

  if (game.rated && !aborted && whiteId && blackId) {
    const category = game.ratingCategory;
    await ensureRating(tx, whiteId, category);
    await ensureRating(tx, blackId, category);
    // Khoá hai dòng rating theo thứ tự id để không kẹt chéo giữa các ván.
    const rows = await tx
      .select()
      .from(ratings)
      .where(
        and(
          inArray(ratings.userId, [whiteId, blackId]),
          eq(ratings.category, category),
        ),
      )
      .orderBy(asc(ratings.userId))
      .for("update");
    const white = rows.find((row) => row.userId === whiteId)!;
    const black = rows.find((row) => row.userId === blackId)!;
    const score =
      outcome.result === "white" ? 1 : outcome.result === "black" ? 0 : 0.5;
    const elo = computeElo(
      { rating: white.rating, gamesPlayed: white.gamesPlayed },
      { rating: black.rating, gamesPlayed: black.gamesPlayed },
      score,
    );

    const bump = (column: AnyPgColumn, condition: boolean) =>
      condition ? sql`${column} + 1` : sql`${column}`;
    const update = (
      userId: string,
      after: number,
      won: boolean,
      drew: boolean,
    ) =>
      tx
        .update(ratings)
        .set({
          rating: after,
          gamesPlayed: sql`${ratings.gamesPlayed} + 1`,
          wins: bump(ratings.wins, won),
          draws: bump(ratings.draws, drew),
          losses: bump(ratings.losses, !won && !drew),
          updatedAt: new Date(),
        })
        .where(and(eq(ratings.userId, userId), eq(ratings.category, category)));
    const drew = outcome.result === "draw";
    await update(whiteId, elo.whiteAfter, outcome.result === "white", drew);
    await update(blackId, elo.blackAfter, outcome.result === "black", drew);

    patch.whiteRatingBefore = white.rating;
    patch.whiteRatingAfter = elo.whiteAfter;
    patch.blackRatingBefore = black.rating;
    patch.blackRatingAfter = elo.blackAfter;
  }

  if (sans.length > 0) {
    const ids = [whiteId, blackId].filter((id): id is string => Boolean(id));
    const named = ids.length
      ? await tx
          .select({
            id: user.id,
            name: user.name,
            isAnonymous: user.isAnonymous,
          })
          .from(user)
          .where(inArray(user.id, ids))
      : [];
    const nameOf = (id: string | null) => {
      const found = named.find((row) => row.id === id);
      return found ? displayName(found) : "?";
    };
    const pgnResult =
      outcome.result === "white"
        ? "1-0"
        : outcome.result === "black"
          ? "0-1"
          : outcome.result === "draw"
            ? "1/2-1/2"
            : "*";
    patch.pgn = buildPgn(sans, {
      Event: "Cờ Vua Online",
      Date: new Date(now).toISOString().slice(0, 10).replaceAll("-", "."),
      White: nameOf(whiteId),
      Black: nameOf(blackId),
      Result: pgnResult,
      TimeControl: `${Math.round(game.timeBaseMs / 1000)}+${Math.round(game.incrementMs / 1000)}`,
    });
  }

  await tx.update(games).set(patch).where(eq(games.id, game.id));
}

export async function endByTermination(
  tx: Tx,
  game: GameRow,
  sans: string[],
  termination: Termination,
  now: number,
) {
  let clock = settleClock(clockStateOf(game, sans.length), now);
  let outcome: Outcome;
  switch (termination.kind) {
    case "abandon":
      outcome = {
        result: termination.loser === "w" ? "black" : "white",
        reason: "abandon",
      };
      break;
    case "timeout":
      outcome = timeoutOutcome(replay(sans), termination.loser);
      clock = {
        ...clock,
        remainingMs: { ...clock.remainingMs, [termination.loser]: 0 },
      };
      break;
    case "no_first_move":
      outcome = { result: "aborted", reason: "aborted_no_move" };
      break;
    case "both_gone":
      outcome = { result: "aborted", reason: "aborted_both_gone" };
      break;
  }
  await finishGame(tx, game, sans, outcome, now, clock);
}
