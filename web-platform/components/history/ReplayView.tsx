"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import { useClipboard, useLocalStorage } from "@mantine/hooks";
import {
  Anchor,
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Stack,
  Switch,
  Text,
} from "@mantine/core";
import { BoardGrid } from "@/components/board/BoardGrid";
import { EvalBar } from "@/components/board/EvalBar";
import { MoveList } from "@/components/board/MoveList";
import { PlayerBar } from "@/components/board/PlayerBar";
import { findKingSquare } from "@/lib/chess/board";
import { analyzeMaterial } from "@/lib/chess/material";
import { fensFromSans } from "@/lib/engine/position";
import { useGameAnalysis } from "@/lib/engine/useGameAnalysis";
import {
  REASON_LABEL,
  formatPlayedAt,
  signed,
} from "@/lib/client/historyLabels";
import type { ReplayData } from "@/lib/types/historyTypes";
import { replay } from "@/lib/chess/rules";

function resultTitle(data: ReplayData): string {
  if (data.status === "ongoing") return "Unfinished game";
  if (data.status === "aborted" || data.result === "aborted")
    return "Game aborted";
  if (data.result === "draw") return "Draw";
  const winner = data.result === "white" ? "w" : "b";
  if (data.myColor) return winner === data.myColor ? "You won" : "You lost";
  return winner === "w" ? "White won" : "Black won";
}

function safeReplay(sans: string[]): Chess {
  try {
    return replay(sans);
  } catch {
    return new Chess();
  }
}

export function ReplayView({ data }: { data: ReplayData }) {
  const total = data.sans.length;
  const [ply, setPly] = useState(total); // mở ra ở thế cờ cuối cùng
  const [flipped, setFlipped] = useState(data.myColor === "b");
  const clipboard = useClipboard({ timeout: 2000 });

  // Thanh đánh giá: bật sẵn ở trang xem lại, nhớ lựa chọn của người dùng.
  const [evalEnabled, setEvalEnabled] = useLocalStorage<boolean>({
    key: "chess.evalBar.replay",
    defaultValue: true,
  });
  const fens = useMemo(() => fensFromSans(data.sans), [data.sans]);
  const analysis = useGameAnalysis({ fens, ply, enabled: evalEnabled });
  const currentEval = analysis.results[ply] ?? null;

  // ← → chuyển nước, Home/End về đầu/cuối.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (["INPUT", "TEXTAREA"].includes(target.tagName) ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "ArrowLeft") setPly((value) => Math.max(0, value - 1));
      else if (event.key === "ArrowRight")
        setPly((value) => Math.min(total, value + 1));
      else if (event.key === "Home") setPly(0);
      else if (event.key === "End") setPly(total);
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [total]);

  const chess = useMemo(
    () => safeReplay(data.sans.slice(0, ply)),
    [data.sans, ply],
  );
  const board = chess.board();
  const verboseHistory = chess.history({ verbose: true });
  const lastVerbose = verboseHistory.at(-1);
  const lastMove = lastVerbose
    ? { from: lastVerbose.from, to: lastVerbose.to }
    : undefined;
  const checkedKingSquare = chess.isCheck()
    ? findKingSquare(board, chess.turn())
    : null;
  const material = analyzeMaterial(board, verboseHistory);

  const topColor = flipped ? "w" : "b";
  const bottomColor = flipped ? "b" : "w";

  function renderBar(color: "w" | "b") {
    const player = color === "w" ? data.white : data.black;
    const rating = (color === "w" ? data.ratings.white : data.ratings.black)
      ?.before;
    const isMe = data.myColor === color;
    const tag =
      data.kind === "ai" && !isMe
        ? `AI · ${data.levelLabel}`
        : isMe
          ? "You"
          : "";
    return (
      <PlayerBar
        name={player.name}
        tag={tag}
        color={color}
        captured={material.capturedBy[color]}
        advantage={material.advantage[color]}
        active={false}
        thinking={false}
        rating={rating}
      />
    );
  }

  const myRating = data.myColor
    ? data.myColor === "w"
      ? data.ratings.white
      : data.ratings.black
    : null;
  const reason =
    data.status !== "ongoing" && data.reason ? REASON_LABEL[data.reason] : null;

  function downloadPgn() {
    const blob = new Blob([data.pgn], { type: "application/x-chess-pgn" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `chess-${data.id.slice(0, 8)}.pgn`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const analysisStatus = analysis.error
    ? `Engine unavailable: ${analysis.error}`
    : analysis.analyzed < analysis.total
      ? `Analyzing… ${analysis.analyzed}/${analysis.total} positions`
      : currentEval && currentEval.depth > 0
        ? `Stockfish · depth ${currentEval.depth}`
        : "Analysis complete";

  return (
    <Box
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 24,
        justifyContent: "center",
        alignItems: "flex-start",
      }}
    >
      {/* ---- Board column ---- */}
      <Stack gap="xs" style={{ flex: "1 1 360px", maxWidth: 560, minWidth: 0 }}>
        {renderBar(topColor)}
        <Box style={{ display: "flex", alignItems: "stretch", gap: 8 }}>
          {evalEnabled ? (
            <EvalBar
              score={currentEval?.score ?? null}
              flipped={flipped}
              loading={currentEval === null}
            />
          ) : null}
          <Box style={{ flex: 1, minWidth: 0 }}>
            <BoardGrid
              board={board}
              flipped={flipped}
              selected={null}
              legalTargets={[]}
              lastMove={lastMove}
              checkedKingSquare={checkedKingSquare}
              clickable={false}
              onSquareClick={() => {}}
            />
          </Box>
        </Box>
        {renderBar(bottomColor)}
      </Stack>

      {/* ---- Info column ---- */}
      <Stack gap="sm" style={{ flex: "1 1 280px", maxWidth: 360, minWidth: 0 }}>
        <Paper withBorder p="md" radius="md" bg="dark.6">
          <Text fw={700} size="lg">
            {resultTitle(data)}
          </Text>
          {reason ? (
            <Text size="sm" c="dimmed">
              {reason}
            </Text>
          ) : data.status === "ongoing" ? (
            <Text size="sm" c="dimmed">
              This game was not finished (you left midway). You can still review
              the moves that were played.
            </Text>
          ) : null}
          <Group gap={6} mt="sm">
            {data.kind === "ai" ? (
              <Badge variant="light">AI · {data.levelLabel}</Badge>
            ) : (
              <>
                {data.timeControl ? (
                  <Badge variant="light">{data.timeControl}</Badge>
                ) : null}
                <Badge variant="light" color={data.rated ? "green" : "gray"}>
                  {data.rated ? "Rated" : "Casual"}
                </Badge>
              </>
            )}
          </Group>
          {myRating ? (
            <Text size="sm" mt="xs">
              Elo: {myRating.before} → {myRating.after} (
              {signed(myRating.after - myRating.before)})
            </Text>
          ) : null}
          <Text size="xs" c="dimmed" mt="xs" suppressHydrationWarning>
            {formatPlayedAt(data.playedAt)}
          </Text>
        </Paper>

        <Paper withBorder p="md" radius="md" bg="dark.6">
          <Switch
            checked={evalEnabled}
            onChange={(event) => setEvalEnabled(event.currentTarget.checked)}
            label="Evaluation bar"
            description="Position analysis by the Stockfish engine, running in your browser."
          />
          {evalEnabled ? (
            <Text size="xs" c={analysis.error ? "red" : "dimmed"} mt="xs">
              {analysisStatus}
            </Text>
          ) : null}
        </Paper>

        <MoveList sans={data.sans} activePly={ply} onSelect={setPly} />

        <Group grow gap="xs">
          <Button
            variant="default"
            aria-label="Go to start"
            disabled={ply === 0}
            onClick={() => setPly(0)}
          >
            «
          </Button>
          <Button
            variant="default"
            aria-label="Previous move"
            disabled={ply === 0}
            onClick={() => setPly(ply - 1)}
          >
            ‹
          </Button>
          <Button
            variant="default"
            aria-label="Next move"
            disabled={ply === total}
            onClick={() => setPly(ply + 1)}
          >
            ›
          </Button>
          <Button
            variant="default"
            aria-label="Go to end"
            disabled={ply === total}
            onClick={() => setPly(total)}
          >
            »
          </Button>
        </Group>

        <Group grow gap="xs">
          <Button
            variant="default"
            onClick={() => setFlipped((value) => !value)}
          >
            Flip board
          </Button>
          <Button
            variant="default"
            disabled={!data.pgn}
            onClick={() => clipboard.copy(data.pgn)}
          >
            {clipboard.copied ? "Copied" : "Copy PGN"}
          </Button>
          <Button variant="default" disabled={!data.pgn} onClick={downloadPgn}>
            Download PGN
          </Button>
        </Group>

        <Anchor component={Link} href="/history" size="sm" c="dimmed">
          ← Game history
        </Anchor>
      </Stack>
    </Box>
  );
}
