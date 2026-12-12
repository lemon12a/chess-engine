// Đọc các dòng UCI mà Stockfish gửi về. Hàm thuần, không đụng tới Worker nên test được.

export interface UciInfo {
  depth: number;
  multipv: number;
  /** Điểm THEO BÊN ĐANG ĐI (chưa đổi sang góc nhìn của Trắng). */
  score: { kind: "cp" | "mate"; value: number };
  /** "exact" là điểm đã chốt; lower/upper là cận (engine đang thử lại cửa sổ tìm kiếm). */
  bound: "exact" | "lower" | "upper";
  pv: string[];
}

/** "info depth 12 ... score cp 34 ... pv e2e4 e7e5" -> UciInfo. Null nếu dòng không có độ sâu + điểm. */
export function parseInfoLine(line: string): UciInfo | null {
  if (!line.startsWith("info ")) return null;
  const tokens = line.trim().split(/\s+/);

  let depth: number | null = null;
  let multipv = 1;
  let score: UciInfo["score"] | null = null;
  let bound: UciInfo["bound"] = "exact";
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === "depth") {
      depth = Number.parseInt(tokens[i + 1] ?? "", 10);
      i += 1;
    } else if (token === "multipv") {
      multipv = Number.parseInt(tokens[i + 1] ?? "", 10);
      i += 1;
    } else if (token === "score") {
      const kind = tokens[i + 1];
      const value = Number.parseInt(tokens[i + 2] ?? "", 10);
      if ((kind === "cp" || kind === "mate") && Number.isFinite(value)) {
        score = { kind, value };
      }
      i += 2;
    } else if (token === "lowerbound") {
      bound = "lower";
    } else if (token === "upperbound") {
      bound = "upper";
    } else if (token === "pv") {
      pv = tokens.slice(i + 1);
      break; // pv luôn nằm cuối dòng
    } else if (token === "string") {
      return null; // "info string ..." là thông báo thường, không phải kết quả
    }
  }

  if (depth === null || !Number.isFinite(depth) || !score || !Number.isFinite(multipv)) {
    return null;
  }
  return { depth, multipv, score, bound, pv };
}

/** "bestmove e2e4 ponder e7e5" -> { move: "e2e4" }. "bestmove (none)" -> { move: null }. Dòng khác -> null. */
export function parseBestMove(line: string): { move: string | null } | null {
  if (!line.startsWith("bestmove")) return null;
  const move = line.trim().split(/\s+/)[1];
  return { move: !move || move === "(none)" || move === "0000" ? null : move };
}
