// ---------------------------------------------------------------------------
// Danh sách cho sảnh / trang xem trực tiếp / thông tin cá nhân
// ---------------------------------------------------------------------------

import { user } from "@/auth-schema";
import { db } from "@/db/client";
import { games, ratings } from "@/db/schema";
import { Side } from "@/lib/chess/clock";
import {
  LOBBY_FRESH_MS,
  RATING_CATEGORY,
  DEFAULT_RATING,
} from "@/lib/chess/constants";
import { displayName } from "@/lib/chess/names";
import { formatTimeControl } from "@/lib/chess/timeControls";
import { OpenChallenge, LiveGameSummary, MeInfo } from "@/lib/types/types";
import { and, eq, desc, isNull, or } from "drizzle-orm";
import { dbNowMs } from "../time";
import { findOngoingGameId } from "./shared";
import { loadPlayers } from "./view";

export async function listOpenChallenges(): Promise<OpenChallenge[]> {
  const now = await dbNowMs(db);
  const rows = await db
    .select()
    .from(games)
    .where(
      and(
        eq(games.status, "waiting"),
        eq(games.isPublic, true),
        isNull(games.reservedForUserId), // ván mời riêng không hiện trên sảnh
      ),
    )
    .orderBy(desc(games.createdAt))
    .limit(50);
  const fresh = rows.filter((game) => {
    const seen = game.whitePlayerId ? game.whiteSeenMs : game.blackSeenMs;
    return now - seen <= LOBBY_FRESH_MS;
  });
  const players = await loadPlayers(
    db,
    fresh.map((game) => game.whitePlayerId ?? game.blackPlayerId),
    RATING_CATEGORY,
  );
  return fresh.flatMap((game) => {
    const creatorId = game.whitePlayerId ?? game.blackPlayerId;
    const creator = creatorId ? players[creatorId] : undefined;
    if (!creator) return [];
    return [
      {
        id: game.id,
        creator,
        creatorSide: (game.whitePlayerId ? "w" : "b") as Side,
        timeControl: formatTimeControl(game.timeBaseMs, game.incrementMs),
        rated: game.rated,
      },
    ];
  });
}

export async function listLiveGames(): Promise<LiveGameSummary[]> {
  const rows = await db
    .select()
    .from(games)
    .where(and(eq(games.status, "ongoing"), eq(games.isPublic, true)))
    .orderBy(desc(games.createdAt))
    .limit(50);
  const players = await loadPlayers(
    db,
    rows.flatMap((game) => [game.whitePlayerId, game.blackPlayerId]),
    RATING_CATEGORY,
  );
  const summaries = rows.map((game) => ({
    id: game.id,
    white: game.whitePlayerId ? (players[game.whitePlayerId] ?? null) : null,
    black: game.blackPlayerId ? (players[game.blackPlayerId] ?? null) : null,
    timeControl: formatTimeControl(game.timeBaseMs, game.incrementMs),
    rated: game.rated,
    plyCount: game.plyCount,
  }));
  const average = (item: LiveGameSummary) =>
    ((item.white?.rating ?? 0) + (item.black?.rating ?? 0)) / 2;
  return summaries.sort((a, b) => average(b) - average(a)).slice(0, 30);
}

export async function getMe(userId: string): Promise<MeInfo> {
  const [u] = await db
    .select({ id: user.id, name: user.name, isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, userId));
  if (!u) {
    return {
      user: null,
      rating: null,
      gamesPlayed: 0,
      activeGameId: null,
      waitingGameId: null,
    };
  }
  const [rating] = await db
    .select()
    .from(ratings)
    .where(
      and(eq(ratings.userId, userId), eq(ratings.category, RATING_CATEGORY)),
    );
  const activeGameId = await findOngoingGameId(db, userId);
  const [waiting] = await db
    .select({ id: games.id })
    .from(games)
    .where(
      and(
        eq(games.status, "waiting"),
        or(eq(games.whitePlayerId, userId), eq(games.blackPlayerId, userId)),
      ),
    )
    .limit(1);
  return {
    user: { id: u.id, name: displayName(u), isGuest: Boolean(u.isAnonymous) },
    rating: rating?.rating ?? DEFAULT_RATING,
    gamesPlayed: rating?.gamesPlayed ?? 0,
    activeGameId,
    waitingGameId: waiting?.id ?? null,
  };
}
