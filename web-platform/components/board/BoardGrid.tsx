"use client";

import { useRef, useState, type CSSProperties } from "react";
import type { Color, Square } from "chess.js";
import { Box } from "@mantine/core";
import { pieceSrc } from "@/lib/pieces";
import {
  BOARD_DARK,
  BOARD_LIGHT,
  FILES,
  INDEXES,
  RANKS,
  type Board,
} from "@/lib/chess/board";

interface BoardGridProps {
  board: Board;
  flipped: boolean;
  selected: Square | null;
  legalTargets: Square[];
  lastMove?: { from: Square; to: Square };
  checkedKingSquare: Square | null;
  /** false when the game is over or the AI is thinking: the cursor is no longer a hand */
  clickable: boolean;
  onSquareClick: (square: Square) => void;
  /** Pieces of this color can be dragged. Omit or null to disable dragging. */
  draggableColor?: Color | null;
}

interface DragState {
  from: Square;
  src: string;
  x: number;
  y: number;
}

const DRAG_THRESHOLD_PX = 4;

function overlay(background: string): CSSProperties {
  return { position: "absolute", inset: 0, background };
}

export function BoardGrid({
  board,
  flipped,
  selected,
  legalTargets,
  lastMove,
  checkedKingSquare,
  clickable,
  onSquareClick,
  draggableColor = null,
}: BoardGridProps) {
  const rowOrder = flipped ? [...INDEXES].reverse() : INDEXES;
  const colOrder = flipped ? [...INDEXES].reverse() : INDEXES;

  const [drag, setDrag] = useState<DragState | null>(null);
  // Pointer-down info: lets us tell a click from a drag.
  const pressRef = useRef<{
    square: Square;
    startX: number;
    startY: number;
    src: string | null;
    moved: boolean;
  } | null>(null);

  function squareAt(x: number, y: number): Square | null {
    const el = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-square]");
    return (el?.dataset.square as Square | undefined) ?? null;
  }

  function handlePointerDown(
    event: React.PointerEvent,
    square: Square,
    dragSrc: string | null,
  ) {
    if (!clickable || event.button !== 0) return;
    pressRef.current = {
      square,
      startX: event.clientX,
      startY: event.clientY,
      src: dragSrc,
      moved: false,
    };
    // Selecting on press makes legal-move dots appear while dragging.
    // A press on an empty/target square is the "second click" and moves right away.
    if (!dragSrc || selected !== square) onSquareClick(square);
    if (dragSrc) event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent) {
    const press = pressRef.current;
    if (!press || !press.src) return;
    const dx = event.clientX - press.startX;
    const dy = event.clientY - press.startY;
    if (!press.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    press.moved = true;
    setDrag({
      from: press.square,
      src: press.src,
      x: event.clientX,
      y: event.clientY,
    });
  }

  function handlePointerUp(event: React.PointerEvent) {
    const press = pressRef.current;
    pressRef.current = null;
    if (!press) return;
    if (press.moved) {
      const target = squareAt(event.clientX, event.clientY);
      if (target && target !== press.square) onSquareClick(target);
    } else if (press.src && selected === press.square) {
      // Click on an already selected piece: deselect (same as the old behavior).
      onSquareClick(press.square);
    }
    setDrag(null);
  }

  function handlePointerCancel() {
    pressRef.current = null;
    setDrag(null);
  }

  return (
    <Box
      style={{
        width: "100%",
        aspectRatio: "1 / 1",
        display: "grid",
        gridTemplateColumns: "repeat(8, 1fr)",
        gridTemplateRows: "repeat(8, 1fr)",
        border: "4px solid #33422e",
        borderRadius: 6,
        overflow: "hidden",
        boxShadow: "0 6px 18px rgba(0,0,0,0.35)",
        touchAction: draggableColor ? "none" : undefined,
      }}
    >
      {rowOrder.map((r, displayRow) =>
        colOrder.map((c, displayCol) => {
          const piece = board[r][c];
          const square = `${FILES[c]}${RANKS[r]}` as Square;
          const isLight = (r + c) % 2 === 0;
          const isSelected = selected === square;
          const isTarget = legalTargets.includes(square);
          const isLastMove =
            lastMove !== undefined &&
            (lastMove.from === square || lastMove.to === square);
          const labelColor = isLight ? BOARD_DARK : BOARD_LIGHT;
          const canDrag =
            clickable && piece !== null && piece.color === draggableColor;
          const src = piece ? pieceSrc(piece.color, piece.type) : null;
          const isDragOrigin = drag?.from === square;

          return (
            <div
              key={square}
              data-square={square}
              onPointerDown={(event) =>
                handlePointerDown(event, square, canDrag ? src : null)
              }
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: canDrag
                  ? drag
                    ? "grabbing"
                    : "grab"
                  : clickable
                    ? "pointer"
                    : "default",
                background: isLight ? BOARD_LIGHT : BOARD_DARK,
                userSelect: "none",
              }}
            >
              {isLastMove ? (
                <div style={overlay("rgba(255, 235, 59, 0.35)")} />
              ) : null}
              {isSelected ? (
                <div style={overlay("rgba(255, 235, 59, 0.6)")} />
              ) : null}
              {checkedKingSquare === square ? (
                <div
                  style={overlay(
                    "radial-gradient(circle, rgba(255,0,0,0.8) 0%, rgba(255,0,0,0) 70%)",
                  )}
                />
              ) : null}

              {isTarget ? (
                piece ? (
                  <div
                    style={overlay(
                      "radial-gradient(circle, rgba(0,0,0,0) 62%, rgba(20,85,30,0.5) 64%)",
                    )}
                  />
                ) : (
                  <div
                    style={{
                      position: "absolute",
                      width: "30%",
                      height: "30%",
                      borderRadius: "50%",
                      background: "rgba(20, 85, 30, 0.5)",
                    }}
                  />
                )
              ) : null}

              {displayCol === 0 ? (
                <span
                  style={{
                    position: "absolute",
                    top: 2,
                    left: 3,
                    fontSize: "0.65rem",
                    fontWeight: 700,
                    color: labelColor,
                    zIndex: 1,
                  }}
                >
                  {RANKS[r]}
                </span>
              ) : null}
              {displayRow === 7 ? (
                <span
                  style={{
                    position: "absolute",
                    bottom: 1,
                    right: 3,
                    fontSize: "0.65rem",
                    fontWeight: 700,
                    color: labelColor,
                    zIndex: 1,
                  }}
                >
                  {FILES[c]}
                </span>
              ) : null}

              {piece && src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={src}
                  alt={`${piece.color}${piece.type}`}
                  draggable={false}
                  style={{
                    position: "relative",
                    zIndex: 2,
                    width: "88%",
                    height: "88%",
                    pointerEvents: "none",
                    opacity: isDragOrigin ? 0.35 : 1,
                  }}
                />
              ) : null}
            </div>
          );
        }),
      )}

      {drag ? (
        // Piece following the pointer while dragging.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={drag.src}
          alt=""
          draggable={false}
          style={{
            position: "fixed",
            left: drag.x,
            top: drag.y,
            width: 64,
            height: 64,
            transform: "translate(-50%, -50%)",
            pointerEvents: "none",
            zIndex: 1000,
            filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.5))",
          }}
        />
      ) : null}
    </Box>
  );
}
