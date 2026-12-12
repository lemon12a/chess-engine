import { positionKey } from "./position";
import type { EvalResult } from "./types";

// Cache trong bộ nhớ của tab: quay lại thế cờ đã phân tích thì hiện ngay, không hỏi lại engine.
// Chỉ lưu kết quả đã chạy xong (completed), không lưu kết quả bị hủy giữa chừng.

const MAX_ENTRIES = 3000;
const cache = new Map<string, EvalResult>();

export function getCachedEval(fen: string): EvalResult | null {
  return cache.get(positionKey(fen)) ?? null;
}

export function setCachedEval(result: EvalResult): void {
  if (!result.completed) return;
  const key = positionKey(result.fen);
  cache.delete(key); // đưa lên cuối để thứ tự Map phản ánh độ mới
  cache.set(key, result);
  if (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

export function clearEvalCache(): void {
  cache.clear();
}
