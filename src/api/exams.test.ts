import { describe, expect, it, vi } from "vitest";

// http.ts берёт токен у Firebase; для разбора отказов он не нужен
vi.mock("../firebase/config", () => ({ auth: {} }));

const { ApiError } = await import("./http");
const { refusalOf } = await import("./exams");

describe("refusalOf: отказы сервера экзаменов", () => {
  it("коды со сроками и уровнем", () => {
    expect(refusalOf(new ApiError(429, { error: "retry-later", retryAt: "2026-12-23T12:00:00Z" }))).toEqual({
      code: "retry-later",
      retryAt: "2026-12-23T12:00:00Z",
    });
    expect(refusalOf(new ApiError(410, { error: "expired", retryAt: "2026-12-23T12:00:00Z" }))).toEqual({
      code: "expired",
      retryAt: "2026-12-23T12:00:00Z",
    });
    expect(refusalOf(new ApiError(409, { error: "exam-open", id: "x", level: "a2", expiresAt: "2026-12-22T13:00:00Z" }))).toEqual({
      code: "exam-open",
      level: "a2",
      expiresAt: "2026-12-22T13:00:00Z",
    });
    expect(refusalOf(new ApiError(409, { error: "already-confirmed" }))).toEqual({ code: "already-confirmed" });
    expect(refusalOf(new ApiError(403, { error: "verify-email" }))).toEqual({ code: "verify-email" });
  });

  it("без тела, сеть, неизвестный код — «попробуй ещё раз»", () => {
    expect(refusalOf(new ApiError(500))).toEqual({ code: "unavailable" });
    expect(refusalOf(new TypeError("Failed to fetch"))).toEqual({ code: "unavailable" });
    expect(refusalOf(new ApiError(429, { error: "retry-later" }))).toEqual({ code: "unavailable" });
    expect(refusalOf(new ApiError(400, { error: "no-exam" }))).toEqual({ code: "unavailable" });
  });
});
