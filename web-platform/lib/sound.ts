"use client";

import { useEffect, useRef, useState } from "react";

// Sounds are synthesized with the Web Audio API, so no audio files are needed.

const MUTE_KEY = "chess-sound-muted";
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    return ctx;
  } catch {
    return null;
  }
}

let unlockInstalled = false;

/**
 * Browsers keep an AudioContext suspended until the user interacts with the page.
 * Create and resume it on the first gesture so later move sounds are allowed to play.
 */
function installUnlock() {
  if (unlockInstalled || typeof window === "undefined") return;
  unlockInstalled = true;
  const unlock = () => {
    const c = audio();
    if (c && c.state === "suspended") void c.resume();
    if (c && c.state !== "closed") {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchend", unlock);
    }
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
  window.addEventListener("touchend", unlock);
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
  c: AudioContext,
  freq: number,
  start: number,
  duration: number,
  type: OscillatorType,
  gain: number,
) {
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
  const c = audio();
  if (!c) return;
  // resume() resolves once the context is running; schedule the tones after that.
  void c
    .resume()
    .then(() => schedule(c, kind))
    .catch(() => {});
}

function schedule(c: AudioContext, kind: SoundKind) {
  const tone_ = (
    freq: number,
    start: number,
    duration: number,
    type: OscillatorType,
    gain: number,
  ) => tone(c, freq, start, duration, type, gain);
  switch (kind) {
    case "move":
      tone_(220, 0, 0.08, "triangle", 0.25);
      break;
    case "capture":
      tone_(160, 0, 0.1, "square", 0.18);
      tone_(110, 0.03, 0.12, "triangle", 0.25);
      break;
    case "check":
      tone_(660, 0, 0.12, "sine", 0.2);
      tone_(880, 0.1, 0.16, "sine", 0.2);
      break;
    case "end":
      tone_(523, 0, 0.18, "sine", 0.22);
      tone_(392, 0.16, 0.18, "sine", 0.22);
      tone_(330, 0.32, 0.3, "sine", 0.22);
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
export function useMoveSound(sans: string[] | null | undefined) {
  const ready = sans != null;
  const length = sans?.length ?? 0;
  const last = sans && length > 0 ? sans[length - 1] : "";
  const previous = useRef<number | null>(null);

  useEffect(() => {
    installUnlock();
  }, []);

  useEffect(() => {
    // Not loaded yet: remember nothing, so the first real list is the silent baseline.
    if (!ready) return;
    const before = previous.current;
    previous.current = length;
    if (before === null || length <= before) return;
    playSound(kindOf(last));
  }, [ready, length, last]);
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
