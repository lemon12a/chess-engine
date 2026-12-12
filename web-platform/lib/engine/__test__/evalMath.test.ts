import { describe, expect, it } from "vitest";
import {
  barPercent,
  describeScore,
  formatCp,
  formatScore,
  toWhitePerspective,
  winPercent,
} from "../evalMath";

describe("toWhitePerspective", () => {
  it("giữ nguyên khi Trắng đi, đổi dấu khi Đen đi", () => {
    expect(toWhitePerspective({ kind: "cp", value: 50 }, "w")).toEqual({
      kind: "cp",
      value: 50,
    });
    expect(toWhitePerspective({ kind: "cp", value: 50 }, "b")).toEqual({
      kind: "cp",
      value: -50,
    });
    expect(toWhitePerspective({ kind: "mate", value: 2 }, "b")).toEqual({
      kind: "mate",
      value: -2,
    });
  });
  it("không sinh ra -0", () => {
    const score = toWhitePerspective({ kind: "cp", value: 0 }, "b");
    expect(score.kind === "cp" && Object.is(score.value, -0)).toBe(false);
  });
});

describe("winPercent", () => {
  it("bằng 50 khi cân bằng, đối xứng theo dấu", () => {
    expect(winPercent({ kind: "cp", value: 0 })).toBeCloseTo(50);
    const up = winPercent({ kind: "cp", value: 200 });
    const down = winPercent({ kind: "cp", value: -200 });
    expect(up + down).toBeCloseTo(100);
    expect(up).toBeGreaterThan(60);
  });
  it("tăng theo centipawn và bị chặn ở ±1000", () => {
    expect(winPercent({ kind: "cp", value: 300 })).toBeGreaterThan(
      winPercent({ kind: "cp", value: 100 }),
    );
    expect(winPercent({ kind: "cp", value: 5000 })).toBeCloseTo(
      winPercent({ kind: "cp", value: 1000 }),
    );
  });
  it("chiếu bí và thế cờ đã kết thúc", () => {
    expect(winPercent({ kind: "mate", value: 3 })).toBe(100);
    expect(winPercent({ kind: "mate", value: -3 })).toBe(0);
    expect(winPercent({ kind: "final", result: "white" })).toBe(100);
    expect(winPercent({ kind: "final", result: "black" })).toBe(0);
    expect(winPercent({ kind: "final", result: "draw" })).toBe(50);
  });
});

describe("barPercent", () => {
  it("thế cờ bình thường luôn chừa chút màu cho cả hai bên", () => {
    expect(barPercent({ kind: "cp", value: 1000 })).toBeLessThan(98);
    expect(barPercent({ kind: "cp", value: -1000 })).toBeGreaterThan(2);
    expect(barPercent({ kind: "cp", value: 0 })).toBeCloseTo(50);
  });
  it("chiếu bí thì đầy hẳn một màu", () => {
    expect(barPercent({ kind: "mate", value: 1 })).toBe(100);
    expect(barPercent({ kind: "mate", value: -1 })).toBe(0);
    expect(barPercent({ kind: "final", result: "black" })).toBe(0);
  });
});

describe("định dạng nhãn", () => {
  it("centipawn", () => {
    expect(formatCp(134)).toBe("+1.3");
    expect(formatCp(-42)).toBe("-0.4");
    expect(formatCp(0)).toBe("0.0");
    expect(formatCp(3)).toBe("0.0");
    expect(formatCp(-3)).toBe("0.0");
  });
  it("chiếu bí và kết thúc", () => {
    expect(formatScore({ kind: "mate", value: 3 })).toBe("M3");
    expect(formatScore({ kind: "mate", value: -2 })).toBe("-M2");
    expect(formatScore({ kind: "final", result: "white" })).toBe("1-0");
    expect(formatScore({ kind: "final", result: "black" })).toBe("0-1");
    expect(formatScore({ kind: "final", result: "draw" })).toBe("½-½");
  });
  it("mô tả bằng lời", () => {
    expect(describeScore({ kind: "cp", value: 10 })).toBe("Equal position");
    expect(describeScore({ kind: "cp", value: 130 })).toBe(
      "White is slightly better (+1.3)",
    );
    expect(describeScore({ kind: "cp", value: -250 })).toBe(
      "Black is better (-2.5)",
    );
    expect(describeScore({ kind: "cp", value: 900 })).toBe(
      "White is winning (+9.0)",
    );
    expect(describeScore({ kind: "mate", value: -4 })).toBe("Black mates in 4");
    expect(describeScore({ kind: "final", result: "draw" })).toBe("Game drawn");
  });
});
