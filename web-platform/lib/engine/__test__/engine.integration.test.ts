import { createRequire } from "node:module";
import { afterAll, describe, expect, it } from "vitest";
import {
  SearchCancelledError,
  StockfishEngine,
  type EngineTransport,
} from "../stockfishEngine";

// Chạy Stockfish THẬT (bản WASM của gói npm `stockfish`) trong Node, qua đúng lớp
// StockfishEngine mà trình duyệt dùng; chỉ khác ở "đường truyền".
const require = createRequire(import.meta.url);

function nodeTransport(): EngineTransport {
  const engine = require("stockfish")("lite-single");
  return {
    send: (command) => engine.processCommand(command),
    setHandlers: ({ onLine }) => {
      engine.listener = (line: string) => onLine(line);
    },
    terminate: () => engine.terminate(),
  };
}

const engine = new StockfishEngine(nodeTransport, 0);
afterAll(() => engine.dispose());

const FAST = { depth: 8, movetimeMs: 1500 };
const MATE_IN_1_WHITE = "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"; // Ra8#
const MATE_IN_1_BLACK = "r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1"; // ...Ra1#
const WHITE_MISSING_QUEEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1";

describe("StockfishEngine (Stockfish thật)", () => {
  it("thế đầu ván gần cân bằng", async () => {
    const result = await engine.search(
      "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
      FAST,
    ).promise;
    expect(result.completed).toBe(true);
    expect(result.score.kind).toBe("cp");
    if (result.score.kind === "cp") expect(Math.abs(result.score.value)).toBeLessThan(120);
    expect(result.bestMove).toMatch(/^[a-h][1-8][a-h][1-8]/);
  }, 60_000);

  it("Trắng chiếu bí sau 1 nước: điểm +M1, nước tốt nhất a1a8", async () => {
    const result = await engine.search(MATE_IN_1_WHITE, FAST).promise;
    expect(result.score).toEqual({ kind: "mate", value: 1 });
    expect(result.bestMove).toBe("a1a8");
  }, 60_000);

  it("Đen chiếu bí sau 1 nước: đã đổi sang góc nhìn Trắng (âm)", async () => {
    const result = await engine.search(MATE_IN_1_BLACK, FAST).promise;
    expect(result.score).toEqual({ kind: "mate", value: -1 });
  }, 60_000);

  it("Trắng mất Hậu: Đen lợi thế rõ rệt (điểm âm theo góc nhìn Trắng)", async () => {
    const result = await engine.search(WHITE_MISSING_QUEEN, FAST).promise;
    expect(result.score.kind).toBe("cp");
    if (result.score.kind === "cp") expect(result.score.value).toBeLessThan(-500);
  }, 60_000);

  it("thế cờ đã kết thúc trả về ngay, không cần engine", async () => {
    const result = await engine.search(
      "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3",
      FAST,
    ).promise;
    expect(result).toMatchObject({ score: { kind: "final", result: "black" }, depth: 0, completed: true });
  });

  it("hủy giữa chừng thì reject, và engine vẫn dùng tiếp được", async () => {
    const slow = engine.search(
      "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
      { depth: 40, movetimeMs: 30_000 },
    );
    const outcome = slow.promise.then(
      () => "resolved",
      (error: unknown) => (error instanceof SearchCancelledError ? "cancelled" : "other"),
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    slow.cancel();
    expect(await outcome).toBe("cancelled");

    const after = await engine.search(MATE_IN_1_WHITE, FAST).promise;
    expect(after.score).toEqual({ kind: "mate", value: 1 });
  }, 60_000);

  it("nhiều yêu cầu cùng lúc được xếp hàng và chạy lần lượt", async () => {
    const [a, b] = await Promise.all([
      engine.search(MATE_IN_1_WHITE, FAST).promise,
      engine.search(MATE_IN_1_BLACK, FAST).promise,
    ]);
    expect(a.score).toEqual({ kind: "mate", value: 1 });
    expect(b.score).toEqual({ kind: "mate", value: -1 });
  }, 60_000);

  it("hủy một yêu cầu còn đang chờ trong hàng đợi", async () => {
    const first = engine.search(MATE_IN_1_WHITE, FAST);
    const queued = engine.search(MATE_IN_1_BLACK, FAST);
    queued.cancel();
    await expect(queued.promise).rejects.toBeInstanceOf(SearchCancelledError);
    expect((await first.promise).score).toEqual({ kind: "mate", value: 1 });
  }, 60_000);
});
