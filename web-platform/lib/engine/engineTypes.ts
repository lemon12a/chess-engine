// Kiểu dùng chung cho phần đánh giá thế cờ. Chỉ chứa kiểu, dùng được ở cả server lẫn trình duyệt.

/**
 * Điểm đánh giá luôn tính theo GÓC NHÌN CỦA TRẮNG (dương = Trắng hơn), khác với
 * Stockfish vốn trả điểm theo bên đang đi. Việc đổi góc nhìn làm đúng một chỗ:
 * stockfishEngine.ts.
 */
export type EvalScore =
  | { kind: "cp"; value: number } // centipawn
  | { kind: "mate"; value: number } // >0: Trắng chiếu bí sau N nước, <0: Đen chiếu bí sau N nước
  | { kind: "final"; result: "white" | "black" | "draw" }; // thế cờ đã kết thúc (chiếu bí, hòa luật)

export interface EvalResult {
  /** FEN của thế cờ được đánh giá. */
  fen: string;
  score: EvalScore;
  /** Độ sâu engine đã đạt (0 với thế cờ đã kết thúc, không cần hỏi engine). */
  depth: number;
  /** Nước đi tốt nhất dạng UCI ("e2e4"), null nếu không có. */
  bestMove: string | null;
  /** Chuỗi nước đi chính (UCI). */
  pv: string[];
  /** true khi tìm kiếm chạy xong (đủ độ sâu hoặc hết thời gian), không phải bị hủy giữa chừng. */
  completed: boolean;
}

export interface SearchProfile {
  /** Dừng khi đạt độ sâu này. */
  depth: number;
  /** ...hoặc khi hết chừng này mili giây, tùy cái nào đến trước. */
  movetimeMs: number;
}
