import type { HistoryFilter, HistoryPage } from "../types/historyTypes";
import type {
  StreamMessage,
  StreamSummary,
  StreamView,
} from "../types/streamTypes";
import type {
  GameView,
  LiveGameSummary,
  MatchStatus,
  MeInfo,
  OpenChallenge,
} from "../types/types";

// Code chạy trong trình duyệt: chỉ import kiểu, không import gì của server.

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public data?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new ApiError("network", "Network connection lost.", 0);
  }
  const body = (await response.json().catch(() => null)) as
    | (T & { error?: { code?: string; message?: string } })
    | null;
  if (!response.ok) {
    const failure = body?.error;
    throw new ApiError(
      failure?.code ?? "unknown",
      failure?.message ?? "An error occurred. Please try again.",
      response.status,
      failure as Record<string, unknown> | undefined,
    );
  }
  return body as T;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });

export interface SiteStats {
  games: number;
  playing: number;
  searching: number;
  streams: number;
}

export const gameApi = {
  view: async (id: string, signal?: AbortSignal) =>
    (await request<{ game: GameView }>(`/api/games/${id}`, { signal })).game,
  create: async (body: {
    timeControlId: string;
    color: "w" | "b" | "random";
    rated: boolean;
    isPublic: boolean;
  }) => (await post<{ id: string }>("/api/games", body)).id,
  join: async (id: string) =>
    (await post<{ game: GameView }>(`/api/games/${id}/join`)).game,
  move: async (
    id: string,
    body: { from: string; to: string; promotion?: string; expectedPly: number },
  ) => (await post<{ game: GameView }>(`/api/games/${id}/move`, body)).game,
  resign: async (id: string) =>
    (await post<{ game: GameView }>(`/api/games/${id}/resign`)).game,
  draw: async (id: string, action: "offer" | "accept" | "decline") =>
    (await post<{ game: GameView }>(`/api/games/${id}/draw`, { action })).game,
  openChallenges: async () =>
    (await request<{ challenges: OpenChallenge[] }>("/api/games")).challenges,
  live: async (signal?: AbortSignal) =>
    (await request<{ games: LiveGameSummary[] }>("/api/watch", { signal }))
      .games,
  me: () => request<MeInfo>("/api/me"),
  stats: () => request<SiteStats>("/api/stats"),
};

export const matchApi = {
  join: (timeControlId: string) =>
    post<MatchStatus>("/api/matchmaking", { timeControlId }),
  status: () => request<MatchStatus>("/api/matchmaking"),
  leave: () => request<{ ok: true }>("/api/matchmaking", { method: "DELETE" }),
};

export interface AiGameSaved {
  id: string;
  status: "ongoing" | "finished";
  result: "white" | "black" | "draw" | "aborted" | null;
  reason: string | null;
  plyCount: number;
}

/** Lưu lịch sử ván đấu với AI (ván này chạy ở trình duyệt nên phải gửi lên để lưu). */
export const aiGameApi = {
  create: async (body: { humanColor: "w" | "b"; levelId: string }) =>
    (await post<{ id: string }>("/api/ai-games", body)).id,
  save: async (id: string, body: { sans: string[]; resigned?: boolean }) =>
    (
      await request<{ game: AiGameSaved }>(`/api/ai-games/${id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      })
    ).game,
};

export const historyApi = {
  list: (filter: HistoryFilter, offset: number, signal?: AbortSignal) =>
    request<HistoryPage>(`/api/history?type=${filter}&offset=${offset}`, {
      signal,
    }),
};

export const liveApi = {
  list: async (signal?: AbortSignal) =>
    (await request<{ streams: StreamSummary[] }>("/api/streams", { signal }))
      .streams,
  create: async (body: { title: string; delayMs: number; rated: boolean }) =>
    (await post<{ id: string }>("/api/streams", body)).id,
  end: async (id: string) => {
    await post<{ ok: true }>(`/api/streams/${id}/end`);
  },
  view: async (id: string, viewerKey: string, signal?: AbortSignal) =>
    (
      await request<{ stream: StreamView }>(
        `/api/streams/${id}?vk=${encodeURIComponent(viewerKey)}`,
        { signal },
      )
    ).stream,
  messages: async (id: string, after: number, signal?: AbortSignal) =>
    (
      await request<{ messages: StreamMessage[] }>(
        `/api/streams/${id}/messages?after=${after}`,
        { signal },
      )
    ).messages,
  send: async (id: string, body: string) =>
    (
      await post<{ message: StreamMessage }>(`/api/streams/${id}/messages`, {
        body,
      })
    ).message,
  requestPlay: async (id: string) => {
    await post<{ ok: true }>(`/api/streams/${id}/play-requests`);
  },
  cancelPlay: async (id: string) => {
    await request<{ ok: true }>(`/api/streams/${id}/play-requests`, {
      method: "DELETE",
    });
  },
  answerPlay: async (
    id: string,
    requestId: string,
    body: { action: "accept" | "decline"; timeControlId?: string },
  ) =>
    (
      await post<{ gameId: string | null }>(
        `/api/streams/${id}/play-requests/${requestId}`,
        body,
      )
    ).gameId,
};

export const profileApi = {
  update: async (body: { name?: string; image?: string | null }) =>
    (
      await request<{
        user: { id: string; name: string; image: string | null };
      }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify(body),
      })
    ).user,
};
