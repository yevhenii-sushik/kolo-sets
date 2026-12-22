import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXAM_COURSES, EXAM_LEVELS, SINGLE_TOTAL } from "./exam";
import { NB_FILES, examBank } from "./examBank";

describe("банк слов экзаменов", () => {
  it("знает каждый набор норвежского курса — новый файл без строки в examBank.ts не пройдёт", () => {
    for (const level of EXAM_LEVELS) {
      const onDisk = readdirSync(`src/presets/nb/${level}`)
        .filter((f) => f.endsWith(".json"))
        .map((f) => f.replace(/\.json$/, ""))
        .sort();
      expect(NB_FILES[level].map(([topic]) => topic).sort()).toEqual(onDisk);
    }
  });

  it("у каждого слова есть перевод языка курса, слов на уровне хватает на экзамен", () => {
    const bank = examBank("nb", EXAM_COURSES.nb.translation)!;
    for (const level of EXAM_LEVELS) {
      expect(bank[level].length).toBeGreaterThan(SINGLE_TOTAL * 3);
      expect(bank[level].every((w) => w.word && w.translation && w.pos)).toBe(true);
    }
  });

  it("курс без экзаменов — нет банка", () => {
    expect(examBank("en", "ru")).toBeNull();
  });
});
