"use client";

import { useEffect, useRef, useState } from "react";

// Sounds are synthesized with the Web Audio API, so no audio files are needed.

const MUTE_KEY = "chess-sound-muted";
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // ignore
  }
}

function tone(
  freq: number,
  start: number,
  duration: number,
  type: OscillatorType,
  gain: number,
) {
  const c = audio();
  if (!c) return;
  const osc = c.createOscillator();
  const amp = c.createGain();
  const t0 = c.currentTime + start;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(amp).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export type SoundKind = "move" | "capture" | "check" | "end";

export function playSound(kind: SoundKind) {
  if (isMuted()) return;
  switch (kind) {
    case "move":
      tone(220, 0, 0.08, "triangle", 0.25);
      break;
    case "capture":
      tone(160, 0, 0.1, "square", 0.18);
      tone(110, 0.03, 0.12, "triangle", 0.25);
      break;
    case "check":
      tone(660, 0, 0.12, "sine", 0.2);
      tone(880, 0.1, 0.16, "sine", 0.2);
      break;
    case "end":
      tone(523, 0, 0.18, "sine", 0.22);
      tone(392, 0.16, 0.18, "sine", 0.22);
      tone(330, 0.32, 0.3, "sine", 0.22);
      break;
  }
}

function kindOf(san: string): SoundKind {
  if (san.endsWith("#")) return "end";
  if (san.endsWith("+")) return "check";
  if (san.includes("x")) return "capture";
  return "move";
}

/**
 * Plays a sound when a new move appears. The first value (page load, replay
 * of an existing game) and undo (list getting shorter) stay silent.
 */
export function useMoveSound(sans: string[]) {
  const length = sans.length;
  const last = length > 0 ? sans[length - 1] : "";
  const previous = useRef<number | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = length;
    if (before === null || length <= before) return;
    playSound(kindOf(last));
  }, [length, last]);
}

/** Mute state for a toggle button. */
export function useMuted() {
  const [muted, setMutedState] = useState(false);
  useEffect(() => {
    // Read after mount to avoid a hydration mismatch.
    const timer = setTimeout(() => setMutedState(isMuted()), 0);
    return () => clearTimeout(timer);
  }, []);
  return [
    muted,
    (next: boolean) => {
      setMuted(next);
      setMutedState(next);
    },
  ] as const;
}
