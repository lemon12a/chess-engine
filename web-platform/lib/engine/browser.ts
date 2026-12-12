import { StockfishEngine, type EngineTransport } from "./stockfishEngine";

// Phần duy nhất của thư viện engine dùng tới API trình duyệt (Web Worker).
// File engine được scripts/copy-stockfish.mjs chép từ node_modules vào public/stockfish/.
const ENGINE_URL = "/stockfish/stockfish.js";

function createWorkerTransport(): EngineTransport {
  const worker = new Worker(ENGINE_URL);
  return {
    send: (command) => worker.postMessage(command),
    setHandlers: ({ onLine, onError }) => {
      worker.onmessage = (event: MessageEvent) => {
        if (typeof event.data === "string") onLine(event.data);
      };
      worker.onerror = (event: ErrorEvent) => {
        onError(event.message || "Failed to load the engine file.");
      };
    },
    terminate: () => worker.terminate(),
  };
}

let engine: StockfishEngine | null = null;

/** Engine dùng chung cho cả tab (tạo lười: chỉ tải file engine khi thật sự cần). */
export function getEngine(): StockfishEngine {
  engine ??= new StockfishEngine(createWorkerTransport);
  return engine;
}
