import type { Side } from "../chess/clock";
import type { GameView, PlayerInfo } from "../types/types";

export interface ResultDescription {
  title: string;
  color: "green" | "red" | "gray" | "yellow";
  text: string;
  /** Dòng Elo (chỉ ván xếp hạng đã tính điểm). */
  elo: string | null;
}

const signed = (n: number) =>
  n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "±0";

function eloLine(view: GameView): string | null {
  const line = (player: PlayerInfo | null) =>
    player && player.ratingBefore !== null && player.ratingAfter !== null
      ? `${player.ratingBefore} → ${player.ratingAfter} (${signed(player.ratingAfter - player.ratingBefore)})`
      : null;
  const side = view.viewer.side;
  if (side) return line(side === "w" ? view.white : view.black);
  const white = line(view.white);
  const black = line(view.black);
  if (!white || !black) return null;
  return `${view.white?.name}: ${white} · ${view.black?.name}: ${black}`;
}

/** Mô tả kết quả ván cho người đang xem. Trả về null nếu ván chưa kết thúc. */
export function describeResult(view: GameView): ResultDescription | null {
  if (view.status !== "finished" && view.status !== "aborted") return null;

  const me = view.viewer.side;
  const nameOf = (side: Side) =>
    me === side
      ? "You"
      : ((side === "w" ? view.white : view.black)?.name ?? "Opponent");
  const startedWithBoth = Boolean(view.white && view.black);

  if (view.status === "aborted") {
    const text =
      view.reason === "aborted_no_move"
        ? "The game was cancelled because a player did not make the first move."
        : view.reason === "aborted_both_gone"
          ? "The game was cancelled because both players disconnected."
          : startedWithBoth
            ? "The game ended too early and was cancelled without Elo changes."
            : "The challenge was cancelled.";
    return { title: "Game cancelled", color: "gray", text, elo: null };
  }

  const winner: Side | null =
    view.result === "white" ? "w" : view.result === "black" ? "b" : null;
  const loser: Side | null = winner ? (winner === "w" ? "b" : "w") : null;

  let title: string;
  let color: ResultDescription["color"];
  if (!winner) {
    title = "Draw";
    color = "gray";
  } else if (me) {
    title = winner === me ? "You won!" : "You lost";
    color = winner === me ? "green" : "red";
  } else {
    title = `${nameOf(winner)} wins`;
    color = "gray";
  }

  const lost = loser ? nameOf(loser) : "";
  const text =
    view.reason === "checkmate"
      ? "Checkmate."
      : view.reason === "resign"
        ? `${lost} resigned.`
        : view.reason === "timeout"
          ? `${lost} ran out of time.`
          : view.reason === "abandon"
            ? `${lost} disconnected for too long.`
            : view.reason === "agreement"
              ? "Both players agreed to a draw."
              : view.reason === "stalemate"
                ? "Draw by stalemate."
                : view.reason === "repetition"
                  ? "Draw by threefold repetition."
                  : view.reason === "fifty_move"
                    ? "Draw by the fifty-move rule."
                    : view.reason === "insufficient"
                      ? "Draw by insufficient material."
                      : "";
  return { title, color, text, elo: eloLine(view) };
}
