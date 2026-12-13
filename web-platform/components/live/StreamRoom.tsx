"use client";
import { StreamChat } from "@/components/live/StreamChat";
import {
  HostRequests,
  RequestPlayButton,
} from "@/components/live/PlayRequests";
import Link from "next/link";
import { useState } from "react";
import {
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { GameRoom } from "@/components/game/GameRoom";
import { liveApi } from "@/lib/client/api";
import { useStreamView } from "@/lib/client/useStreamView";

export function StreamRoom({ streamId }: { streamId: string }) {
  const { stream, error, notFound, refresh } = useStreamView(streamId);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function endRoom() {
    setEnding(true);
    setActionError(null);
    try {
      await liveApi.end(streamId);
      refresh();
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "An error occurred.",
      );
    } finally {
      setEnding(false);
    }
  }

  if (notFound) {
    return (
      <Alert color="red" variant="light" title="Livestream room not found">
        <Text size="sm" mb="xs">
          The link may be invalid or the room may have been removed.
        </Text>
        <Button component={Link} href="/watch" size="xs" variant="default">
          Back to list
        </Button>
      </Alert>
    );
  }
  if (!stream) {
    return error ? (
      <Alert color="red" variant="light" title="Could not load the room">
        <Text size="sm">{error}</Text>
      </Alert>
    ) : (
      <Group justify="center" py={80}>
        <Loader size="sm" />
      </Group>
    );
  }

  const live = stream.status === "live";

  // ---- Khu vực ván cờ ----
  let gameArea;
  if (!live) {
    gameArea = (
      <Alert color="gray" variant="light" title="Room has ended">
        <Button component={Link} href="/watch" size="xs" mt="xs">
          Back to list
        </Button>
      </Alert>
    );
  } else if (!stream.currentGameId || stream.currentGameStatus === "aborted") {
    gameArea = (
      <Paper withBorder p="xl" radius="md" bg="dark.6">
        <Text size="sm" c="dimmed" ta="center">
          No game has started in this room yet. It will appear here once it
          begins.
        </Text>
      </Paper>
    );
  } else {
    // key: đổi ván thì dựng lại toàn bộ trạng thái bàn cờ
    gameArea = (
      <GameRoom key={stream.currentGameId} gameId={stream.currentGameId} />
    );
  }

  // Cột bên phải: yêu cầu chơi (host thấy danh sách, người xem thấy nút xin) và chat.
  // Khi ván mời đang chờ thì ẩn nút xin chơi; người được mời bấm "Tham gia ván" ở bàn cờ.
  const sidebar = (
    <Stack gap="sm" style={{ flex: "1 1 300px", maxWidth: 360, minWidth: 0 }}>
      {live ? (
        stream.viewer.isHost ? (
          <HostRequests stream={stream} onChanged={refresh} />
        ) : stream.currentGameStatus !== "waiting" ? (
          <RequestPlayButton stream={stream} onChanged={refresh} />
        ) : null
      ) : null}
      <StreamChat streamId={stream.id} live={live} />
    </Stack>
  );

  return (
    <Stack gap="md">
      <Paper withBorder p="md" radius="md" bg="dark.6">
        <Group justify="space-between" wrap="wrap" gap="sm">
          <Stack gap={4} style={{ minWidth: 0 }}>
            <Group gap="xs" wrap="nowrap">
              <Title order={3} lineClamp={1}>
                {stream.title}
              </Title>
              {live ? (
                <Badge color="red" variant="filled" size="sm">
                  LIVE
                </Badge>
              ) : (
                <Badge color="gray" variant="light" size="sm">
                  Ended
                </Badge>
              )}
            </Group>
            <Text size="sm" c="dimmed">
              Host:{" "}
              <Text span fw={600} c="dark.0">
                {stream.host.name}
              </Text>{" "}
              · {stream.host.rating} Elo
            </Text>
            <Group gap={6}>
              <Badge variant="light" color={stream.rated ? "brand" : "gray"}>
                {stream.rated ? "Rated" : "Casual"}
              </Badge>
              <Badge variant="light">
                Delay {Math.round(stream.delayMs / 1000)} seconds
              </Badge>
              <Badge variant="light" color="blue">
                {stream.viewerCount} watching
              </Badge>
            </Group>
          </Stack>
          {stream.viewer.isHost && live ? (
            <Button
              variant="light"
              color="red"
              loading={ending}
              onClick={() => {
                if (!confirmEnd) {
                  setConfirmEnd(true);
                  return;
                }
                setConfirmEnd(false);
                void endRoom();
              }}
              onBlur={() => setConfirmEnd(false)}
            >
              {confirmEnd ? "Click again" : "End room"}
            </Button>
          ) : null}
        </Group>
      </Paper>

      {live && !stream.hostOnline ? (
        <Alert color="yellow" variant="light" title="Host disconnected">
          <Text size="sm">
            The room will close if the host does not return.
          </Text>
        </Alert>
      ) : null}
      {actionError ? (
        <Alert
          color="red"
          variant="light"
          withCloseButton
          onClose={() => setActionError(null)}
        >
          {actionError}
        </Alert>
      ) : null}

      <Box
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 24,
          alignItems: "flex-start",
        }}
      >
        <Box style={{ flex: "1 1 640px", minWidth: 0 }}>{gameArea}</Box>
        {sidebar}
      </Box>
    </Stack>
  );
}
