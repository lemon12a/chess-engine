"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@mantine/hooks";
import { barPercent, describeScore, formatCp, formatScore } from "@/lib/engine/evalMath";
import type { EvalScore } from "@/lib/engine/engineTypes";

const FILL_MS = 650;
const NUMBER_MS = 550;
const WHITE_SIDE = "#ececec";
const BLACK_SIDE = "#161616";

interface EvalBarProps {
  /** Điểm theo góc nhìn của Trắng. null = chưa có số liệu: thanh giữ giá trị cũ (hoặc 50/50). */
  score: EvalScore | null;
  /** Bàn cờ đang lật (Đen ở dưới): thanh lật theo để bên đang ở dưới luôn nằm dưới. */
  flipped: boolean;
  /** Đang tính: thanh mờ nhẹ. */
  loading?: boolean;
}

/** Số chạy mượt tới `target` (easing giảm tốc), dùng cho nhãn centipawn. */
function useTween(target: number, durationMs: number): number {
  const [value, setValue] = useState(0);
  const current = useRef(0);

  useEffect(() => {
    const from = current.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = durationMs <= 0 ? 1 : Math.min(1, (now - start) / durationMs);
      const eased = 1 - (1 - t) ** 3;
      const next = from + (target - from) * eased;
      current.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return value;
}

export function EvalBar({ score, flipped, loading = false }: EvalBarProps) {
  const reducedMotion = useReducedMotion();

  // Giữ lại điểm cuối cùng có thật: khi `score` tạm về null (đang tính thế mới) thanh không nhảy về giữa.
  // (Mẫu "điều chỉnh state ngay lúc render" mà React cho phép, không cần effect.)
  const [held, setHeld] = useState<EvalScore | null>(score);
  if (score && score !== held) setHeld(score);

  // Lần đầu hiện ra thì chạy từ 50% tới giá trị thật, để có chuyển động ngay cả khi số liệu có sẵn.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const whitePercent = held && mounted ? barPercent(held) : 50;
  const whiteLeads = whitePercent >= 50;
  // Nhãn nằm ở rìa của bên đang hơn. Trắng ở dưới khi không lật.
  const labelAtBottom = whiteLeads === !flipped;

  const animatedCp = useTween(held?.kind === "cp" ? held.value : 0, reducedMotion ? 0 : NUMBER_MS);
  const label = !held ? "" : held.kind === "cp" ? formatCp(animatedCp) : formatScore(held);
  const description = held ? describeScore(held) : "Evaluation not available yet";
  const fillMs = reducedMotion ? 0 : FILL_MS;

  return (
    <div
      role="meter"
      aria-label={`Evaluation: ${description}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePercent)}
      aria-valuetext={description}
      title={description}
      style={{
        position: "relative",
        flex: "0 0 auto",
        width: 28,
        alignSelf: "stretch",
        minHeight: 120,
        borderRadius: 6,
        overflow: "hidden",
        background: BLACK_SIDE,
        border: "1px solid var(--mantine-color-dark-4)",
        boxShadow: "0 6px 18px rgba(0,0,0,0.35)",
        opacity: loading ? 0.7 : 1,
        transition: "opacity 300ms ease",
        userSelect: "none",
      }}
    >
      {/* Phần Trắng: bám đáy (hoặc đỉnh khi lật bàn), chiều cao đổi theo tỉ lệ thắng */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          [flipped ? "top" : "bottom"]: 0,
          height: `${whitePercent}%`,
          background: WHITE_SIDE,
          transition: `height ${fillMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
        }}
      />
      {/* Vạch giữa = thế cân bằng */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: "50%",
          height: 2,
          marginTop: -1,
          background: "rgba(120,120,120,0.7)",
        }}
      />
      {label ? (
        <span
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            [labelAtBottom ? "bottom" : "top"]: 4,
            textAlign: "center",
            fontSize: 11,
            fontWeight: 700,
            lineHeight: 1,
            fontVariantNumeric: "tabular-nums",
            color: whiteLeads ? "#161616" : "#ececec",
          }}
        >
          {label}
        </span>
      ) : null}
    </div>
  );
}
