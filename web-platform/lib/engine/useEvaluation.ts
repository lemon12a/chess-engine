"use client";

import { useEffect, useState } from "react";
import { getEngine } from "./browser";
import { getCachedEval, setCachedEval } from "./cache";
import { positionKey } from "./position";
import { LIVE_PROFILE, SearchCancelledError } from "./stockfishEngine";
import type { EvalResult, EvalScore } from "./types";

// Độ sâu tối thiểu trước khi cho kết quả "đang chạy" lên thanh, để thanh khỏi nhảy
// theo mấy lượt tìm kiếm quá nông ở đầu, và khoảng cách tối thiểu giữa hai lần cập nhật.
const MIN_LIVE_DEPTH = 10;
const MIN_UPDATE_GAP_MS = 150;

export interface LiveEvaluation {
  /** Điểm của thế cờ gần nhất đã có kết quả (có thể thuộc thế cờ trước đó khi đang tính). */
  score: EvalScore | null;
  depth: number;
  bestMove: string | null;
  /** Đang tính thế cờ hiện tại. */
  thinking: boolean;
  /** Thông báo lỗi (tiếng Anh, hiển thị lên giao diện) nếu không chạy được engine. */
  error: string | null;
}

/**
 * Đánh giá MỘT thế cờ đang thay đổi (ván với AI). Mỗi lần `fen` đổi, lượt tìm kiếm cũ bị hủy
 * và lượt mới bắt đầu. Kết quả cũ vẫn được giữ trên thanh cho tới khi có kết quả mới,
 * để thanh trượt mượt từ giá trị này sang giá trị kia thay vì nhấp nháy.
 */
export function useEvaluation(fen: string | null, enabled: boolean): LiveEvaluation {
  const [result, setResult] = useState<EvalResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = fen ? positionKey(fen) : null;

  useEffect(() => {
    if (!enabled || !fen) return;
    if (getCachedEval(fen)) return; // đã có sẵn, phần hiển thị lấy thẳng từ cache

    let lastUpdate = 0;
    const handle = getEngine().search(fen, {
      ...LIVE_PROFILE,
      onUpdate: (update) => {
        const now = performance.now();
        if (update.depth < MIN_LIVE_DEPTH || now - lastUpdate < MIN_UPDATE_GAP_MS) return;
        lastUpdate = now;
        setResult(update);
      },
    });
    handle.promise
      .then((done) => {
        setCachedEval(done);
        setResult(done);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (caught instanceof SearchCancelledError) return;
        setError(caught instanceof Error ? caught.message : "The engine failed.");
      });
    return () => handle.cancel();
  }, [fen, enabled]);

  if (!enabled || !fen || !key) {
    return { score: null, depth: 0, bestMove: null, thinking: false, error: null };
  }

  const cached = getCachedEval(fen);
  const shown = cached ?? result;
  const upToDate = cached !== null || (result?.completed === true && positionKey(result.fen) === key);
  return {
    score: shown?.score ?? null,
    depth: shown?.depth ?? 0,
    bestMove: shown?.bestMove ?? null,
    thinking: !upToDate && error === null,
    error,
  };
}
