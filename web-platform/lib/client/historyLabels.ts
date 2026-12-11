import type { ResultReason } from "../chess/rules";
import type { HistoryOutcome } from "../types/historyTypes";

export const OUTCOME_LABEL: Record<HistoryOutcome, string> = {
  win: "Win",
  loss: "Loss",
  draw: "Draw",
  aborted: "Aborted",
  unfinished: "Not finished",
};

export const OUTCOME_COLOR: Record<HistoryOutcome, string> = {
  win: "green",
  loss: "red",
  draw: "gray",
  aborted: "gray",
  unfinished: "yellow",
};

export const REASON_LABEL: Record<ResultReason, string> = {
  checkmate: "Checkmate",
  resign: "Resign",
  timeout: "Timeout",
  abandon: "Abandon",
  agreement: "Draw by agreement",
  stalemate: "Stalemate",
  repetition: "Draw by repetition",
  insufficient: "Draw by insufficient material",
  fifty_move: "Draw by 50-move rule",
  aborted: "Aborted",
  aborted_no_move: "Aborted (no move)",
  aborted_both_gone: "Aborted (both gone)",
};

/** Số nước (một nước = một lượt của cả hai bên) từ số nửa nước. */
export const moveCount = (plyCount: number) => Math.ceil(plyCount / 2);

export function formatPlayedAt(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export const signed = (n: number) =>
  n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "±0";
