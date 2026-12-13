"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Group,
  Paper,
  ScrollArea,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { ensureSession } from "@/lib/auth-client";
import { liveApi } from "@/lib/client/api";
import { STREAM_CHAT_MAX } from "@/lib/chess/constants";
import type { StreamMessage } from "@/lib/types/streamTypes";

const POLL_MS = 1500;
const MAX_KEPT = 200;

export function StreamChat({
  streamId,
  live,
}: {
  streamId: string;
  live: boolean;
}) {
  const [messages, setMessages] = useState<StreamMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastIdRef = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true); // đang ở cuối khung chat thì tự cuộn theo tin mới

  const append = useCallback((incoming: StreamMessage[]) => {
    if (incoming.length === 0) return;
    setMessages((previous) => {
      const known = new Set(previous.map((message) => message.id));
      const fresh = incoming.filter((message) => !known.has(message.id));
      if (fresh.length === 0) return previous;
      return [...previous, ...fresh]
        .sort((a, b) => a.id - b.id)
        .slice(-MAX_KEPT);
    });
    lastIdRef.current = Math.max(
      lastIdRef.current,
      ...incoming.map((message) => message.id),
    );
  }, []);

  // Hỏi "các tin sau id cuối". Phòng đã đóng thì chỉ tải một lần.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    async function load() {
      try {
        const list = await liveApi.messages(
          streamId,
          lastIdRef.current,
          controller.signal,
        );
        if (!cancelled) append(list);
      } catch {
        // lần sau thử lại
      }
      if (!cancelled && live) timer = setTimeout(() => void load(), POLL_MS);
    }
    void load();
    return () => {
      cancelled = true;
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [streamId, live, append]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (viewport && stickRef.current)
      viewport.scrollTop = viewport.scrollHeight;
  }, [messages]);

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      await ensureSession(); // khách được tạo tài khoản tạm đúng lúc bấm gửi
      append([await liveApi.send(streamId, body)]);
      setText("");
      stickRef.current = true;
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not send the message.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Paper withBorder radius="md" bg="dark.6">
      <Text size="sm" fw={600} px="md" pt="sm" pb={4}>
        Chat
      </Text>
      <ScrollArea
        h={320}
        viewportRef={viewportRef}
        px="md"
        onScrollPositionChange={({ y }) => {
          const viewport = viewportRef.current;
          if (viewport) {
            stickRef.current =
              viewport.scrollHeight - viewport.clientHeight - y < 40;
          }
        }}
      >
        {messages.length === 0 ? (
          <Text size="sm" c="dimmed">
            No messages yet.
          </Text>
        ) : (
          <Stack gap={4} pb="xs">
            {messages.map((message) => (
              <Text
                key={message.id}
                size="sm"
                style={{ overflowWrap: "anywhere" }}
              >
                <Text span fw={700} c={message.isHost ? "brand.4" : "dimmed"}>
                  {message.authorName}
                  {message.isHost ? " (host)" : ""}:
                </Text>{" "}
                {message.body}
              </Text>
            ))}
          </Stack>
        )}
      </ScrollArea>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Stack gap={6} p="sm">
          <Group gap="xs" wrap="nowrap" align="flex-start">
            <TextInput
              style={{ flex: 1 }}
              placeholder={live ? "Enter a message…" : "Room has ended"}
              value={text}
              maxLength={STREAM_CHAT_MAX}
              disabled={!live}
              onChange={(event) => setText(event.currentTarget.value)}
            />
            <Button
              type="submit"
              loading={busy}
              disabled={!live || text.trim().length === 0}
            >
              Send
            </Button>
          </Group>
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
      </form>
    </Paper>
  );
}
