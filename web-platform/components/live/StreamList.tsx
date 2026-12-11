"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, Group, Paper, Stack, Text } from "@mantine/core";
import { liveApi } from "@/lib/client/api";
import type { StreamSummary } from "@/lib/types/streamTypes";

export function StreamList() {
  const [streams, setStreams] = useState<StreamSummary[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const list = await liveApi.list();
        if (!cancelled) setStreams(list);
      } catch {
        // lần sau thử lại
      }
      if (!cancelled) timer = setTimeout(() => void load(), 5000);
    }
    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (streams === null) {
    return (
      <Text size="sm" c="dimmed">
        Loading…
      </Text>
    );
  }
  if (streams.length === 0) {
    return (
      <Paper withBorder p="lg" radius="md" bg="dark.6">
        <Text size="sm" c="dimmed">
          No livestream rooms yet. Be the first to start one.
        </Text>
      </Paper>
    );
  }
  return (
    <Stack gap="xs">
      {streams.map((stream) => (
        <Paper key={stream.id} withBorder p="sm" radius="md" bg="dark.6">
          <Group justify="space-between" wrap="nowrap">
            <Stack gap={2} style={{ minWidth: 0 }}>
              <Text size="sm" fw={700} truncate>
                {stream.title}
              </Text>
              <Text size="sm" truncate>
                {stream.host.name}{" "}
                <Text span c="dimmed">
                  {stream.host.rating}
                </Text>
              </Text>
              <Group gap={6}>
                <Badge
                  variant="light"
                  size="sm"
                  color={stream.rated ? "brand" : "gray"}
                >
                  {stream.rated ? "Rated" : "Casual"}
                </Badge>
                <Badge variant="light" size="sm">
                  Delay {Math.round(stream.delayMs / 1000)} seconds
                </Badge>
                <Badge variant="light" size="sm" color="blue">
                  {stream.viewerCount} watching
                </Badge>
              </Group>
            </Stack>
            <Button
              component={Link}
              href={`/live/${stream.id}`}
              size="xs"
              variant="light"
            >
              Watch
            </Button>
          </Group>
        </Paper>
      ))}
    </Stack>
  );
}
