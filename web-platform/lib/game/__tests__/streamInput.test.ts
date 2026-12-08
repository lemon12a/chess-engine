import { describe, expect, it } from "vitest";
import { GameError } from "../errors";
import {
  parseChatBody,
  parseStreamInput,
} from "../../server/streams/streamInput";

describe("parseStreamInput", () => {
  it("chuẩn hoá tên và dùng giá trị mặc định", () => {
    expect(parseStreamInput({ title: "  Đấu   thử  " })).toEqual({
      title: "Đấu thử",
      delayMs: 10_000,
      rated: false,
    });
  });

  it("từ chối tên rỗng hoặc quá dài", () => {
    expect(() => parseStreamInput({ title: "   " })).toThrow(GameError);
    expect(() => parseStreamInput({ title: "x".repeat(61) })).toThrow(
      GameError,
    );
    expect(() => parseStreamInput({})).toThrow(GameError);
  });

  it("chỉ nhận độ trễ 5, 10, 20 giây", () => {
    expect(parseStreamInput({ title: "a", delayMs: 20_000 }).delayMs).toBe(
      20_000,
    );
    expect(() => parseStreamInput({ title: "a", delayMs: 7_000 })).toThrow(
      GameError,
    );
    expect(() => parseStreamInput({ title: "a", delayMs: "5000" })).toThrow(
      GameError,
    );
  });
});

describe("parseChatBody", () => {
  it("rút gọn khoảng trắng", () => {
    expect(parseChatBody({ body: "  chào   mọi người " })).toBe(
      "chào mọi người",
    );
  });

  it("từ chối tin rỗng hoặc quá dài", () => {
    expect(() => parseChatBody({ body: "   " })).toThrow(GameError);
    expect(() => parseChatBody({ body: "x".repeat(201) })).toThrow(GameError);
    expect(() => parseChatBody({})).toThrow(GameError);
  });
});
