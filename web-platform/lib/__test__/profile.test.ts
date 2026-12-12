import { describe, expect, it } from "vitest";
import { validateDisplayName } from "../profile";

describe("validateDisplayName", () => {
  it("accepts and normalizes good names", () => {
    expect(validateDisplayName("Magnus")).toEqual({ ok: true, name: "Magnus" });
    expect(validateDisplayName("  Cool   Rook ")).toEqual({
      ok: true,
      name: "Cool Rook",
    });
    expect(validateDisplayName("Nguyễn Nhật")).toMatchObject({ ok: true });
  });

  it("rejects bad lengths, characters and reserved names", () => {
    for (const bad of [
      "a",
      "x".repeat(21),
      "<b>hi</b>",
      "---",
      "Guest 1234",
      "guest",
      "Khách 4821",
      "Anonymous",
      "ChessNet AI",
      5,
      undefined,
    ]) {
      expect(validateDisplayName(bad).ok).toBe(false);
    }
  });
});
