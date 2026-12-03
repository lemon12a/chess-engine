export interface StreamHost {
  id: string;
  name: string;
  rating: number;
}

export interface StreamSummary {
  id: string;
  title: string;
  host: StreamHost;
  rated: boolean;
  /** Khán giả thấy ván trễ chừng này. */
  delayMs: number;
  currentGameId: string | null;
  startedAtMs: number;
}

export interface StreamView extends StreamSummary {
  status: "live" | "ended";
  /** false khi host đã im lặng quá STREAM_HOST_FRESH_MS. */
  hostOnline: boolean;
  serverNowMs: number;
  viewer: { userId: string | null; isHost: boolean };
}