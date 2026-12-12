import type { EvalScore } from "./types";

/** Hệ số của đường cong sigmoid (cùng công thức Lichess dùng để đổi centipawn sang tỉ lệ thắng). */
const WIN_CURVE = 0.00368208;
/** Centipawn vượt ngưỡng này coi như đã thắng hẳn, không làm thanh nhích thêm. */
const CP_CLAMP = 1000;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Đổi điểm Stockfish (theo bên đang đi) sang góc nhìn của Trắng. */
export function toWhitePerspective(
  score: { kind: "cp" | "mate"; value: number },
  sideToMove: "w" | "b",
): EvalScore {
  const sign = sideToMove === "w" ? 1 : -1;
  // `|| 0` để tránh -0 khi đổi dấu số 0.
  return { kind: score.kind, value: sign * score.value || 0 };
}

/** Tỉ lệ thắng của Trắng, 0..100. */
export function winPercent(score: EvalScore): number {
  switch (score.kind) {
    case "final":
      return score.result === "white" ? 100 : score.result === "black" ? 0 : 50;
    case "mate":
      return score.value > 0 ? 100 : score.value < 0 ? 0 : 50;
    case "cp": {
      const cp = clamp(score.value, -CP_CLAMP, CP_CLAMP);
      return 50 + 50 * (2 / (1 + Math.exp(-WIN_CURVE * cp)) - 1);
    }
  }
}

/**
 * Phần trăm chiều cao phần "Trắng" trên thanh. Thế cờ bình thường bị kẹp trong
 * 3..97 để lúc nào cũng thấy cả hai màu; chiếu bí / kết thúc thì đầy hẳn một màu.
 */
export function barPercent(score: EvalScore): number {
  if (score.kind === "cp") return 3 + winPercent(score) * 0.94;
  return winPercent(score);
}

/** "+1.3", "-0.4", "0.0". Nhận centipawn (có thể là số thực khi đang chạy hoạt ảnh). */
export function formatCp(cp: number): string {
  const pawns = Math.abs(cp) / 100;
  const text = pawns.toFixed(1);
  if (text === "0.0") return "0.0";
  return `${cp > 0 ? "+" : "-"}${text}`;
}

/** Nhãn ngắn hiển thị trên thanh: "+1.3", "M3", "-M2", "1-0", "½-½". */
export function formatScore(score: EvalScore): string {
  switch (score.kind) {
    case "cp":
      return formatCp(score.value);
    case "mate":
      return `${score.value < 0 ? "-" : ""}M${Math.abs(score.value)}`;
    case "final":
      return score.result === "white" ? "1-0" : score.result === "black" ? "0-1" : "½-½";
  }
}

/** Mô tả bằng lời (tiếng Anh, hiển thị trên giao diện) cho trình đọc màn hình và tooltip. */
export function describeScore(score: EvalScore): string {
  switch (score.kind) {
    case "final":
      return score.result === "draw"
        ? "Game drawn"
        : score.result === "white"
          ? "White won"
          : "Black won";
    case "mate": {
      if (score.value === 0) return "Equal position";
      const side = score.value > 0 ? "White" : "Black";
      return `${side} mates in ${Math.abs(score.value)}`;
    }
    case "cp": {
      const abs = Math.abs(score.value);
      if (abs < 30) return "Equal position";
      const side = score.value > 0 ? "White" : "Black";
      const degree = abs < 150 ? "is slightly better" : abs < 400 ? "is better" : "is winning";
      return `${side} ${degree} (${formatCp(score.value)})`;
    }
  }
}
