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
      setError(caught instanceof Error ? caught.message : "An error occurred.");
    } finally {
      setBusyId(null);
      onChanged();
    }
  }

  return (
    <Paper withBorder p="md" radius="md" bg="dark.6">
      <Stack gap="sm">
        <Text fw={600}>Play requests ({stream.playRequests.length})</Text>
        <Select
          label="Invited game time control"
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
            The current game is not finished. You can invite the next person
            after the game ends.
          </Text>
        ) : null}
        {stream.playRequests.length === 0 ? (
          <Text size="sm" c="dimmed">
            No one has requested to play yet.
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
                  Invite
                </Button>
                <Button
                  size="compact-xs"
                  variant="default"
                  disabled={busyId !== null}
                  onClick={() => void answer(request.id, "decline")}
                >
                  Decline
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
      setError(caught instanceof Error ? caught.message : "An error occurred.");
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
          {requested
            ? "Play requested · click to cancel"
            : "Request to play with host"}
        </Button>
        <Text size="xs" c="dimmed">
          {requested
            ? "Wait for the host to invite you. The Join game button will appear on the board. Requests expire after 2 minutes."
            : "The host will choose a viewer to invite into the game."}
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
