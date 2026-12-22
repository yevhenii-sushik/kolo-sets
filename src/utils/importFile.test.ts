import { describe, expect, it } from "vitest";
import { buildBackup } from "../backup/backup";
import type { Collection } from "../types";
import { detectSeparator, importFileToText, IMPORT_FILE_MAX, parseDelimited, readImportFile } from "./importFile";
import { parseImportText } from "./importText";

// Файл → текст поля импорта → тот же разборщик (docs/specs/15-words-tab.md, С4, 4.2)
const words = (name: string, content: string) => {
  const r = importFileToText(name, content);
  if (!("text" in r)) throw new Error(r.error);
  return parseImportText(r.text).words;
};

describe("parseDelimited", () => {
  it("кавычки по RFC 4180: разделитель, перевод строки и \"\" внутри поля", () => {
    expect(parseDelimited('hund,"собака, пёс"\n"si ""hei""","сказать\nпривет"\n', ",")).toEqual([
      ["hund", "собака, пёс"],
      ['si "hei"', "сказать\nпривет"],
    ]);
  });

  it("окончания строк Windows", () => {
    expect(parseDelimited("a;b\r\nc;d", ";")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });
});

describe("detectSeparator", () => {
  it("Excel в русской локали — «;», в английской — «,», Google Таблицы — табуляция", () => {
    expect(detectSeparator("hund;собака\nkatt;кошка")).toBe(";");
    expect(detectSeparator("hund,dog\ncat,katt")).toBe(",");
    expect(detectSeparator("hund\tсобака, пёс")).toBe("\t");
  });

  it("запятая в кавычках не считается", () => {
    expect(detectSeparator('hund;"собака, пёс, шавка"')).toBe(";");
  });
});

describe("importFileToText", () => {
  it("CSV из Excel с BOM и запятой", () => {
    expect(words("list.csv", "\uFEFFword,translation\nhund,\"собака, пёс\"\nkatt,кошка\n")).toEqual([
      { word: "hund", translation: "собака, пёс", explanation: "", example: "", partOfSpeech: "" },
      { word: "katt", translation: "кошка", explanation: "", example: "", partOfSpeech: "" },
    ]);
  });

  it("TSV: поле с переводом строки остаётся одной строкой", () => {
    expect(words("list.tsv", 'hund\t"собака\nпёс"\tdyr')).toEqual([
      { word: "hund", translation: "собака пёс", explanation: "dyr", example: "", partOfSpeech: "" },
    ]);
  });

  it("выгрузка Anki «Заметки как текст»: шапка, HTML, столбцы guid, колоды и меток", () => {
    const anki = [
      "#separator:tab",
      "#html:true",
      "#guid column:1",
      "#deck column:2",
      "#tags column:5",
      "abc123\tNorsk\t<b>en bok</b>\tкнига&nbsp;<br>том\tsubstantiv",
    ].join("\n");
    expect(words("Norsk.txt", anki)).toEqual([
      { word: "en bok", translation: "книга том", explanation: "", example: "", partOfSpeech: "" },
    ]);
  });

  it(".txt без шапки — как вставленный текст: разделитель в каждой строке свой", () => {
    expect(words("words.txt", "hund — собака\nkatt; кошка").map((w) => w.word)).toEqual(["hund", "katt"]);
  });

  it("свой «Экспорт» набора читается обратно: все поля карточек", () => {
    const now = new Date("2026-12-22T00:00:00Z");
    const set: Collection = {
      id: "s1",
      name: "Мой набор",
      language: "nb-NO",
      createdAt: now,
      cards: [
        {
          id: "c1",
          word: "å lese",
          translation: "читать",
          explanation: "Å se på\ttekst",
          example: "Jeg leser.",
          partOfSpeech: "verb",
          createdAt: now,
          srsData: { easinessFactor: 2.5, interval: 3, repetitions: 2, nextReview: now },
        },
      ],
    };
    expect(words("kolo-moj-nabor.json", buildBackup([set], [], now))).toEqual([
      { word: "å lese", translation: "читать", explanation: "Å se på tekst", example: "Jeg leser.", partOfSpeech: "verb" },
    ]);
  });

  it("чужой JSON, пустой файл и незнакомый тип — ошибки, а не пустой список", () => {
    expect(importFileToText("data.json", '{"a":1}')).toEqual({ error: "notKolo" });
    expect(importFileToText("data.json", "не json")).toEqual({ error: "notKolo" });
    expect(importFileToText("empty.csv", "\uFEFF\n")).toEqual({ error: "empty" });
    expect(importFileToText("deck.xlsx", "PK")).toEqual({ error: "type" });
  });
});

describe("readImportFile", () => {
  it("UTF-8 с BOM", async () => {
    const file = new File([new Uint8Array([0xef, 0xbb, 0xbf]), "hund;собака"], "a.csv");
    expect(await readImportFile(file)).toEqual({ text: "hund\tсобака" });
  });

  it("больше 1 МБ — отказ без чтения", async () => {
    const file = new File(["x".repeat(IMPORT_FILE_MAX + 1)], "big.txt");
    expect(await readImportFile(file)).toEqual({ error: "tooBig" });
  });

  it("тип по расширению", async () => {
    expect(await readImportFile(new File(["x"], "deck.apkg"))).toEqual({ error: "type" });
  });
});
