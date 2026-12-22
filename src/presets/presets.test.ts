import { describe, expect, it } from "vitest";
import { LANGUAGES, PAUSED_LANGUAGES } from "../locales/languages";
import { getCourseLanguage } from "../courses/languages";
import en from "../locales/en/words/words.json";
import { withoutStress } from "../utils/stress";
import {
  PRESET_LEVELS,
  PRESET_TOPICS,
  type PresetFile,
  type PresetLevel,
  translationLanguages,
  defaultTranslationLanguage,
  levelTranslationLanguages,
  nativeExplanationLanguages,
  parsePresetId,
  presetId,
} from "./levels";
import { firstMissingPreset, presetHasNativeExplanations } from "./index";

// Проверка содержимого готовых наборов: формат, переводы, повторы (docs/specs/05-ready-sets.md).
// Вычитки нет — тест ловит то, что можно поймать машиной
const FILES = import.meta.glob<PresetFile>("./*/*/*.json", { eager: true, import: "default" });
const WORDS = import.meta.glob<{ ready?: { topics?: Record<string, string>; levels?: Record<string, string> } }>(
  "../locales/*/words/words.json",
  { eager: true, import: "default" },
);

const POS = Object.keys(en.pos);
const sets = Object.entries(FILES).map(([path, file]) => {
  const [, course, levelDir, topic] = path.match(/^\.\/([^/]+)\/([^/]+)\/([^/]+)\.json$/) ?? [];
  return { path, course, level: levelDir?.toUpperCase() as PresetLevel, levelDir, topic, file };
});

const clean = (s: unknown) => typeof s === "string" && s.length > 0 && s === s.trim() && !/\s{2,}/.test(s);

describe("готовые наборы: файлы", () => {
  it("есть хотя бы один набор", () => {
    expect(sets.length).toBeGreaterThan(0);
  });

  it.each(sets)("$path: курс, уровень и тема из пути существуют", ({ course, level, levelDir, topic }) => {
    expect(getCourseLanguage(course), `курс ${course}`).toBeDefined();
    expect(levelDir, "папка уровня — строчными").toBe(levelDir.toLowerCase());
    expect(PRESET_LEVELS).toContain(level);
    expect(PRESET_TOPICS[level], `тема ${topic}`).toContain(topic);
  });

  it.each(sets)("$path: версия и число карточек", ({ file }) => {
    expect(Number.isInteger(file.version) && file.version >= 1).toBe(true);
    expect(file.cards.length).toBeGreaterThanOrEqual(15);
    expect(file.cards.length).toBeLessThanOrEqual(25);
  });

  it.each(sets)("$path: карточки заполнены", ({ course, level, file }) => {
    const langs = levelTranslationLanguages(course, level);
    const paused: readonly string[] = PAUSED_LANGUAGES;
    const ids = new Set<string>();
    for (const card of file.cards) {
      const where = `${card.id} (${card.word})`;
      expect(card.id, where).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(ids.has(card.id), `повтор id ${where}`).toBe(false);
      ids.add(card.id);
      expect(clean(card.word), `word ${where}`).toBe(true);
      expect(clean(card.example), `example ${where}`).toBe(true);
      expect(typeof card.explanation === "string" && card.explanation === card.explanation.trim(), `explanation ${where}`).toBe(true);
      expect(POS, `partOfSpeech ${where}`).toContain(card.partOfSpeech);
      for (const lang of langs) expect(clean(card.translation[lang]), `перевод ${lang}: ${where}`).toBe(true);
      // Перевод на язык самого курса не нужен — его быть не должно, чтобы не путать. Старые переводы на языки
      // на паузе (2026-12-22) остаются в наборах A1, но не требуются
      const keys = Object.keys(card.translation).filter((k) => !paused.includes(k));
      expect(keys.sort(), `языки перевода: ${where}`).toEqual([...langs].sort());
    }
  });

  // Объяснение на родном языке (docs/specs/15-words-tab.md, С5): норвежский A1–A2 — у каждой карточки на русском,
  // с B1 — ни у одной. Короткое, своё (не тот же перевод) и законченное предложение
  it.each(sets)("$path: объяснение на родном языке", ({ course, level, file }) => {
    const langs = nativeExplanationLanguages(course, level);
    for (const card of file.cards) {
      const where = `${card.id} (${card.word})`;
      if (langs.length === 0) {
        expect(card.explanationTr, `explanationTr не нужен на ${level}: ${where}`).toBeUndefined();
        continue;
      }
      expect(Object.keys(card.explanationTr ?? {}).sort(), `explanationTr: ${where}`).toEqual([...langs].sort());
      for (const lang of langs) {
        const text = card.explanationTr?.[lang];
        expect(clean(text), `explanationTr.${lang}: ${where}`).toBe(true);
        expect(text!.length, `explanationTr.${lang} длиннее 220 знаков: ${where}`).toBeLessThanOrEqual(220);
        expect(text, `explanationTr.${lang} — законченное предложение: ${where}`).toMatch(/[.!?…»)]$/);
        expect(text!.toLowerCase(), `explanationTr.${lang} повторяет перевод: ${where}`).not.toBe(card.translation[lang]?.toLowerCase());
      }
    }
  });

  // Во всём курсе, на всех уровнях, и без учёта ударения: «молоко́» в A1 и в A2 — повтор
  it("одно слово не встречается в двух наборах одного курса", () => {
    const seen = new Map<string, string>();
    for (const { course, level, topic, file } of sets) {
      for (const card of file.cards) {
        const key = `${course}/${withoutStress(card.word).toLowerCase()}`;
        expect(seen.get(key), `«${card.word}» уже есть в ${seen.get(key)}`).toBeUndefined();
        seen.set(key, `${level}/${topic}`);
      }
    }
  });
});

// Ударения в русском курсе (docs/specs/10-russian-course.md): знак U+0301 после ударной гласной в каждом
// слове из двух и больше слогов — и в самом слове, и в примере. В односложных и в словах с «ё» знака нет
const STRESSED_COURSES = ["ru"];
const VOWELS = "аеёиоуыэюя";

function stressProblems(text: string): string[] {
  const problems: string[] = [];
  for (const [token] of text.normalize("NFC").matchAll(/[\p{L}\p{M}]+/gu)) {
    if (!/\p{Script=Cyrillic}/u.test(token)) continue;
    const lower = token.toLowerCase();
    const letters = Array.from(lower);
    const vowels = letters.filter((ch) => VOWELS.includes(ch)).length;
    const marks = letters.filter((ch) => ch === "\u0301").length;
    letters.forEach((ch, i) => {
      if (ch === "\u0301" && !VOWELS.includes(letters[i - 1] ?? "")) problems.push(`${token}: знак не после гласной`);
    });
    if (lower.includes("ё")) {
      if (marks > 0) problems.push(`${token}: над «ё» знак не нужен`);
    } else if (vowels >= 2 && marks !== 1) problems.push(`${token}: ${marks ? "больше одного ударения" : "нет ударения"}`);
    else if (vowels < 2 && marks > 0) problems.push(`${token}: в односложном слове знак не нужен`);
  }
  return problems;
}

describe("готовые наборы: ударения", () => {
  it("проверка ударений сама ловит ошибки", () => {
    expect(stressProblems("соба́ка, дом, ёлка, чита́ть / прочита́ть, по-ру́сски")).toEqual([]);
    expect(stressProblems("собака")).toHaveLength(1);
    expect(stressProblems("до́м")).toHaveLength(1);
    expect(stressProblems("ё́лка")).toHaveLength(1);
    expect(stressProblems("со́ба́ка")).toHaveLength(1);
    expect(stressProblems("сн\u0301ег")).toHaveLength(2);
    expect(stressProblems("Hello, Anna")).toEqual([]);
  });

  const stressed = sets.filter(({ course }) => STRESSED_COURSES.includes(course));
  it.each(stressed.length ? stressed : [null])("%s: ударения в слове и в примере", (set) => {
    if (!set) return;
    for (const card of set.file.cards) {
      expect(stressProblems(card.word), `word ${card.id}`).toEqual([]);
      expect(stressProblems(card.example), `example ${card.id}`).toEqual([]);
      expect(card.explanation.includes("\u0301"), `в объяснении ударений нет: ${card.id}`).toBe(false);
    }
  });
});

describe("готовые наборы: названия на всех языках интерфейса", () => {
  it.each(LANGUAGES.map((l) => l.code))("%s: все темы и уровни", (code) => {
    const ready = WORDS[`../locales/${code}/words/words.json`]?.ready;
    for (const level of PRESET_LEVELS) {
      expect(clean(ready?.levels?.[level]), `уровень ${level}`).toBe(true);
      for (const topic of PRESET_TOPICS[level]) expect(clean(ready?.topics?.[topic]), `тема ${topic}`).toBe(true);
    }
  });
});

describe("язык перевода", () => {
  it("все языки интерфейса, кроме языка курса", () => {
    expect(translationLanguages("nb")).not.toContain("no");
    expect(translationLanguages("nb")).toContain("en");
    expect(translationLanguages("en")).not.toContain("en");
    expect(translationLanguages("pt")).not.toContain("pt-BR");
    expect(translationLanguages("it")).toHaveLength(LANGUAGES.length);
  });

  it("по умолчанию — язык интерфейса, а если он совпадает с курсом — английский", () => {
    expect(defaultTranslationLanguage("nb", "ru")).toBe("ru");
    expect(defaultTranslationLanguage("nb", "no")).toBe("en");
    expect(defaultTranslationLanguage("en", "lt")).toBe("lt");
    expect(translationLanguages("en")).toContain(defaultTranslationLanguage("en", "en"));
  });
});

// Норвежский A2–B2 — только с русским переводом (docs/specs/13-norwegian-b2.md)
describe("языки перевода по уровням", () => {
  it("норвежский A1 — на все языки, A2–B2 — только на русский", () => {
    expect(levelTranslationLanguages("nb", "A1")).toEqual(translationLanguages("nb"));
    for (const level of ["A2", "B1", "B2"] as const) expect(levelTranslationLanguages("nb", level)).toEqual(["ru"]);
    expect(levelTranslationLanguages("en", "A2")).toEqual(translationLanguages("en"));
  });

  it("объяснение на русском — у наборов A1–A2 с русским переводом", () => {
    expect(presetHasNativeExplanations("nb-a1-food", "ru")).toBe(true);
    expect(presetHasNativeExplanations("nb-a2-cooking", "ru")).toBe(true);
    expect(presetHasNativeExplanations("nb-a1-food", "en")).toBe(false);
    expect(presetHasNativeExplanations("nb-b1-career", "ru")).toBe(false);
    expect(presetHasNativeExplanations("nb-a1-nope", "ru")).toBe(false);
  });

  it("«Первые шаги» не предлагают тему без перевода на язык ученика", () => {
    const a1 = new Set(PRESET_TOPICS.A1.map((topic) => `nb-a1-${topic}`));
    expect(firstMissingPreset("nb", a1, "en")).toBeNull();
    expect(firstMissingPreset("nb", a1, "ru")?.level).toBe("A2");
  });

  it("…и тему уровня, закрытого до экзамена (docs/specs/15-words-tab.md, С7)", () => {
    const a1 = new Set(PRESET_TOPICS.A1.map((topic) => `nb-a1-${topic}`));
    expect(firstMissingPreset("nb", a1, "ru", (level) => level === "A1")).toBeNull();
    expect(firstMissingPreset("nb", new Set(), "ru", (level) => level === "A1")?.level).toBe("A1");
  });
});

describe("parsePresetId", () => {
  it("уровень и тема из id готового набора; свой набор — null", () => {
    expect(parsePresetId(presetId("nb", "B1", "work"))).toEqual({ level: "B1", topic: "work" });
    expect(parsePresetId("nb-a1-food")).toEqual({ level: "A1", topic: "food" });
    expect(parsePresetId("my-set")).toBeNull();
    expect(parsePresetId("nb-c1-x")).toBeNull();
  });
});
