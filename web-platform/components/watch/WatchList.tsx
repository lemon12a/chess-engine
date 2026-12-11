"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, Group, Paper, Stack, Text } from "@mantine/core";
import { gameApi } from "@/lib/client/api";
import type { LiveGameSummary } from "@/lib/types/types";

type Player = LiveGameSummary["white"];

function PlayerLine({
  player,
  fallback,
}: {
  player: Player;
  fallback: string;
}) {
  return (
    <Text size="sm" fw={600} truncate>
      {player?.name ?? fallback}{" "}
      <Text span c="dimmed" fw={400}>
        {player?.rating}
      </Text>
    </Text>
  );
}

export function WatchList() {
  const [games, setGames] = useState<LiveGameSummary[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const list = await gameApi.live();
        if (!cancelled) setGames(list);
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

  if (games === null) {
    return (
      <Text size="sm" c="dimmed">
        Loading…
      </Text>
    );
  }
  if (games.length === 0) {
    return (
      <Paper withBorder p="lg" radius="md" bg="dark.6">
        <Text size="sm" c="dimmed">
          No games are currently in progress. New games will appear here as soon as
          they start.
        </Text>
      </Paper>
    );
  }
  return (
    <Stack gap="xs">
      {games.map((game) => (
        <Paper key={game.id} withBorder p="sm" radius="md" bg="dark.6">
          <Group justify="space-between" wrap="nowrap">
            <Stack gap={2} style={{ minWidth: 0 }}>
              <PlayerLine player={game.white} fallback="White" />
              <PlayerLine player={game.black} fallback="Black" />
              <Group gap={6}>
                <Badge variant="light" size="sm">
                  {game.timeControl}
                </Badge>
                <Badge
                  variant="light"
                  size="sm"
                  color={game.rated ? "brand" : "gray"}
                >
                  {game.rated ? "Rated" : "Casual"}
                </Badge>
                <Text size="xs" c="dimmed">
                  {Math.ceil(game.plyCount / 2)} moves
                </Text>
              </Group>
            </Stack>
            <Button
              component={Link}
              href={`/game/${game.id}`}
              size="xs"
              variant="light"
            >
              Xem
            </Button>
          </Group>
        </Paper>
      ))}
    </Stack>
  );
}
