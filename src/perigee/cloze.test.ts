import { describe, expect, it } from "vitest";
import { blankExample } from "./cloze";

const blank = (word: string, example: string) => {
  const c = blankExample({ word, example });
  return c ? `${c.before}[${c.answer}]${c.after}` : null;
};

describe("blankExample", () => {
  it("точное совпадение, без учёта регистра", () => {
    expect(blank("bil", "Bil er dyr.")).toBe("[Bil] er dyr.");
    expect(blank("hus", "Vi har et stort hus.")).toBe("Vi har et stort [hus].");
  });

  it("другая форма слова и слово с артиклем или частицей", () => {
    expect(blank("hus", "Huset er gammelt.")).toBe("[Huset] er gammelt.");
    expect(blank("å spise", "Jeg spiser frokost.")).toBe("Jeg [spiser] frokost.");
    expect(blank("en bil", "Bilen står ute.")).toBe("[Bilen] står ute.");
  });

  it("фраза — только целиком", () => {
    expect(blank("ta seg sammen", "Du må ta deg sammen.")).toBeNull();
    expect(blank("god morgen", "God morgen, alle sammen!")).toBe("[God morgen], alle sammen!");
  });

  it("сомнения — без пропуска", () => {
    expect(blank("hus", "")).toBeNull();
    expect(blank("bok", "Han leser.")).toBeNull();
    expect(blank("spise", "Vi spiser og spiste.")).toBeNull(); // два кандидата
    expect(blank("a", "a b c")).toBeNull(); // слишком короткое
  });

  it("ударение не мешает найти слово (docs/specs/10-russian-course.md)", () => {
    expect(blank("соба́ка", "У меня́ есть соба́ка.")).toBe("У меня́ есть [соба́ка].");
    expect(blank("соба́ка", "Я ви́жу собаку.")).toBe("Я ви́жу [собаку].");
    expect(blank("молоко́", "Я пью молоко́.")).toBe("Я пью [молоко́].");
  });

  it("русские формы: другое окончание и ударение на другом слоге", () => {
    expect(blank("рука́", "Дай мне ру́ку.")).toBe("Дай мне [ру́ку].");
    expect(blank("но́вый", "Э́то но́вая маши́на.")).toBe("Э́то [но́вая] маши́на.");
    expect(blank("чита́ть", "Я чита́ю кни́гу.")).toBe("Я [чита́ю] кни́гу.");
    expect(blank("ма́ма", "Я люблю́ ма́му.")).toBe("Я люблю́ [ма́му].");
    expect(blank("стол", "Кни́га на столе́.")).toBe("Кни́га на [столе́].");
  });

  it("пара видов: ищем каждый глагол", () => {
    expect(blank("чита́ть / прочита́ть", "Я прочита́л кни́гу.")).toBe("Я [прочита́л] кни́гу.");
    expect(blank("чита́ть / прочита́ть", "Я люблю́ чита́ть.")).toBe("Я люблю́ [чита́ть].");
    expect(blank("glad / lykkelig", "Hun er lykkelig.")).toBe("Hun er [lykkelig].");
  });

  it("фраза с ударениями — целиком, вместе со знаками", () => {
    expect(blank("до свида́ния", "До свида́ния, ма́ма!")).toBe("[До свида́ния], ма́ма!");
    expect(blank("до свидания", "Ну, до свида́ния!")).toBe("Ну, [до свида́ния]!");
  });
});
