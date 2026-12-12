import { getCachedEval, setCachedEval } from "./cache";
import { sideToMove, terminalScore } from "./position";
import type { EvalResult, SearchProfile } from "./types";
import { toWhitePerspective } from "./evalMath";
import { parseBestMove, parseInfoLine } from "./uci";

// Vỏ bọc UCI quanh Stockfish. Không biết gì về Worker hay React: nó chỉ cần một
// "đường truyền" (EngineTransport), nhờ vậy test được bằng Stockfish chạy trong Node.

/** Ván đang xem trực tiếp (thanh đánh giá ở ván với AI): cần nhanh và sâu vừa đủ. */
export const LIVE_PROFILE: SearchProfile = { depth: 16, movetimeMs: 1500 };
/** Phân tích cả ván khi xem lại: nhiều thế cờ nên mỗi thế chỉ tốn chừng nửa giây. */
export const ANALYSIS_PROFILE: SearchProfile = { depth: 14, movetimeMs: 700 };

const START_TIMEOUT_MS = 20_000;
const IDLE_SHUTDOWN_MS = 30_000;

export interface EngineTransport {
  send(command: string): void;
  setHandlers(handlers: { onLine: (line: string) => void; onError: (message: string) => void }): void;
  terminate(): void;
}

export class SearchCancelledError extends Error {
  constructor() {
    super("Search cancelled");
    this.name = "SearchCancelledError";
  }
}

export interface SearchOptions extends SearchProfile {
  /** Gọi mỗi khi engine báo kết quả mới (độ sâu tăng dần). Điểm đã ở góc nhìn của Trắng. */
  onUpdate?: (result: EvalResult) => void;
}

export interface SearchHandle {
  promise: Promise<EvalResult>;
  /** Hủy tìm kiếm: promise bị reject bằng SearchCancelledError. Gọi nhiều lần cũng an toàn. */
  cancel: () => void;
}

interface Job {
  fen: string;
  options: SearchOptions;
  best: EvalResult | null;
  cancelled: boolean;
  resolve: (result: EvalResult) => void;
  reject: (error: Error) => void;
}

interface Waiter {
  test: (line: string) => boolean;
  resolve: () => void;
}

export class StockfishEngine {
  private transport: EngineTransport | null = null;
  private starting: Promise<void> | null = null;
  private waiters: Waiter[] = [];
  private queue: Job[] = [];
  private running: Job | null = null;
  private pumping = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private onFatal: ((error: Error) => void) | null = null;

  constructor(
    private readonly createTransport: () => EngineTransport,
    private readonly idleShutdownMs = IDLE_SHUTDOWN_MS,
  ) {}

  /**
   * Xếp một lượt tìm kiếm vào hàng đợi (mỗi lúc chỉ chạy một lượt). Thế cờ đã kết thúc
   * theo luật (chiếu bí, pat...) trả về ngay, không đụng tới engine.
   */
  search(fen: string, options: SearchOptions): SearchHandle {
    const terminal = terminalScore(fen);
    if (terminal) {
      const result: EvalResult = {
        fen,
        score: terminal,
        depth: 0,
        bestMove: null,
        pv: [],
        completed: true,
      };
      return { promise: Promise.resolve(result), cancel: () => {} };
    }

    this.clearIdleTimer();
    let job!: Job;
    const promise = new Promise<EvalResult>((resolve, reject) => {
      job = { fen, options, best: null, cancelled: false, resolve, reject };
    });
    this.queue.push(job);
    void this.pump();

    const cancel = () => {
      if (job.cancelled) return;
      job.cancelled = true;
      const queuedAt = this.queue.indexOf(job);
      if (queuedAt >= 0) {
        this.queue.splice(queuedAt, 1);
        job.reject(new SearchCancelledError());
        this.scheduleIdleShutdown();
      } else if (this.running === job) {
        // Engine sẽ trả "bestmove" ngay sau "stop"; lúc đó mới reject và chuyển sang việc kế tiếp.
        this.transport?.send("stop");
      }
    };
    return { promise, cancel };
  }

  /** Tắt engine (giải phóng bộ nhớ). Các việc đang chờ bị reject. */
  dispose(): void {
    this.clearIdleTimer();
    this.failAll(new Error("Engine stopped"));
    this.shutdownTransport();
  }

  // ---------------------------------------------------------------------------

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (!this.running && this.queue.length > 0) {
        try {
          await this.ensureStarted();
        } catch (error) {
          this.failAll(error instanceof Error ? error : new Error(String(error)));
          this.shutdownTransport();
          return;
        }
        const job = this.queue.shift();
        if (!job) break;
        if (job.cancelled) {
          job.reject(new SearchCancelledError());
          continue;
        }
        this.start(job);
      }
    } finally {
      this.pumping = false;
    }
    if (!this.running && this.queue.length === 0) this.scheduleIdleShutdown();
  }

  private start(job: Job): void {
    this.running = job;
    const { depth, movetimeMs } = job.options;
    this.transport?.send(`position fen ${job.fen}`);
    this.transport?.send(`go depth ${depth} movetime ${movetimeMs}`);
  }

  private ensureStarted(): Promise<void> {
    if (this.starting) return this.starting;
    this.starting = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("The engine took too long to start.")),
        START_TIMEOUT_MS,
      );
      this.onFatal = (error) => {
        clearTimeout(timer);
        reject(error);
      };
      try {
        this.transport = this.createTransport();
        this.transport.setHandlers({
          onLine: (line) => this.handleLine(line),
          onError: (message) => this.handleError(message),
        });
        // Đăng ký chờ phản hồi TRƯỚC khi gửi lệnh, phòng khi engine trả lời đồng bộ.
        const uciOk = this.waitFor((line) => line.startsWith("uciok"));
        this.transport.send("uci");
        void uciOk
          .then(() => {
            const readyOk = this.waitFor((line) => line.startsWith("readyok"));
            this.transport?.send("setoption name Hash value 16");
            this.transport?.send("isready");
            return readyOk;
          })
          .then(() => {
            clearTimeout(timer);
            this.onFatal = null;
            resolve();
          });
      } catch (error) {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
    // Nếu khởi động lỗi thì lần gọi sau phải được thử lại từ đầu.
    this.starting.catch(() => {
      this.starting = null;
    });
    return this.starting;
  }

  private waitFor(test: (line: string) => boolean): Promise<void> {
    return new Promise((resolve) => this.waiters.push({ test, resolve }));
  }

  private handleLine(line: string): void {
    if (this.waiters.length > 0) {
      const remaining: Waiter[] = [];
      for (const waiter of this.waiters) {
        if (waiter.test(line)) waiter.resolve();
        else remaining.push(waiter);
      }
      this.waiters = remaining;
    }

    const job = this.running;
    if (!job) return;

    const best = parseBestMove(line);
    if (best) {
      this.finish(job, best.move);
      return;
    }

    const info = parseInfoLine(line);
    if (info && info.multipv === 1 && info.bound === "exact") {
      job.best = {
        fen: job.fen,
        score: toWhitePerspective(info.score, sideToMove(job.fen)),
        depth: info.depth,
        bestMove: info.pv[0] ?? null,
        pv: info.pv,
        completed: false,
      };
      if (!job.cancelled) job.options.onUpdate?.(job.best);
    }
  }

  private finish(job: Job, bestMove: string | null): void {
    this.running = null;
    if (job.cancelled) {
      job.reject(new SearchCancelledError());
    } else {
      const base: EvalResult = job.best ?? {
        fen: job.fen,
        score: { kind: "cp", value: 0 },
        depth: 0,
        bestMove: null,
        pv: [],
        completed: false,
      };
      const result: EvalResult = { ...base, bestMove: bestMove ?? base.bestMove, completed: true };
      setCachedEval(result);
      job.resolve(result);
    }
    void this.pump();
  }

  private handleError(message: string): void {
    const error = new Error(message || "The engine crashed.");
    this.onFatal?.(error);
    this.failAll(error);
    this.shutdownTransport();
  }

  private failAll(error: Error): void {
    const running = this.running;
    this.running = null;
    const pending = this.queue.splice(0);
    for (const job of running ? [running, ...pending] : pending) job.reject(error);
  }

  private shutdownTransport(): void {
    this.transport?.terminate();
    this.transport = null;
    this.starting = null;
    this.waiters = [];
    this.onFatal = null;
  }

  private scheduleIdleShutdown(): void {
    this.clearIdleTimer();
    if (this.idleShutdownMs <= 0) return;
    this.idleTimer = setTimeout(() => {
      if (!this.running && this.queue.length === 0) this.shutdownTransport();
    }, this.idleShutdownMs);
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }
}

/** Dùng lại kết quả đã có trong cache nếu có, không thì hỏi engine. */
export function searchWithCache(
  engine: StockfishEngine,
  fen: string,
  options: SearchOptions,
): SearchHandle {
  const cached = getCachedEval(fen);
  if (cached) return { promise: Promise.resolve({ ...cached, fen }), cancel: () => {} };
  return engine.search(fen, options);
}
