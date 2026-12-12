import { describe, expect, it } from "vitest";
import { fensFromSans, positionKey, sideToMove, terminalScore } from "../position";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("position", () => {
  it("sideToMove và positionKey", () => {
    expect(sideToMove(START)).toBe("w");
    expect(sideToMove("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1")).toBe("b");
    expect(positionKey(START)).toBe("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -");
    expect(positionKey(START)).toBe(positionKey(START.replace("0 1", "12 7")));
  });

  it("terminalScore: chiếu bí, pat, thiếu quân, ván đang chơi", () => {
    // Fool's mate: Trắng bị chiếu bí -> Đen thắng
    expect(terminalScore("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3")).toEqual({
      kind: "final",
      result: "black",
    });
    // Pat
    expect(terminalScore("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")).toEqual({ kind: "final", result: "draw" });
    // Chỉ còn hai vua
    expect(terminalScore("8/8/4k3/8/8/3K4/8/8 w - - 0 1")).toEqual({ kind: "final", result: "draw" });
    expect(terminalScore(START)).toBeNull();
    expect(terminalScore("khong phai fen")).toBeNull();
  });

  it("fensFromSans dựng thế cờ sau từng nửa nước", () => {
    const fens = fensFromSans(["e4", "e5", "Nf3"]);
    expect(fens).toHaveLength(4);
    expect(fens[0]).toBe(START);
    expect(sideToMove(fens[1])).toBe("b");
    expect(sideToMove(fens[3])).toBe("b");
  });

  it("fensFromSans dừng ở nước phi pháp", () => {
    expect(fensFromSans(["e4", "e4", "Nf3"])).toHaveLength(2);
  });
});
