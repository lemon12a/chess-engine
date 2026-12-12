import { describe, expect, it } from "vitest";
import {
  AVATAR_COLORS,
  defaultAvatar,
  encodePreset,
  isValidAvatarValue,
  parseAvatar,
  resolveAvatar,
} from "../avatar";

describe("avatar values", () => {
  it("round-trips a preset", () => {
    const preset = { piece: "bN", color: 2 } as const;
    expect(parseAvatar(encodePreset(preset))).toEqual(preset);
  });

  it("rejects malformed values", () => {
    for (const bad of [
      "piece:xK:1",
      "piece:wZ:1",
      "piece:wK:9",
      "piece:wK:01",
      "piece:wK:",
      "https://evil.example/a.png",
      "",
      undefined,
      5,
    ]) {
      expect(parseAvatar(bad)).toBeNull();
      expect(isValidAvatarValue(bad)).toBe(false);
    }
    expect(isValidAvatarValue(null)).toBe(true);
    expect(isValidAvatarValue("piece:wK:7")).toBe(true);
  });

  it("gives a stable, valid default per user", () => {
    const a = defaultAvatar("user-abc");
    expect(a).toEqual(defaultAvatar("user-abc"));
    expect(parseAvatar(encodePreset(a))).not.toBeNull();
    expect(a.color).toBeLessThan(AVATAR_COLORS.length);
  });

  it("resolves to a piece image and falls back to the default", () => {
    const r = resolveAvatar({ id: "u1", image: "piece:wN:1" });
    expect(r.src).toMatch(/\/wN\.svg$/);
    expect(r.background).toBe(AVATAR_COLORS[1]);
    expect(resolveAvatar({ id: "u1", image: "garbage" })).toEqual(
      resolveAvatar({ id: "u1", image: null }),
    );
  });
});
