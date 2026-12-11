"use client";

import { useState } from "react";
import {
  Alert,
  Button,
  Group,
  Paper,
  Select,
  Stack,
  Text,
} from "@mantine/core";
import { ensureSession } from "@/lib/auth-client";
import { liveApi } from "@/lib/client/api";
import type { StreamView } from "@/lib/types/streamTypes";
import {
  DEFAULT_TIME_CONTROL_ID,
  TIME_CONTROLS,
} from "@/lib/chess/timeControls";

interface PanelProps {
  stream: StreamView;
  /** Hỏi server ngay để giao diện cập nhật. */
  onChanged: () => void;
}

/** Dành cho host: danh sách người xin chơi, mời hoặc từ chối. */
export function HostRequests({ stream, onChanged }: PanelProps) {
  const [timeControlId, setTimeControlId] = useState(DEFAULT_TIME_CONTROL_ID);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gameRunning =
    stream.currentGameStatus === "waiting" ||
    stream.currentGameStatus === "ongoing";

  async function answer(requestId: string, action: "accept" | "decline") {
    setBusyId(requestId);
    setError(null);
    try {
      await liveApi.answerPlay(stream.id, requestId, { action, timeControlId });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Có lỗi xảy ra.");
    } finally {
      setBusyId(null);
      onChanged();
    }
  }

  return (
    <Paper withBorder p="md" radius="md" bg="dark.6">
      <Stack gap="sm">
        <Text fw={600}>Yêu cầu chơi ({stream.playRequests.length})</Text>
        <Select
          label="Thể thức ván mời"
          value={timeControlId}
          allowDeselect={false}
          onChange={(value) => value && setTimeControlId(value)}
          data={TIME_CONTROLS.map((tc) => ({
            value: tc.id,
            label: `${tc.label} · ${tc.kind}`,
          }))}
        />
        {gameRunning ? (
          <Text size="xs" c="dimmed">
            Ván hiện tại chưa kết thúc. Bạn có thể mời người tiếp theo sau khi
            ván xong.
          </Text>
        ) : null}
        {stream.playRequests.length === 0 ? (
          <Text size="sm" c="dimmed">
            Chưa có ai xin chơi.
          </Text>
        ) : (
          stream.playRequests.map((request) => (
            <Group key={request.id} justify="space-between" wrap="nowrap">
              <Text size="sm" truncate>
                {request.name}{" "}
                <Text span c="dimmed">
                  {request.rating}
                </Text>
              </Text>
              <Group gap={6} wrap="nowrap">
                <Button
                  size="compact-xs"
                  loading={busyId === request.id}
                  disabled={gameRunning || busyId !== null}
                  onClick={() => void answer(request.id, "accept")}
                >
                  Mời
                </Button>
                <Button
                  size="compact-xs"
                  variant="default"
                  disabled={busyId !== null}
                  onClick={() => void answer(request.id, "decline")}
                >
                  Từ chối
                </Button>
              </Group>
            </Group>
          ))
        )}
        {error ? (
          <Alert
            color="red"
            variant="light"
            p="xs"
            withCloseButton
            onClose={() => setError(null)}
          >
            {error}
          </Alert>
        ) : null}
      </Stack>
    </Paper>
  );
}

/** Dành cho người xem: xin chơi hoặc hủy yêu cầu. */
export function RequestPlayButton({ stream, onChanged }: PanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requested = stream.viewer.requested;

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      if (requested) {
        await liveApi.cancelPlay(stream.id);
      } else {
        await ensureSession(); // khách được tạo tài khoản tạm đúng lúc bấm
        await liveApi.requestPlay(stream.id);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Có lỗi xảy ra.");
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  return (
    <Paper withBorder p="md" radius="md" bg="dark.6">
      <Stack gap="xs">
        <Button
          variant={requested ? "default" : "filled"}
          loading={busy}
          onClick={() => void toggle()}
        >
          {requested ? "Đã xin chơi · bấm để hủy" : "Xin chơi với host"}
        </Button>
        <Text size="xs" c="dimmed">
          {requested
            ? "Chờ host mời. Khi được mời, nút Tham gia ván sẽ hiện ở bàn cờ. Yêu cầu hết hạn sau 2 phút."
            : "Host sẽ chọn một người xem để mời vào ván."}
        </Text>
        {error ? (
          <Alert
            color="red"
            variant="light"
            p="xs"
            withCloseButton
            onClose={() => setError(null)}
          >
            {error}
          </Alert>
        ) : null}
      </Stack>
    </Paper>
  );
}
