import { describe, expect, it } from "vitest";
import { fillFrom } from "./fillFrom";
import { getTranslations, loadTranslations } from "./index";
import { LANGUAGES } from "./languages";

describe("частичный перевод", () => {
  const en = { a: "A", nested: { b: "B", c: "C" }, list: ["x", "y"], count: { one: "{n} word", other: "{n} words" } };

  it("недостающие ключи — из английского, по одному", () => {
    expect(fillFrom(en, { nested: { b: "Б" } })).toEqual({ ...en, nested: { b: "Б", c: "C" } });
  });

  it("массивы — целиком, лишние формы множественного числа сохраняются", () => {
    expect(fillFrom(en, { list: ["икс"] }).list).toEqual(["икс"]);
    expect(fillFrom(en, { count: { one: "{n} слово", few: "{n} слова" } }).count).toEqual({ one: "{n} слово", other: "{n} words", few: "{n} слова" });
  });

  it("пусто или не того типа — остаётся английское", () => {
    expect(fillFrom(en, undefined)).toBe(en);
    expect(fillFrom(en, { a: 5, nested: "oops" })).toEqual(en);
  });

  it("переведённое — на языке, непереведённое — по-английски", async () => {
    const [en, de, es, fr] = await Promise.all((["en", "de", "es", "fr"] as const).map(loadTranslations));
    expect(de.words.flashcards.settings.title).toBe("Karteneinstellungen");
    expect(de.words.quiz.settings.title).toBe("Quiz-Einstellungen");
    expect(de.words.editCollection.modals.importTitle).toBe("Wörter importieren");
    expect(es.words.flashcards.levels.know).toBe("Lo sé");
    expect(de.close).toBe("Schließen");
    expect(fr.close).toBe("Fermer");
    // Совет дня и ежедневную игру не переводим — обе скрыты флагами (docs/roadmap.md, 2026-11-27),
    // так что они надёжно проверяют подстановку английского
    expect(fr.home.tips).toEqual(en.home.tips);
    expect(de.home.tips).toEqual(en.home.tips);
    expect(es.game).toEqual(en.game);
  });
});

// Шаг 18: каждый язык — свой файл, грузится по запросу (docs/specs/09-lithuanian.md)
describe("переводы по языку", () => {
  it("каждый язык из списка загружается", async () => {
    for (const { code } of LANGUAGES) {
      const t = await loadTranslations(code);
      expect(typeof t.close).toBe("string");
      expect(getTranslations(code)).toBe(t);
    }
  });
});

// Числа: у каждого языка свои формы (литовскому для 10–20 нужна other, русскому — many). Где в английском
// строка с числом ({ one, other }), у языка должны быть все формы, которые Intl выбирает для целых чисел,
// иначе plural() молча возьмёт other — для литовского и русского это неверный падеж (docs/specs/09-lithuanian.md)
describe("формы числа у каждого языка", () => {
  const isPlural = (v: unknown): v is Record<string, string> =>
    !!v && typeof v === "object" && !Array.isArray(v) && "one" in v && "other" in v && Object.keys(v).every((k) => ["zero", "one", "two", "few", "many", "other"].includes(k));
  const missing = (en: unknown, t: unknown, needed: Set<string>, path: string, out: string[]) => {
    if (isPlural(en)) {
      // Строка не переведена (подставлен английский) — не наше дело здесь: это проверяет полнота перевода
      if (t === en) return;
      for (const form of needed) if (!(t as Record<string, string>)?.[form]) out.push(`${path}.${form}`);
      return;
    }
    if (en && typeof en === "object" && t && typeof t === "object")
      for (const [k, v] of Object.entries(en)) missing(v, (t as Record<string, unknown>)[k], needed, `${path}.${k}`, out);
  };

  it.each(LANGUAGES.map((l) => l.code))("%s", async (code) => {
    const [en, t] = await Promise.all([loadTranslations("en"), loadTranslations(code)]);
    const rules = new Intl.PluralRules(code);
    const needed = new Set(Array.from({ length: 200 }, (_, n) => rules.select(n)));
    const out: string[] = [];
    missing(en, t, needed, code, out);
    expect(out).toEqual([]);
  });
});
