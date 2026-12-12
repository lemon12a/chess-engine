import { describe, expect, it } from "vitest";
import { parseBestMove, parseInfoLine } from "../uci";

describe("parseInfoLine", () => {
  it("đọc dòng info đầy đủ", () => {
    const line =
      "info depth 12 seldepth 18 multipv 1 score cp 34 nodes 12345 nps 500000 hashfull 3 time 25 pv e2e4 e7e5 g1f3";
    expect(parseInfoLine(line)).toEqual({
      depth: 12,
      multipv: 1,
      score: { kind: "cp", value: 34 },
      bound: "exact",
      pv: ["e2e4", "e7e5", "g1f3"],
    });
  });
  it("đọc điểm chiếu bí (âm = bên đang đi bị chiếu bí)", () => {
    const info = parseInfoLine("info depth 8 seldepth 3 multipv 1 score mate -2 nodes 99 pv a1a2");
    expect(info?.score).toEqual({ kind: "mate", value: -2 });
  });
  it("nhận ra điểm chỉ là cận", () => {
    expect(parseInfoLine("info depth 9 score cp 120 lowerbound pv e2e4")?.bound).toBe("lower");
    expect(parseInfoLine("info depth 9 score cp -80 upperbound pv e2e4")?.bound).toBe("upper");
  });
  it("bỏ qua dòng không có độ sâu + điểm", () => {
    expect(parseInfoLine("info string NNUE evaluation using nn-xyz.nnue")).toBeNull();
    expect(parseInfoLine("info depth 5 currmove e2e4 currmovenumber 1")).toBeNull();
    expect(parseInfoLine("uciok")).toBeNull();
    expect(parseInfoLine("bestmove e2e4")).toBeNull();
  });
  it("không có pv vẫn đọc được", () => {
    expect(parseInfoLine("info depth 1 multipv 1 score cp 10 nodes 20")?.pv).toEqual([]);
  });
});

describe("parseBestMove", () => {
  it("đọc nước đi tốt nhất", () => {
    expect(parseBestMove("bestmove e2e4 ponder e7e5")).toEqual({ move: "e2e4" });
    expect(parseBestMove("bestmove e7e8q")).toEqual({ move: "e7e8q" });
  });
  it("không có nước đi", () => {
    expect(parseBestMove("bestmove (none)")).toEqual({ move: null });
  });
  it("dòng khác trả về null", () => {
    expect(parseBestMove("info depth 1 score cp 3")).toBeNull();
  });
});
