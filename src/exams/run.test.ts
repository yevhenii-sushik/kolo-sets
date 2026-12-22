import { describe, expect, it } from "vitest";
import type { QuestionView } from "../../server/core/exam";
import { answerOf, dropDraft, examMistakes, formatLeft, readDraft, saveDraft } from "./run";

const pick: QuestionView = { kind: "pick-translation", level: "a1", prompt: "hund", options: ["кошка", "собака", "дом", "стол"] };
const write: QuestionView = { kind: "write", level: "a1", prompt: "дом" };

describe("ход экзамена", () => {
  it("answerOf: номер варианта, текст без пробелов, пусто — без ответа", () => {
    expect(answerOf(pick, 1)).toBe(1);
    expect(answerOf(pick, 4)).toBeNull();
    expect(answerOf(pick, "собака")).toBeNull();
    expect(answerOf(write, "  et hus ")).toBe("et hus");
    expect(answerOf(write, "   ")).toBeNull();
    expect(answerOf(write, null)).toBeNull();
    expect(answerOf(write, "x".repeat(150))).toHaveLength(100);
  });

  it("formatLeft: мм:сс, не меньше нуля", () => {
    expect(formatLeft(60 * 60_000)).toBe("60:00");
    expect(formatLeft(61_500)).toBe("01:02");
    expect(formatLeft(-5000)).toBe("00:00");
  });

  it("черновик ответов живёт в памяти по id экзамена", () => {
    expect(readDraft("e1", 3)).toEqual({ answers: [null, null, null], index: 0 });
    saveDraft("e1", { answers: [1, "hus", null], index: 2 });
    expect(readDraft("e1", 3)).toEqual({ answers: [1, "hus", null], index: 2 });
    // Другой размер — другой экзамен: начинаем с начала
    expect(readDraft("e1", 4).index).toBe(0);
    dropDraft("e1");
    expect(readDraft("e1", 3).index).toBe(0);
  });

  it("examMistakes: только ошибки, варианты — словами, без ответа — null", () => {
    const mistakes = examMistakes(
      [pick, write, pick],
      [
        { ok: false, given: 0, expected: 1 },
        { ok: false, given: null, expected: "et hus" },
        { ok: true, given: 1, expected: 1 },
      ],
    );
    expect(mistakes).toEqual([
      { index: 0, kind: "pick-translation", prompt: "hund", given: "кошка", expected: "собака" },
      { index: 1, kind: "write", prompt: "дом", given: null, expected: "et hus" },
    ]);
  });
});
