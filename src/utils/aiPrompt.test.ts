import { describe, expect, it } from "vitest";
import ru from "../locales/ru/words/words.json";
import en from "../locales/en/words/words.json";
import no from "../locales/no/words/words.json";
import lt from "../locales/lt/words/words.json";
import { POS_CODES } from "../data/partsOfSpeech";
import { buildAiPrompt, type AiPromptInput } from "./aiPrompt";
import { parseImportText } from "./importText";

const ai = ru.editCollection.modals.ai;
const base: AiPromptInput = { text: ai.prompt, rules: ai.rules, course: "nb", lang: "норвежский", mode: "words" };

describe("buildAiPrompt", () => {
  it("перевод — на языке интерфейса, часть речи — коды, ответ — только строки", () => {
    const p = buildAiPrompt(base);
    expect(p).toContain("Изучаемый язык — норвежский.");
    expect(p).toContain("перевод — на русском");
    expect(p).toContain(POS_CODES.join(", "));
    expect(p).toContain("без заголовка, нумерации");
  });

  it("свои слова — в конце; пусто — промпт кончается просьбой, слова допишут в чате", () => {
    expect(buildAiPrompt({ ...base, words: "  bok\nå lese\n" }).endsWith("\nbok\nå lese")).toBe(true);
    expect(buildAiPrompt(base).endsWith(ai.prompt.words)).toBe(true);
  });

  it("слова на тему: число и тема; без темы — слова на каждый день", () => {
    expect(buildAiPrompt({ ...base, mode: "topic", topic: " Кухня ", count: 30 })).toContain("Подбери 30 полезных слов на тему «Кухня».");
    expect(buildAiPrompt({ ...base, mode: "topic", topic: "" })).toContain("Подбери 20 полезных слов на каждый день.");
  });

  it("уровень — только если известен", () => {
    const withLevel = buildAiPrompt({ ...base, level: "B1" });
    expect(withLevel).toContain("Мой уровень — B1.");
    expect(withLevel).toContain("словами уровня B1 или проще");
    expect(buildAiPrompt(base)).not.toContain("уровень");
  });

  it("для норвежского — артикль и å, для других курсов — нет", () => {
    expect(buildAiPrompt(base)).toContain("en bok, et hus, å lese");
    expect(buildAiPrompt({ ...base, course: "en", lang: "английский" })).not.toContain("å lese");
  });

  it("плейсхолдеры заполнены во всех четырёх языках", () => {
    for (const w of [en, ru, no, lt]) {
      const m = w.editCollection.modals.ai;
      for (const mode of ["words", "topic"] as const) {
        const p = buildAiPrompt({ text: m.prompt, rules: m.rules, course: "nb", lang: "x", level: "A2", mode, topic: "y" });
        expect(p).not.toMatch(/\{\w+\}/);
      }
    }
  });

  it("ответ в заданном формате читается разборщиком целиком", () => {
    const reply = "en bok; книга; Noe man leser; Jeg leser en bok; noun\nå lese; читать; Å se på tekst og forstå den; Hun leser avisen; verb";
    const res = parseImportText(reply);
    expect(res.words).toHaveLength(2);
    expect(res.skipped).toEqual([]);
    expect(res.words[1]).toEqual({ word: "å lese", translation: "читать", explanation: "Å se på tekst og forstå den", example: "Hun leser avisen", partOfSpeech: "verb" });
  });
});
