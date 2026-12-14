"use client";

import { useEffect, useState } from "react";
import { getEngine } from "./browser";
import { getCachedEval } from "./cache";
import {
  ANALYSIS_PROFILE,
  SearchCancelledError,
  searchWithCache,
} from "./stockfishEngine";
import type { EvalResult } from "./engineTypes";

export interface GameAnalysis {
  /** Phần tử i là kết quả của thế cờ sau i nửa nước (null nếu chưa tính tới). */
  results: (EvalResult | null)[];
  analyzed: number;
  total: number;
  /** Thông báo lỗi (tiếng Anh, hiển thị lên giao diện) nếu không chạy được engine. */
  error: string | null;
}

/**
 * Phân tích tuần tự mọi thế cờ của một ván đã chơi xong. Thế cờ đang xem (`ply`) luôn
 * được ưu tiên, sau đó lan ra các thế cờ gần nó nhất, nên bấm tới đâu thì thanh có số
 * liệu gần như ngay tới đó. Kết quả được cache nên mở lại ván là có sẵn.
 */
export function useGameAnalysis(options: {
  fens: string[];
  ply: number;
  enabled: boolean;
}): GameAnalysis {
  const { fens, ply, enabled } = options;
  const [results, setResults] = useState<(EvalResult | null)[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || fens.length === 0) return;

    let cancelled = false;
    let currentHandle: { cancel: () => void } | null = null;
    const local: (EvalResult | null)[] = fens.map((fen) => getCachedEval(fen));

    /** Thế cờ cần tính kế tiếp: thế đang xem, rồi lan dần ra hai bên. -1 nếu đã xong hết. */
    const pickNext = (): number => {
      const center = Math.min(Math.max(ply, 0), fens.length - 1);
      if (!local[center]) return center;
      for (let distance = 1; distance < fens.length; distance += 1) {
        const forward = center + distance;
        if (forward < fens.length && !local[forward]) return forward;
        const backward = center - distance;
        if (backward >= 0 && !local[backward]) return backward;
      }
      return -1;
    };

    const run = async () => {
      await Promise.resolve(); // tránh setState đồng bộ ngay trong thân effect
      if (cancelled) return;
      setResults([...local]);
      setError(null);

      const engine = getEngine();
      for (;;) {
        if (cancelled) return;
        const index = pickNext();
        if (index < 0) return;
        const handle = searchWithCache(engine, fens[index], {
          ...ANALYSIS_PROFILE,
          onUpdate: (result) => {
            if (cancelled) return;
            local[index] = result;
            setResults([...local]);
          },
        });
        currentHandle = handle;
        try {
          local[index] = await handle.promise;
          if (!cancelled) setResults([...local]);
        } catch (caught) {
          if (cancelled || caught instanceof SearchCancelledError) return;
          setError(
            caught instanceof Error ? caught.message : "The engine failed.",
          );
          return;
        }
      }
    };
    void run();

    return () => {
      cancelled = true;
      currentHandle?.cancel();
    };
  }, [fens, enabled, ply]);

  const active = enabled && fens.length > 0;
  const padded = active ? fens.map((_, i) => results[i] ?? null) : [];
  return {
    results: padded,
    analyzed: padded.filter((result) => result?.completed).length,
    total: active ? fens.length : 0,
    error: active ? error : null,
  };
}
