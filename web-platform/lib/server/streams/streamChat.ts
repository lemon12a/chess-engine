import { and, asc, desc, eq, gt } from "drizzle-orm";
import { db, streamMessages, streams, user } from "@/db/client";
import { STREAM_CHAT_COOLDOWN_MS, STREAM_CHAT_PAGE } from "../../chess/constants";
import { GameError } from "../errors";
import { displayName } from "../../chess/names";
import { assertStreamId } from "./streams";
import type { StreamMessage } from "../../types/streamTypes";
import { dbNowMs } from "../time";

type MessageRow = typeof streamMessages.$inferSelect;

function toMessage(row: MessageRow, hostId: string): StreamMessage {
  return {
    id: row.id,
    userId: row.userId,
    authorName: row.authorName,
    body: row.body,
    createdAtMs: row.createdAtMs,
    isHost: row.userId !== null && row.userId === hostId,
  };
}

async function findStream(streamId: string) {
  assertStreamId(streamId);
  const [stream] = await db
    .select({ hostId: streams.hostId, status: streams.status })
    .from(streams)
    .where(eq(streams.id, streamId));
  if (!stream)
    throw new GameError("not_found", "Livestream room not found.", 404);
  return stream;
}

/**
 * Tin nhắn mới hơn `afterId` (theo thứ tự cũ → mới). Lần đầu (afterId = 0) trả về
 * các tin gần nhất. Công khai, không cần đăng nhập.
 */
export async function listMessages(
  streamId: string,
  afterId: number,
): Promise<StreamMessage[]> {
  const stream = await findStream(streamId);

  let rows: MessageRow[];
  if (afterId > 0) {
    rows = await db
      .select()
      .from(streamMessages)
      .where(
        and(
          eq(streamMessages.streamId, streamId),
          gt(streamMessages.id, afterId),
        ),
      )
      .orderBy(asc(streamMessages.id))
      .limit(STREAM_CHAT_PAGE);
  } else {
    rows = await db
      .select()
      .from(streamMessages)
      .where(eq(streamMessages.streamId, streamId))
      .orderBy(desc(streamMessages.id))
      .limit(STREAM_CHAT_PAGE);
    rows.reverse();
  }
  return rows.map((row) => toMessage(row, stream.hostId));
}

/** Gửi tin. Cần tài khoản (khách cũng được). Tối đa một tin mỗi STREAM_CHAT_COOLDOWN_MS. */
export async function sendMessage(
  userId: string,
  streamId: string,
  body: string,
): Promise<StreamMessage> {
  const stream = await findStream(streamId);
  if (stream.status !== "live") {
    throw new GameError(
      "invalid_state",
      "The room has ended. Chat is no longer available.",
      409,
    );
  }

  const now = await dbNowMs(db);
  const [last] = await db
    .select({ createdAtMs: streamMessages.createdAtMs })
    .from(streamMessages)
    .where(
      and(
        eq(streamMessages.streamId, streamId),
        eq(streamMessages.userId, userId),
      ),
    )
    .orderBy(desc(streamMessages.id))
    .limit(1);
  if (last && now - last.createdAtMs < STREAM_CHAT_COOLDOWN_MS) {
    throw new GameError(
      "rate_limited",
      "You are sending messages too quickly. Please wait.",
      429,
    );
  }

  const [author] = await db
    .select({ id: user.id, name: user.name, isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, userId));
  if (!author)
    throw new GameError("unauthorized", "Account not found.", 401);

  const [row] = await db
    .insert(streamMessages)
    .values({
      streamId,
      userId,
      authorName: displayName(author), // giữ lại tên lúc gửi, phòng khi khách bị xoá
      body,
      createdAtMs: now,
    })
    .returning();
  return toMessage(row, stream.hostId);
}
