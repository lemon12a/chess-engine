import {
  DEFAULT_SPECTATOR_DELAY_MS,
  STREAM_CHAT_MAX,
  STREAM_DELAYS_MS,
  STREAM_TITLE_MAX,
} from "../../chess/constants";
import { GameError } from "../errors";

export interface StreamInput {
  title: string;
  delayMs: number;
  rated: boolean;
}

export function parseStreamInput(body: Record<string, unknown>): StreamInput {
  const title =
    typeof body.title === "string"
      ? body.title.replace(/\s+/g, " ").trim()
      : "";
  if (title.length === 0 || title.length > STREAM_TITLE_MAX) {
    throw new GameError(
      "bad_request",
      `Tên phòng cần từ 1 đến ${STREAM_TITLE_MAX} ký tự.`,
    );
  }

  const delayMs = body.delayMs ?? DEFAULT_SPECTATOR_DELAY_MS;
  if (
    typeof delayMs !== "number" ||
    !(STREAM_DELAYS_MS as readonly number[]).includes(delayMs)
  ) {
    throw new GameError(
      "bad_request",
      "Độ trễ chỉ có thể là 5, 10 hoặc 20 giây.",
    );
  }

  // Mặc định giao hữu; host bật xếp hạng khi muốn.
  const rawRated = body.rated ?? false;
  if (typeof rawRated !== "boolean") {
    throw new GameError("bad_request", "rated phải là true hoặc false.");
  }
  const rated = rawRated;
  return { title, delayMs, rated };
}

export function parseChatBody(body: Record<string, unknown>): string {
  const text =
    typeof body.body === "string" ? body.body.replace(/\s+/g, " ").trim() : "";
  if (text.length === 0 || text.length > STREAM_CHAT_MAX) {
    throw new GameError(
      "bad_request",
      `Tin nhắn cần từ 1 đến ${STREAM_CHAT_MAX} ký tự.`,
    );
  }
  return text;
}