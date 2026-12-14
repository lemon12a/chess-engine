"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Chess, type Color, type Move, type Square } from "chess.js";
import { useLocalStorage } from "@mantine/hooks";
import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Switch,
  Text,
} from "@mantine/core";
import { authClient, ensureSession } from "@/lib/auth-client";
import { aiGameApi } from "@/lib/client/api";
import { getAiParams } from "@/lib/levels";
import { findKingSquare } from "@/lib/chess/board";
import { analyzeMaterial } from "@/lib/chess/material";
import { getGameStatus } from "@/lib/chess/outcome";
import { useEvaluation } from "@/lib/engine/useEvaluation";
import { BoardGrid } from "@/components/board/BoardGrid";
import { EvalBar } from "@/components/board/EvalBar";
import { MoveList } from "@/components/board/MoveList";
import { PlayerBar } from "@/components/board/PlayerBar";
import { PromotionModal } from "@/components/game/PromotionModal";

const AI_SERVICE_URL =
  process.env.NEXT_PUBLIC_AI_SERVICE_URL ?? "http://localhost:8000";
const MIN_THINK_MS = 1000; // AI "suy nghĩ" tối thiểu 1 giây cho tự nhiên

interface ChessBoardProps {
  humanColor: Color;
  levelId: string;
  levelLabel: string;
}

// idle: chưa có gì để lưu · saving: đang gửi lên server · saved: đã lưu · error: lưu lỗi
type SaveStatus = "idle" | "saving" | "saved" | "error";

// Mỗi ván có một "bộ ghi" riêng: id bản ghi trên server (tạo khi có nước đi đầu tiên)
// và một hàng đợi để các lần lưu chạy lần lượt, không bao giờ chồng lên nhau.
interface Recorder {
  id: string | null;
  queue: Promise<void>;
}
const newRecorder = (): Recorder => ({ id: null, queue: Promise.resolve() });

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function ChessBoard({
  humanColor,
  levelId,
  levelLabel,
}: ChessBoardProps) {
  // Một đối tượng Chess duy nhất cho cả ván; `setVersion` chỉ dùng để ép render
  // lại mỗi khi thế cờ thay đổi.
  const [game] = useState(() => new Chess());
  const [, setVersion] = useState(0);
  const [selected, setSelected] = useState<Square | null>(null);
  const [aiThinking, setAiThinking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [resigned, setResigned] = useState(false);
  const [flipped, setFlipped] = useState(humanColor === "b");
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
  } | null>(null);

  // Mỗi lần reset/hoàn tác/xin thua, tăng số này để bỏ qua kết quả của yêu cầu
  // AI đang chờ (tránh AI đi nước cũ vào ván mới).
  const requestIdRef = useRef(0);

  // ---- Lưu lịch sử ván đấu ----
  const recorderRef = useRef<Recorder>(newRecorder());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [savedGameId, setSavedGameId] = useState<string | null>(null);

  const { data: session } = authClient.useSession();
  const humanName = session?.user.name ?? "Guest";

  // ---- Thanh đánh giá (Stockfish) ----
  // Chỉ có ở ván với AI: ván này không tính Elo nên không có chuyện gian lận.
  // Ván giữa người với người đang diễn ra tuyệt đối KHÔNG dùng tính năng này.
  const [evalEnabled, setEvalEnabled] = useLocalStorage<boolean>({
    key: "chess.evalBar.vsAi",
    defaultValue: false,
  });

  // ---- Dữ liệu suy ra từ thế cờ hiện tại ----
  const turn = game.turn();
  const board = game.board();
  const history = game.history({ verbose: true });
  const lastMove: Move | undefined = history[history.length - 1];
  const material = analyzeMaterial(board, history);
  const isOver = resigned || game.isGameOver();
  const legalTargets: Square[] = selected
    ? game.moves({ square: selected, verbose: true }).map((move) => move.to)
    : [];
  const checkedKingSquare = game.isCheck() ? findKingSquare(board, turn) : null;
  // Ván đã kết thúc thì kết quả được chốt trong lịch sử, nên không cho hoàn tác nữa.
  const canUndo =
    !aiThinking && !isOver && history.some((move) => move.color === humanColor);

  const { outcome, statusText } = getGameStatus({
    game,
    humanColor,
    resigned,
    aiThinking,
  });

  const evaluation = useEvaluation(game.fen(), evalEnabled);

  // ---- Lưu lịch sử ----
  // Gửi toàn bộ danh sách nước đi hiện tại; server tự kiểm tra và suy ra kết quả.
  // Lỗi lưu không làm gián đoạn ván cờ: chỉ báo cho người chơi và cho thử lại.
  function persist(options: { resigned?: boolean } = {}) {
    const sans = game.history();
    const recorder = recorderRef.current;
    if (sans.length === 0 && !recorder.id) return; // chưa có gì để lưu
    setSaveStatus("saving");
    recorder.queue = recorder.queue.then(async () => {
      try {
        if (!recorder.id) {
          await ensureSession(); // khách chưa có tài khoản thì tạo tài khoản khách
          recorder.id = await aiGameApi.create({ humanColor, levelId });
        }
        await aiGameApi.save(recorder.id, { sans, resigned: options.resigned });
        if (recorder === recorderRef.current) {
          setSavedGameId(recorder.id);
          setSaveStatus("saved");
        }
      } catch {
        if (recorder === recorderRef.current) setSaveStatus("error");
      }
    });
  }

  // ---- Gọi AI service ----
  async function requestAiMove() {
    if (game.isGameOver()) return;
    requestIdRef.current += 1;
    const myRequest = requestIdRef.current;
    setAiThinking(true);
    setAiError(null);

    try {
      const fetchPromise = fetch(`${AI_SERVICE_URL}/ai-move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fen: game.fen(), ...getAiParams(levelId) }),
      }).then((res) => {
        if (!res.ok)
          throw new Error(`The AI service returned error ${res.status}`);
        return res.json() as Promise<{ move: string }>;
      });

      const [data] = await Promise.all([fetchPromise, delay(MIN_THINK_MS)]);
      if (myRequest !== requestIdRef.current) return; // ván đã đổi trong lúc chờ

      const from = data.move.slice(0, 2) as Square;
      const to = data.move.slice(2, 4) as Square;
      const promotion = data.move.slice(4, 5) || undefined;
      try {
        game.move({ from, to, promotion });
      } catch {
        throw new Error(`The AI returned an illegal move: ${data.move}`);
      }
      setVersion((v) => v + 1);
      persist();
    } catch (error) {
      if (myRequest !== requestIdRef.current) return;
      // TypeError = không kết nối được (service tắt, sai cổng, bị CORS chặn)
      setAiError(
        error instanceof TypeError
          ? "No response from the AI service"
          : error instanceof Error
            ? error.message
            : "Unknown error",
      );
    } finally {
      if (myRequest === requestIdRef.current) setAiThinking(false);
    }
  }

  // ---- Các thao tác của người chơi ----
  function playHumanMove(from: Square, to: Square, promotion?: string) {
    const move = game.move({ from, to, promotion });
    setSelected(null);
    setPendingPromotion(null);
    setVersion((v) => v + 1);
    if (move) persist();
    if (move && !game.isGameOver()) void requestAiMove();
  }

  function handleSquareClick(square: Square) {
    if (isOver || aiThinking || turn !== humanColor || pendingPromotion) return;

    if (selected && legalTargets.includes(square)) {
      const target = game
        .moves({ square: selected, verbose: true })
        .find((move) => move.to === square);
      if (target?.promotion) {
        setPendingPromotion({ from: selected, to: square }); // wait for the player's choice
        return;
      }
      playHumanMove(selected, square);
      return;
    }

    const piece = game.get(square);
    setSelected(piece && piece.color === humanColor ? square : null);
  }

  function resetGame() {
    setPendingPromotion(null);
    requestIdRef.current += 1;
    // Ván cũ giữ nguyên trong lịch sử; ván mới sẽ có bản ghi riêng khi có nước đi đầu.
    recorderRef.current = newRecorder();
    setSavedGameId(null);
    setSaveStatus("idle");
    game.reset();
    setSelected(null);
    setResigned(false);
    setAiThinking(false);
    setAiError(null);
    setVersion((v) => v + 1);
    if (humanColor === "b") void requestAiMove(); // AI cầm Trắng, đi trước
  }

  function handleUndo() {
    setPendingPromotion(null);
    if (!canUndo) return;
    requestIdRef.current += 1;
    // Lùi tới trước nước đi gần nhất của người chơi (kèm nước đáp trả của AI)
    let undone = game.undo();
    while (undone && undone.color !== humanColor) undone = game.undo();
    setSelected(null);
    setAiError(null);
    setVersion((v) => v + 1);
    persist(); // lịch sử luôn khớp với thế cờ đang hiển thị
  }

  function handleResign() {
    setPendingPromotion(null);
    if (isOver) return;
    requestIdRef.current += 1;
    setAiThinking(false);
    setSelected(null);
    setResigned(true);
    persist({ resigned: true });
  }

  // Nếu người chơi cầm Đen thì AI (Trắng) phải đi trước khi vào ván.
  useEffect(() => {
    if (humanColor !== "b") return;
    // setTimeout để tránh gọi setState đồng bộ trong effect; cleanup để StrictMode
    // (chạy effect 2 lần ở môi trường dev) không gửi 2 yêu cầu.
    const timer = setTimeout(() => {
      void requestAiMove();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Chuẩn bị dữ liệu hiển thị ----
  const topColor: Color = flipped ? "w" : "b";
  const bottomColor: Color = flipped ? "b" : "w";

  function renderBar(color: Color) {
    const isHuman = color === humanColor;
    return (
      <PlayerBar
        name={isHuman ? humanName : "ChessNet AI"}
        tag={isHuman ? "You" : `AI · ${levelLabel}`}
        color={color}
        captured={material.capturedBy[color]}
        advantage={material.advantage[color]}
        active={!isOver && turn === color}
        thinking={!isHuman && aiThinking}
        userId={isHuman ? session?.user.id : undefined}
        image={isHuman ? session?.user.image : undefined}
      />
    );
  }

  return (
    <>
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
        <Stack
          gap="xs"
          style={{ flex: "1 1 360px", maxWidth: 560, minWidth: 0 }}
        >
          {renderBar(topColor)}
          <Box style={{ display: "flex", alignItems: "stretch", gap: 8 }}>
            {evalEnabled ? (
              <EvalBar
                score={evaluation.score}
                flipped={flipped}
                loading={evaluation.thinking}
              />
            ) : null}
            <Box style={{ flex: 1, minWidth: 0 }}>
              <BoardGrid
                board={board}
                flipped={flipped}
                selected={selected}
                legalTargets={legalTargets}
                lastMove={lastMove}
                checkedKingSquare={checkedKingSquare}
                clickable={!isOver && !aiThinking}
                onSquareClick={handleSquareClick}
              />
            </Box>
          </Box>
          {renderBar(bottomColor)}
        </Stack>

        {/* ---- Info column ---- */}
        <Stack
          gap="sm"
          style={{ flex: "1 1 280px", maxWidth: 360, minWidth: 0 }}
        >
          <Paper withBorder p="md" radius="md" bg="dark.6">
            <Group justify="space-between" mb={6} wrap="nowrap">
              <Text fw={700}>Game vs AI</Text>
              <Badge variant="light">{levelLabel}</Badge>
            </Group>
            <Text size="sm" c="dimmed">
              {outcome ? "The game is over." : statusText}
            </Text>
          </Paper>

          <Paper withBorder p="md" radius="md" bg="dark.6">
            <Switch
              checked={evalEnabled}
              onChange={(event) => setEvalEnabled(event.currentTarget.checked)}
              label="Evaluation bar"
              description="Live position analysis by Stockfish, running in your browser."
            />
            {evalEnabled && evaluation.error ? (
              <Text size="xs" c="red" mt="xs">
                Engine unavailable: {evaluation.error}
              </Text>
            ) : evalEnabled && evaluation.depth > 0 ? (
              <Text size="xs" c="dimmed" mt="xs">
                Stockfish · depth {evaluation.depth}
              </Text>
            ) : null}
          </Paper>

          {saveStatus === "error" ? (
            <Alert
              color="yellow"
              variant="light"
              title="Could not save the game history"
            >
              <Text size="sm" mb="xs">
                The game continues normally. Try saving again so this game shows
                up in your Game history.
              </Text>
              <Button
                size="xs"
                variant="default"
                onClick={() => persist({ resigned })}
              >
                Retry saving
              </Button>
            </Alert>
          ) : null}

          {aiError ? (
            <Alert color="red" variant="light" title="Could not reach the AI">
              <Text size="sm" mb="xs">
                {aiError}. Check that the AI service is running (default port
                8000).
              </Text>
              <Button
                size="xs"
                variant="default"
                onClick={() => void requestAiMove()}
              >
                Try again
              </Button>
            </Alert>
          ) : null}

          {outcome ? (
            <Alert
              variant="light"
              color={
                outcome === "win"
                  ? "green"
                  : outcome === "loss"
                    ? "red"
                    : "gray"
              }
              title={
                outcome === "win"
                  ? "You won!"
                  : outcome === "loss"
                    ? "You lost"
                    : "Draw"
              }
            >
              <Text size="sm" mb="xs">
                {statusText}
              </Text>
              <Group justify="space-between" wrap="nowrap" gap="xs">
                <Text size="xs" c="dimmed">
                  {saveStatus === "saved"
                    ? "Saved to your history."
                    : saveStatus === "saving"
                      ? "Saving to your history…"
                      : ""}
                </Text>
                {savedGameId && saveStatus === "saved" ? (
                  <Button
                    component={Link}
                    href={`/history/ai/${savedGameId}`}
                    size="xs"
                  >
                    Review game
                  </Button>
                ) : null}
              </Group>
            </Alert>
          ) : null}

          <MoveList sans={history.map((move) => move.san)} />

          <SimpleGrid cols={2} spacing="xs">
            <Button onClick={resetGame}>New game</Button>
            <Button variant="default" onClick={() => setFlipped((f) => !f)}>
              Flip board
            </Button>
            <Button variant="default" onClick={handleUndo} disabled={!canUndo}>
              Undo
            </Button>
            <Button
              variant="light"
              color="red"
              onClick={handleResign}
              disabled={isOver}
            >
              Resign
            </Button>
          </SimpleGrid>

          <Anchor component={Link} href="/" size="sm" c="dimmed">
            ← Change game setup
          </Anchor>
        </Stack>
      </Box>
      <PromotionModal
        opened={pendingPromotion !== null}
        color={humanColor}
        onCancel={() => setPendingPromotion(null)}
        onPick={(piece) =>
          pendingPromotion
            ? playHumanMove(pendingPromotion.from, pendingPromotion.to, piece)
            : undefined
        }
      />
    </>
  );
}
