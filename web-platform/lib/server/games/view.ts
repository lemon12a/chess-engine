// ---------------------------------------------------------------------------
// Đồng bộ (heartbeat + xử lý hết giờ/bỏ cuộc) và dựng view
// ---------------------------------------------------------------------------

import { user } from "@/auth-schema";
import { db } from "@/db/client";
import { games, ratings, moves } from "@/db/schema";
import {
  detectTermination,
  projectClock,
  activeSide,
  isOffline,
  silentFor,
} from "@/lib/chess/clock";
import {
  HEARTBEAT_WRITE_MS,
  WAITING_EXPIRE_MS,
  DEFAULT_RATING,
  CLOCK_START_PLY,
  ABANDON_MS,
} from "@/lib/chess/constants";
import { displayName } from "@/lib/chess/names";
import { formatTimeControl } from "@/lib/chess/timeControls";
import { GameView, GameStatus, PlayerInfo } from "@/lib/types/types";
import { eq, inArray, and, asc } from "drizzle-orm";
import { GameError } from "../errors";
import { dbNowMs } from "../time";
import { finishGame, endByTermination } from "./finish";
import {
  sideOfUser,
  clockStateOf,
  lockGame,
  seenColumn,
  loadSans,
  touchRow,
  Reader,
  GameRow,
  assertGameId,
} from "./shared";

/**
 * Mỗi lượt poll gọi hàm này. Hầu hết lượt chỉ đọc; chỉ ghi khi (a) ván lẽ ra
 * đã kết thúc, hoặc (b) tín hiệu sống của người chơi đã cũ hơn HEARTBEAT_WRITE_MS.
 * Nhờ vậy không cần tiến trình chạy nền: ai poll thì người đó kích hoạt việc xử lý.
 */
export async function syncGame(
  gameId: string,
  viewerId: string | null,
): Promise<void> {
  const [row] = await db.select().from(games).where(eq(games.id, gameId));
  if (!row) throw new GameError("not_found", "Game not found.", 404);
  if (row.status !== "ongoing" && row.status !== "waiting") return;

  const now = await dbNowMs(db);
  const side = sideOfUser(row, viewerId);
  let needsWrite = false;
  if (row.status === "ongoing") {
    const state = clockStateOf(row);
    needsWrite =
      detectTermination(state, now) !== null ||
      (side !== null && now - state.seenMs[side] > HEARTBEAT_WRITE_MS);
  } else {
    const creatorSeen = row.whitePlayerId ? row.whiteSeenMs : row.blackSeenMs;
    needsWrite =
      now - creatorSeen > WAITING_EXPIRE_MS ||
      (side !== null && now - creatorSeen > HEARTBEAT_WRITE_MS);
  }
  if (!needsWrite) return;

  await db.transaction(async (tx) => {
    const game = await lockGame(tx, gameId);
    if (!game || (game.status !== "ongoing" && game.status !== "waiting"))
      return;
    const lockedNow = await dbNowMs(tx);
    const lockedSide = sideOfUser(game, viewerId);

    if (game.status === "waiting") {
      const creatorSeen = game.whitePlayerId
        ? game.whiteSeenMs
        : game.blackSeenMs;
      if (lockedNow - creatorSeen > WAITING_EXPIRE_MS) {
        await finishGame(
          tx,
          game,
          [],
          { result: "aborted", reason: "aborted" },
          lockedNow,
          clockStateOf(game),
        );
      } else if (lockedSide) {
        await tx
          .update(games)
          .set(seenColumn(lockedSide, lockedNow))
          .where(eq(games.id, gameId));
      }
      return;
    }

    const sans = await loadSans(tx, gameId);
    const termination = detectTermination(
      clockStateOf(game, sans.length),
      lockedNow,
    );
    if (termination) {
      await endByTermination(tx, game, sans, termination, lockedNow);
    } else if (lockedSide) {
      await touchRow(tx, game, lockedSide, sans.length, lockedNow);
    }
  });
}

export interface MoveRow {
  san: string;
  playedAtMs: number;
  whiteMsAfter: number;
  blackMsAfter: number;
}

type PlayerRecord = {
  name: string;
  isGuest: boolean;
  rating: number;
  image: string | null;
};

export async function loadPlayers(
  exec: Reader,
  ids: (string | null)[],
  category: string,
): Promise<Record<string, PlayerRecord>> {
  const realIds = ids.filter((id): id is string => Boolean(id));
  if (realIds.length === 0) return {};
  const users = await exec
    .select({
      id: user.id,
      name: user.name,
      isAnonymous: user.isAnonymous,
      image: user.image,
    })
    .from(user)
    .where(inArray(user.id, realIds));
  const rated = await exec
    .select()
    .from(ratings)
    .where(
      and(inArray(ratings.userId, realIds), eq(ratings.category, category)),
    );
  const result: Record<string, PlayerRecord> = {};
  for (const u of users) {
    result[u.id] = {
      name: displayName(u),
      isGuest: Boolean(u.isAnonymous),
      rating: rated.find((r) => r.userId === u.id)?.rating ?? DEFAULT_RATING,
      image: u.image,
    };
  }
  return result;
}

/**
 * Dựng view cho một người xem. Hàm thuần (không đụng DB) nên test được.
 * Khán giả (không phải người chơi) thấy ván trễ `spectatorDelayMs`.
 */
export function buildView(
  game: GameRow,
  moveRows: MoveRow[],
  players: Record<string, PlayerRecord>,
  viewerId: string | null,
  now: number,
): GameView {
  const side = sideOfUser(game, viewerId);
  const ended = game.status === "finished" || game.status === "aborted";

  let status: GameStatus = game.status;
  let visible = moveRows;
  let endHidden = false;

  if (side === null && game.startedAtMs !== null) {
    const cutoff = now - game.spectatorDelayMs;
    visible = moveRows.filter((row) => row.playedAtMs <= cutoff);
    endHidden = ended && (game.endedAtMs ?? 0) > cutoff;
    if (endHidden) status = "ongoing";
  }

  const sans = visible.map((row) => row.san);
  const showEnd = ended && !endHidden;

  let clocks: GameView["clocks"];
  if (status === "ongoing") {
    if (side) {
      const projection = projectClock(clockStateOf(game, sans.length), now);
      clocks = {
        whiteMs: projection.remainingMs.w,
        blackMs: projection.remainingMs.b,
        ticking: projection.ticking,
      };
    } else {
      const cutoff = now - game.spectatorDelayMs;
      const last = visible[visible.length - 1];
      if (last && visible.length >= CLOCK_START_PLY) {
        const active = activeSide(visible.length);
        const remaining = { w: last.whiteMsAfter, b: last.blackMsAfter };
        remaining[active] = Math.max(
          0,
          remaining[active] - Math.max(0, cutoff - last.playedAtMs),
        );
        clocks = {
          whiteMs: remaining.w,
          blackMs: remaining.b,
          ticking: remaining[active] > 0 ? active : null,
        };
      } else {
        clocks = {
          whiteMs: game.timeBaseMs,
          blackMs: game.timeBaseMs,
          ticking: null,
        };
      }
    }
  } else {
    clocks = { whiteMs: game.whiteMs, blackMs: game.blackMs, ticking: null };
  }

  const state = clockStateOf(game, sans.length);
  const live = side !== null && status === "ongoing";
  const presence: GameView["presence"] = {
    offline: {
      w: live && isOffline(state, "w", now),
      b: live && isOffline(state, "b", now),
    },
    abandonInMs: {
      w:
        live && isOffline(state, "w", now)
          ? Math.max(0, ABANDON_MS - silentFor(state, "w", now))
          : null,
      b:
        live && isOffline(state, "b", now)
          ? Math.max(0, ABANDON_MS - silentFor(state, "b", now))
          : null,
    },
  };

  const playerInfo = (
    id: string | null,
    before: number | null,
    after: number | null,
  ): PlayerInfo | null => {
    if (!id) return null;
    const record = players[id] ?? {
      name: "Guest left",
      isGuest: true,
      rating: DEFAULT_RATING,
      image: null,
    };
    const withDelta =
      showEnd && game.rated && before !== null && after !== null;
    return {
      id,
      name: record.name,
      isGuest: record.isGuest,
      rating: record.rating,
      image: record.image,
      ratingBefore: withDelta ? before : null,
      ratingAfter: withDelta ? after : null,
    };
  };

  return {
    id: game.id,
    status,
    result: showEnd ? game.result : null,
    reason: showEnd ? game.reason : null,
    rated: game.rated,
    timeControl: {
      label: formatTimeControl(game.timeBaseMs, game.incrementMs),
      baseMs: game.timeBaseMs,
      incrementMs: game.incrementMs,
    },
    white: playerInfo(
      game.whitePlayerId,
      game.whiteRatingBefore,
      game.whiteRatingAfter,
    ),
    black: playerInfo(
      game.blackPlayerId,
      game.blackRatingBefore,
      game.blackRatingAfter,
    ),
    sans,
    plyCount: sans.length,
    clocks,
    presence,
    drawOfferedBy: side ? game.drawOfferedBy : null,
    serverNowMs: now,
    viewer: {
      userId: viewerId,
      side,
      isCreator: game.status === "waiting" && side !== null,
    },
    delayMs: side ? 0 : game.spectatorDelayMs,
  };
}

export async function getGameView(
  gameId: string,
  viewerId: string | null,
): Promise<GameView> {
  assertGameId(gameId);
  await syncGame(gameId, viewerId);

  const [game] = await db.select().from(games).where(eq(games.id, gameId));
  if (!game) throw new GameError("not_found", "Game not found.", 404);
  const moveRows = await db
    .select({
      san: moves.san,
      playedAtMs: moves.playedAtMs,
      whiteMsAfter: moves.whiteMsAfter,
      blackMsAfter: moves.blackMsAfter,
    })
    .from(moves)
    .where(eq(moves.gameId, gameId))
    .orderBy(asc(moves.ply));
  const players = await loadPlayers(
    db,
    [game.whitePlayerId, game.blackPlayerId],
    game.ratingCategory,
  );
  const now = await dbNowMs(db);
  return buildView(game, moveRows, players, viewerId, now);
}
