"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import { Badge, Button, Group, Paper, Stack, Text } from "@mantine/core";
import { BoardGrid } from "@/components/board/BoardGrid";
import { gameApi } from "@/lib/client/api";
import { replay } from "@/lib/chess/rules";
import { findKingSquare } from "@/lib/chess/board";
import type { GameView } from "@/lib/types/types";

const POLL_MS = 2500;

export function FeaturedBoard() {
  const [view, setView] = useState<GameView | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let currentId: string | null = null;

    async function tick() {
      try {
        if (!currentId) {
          const list = await gameApi.live();
          // Ưu tiên ván đã đi vài nước (list đã sắp theo Elo trung bình).
          const pick = list.find((g) => g.plyCount > 0) ?? list[0];
          currentId = pick?.id ?? null;
          if (!pick && !cancelled) setView(null);
        }
        if (currentId) {
          const next = await gameApi.view(currentId);
          if (cancelled) return;
          if (next.status !== "ongoing") currentId = null; // lần sau chọn ván khác
          setView(next);
        }
      } catch {
        currentId = null;
      }
      if (!cancelled) timer = setTimeout(() => void tick(), POLL_MS);
    }

    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const chess = useMemo(() => {
    if (!view) return new Chess();
    try {
      return replay(view.sans);
    } catch {
      return new Chess();
    }
  }, [view]);

  const board = chess.board();
  const last = chess.history({ verbose: true }).at(-1);
  const checked = chess.isCheck() ? findKingSquare(board, chess.turn()) : null;

  return (
    <Paper withBorder p="md" radius="md" bg="dark.6">
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap">
          <Text fw={700}>{view ? "Game in progress" : "Ready to play"}</Text>
          {view ? (
            <Group gap={6}>
              <Badge variant="light">{view.timeControl.label}</Badge>
              <Badge color="red" variant="filled" size="sm">
                LIVE
              </Badge>
            </Group>
          ) : null}
        </Group>

        {view?.black ? (
          <Text size="sm" truncate>
            {view.black.name}{" "}
            <Text span c="dimmed">
              {view.black.rating}
            </Text>
          </Text>
        ) : null}

        <BoardGrid
          board={board}
          flipped={false}
          selected={null}
          legalTargets={[]}
          lastMove={last ? { from: last.from, to: last.to } : undefined}
          checkedKingSquare={checked}
          clickable={false}
          onSquareClick={() => {}}
        />

        {view?.white ? (
          <Text size="sm" truncate>
            {view.white.name}{" "}
            <Text span c="dimmed">
              {view.white.rating}
            </Text>
          </Text>
        ) : (
          <Text size="sm" c="dimmed" ta="center">
            No game is being played right now. Start one and it will show up
            here.
          </Text>
        )}

        {view ? (
          <Button component={Link} href={`/game/${view.id}`} variant="light">
            Watch this game
          </Button>
        ) : null}
      </Stack>
    </Paper>
  );
}
