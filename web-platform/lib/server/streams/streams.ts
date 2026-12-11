import { and, count, desc, eq, gt, inArray, lt } from "drizzle-orm";
import { db, games, ratings, streams, streamViewers, user } from "@/db/client";
import { hasPendingRequest, loadPlayRequests } from "./streamPlay";
import {
  DEFAULT_RATING,
  HEARTBEAT_WRITE_MS,
  RATING_CATEGORY,
  STREAM_HOST_FRESH_MS,
  STREAM_VIEWER_FRESH_MS,
} from "../../chess/constants";
import { GameError } from "../errors";
import { displayName } from "../../chess/names";
import type { StreamInput } from "./streamInput";
import type {
  StreamHost,
  StreamSummary,
  StreamView,
} from "../../types/streamTypes";
import { dbNowMs } from "../time";
import type { GameStatus } from "../../types/types";

type StreamRow = typeof streams.$inferSelect;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertStreamId(id: string) {
  if (!UUID_RE.test(id)) {
    throw new GameError("not_found", "Không tìm thấy phòng livestream.", 404);
  }
}

/** Drizzle có thể bọc lỗi của driver trong `cause`, nên kiểm tra cả hai lớp. */
function isUniqueViolation(error: unknown): boolean {
  const codeOf = (value: unknown) =>
    value && typeof value === "object"
      ? (value as { code?: unknown }).code
      : undefined;
  return (
    codeOf(error) === "23505" ||
    codeOf((error as { cause?: unknown } | null)?.cause) === "23505"
  );
}

async function loadHosts(ids: string[]): Promise<Map<string, StreamHost>> {
  const unique = [...new Set(ids)];
  const map = new Map<string, StreamHost>();
  if (unique.length === 0) return map;

  const people = await db
    .select({ id: user.id, name: user.name, isAnonymous: user.isAnonymous })
    .from(user)
    .where(inArray(user.id, unique));
  const rated = await db
    .select({ userId: ratings.userId, rating: ratings.rating })
    .from(ratings)
    .where(
      and(
        inArray(ratings.userId, unique),
        eq(ratings.category, RATING_CATEGORY),
      ),
    );

  for (const person of people) {
    map.set(person.id, {
      id: person.id,
      name: displayName(person),
      rating:
        rated.find((row) => row.userId === person.id)?.rating ?? DEFAULT_RATING,
    });
  }
  return map;
}

/** Số người xem đang có mặt của từng phòng (không tính host). */
async function countViewers(
  ids: string[],
  now: number,
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (ids.length === 0) return map;
  const rows = await db
    .select({ streamId: streamViewers.streamId, total: count() })
    .from(streamViewers)
    .where(
      and(
        inArray(streamViewers.streamId, ids),
        gt(streamViewers.lastSeenMs, now - STREAM_VIEWER_FRESH_MS),
      ),
    )
    .groupBy(streamViewers.streamId);
  for (const row of rows) map.set(row.streamId, row.total);
  return map;
}

/** Ghi tín hiệu "đang xem". Chỉ ghi khi tín hiệu cũ hơn HEARTBEAT_WRITE_MS. */
async function touchViewer(streamId: string, viewerKey: string, now: number) {
  await db
    .insert(streamViewers)
    .values({ streamId, viewerKey, lastSeenMs: now })
    .onConflictDoUpdate({
      target: [streamViewers.streamId, streamViewers.viewerKey],
      set: { lastSeenMs: now },
      setWhere: lt(streamViewers.lastSeenMs, now - HEARTBEAT_WRITE_MS),
    });
}

function toSummary(
  row: StreamRow,
  host: StreamHost,
  viewerCount: number,
): StreamSummary {
  return {
    id: row.id,
    title: row.title,
    host,
    rated: row.rated,
    delayMs: row.spectatorDelayMs,
    currentGameId: row.currentGameId,
    startedAtMs: row.startedAtMs,
    viewerCount,
  };
}

/** Tạo phòng. Chỉ tài khoản đã đăng ký (khách bị xoá khi đăng ký nên không làm host). */
export async function createStream(
  hostId: string,
  input: StreamInput,
): Promise<string> {
  const [host] = await db
    .select({ isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, hostId));
  if (!host)
    throw new GameError("unauthorized", "Không tìm thấy tài khoản.", 401);
  if (host.isAnonymous) {
    throw new GameError(
      "forbidden",
      "Chỉ tài khoản đã đăng ký mới được livestream. Hãy đăng ký rồi thử lại.",
      403,
    );
  }

  const now = await dbNowMs(db);

  // Phòng cũ của chính host mà host đã im lặng quá lâu thì đóng, để không bị
  // kẹt "đã có phòng" khi lỡ đóng tab.
  await db
    .update(streams)
    .set({ status: "ended", endedAtMs: now })
    .where(
      and(
        eq(streams.hostId, hostId),
        eq(streams.status, "live"),
        lt(streams.hostSeenMs, now - STREAM_HOST_FRESH_MS),
      ),
    );

  try {
    const [row] = await db
      .insert(streams)
      .values({
        hostId,
        title: input.title,
        spectatorDelayMs: input.delayMs,
        rated: input.rated,
        startedAtMs: now,
        hostSeenMs: now,
      })
      .returning({ id: streams.id });
    return row.id;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const [existing] = await db
      .select({ id: streams.id })
      .from(streams)
      .where(and(eq(streams.hostId, hostId), eq(streams.status, "live")));
    throw new GameError(
      "invalid_state",
      "Bạn đang có một phòng livestream đang phát.",
      409,
      { streamId: existing?.id },
    );
  }
}

/**
 * Đóng phòng (chỉ host). Gọi lại khi phòng đã đóng thì không làm gì.
 * Ván đang chơi trong phòng vẫn tiếp tục như một ván thường.
 */
export async function endStream(
  userId: string,
  streamId: string,
): Promise<void> {
  assertStreamId(streamId);
  const [stream] = await db
    .select({ hostId: streams.hostId, status: streams.status })
    .from(streams)
    .where(eq(streams.id, streamId));
  if (!stream)
    throw new GameError("not_found", "Không tìm thấy phòng livestream.", 404);
  if (stream.hostId !== userId) {
    throw new GameError("forbidden", "Chỉ host mới đóng được phòng.", 403);
  }
  if (stream.status === "ended") return;

  const now = await dbNowMs(db);
  await db
    .update(streams)
    .set({ status: "ended", endedAtMs: now })
    .where(and(eq(streams.id, streamId), eq(streams.status, "live")));
}

/** Các phòng đang phát mà host còn tín hiệu, mới nhất lên đầu. */
export async function listLiveStreams(): Promise<StreamSummary[]> {
  const now = await dbNowMs(db);
  const rows = await db
    .select()
    .from(streams)
    .where(
      and(
        eq(streams.status, "live"),
        gt(streams.hostSeenMs, now - STREAM_HOST_FRESH_MS),
      ),
    )
    .orderBy(desc(streams.startedAtMs))
    .limit(50);

  const hosts = await loadHosts(rows.map((row) => row.hostId));
  const counts = await countViewers(
    rows.map((row) => row.id),
    now,
  );
  return rows.flatMap((row) => {
    const host = hosts.get(row.hostId);
    return host ? [toSummary(row, host, counts.get(row.id) ?? 0)] : [];
  });
}

/**
 * Thông tin một phòng. Mỗi lần gọi cũng là một tín hiệu sống:
 * nếu người hỏi là host thì ghi "host còn đó", nếu là người xem (có viewerKey)
 * thì ghi "đang xem".
 */
export async function getStreamView(
  streamId: string,
  viewerId: string | null,
  viewerKey: string | null = null,
): Promise<StreamView> {
  assertStreamId(streamId);
  const now = await dbNowMs(db);

  const [found] = await db
    .select()
    .from(streams)
    .where(eq(streams.id, streamId));
  if (!found)
    throw new GameError("not_found", "Không tìm thấy phòng livestream.", 404);
  let row = found;

  const live = row.status === "live";
  const isHost = viewerId !== null && row.hostId === viewerId;

  if (isHost && live && now - row.hostSeenMs >= HEARTBEAT_WRITE_MS) {
    await db
      .update(streams)
      .set({ hostSeenMs: now })
      .where(and(eq(streams.id, streamId), eq(streams.status, "live")));
    row = { ...row, hostSeenMs: now };
  }
  if (!isHost && live && viewerKey) await touchViewer(row.id, viewerKey, now);

  const viewerCount = (await countViewers([row.id], now)).get(row.id) ?? 0;
  if (viewerCount > row.peakViewers) {
    await db
      .update(streams)
      .set({ peakViewers: viewerCount })
      .where(eq(streams.id, row.id));
  }

  let currentGameStatus: GameStatus | null = null;
  if (row.currentGameId) {
    const [game] = await db
      .select({ status: games.status })
      .from(games)
      .where(eq(games.id, row.currentGameId));
    currentGameStatus = game?.status ?? null;
  }

  const hosts = await loadHosts([row.hostId]);
  const host = hosts.get(row.hostId);
  if (!host)
    throw new GameError("not_found", "Không tìm thấy phòng livestream.", 404);

  const playRequests =
    isHost && live ? await loadPlayRequests(row.id, now) : [];
  const requested =
    !isHost && live && viewerId !== null
      ? await hasPendingRequest(row.id, viewerId, now)
      : false;

  return {
    ...toSummary(row, host, viewerCount),
    status: row.status,
    hostOnline: now - row.hostSeenMs <= STREAM_HOST_FRESH_MS,
    currentGameStatus,
    serverNowMs: now,
    viewer: { userId: viewerId, isHost, requested },
    playRequests,
  };
}
