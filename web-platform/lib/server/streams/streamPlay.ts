import { and, asc, eq, gt, inArray, lt } from "drizzle-orm";
import {
  db,
  games,
  ratings,
  streamPlayRequests,
  streams,
  user,
} from "@/db/client";
import {
  DEFAULT_RATING,
  PLAY_REQUEST_TTL_MS,
  PLAY_REQUESTS_MAX,
  RATING_CATEGORY,
} from "../../chess/constants";
import { GameError } from "../errors";
import { displayName } from "../../chess/names";
import { createChallenge, findOngoingGameId } from "../games";
import type { StreamPlayRequest } from "../../types/streamTypes";
import { dbNowMs } from "../time";
import { getTimeControl } from "../../chess/timeControls";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(id: string) {
  if (!UUID_RE.test(id)) {
    throw new GameError("not_found", "Livestream room not found.", 404);
  }
}

/** Yêu cầu tạo sau mốc này mới còn hiệu lực. */
const freshSince = (now: number) => now - PLAY_REQUEST_TTL_MS;

/** Các yêu cầu còn hiệu lực của một phòng, cũ nhất lên đầu. */
export async function loadPlayRequests(
  streamId: string,
  now: number,
): Promise<StreamPlayRequest[]> {
  const rows = await db
    .select()
    .from(streamPlayRequests)
    .where(
      and(
        eq(streamPlayRequests.streamId, streamId),
        eq(streamPlayRequests.status, "pending"),
        gt(streamPlayRequests.createdAtMs, freshSince(now)),
      ),
    )
    .orderBy(asc(streamPlayRequests.createdAtMs))
    .limit(PLAY_REQUESTS_MAX);
  if (rows.length === 0) return [];

  const ids = [...new Set(rows.map((row) => row.userId))];
  const people = await db
    .select({ id: user.id, name: user.name, isAnonymous: user.isAnonymous })
    .from(user)
    .where(inArray(user.id, ids));
  const rated = await db
    .select({ userId: ratings.userId, rating: ratings.rating })
    .from(ratings)
    .where(
      and(inArray(ratings.userId, ids), eq(ratings.category, RATING_CATEGORY)),
    );

  return rows.flatMap((row) => {
    const person = people.find((candidate) => candidate.id === row.userId);
    if (!person) return [];
    return [
      {
        id: row.id,
        userId: row.userId,
        name: displayName(person),
        rating:
          rated.find((entry) => entry.userId === row.userId)?.rating ??
          DEFAULT_RATING,
        isGuest: Boolean(person.isAnonymous),
        createdAtMs: row.createdAtMs,
      },
    ];
  });
}

/** Người này có yêu cầu còn hiệu lực trong phòng không? */
export async function hasPendingRequest(
  streamId: string,
  userId: string,
  now: number,
): Promise<boolean> {
  const [row] = await db
    .select({ id: streamPlayRequests.id })
    .from(streamPlayRequests)
    .where(
      and(
        eq(streamPlayRequests.streamId, streamId),
        eq(streamPlayRequests.userId, userId),
        eq(streamPlayRequests.status, "pending"),
        gt(streamPlayRequests.createdAtMs, freshSince(now)),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Người xem xin chơi. Gọi lại khi đã có yêu cầu còn hạn thì không làm gì. */
export async function requestPlay(
  userId: string,
  streamId: string,
): Promise<void> {
  assertUuid(streamId);
  const [stream] = await db
    .select({ hostId: streams.hostId, status: streams.status })
    .from(streams)
    .where(eq(streams.id, streamId));
  if (!stream)
    throw new GameError("not_found", "Livestream room not found.", 404);
  if (stream.status !== "live") {
    throw new GameError("invalid_state", "The room has ended.", 409);
  }
  if (stream.hostId === userId) {
    throw new GameError("bad_request", "You are the host of this room.");
  }

  const now = await dbNowMs(db);
  // Yêu cầu cũ đã quá hạn của chính người này: đóng để không vướng chỉ mục duy nhất.
  await db
    .update(streamPlayRequests)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(streamPlayRequests.streamId, streamId),
        eq(streamPlayRequests.userId, userId),
        eq(streamPlayRequests.status, "pending"),
        lt(streamPlayRequests.createdAtMs, freshSince(now)),
      ),
    );
  await db
    .insert(streamPlayRequests)
    .values({ streamId, userId, createdAtMs: now })
    .onConflictDoNothing();
}

/** Người xem hủy yêu cầu của mình. */
export async function cancelPlayRequest(
  userId: string,
  streamId: string,
): Promise<void> {
  assertUuid(streamId);
  await db
    .update(streamPlayRequests)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(streamPlayRequests.streamId, streamId),
        eq(streamPlayRequests.userId, userId),
        eq(streamPlayRequests.status, "pending"),
      ),
    );
}

export interface AnswerInput {
  action: "accept" | "decline";
  timeControlId?: string;
}

/**
 * Host trả lời một yêu cầu. Mời = tạo một thách đấu chỉ dành cho người đó,
 * gắn vào phòng; người được mời bấm "Tham gia ván" như bình thường.
 */
export async function answerPlayRequest(
  hostId: string,
  streamId: string,
  requestId: string,
  input: AnswerInput,
): Promise<{ gameId: string | null }> {
  assertUuid(streamId);
  assertUuid(requestId);

  const [stream] = await db
    .select()
    .from(streams)
    .where(eq(streams.id, streamId));
  if (!stream)
    throw new GameError("not_found", "Livestream room not found.", 404);
  if (stream.hostId !== hostId) {
    throw new GameError("forbidden", "Only the host can answer play requests.", 403);
  }
  if (stream.status !== "live") {
    throw new GameError("invalid_state", "The room has ended.", 409);
  }

  const now = await dbNowMs(db);
  const [request] = await db
    .select()
    .from(streamPlayRequests)
    .where(
      and(
        eq(streamPlayRequests.id, requestId),
        eq(streamPlayRequests.streamId, streamId),
      ),
    );
  if (!request || request.status !== "pending") {
    throw new GameError("invalid_state", "The request is no longer valid.", 409);
  }
  if (request.createdAtMs <= freshSince(now)) {
    await db
      .update(streamPlayRequests)
      .set({ status: "cancelled" })
      .where(eq(streamPlayRequests.id, request.id));
    throw new GameError("expired", "The request has expired.", 410);
  }

  if (input.action === "decline") {
    await db
      .update(streamPlayRequests)
      .set({ status: "declined" })
      .where(
        and(
          eq(streamPlayRequests.id, request.id),
          eq(streamPlayRequests.status, "pending"),
        ),
      );
    return { gameId: null };
  }

  const timeControl = getTimeControl(input.timeControlId);
  if (!timeControl)
    throw new GameError("bad_request", "Invalid time control.");

  if (stream.currentGameId) {
    const [current] = await db
      .select({ status: games.status })
      .from(games)
      .where(eq(games.id, stream.currentGameId));
    if (
      current &&
      (current.status === "waiting" || current.status === "ongoing")
    ) {
      throw new GameError("invalid_state", "The current game is not finished.", 409);
    }
  }
  if (await findOngoingGameId(db, request.userId)) {
    throw new GameError(
      "invalid_state",
      "This player is currently in another game.",
      409,
    );
  }

  // Giữ chỗ trước (chỉ một lần bấm thắng nếu host bấm đúp), rồi mới tạo ván.
  const claimed = await db
    .update(streamPlayRequests)
    .set({ status: "accepted" })
    .where(
      and(
        eq(streamPlayRequests.id, request.id),
        eq(streamPlayRequests.status, "pending"),
      ),
    )
    .returning({ id: streamPlayRequests.id });
  if (claimed.length === 0) {
    throw new GameError("invalid_state", "The request is no longer valid.", 409);
  }

  let gameId: string;
  try {
    gameId = await createChallenge(hostId, {
      baseMs: timeControl.baseMs,
      incrementMs: timeControl.incrementMs,
      color: "random",
      rated: stream.rated,
      isPublic: true,
      spectatorDelayMs: stream.spectatorDelayMs,
      streamId,
      reservedForUserId: request.userId,
    });
  } catch (error) {
    // Không tạo được ván (ví dụ host đang có ván khác): trả yêu cầu về trạng thái chờ.
    await db
      .update(streamPlayRequests)
      .set({ status: "pending" })
      .where(eq(streamPlayRequests.id, request.id));
    throw error;
  }

  await db
    .update(streams)
    .set({ currentGameId: gameId })
    .where(eq(streams.id, streamId));
  return { gameId };
}
