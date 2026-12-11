"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, liveApi } from "./api";
import type { StreamView } from "../types/streamTypes";

const POLL_MS = 2000;
const VIEWER_KEY = "live-viewer-key";

/** Mã ngẫu nhiên cho mỗi tab, để server đếm người xem mà không cần đăng nhập. */
function getViewerKey(): string {
  try {
    const saved = sessionStorage.getItem(VIEWER_KEY);
    if (saved) return saved;
    const created = crypto.randomUUID();
    sessionStorage.setItem(VIEWER_KEY, created);
    return created;
  } catch {
    return `anon-${Math.random().toString(36).slice(2, 12)}`;
  }
}

interface State {
  stream: StreamView | null;
  error: string | null;
  notFound: boolean;
}

export function useStreamView(streamId: string) {
  const [state, setState] = useState<State>({
    stream: null,
    error: null,
    notFound: false,
  });
  const streamRef = useRef<StreamView | null>(null);
  const pollNowRef = useRef<() => void>(() => {});

  const apply = useCallback((stream: StreamView) => {
    const current = streamRef.current;
    // Bỏ qua phản hồi cũ đến muộn.
    if (current && stream.serverNowMs < current.serverNowMs) return;
    streamRef.current = stream;
    setState({ stream, error: null, notFound: false });
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const viewerKey = getViewerKey();

    function schedule() {
      if (cancelled) return;
      if (streamRef.current?.status === "ended") return;
      timer = setTimeout(() => void poll(), POLL_MS);
    }

    async function poll() {
      if (inFlight || cancelled) return;
      inFlight = true;
      if (timer) clearTimeout(timer);
      try {
        const stream = await liveApi.view(
          streamId,
          viewerKey,
          controller.signal,
        );
        if (cancelled) return;
        apply(stream);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 404) {
          setState((previous) => ({ ...previous, notFound: true }));
          return;
        }
        setState((previous) => ({
          ...previous,
          error: error instanceof Error ? error.message : "An error occurred.",
        }));
      } finally {
        inFlight = false;
      }
      schedule();
    }

    pollNowRef.current = () => void poll();
    void poll();
    return () => {
      cancelled = true;
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [streamId, apply]);

  /** Hỏi server ngay (ví dụ sau khi host vừa bấm một nút). */
  const refresh = useCallback(() => pollNowRef.current(), []);

  return { ...state, refresh };
}
