import type { GameStatus } from "../types/types";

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
  viewerCount: number;
}

export interface StreamView extends StreamSummary {
  status: "live" | "ended";
  /** false khi host đã im lặng quá STREAM_HOST_FRESH_MS. */
  hostOnline: boolean;
  /** Trạng thái ván hiện tại của phòng (null nếu chưa có ván nào). */
  currentGameStatus: GameStatus | null;
  serverNowMs: number;
  /** `requested`: người xem này có yêu cầu xin chơi đang chờ. */
  viewer: { userId: string | null; isHost: boolean; requested: boolean };
  /** Yêu cầu đang chờ; chỉ host thấy, người khác nhận mảng rỗng. */
  playRequests: StreamPlayRequest[];
}

export interface StreamMessage {
  id: number;
  /** null nếu tài khoản (khách) đã bị xoá; vẫn còn tên lúc gửi. */
  userId: string | null;
  authorName: string;
  body: string;
  createdAtMs: number;
  isHost: boolean;
}

export interface StreamPlayRequest {
  id: string;
  userId: string;
  name: string;
  rating: number;
  isGuest: boolean;
  createdAtMs: number;
}
