import { Chess } from "chess.js";
import type { EvalScore } from "./types";

/** Bên đang đi theo FEN. */
export function sideToMove(fen: string): "w" | "b" {
  return fen.split(" ")[1] === "b" ? "b" : "w";
}

/**
 * Khóa dùng cho cache: chỉ giữ 4 trường đầu của FEN (quân, lượt đi, nhập thành, bắt tốt
 * qua đường), bỏ bộ đếm nước đi, để hai đường đi dẫn tới cùng một thế cờ dùng chung kết quả.
 */
export function positionKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}

/**
 * Nếu thế cờ đã kết thúc theo luật thì trả về kết quả luôn (không cần hỏi engine).
 * Lặp thế 3 lần không xét được ở đây vì FEN không mang lịch sử.
 */
export function terminalScore(fen: string): EvalScore | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  if (chess.isCheckmate()) {
    return { kind: "final", result: chess.turn() === "w" ? "black" : "white" };
  }
  if (chess.isStalemate() || chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves()) {
    return { kind: "final", result: "draw" };
  }
  return null;
}

/**
 * FEN của mọi thế cờ trong ván: phần tử i là thế cờ sau i nửa nước (0 = thế ban đầu).
 * Gặp nước đi phi pháp thì dừng và trả về phần đã dựng được.
 */
export function fensFromSans(sans: string[]): string[] {
  const chess = new Chess();
  const fens = [chess.fen()];
  for (const san of sans) {
    try {
      chess.move(san);
    } catch {
      break;
    }
    fens.push(chess.fen());
  }
  return fens;
}
