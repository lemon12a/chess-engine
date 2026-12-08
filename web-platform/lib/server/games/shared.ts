import { db } from "@/db/client";
import { games, moves, ratings } from "@/db/schema";
import { ClockState, settleClock, Side } from "@/lib/chess/clock";
import { RATING_CATEGORY } from "@/lib/chess/constants";
import { and, asc, eq, or, sql } from "drizzle-orm";
import { GameError } from "../errors";
import { Tx } from "../time";

export type Db = typeof db;
export type Reader = Pick<Db, "select">;
export type GameRow = typeof games.$inferSelect;
export type GamePatch = Partial<typeof games.$inferInsert>;

// ---------------------------------------------------------------------------
// Tiện ích nhỏ
// ---------------------------------------------------------------------------

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertGameId(id: string) {
  if (!UUID_RE.test(id))
    throw new GameError("not_found", "Không tìm thấy ván cờ.", 404);
}

export function sideOfUser(game: GameRow, userId: string | null): Side | null {
  if (!userId) return null;
  if (game.whitePlayerId === userId) return "w";
  if (game.blackPlayerId === userId) return "b";
  return null;
}

export function clockStateOf(
  game: GameRow,
  plyCount = game.plyCount,
): ClockState {
  return {
    plyCount,
    remainingMs: { w: game.whiteMs, b: game.blackMs },
    clockAtMs: game.clockAtMs,
    seenMs: { w: game.whiteSeenMs, b: game.blackSeenMs },
    budgetMs: { w: game.whiteBudgetMs, b: game.blackBudgetMs },
  };
}

export function clockColumns(state: ClockState): GamePatch {
  return {
    whiteMs: Math.max(0, Math.round(state.remainingMs.w)),
    blackMs: Math.max(0, Math.round(state.remainingMs.b)),
    clockAtMs: state.clockAtMs,
    whiteBudgetMs: Math.max(0, Math.round(state.budgetMs.w)),
    blackBudgetMs: Math.max(0, Math.round(state.budgetMs.b)),
  };
}

export const seenColumn = (side: Side, now: number): GamePatch =>
  side === "w" ? { whiteSeenMs: now } : { blackSeenMs: now };

export async function lockGame(
  tx: Tx,
  id: string,
): Promise<GameRow | undefined> {
  const [row] = await tx
    .select()
    .from(games)
    .where(eq(games.id, id))
    .for("update");
  return row;
}

export async function loadSans(
  exec: Reader,
  gameId: string,
): Promise<string[]> {
  const rows = await exec
    .select({ san: moves.san })
    .from(moves)
    .where(eq(moves.gameId, gameId))
    .orderBy(asc(moves.ply));
  return rows.map((row) => row.san);
}

/**
 * Khoá theo người dùng trong suốt giao dịch, để hai luồng khác nhau (nhận thách
 * đấu, ghép trận) không cùng đưa một người vào hai ván. Luôn khoá theo thứ tự
 * id để không bị kẹt chéo.
 */
export async function lockUsers(tx: Tx, ids: string[]) {
  for (const id of [...new Set(ids)].sort()) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);
  }
}

export async function findOngoingGameId(
  exec: Reader,
  userId: string,
): Promise<string | null> {
  const [row] = await exec
    .select({ id: games.id })
    .from(games)
    .where(
      and(
        eq(games.status, "ongoing"),
        or(eq(games.whitePlayerId, userId), eq(games.blackPlayerId, userId)),
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

export async function ensureRating(
  tx: Tx,
  userId: string,
  category = RATING_CATEGORY,
) {
  await tx.insert(ratings).values({ userId, category }).onConflictDoNothing();
  const [row] = await tx
    .select()
    .from(ratings)
    .where(and(eq(ratings.userId, userId), eq(ratings.category, category)));
  return row;
}

export async function abortWaitingGamesOf(tx: Tx, userId: string, now: number) {
  await tx
    .update(games)
    .set({
      status: "aborted",
      result: "aborted",
      reason: "aborted",
      endedAtMs: now,
      finishedAt: new Date(),
    })
    .where(
      and(
        eq(games.status, "waiting"),
        or(eq(games.whitePlayerId, userId), eq(games.blackPlayerId, userId)),
      ),
    );
}

/** Ghi tín hiệu sống của `side` và chốt đồng hồ (để phần mất kết nối được tính đúng). */
export async function touchRow(
  tx: Tx,
  game: GameRow,
  side: Side,
  plyCount: number,
  now: number,
) {
  const settled = settleClock(clockStateOf(game, plyCount), now);
  await tx
    .update(games)
    .set({ ...clockColumns(settled), ...seenColumn(side, now) })
    .where(eq(games.id, game.id));
}
