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
      `Room name must be between 1 and ${STREAM_TITLE_MAX} characters.`,
    );
  }

  const delayMs = body.delayMs ?? DEFAULT_SPECTATOR_DELAY_MS;
  if (
    typeof delayMs !== "number" ||
    !(STREAM_DELAYS_MS as readonly number[]).includes(delayMs)
  ) {
    throw new GameError(
      "bad_request",
      "The delay must be 5, 10, or 20 seconds.",
    );
  }

  // Mặc định giao hữu; host bật xếp hạng khi muốn.
  const rawRated = body.rated ?? false;
  if (typeof rawRated !== "boolean") {
    throw new GameError("bad_request", "Rated must be true or false.");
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
      `Message must be between 1 and ${STREAM_CHAT_MAX} characters.`,
    );
  }
  return text;
}