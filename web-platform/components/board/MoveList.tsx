"use client";

import { useEffect, useRef } from "react";
import type { PieceSymbol } from "chess.js";
import { Box, Group, Paper, ScrollArea, Stack, Text } from "@mantine/core";
import { pieceSrc } from "@/lib/pieces";

const KEYFRAMES = `
@keyframes move-row-in {
  from { opacity: 0; transform: translateY(6px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes move-cell-pop {
  0%   { background: var(--mantine-color-brand-6); }
  100% { background: var(--mantine-color-dark-4); }
}`;

const FIGURINE: Record<string, PieceSymbol> = {
  K: "k",
  Q: "q",
  R: "r",
  B: "b",
  N: "n",
};

function MoveCell({
  san,
  color,
  active,
  onClick,
}: {
  san?: string;
  color: "w" | "b";
  active: boolean;
  onClick?: () => void;
}) {
  const clickable = Boolean(onClick && san);
  const piece = san ? FIGURINE[san[0]] : undefined;
  const label = piece ? san!.slice(1) : san;
  const isCapture = san?.includes("x");
  const isMate = san?.endsWith("#");
  const isCheck = san?.endsWith("+");

  return (
    <Group
      gap={4}
      wrap="nowrap"
      px={6}
      py={3}
      data-active={active || undefined}
      role={clickable ? "button" : undefined}
      onClick={clickable ? onClick : undefined}
      style={{
        borderRadius: 4,
        background: active ? "var(--mantine-color-dark-4)" : undefined,
        cursor: clickable ? "pointer" : undefined,
        transition: "background 120ms",
        // Plays whenever this cell becomes the active one (new move or selection).
        animation: active ? "move-cell-pop 600ms ease-out" : undefined,
      }}
    >
      {piece ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={pieceSrc(color, piece)} alt="" width={16} height={16} />
      ) : null}
      <Text
        size="sm"
        fw={active ? 700 : 400}
        c={
          isMate
            ? "red.4"
            : isCheck
              ? "yellow.4"
              : isCapture
                ? "orange.3"
                : undefined
        }
      >
        {label ?? ""}
      </Text>
    </Group>
  );
}

interface MoveListProps {
  /** SAN moves in order (White, Black, White, ...). */
  sans: string[];
  /** Half-move currently shown on the board (0..sans.length). Defaults to the last move. */
  activePly?: number;
  /** When given, every move is clickable and receives the half-move to show (1..sans.length). */
  onSelect?: (ply: number) => void;
}

export function MoveList({ sans, activePly, onSelect }: MoveListProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const shownPly = activePly ?? sans.length;
  // Keep the active move in view (new move, undo, arrow keys).
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const cell = viewport.querySelector<HTMLElement>('[data-active="true"]');
    if (!cell) {
      viewport.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const cellBox = cell.getBoundingClientRect();
    const viewBox = viewport.getBoundingClientRect();
    if (cellBox.top < viewBox.top)
      viewport.scrollBy({
        top: cellBox.top - viewBox.top - 4,
        behavior: "smooth",
      });
    else if (cellBox.bottom > viewBox.bottom)
      viewport.scrollBy({
        top: cellBox.bottom - viewBox.bottom + 4,
        behavior: "smooth",
      });
  }, [shownPly, sans.length]);

  const pairs: { num: number; white?: string; black?: string }[] = [];
  sans.forEach((san, index) => {
    if (index % 2 === 0) pairs.push({ num: index / 2 + 1, white: san });
    else pairs[pairs.length - 1].black = san;
  });
  const activeIndex = shownPly - 1;

  return (
    <Paper withBorder radius="md" bg="dark.6">
      <style>{KEYFRAMES}</style>
      <Text size="sm" fw={600} px="md" pt="sm" pb={4}>
        Move list
      </Text>
      <ScrollArea h={240} viewportRef={viewportRef} px="md" pb="sm">
        {pairs.length === 0 ? (
          <Text size="sm" c="dimmed">
            No moves yet
          </Text>
        ) : (
          <Stack gap={2}>
            {pairs.map((pair, index) => {
              const whitePly = index * 2 + 1;
              return (
                <Box
                  key={pair.num}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "36px 1fr 1fr",
                    gap: 4,
                    alignItems: "center",
                    // Rows are keyed by move number, so only newly added rows mount and animate.
                    animation: "move-row-in 220ms ease-out",
                  }}
                >
                  <Text size="xs" c="dimmed">
                    {pair.num}.
                  </Text>
                  <MoveCell
                    san={pair.white}
                    color="w"
                    active={activeIndex === index * 2}
                    onClick={onSelect ? () => onSelect(whitePly) : undefined}
                  />
                  <MoveCell
                    san={pair.black}
                    color="b"
                    active={activeIndex === index * 2 + 1}
                    onClick={
                      onSelect ? () => onSelect(whitePly + 1) : undefined
                    }
                  />
                </Box>
              );
            })}
          </Stack>
        )}
      </ScrollArea>
    </Paper>
  );
}
