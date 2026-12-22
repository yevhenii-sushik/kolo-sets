import { describe, expect, it } from "vitest";
import { normalizeWord, parseImportText, splitLine } from "./importText";

describe("splitLine", () => {
  it("табуляция — так вставляется из Excel, Google Таблиц, Quizlet и Anki", () => {
    expect(splitLine("hund\tсобака")).toEqual(["hund", "собака"]);
  });

  it("точка с запятой — прежний формат со всеми полями", () => {
    expect(splitLine("skrive; писать; å uttrykke tanker; Jeg skriver en bok; verb")).toEqual([
      "skrive",
      "писать",
      "å uttrykke tanker",
      "Jeg skriver en bok",
      "verb",
    ]);
  });

  it("тире с пробелами и знак равенства", () => {
    expect(splitLine("hund — собака")).toEqual(["hund", "собака"]);
    expect(splitLine("hund – собака")).toEqual(["hund", "собака"]);
    expect(splitLine("hund - собака")).toEqual(["hund", "собака"]);
    expect(splitLine("hund = собака")).toEqual(["hund", "собака"]);
    expect(splitLine("hund=собака")).toEqual(["hund", "собака"]);
  });

  it("дефис без пробелов не делит: e-mail и составные слова целы", () => {
    expect(splitLine("e-mail")).toBeNull();
    expect(splitLine("e-post - электронная почта")).toEqual(["e-post", "электронная почта"]);
  });

  it("табуляция побеждает «;» и тире внутри примера", () => {
    expect(splitLine("skrive\tписать\t\tJeg skriver; du leser - vi ser")).toEqual(["skrive", "писать", "", "Jeg skriver; du leser - vi ser"]);
  });

  it("поля в кавычках из CSV", () => {
    expect(splitLine('"hund";"собака"')).toEqual(["hund", "собака"]);
  });

  it("запятая — не разделитель: перевод может быть через запятую", () => {
    expect(splitLine("skrive, писать")).toBeNull();
    expect(splitLine("skrive; писать, записывать")).toEqual(["skrive", "писать, записывать"]);
  });
});

describe("parseImportText", () => {
  it("смешанные разделители, пустые строки и окончания строк Windows", () => {
    const res = parseImportText("hund\tсобака\r\n\r\nkatt; кошка\nhus — дом\n");
    expect(res.words.map((w) => [w.word, w.translation])).toEqual([
      ["hund", "собака"],
      ["katt", "кошка"],
      ["hus", "дом"],
    ]);
    expect(res.skipped).toEqual([]);
  });

  it("строки без перевода — в пропущенные с номером строки", () => {
    const res = parseImportText("hund\tсобака\nkatt\n\nhus;");
    expect(res.words).toHaveLength(1);
    expect(res.skipped).toEqual([
      { line: 2, text: "katt" },
      { line: 4, text: "hus;" },
    ]);
  });

  it("служебные строки Anki пропускаются молча", () => {
    const res = parseImportText("#separator:tab\n#html:false\nhund\tсобака");
    expect(res.words).toHaveLength(1);
    expect(res.skipped).toEqual([]);
  });

  it("дубль — то же слово с тем же переводом, в наборе или выше в списке; регистр и пробелы не важны", () => {
    const res = parseImportText("Hund\tсобака\nhund\t Собака \nbank\tберег\nkatt\tкошка", [
      { word: "bank", translation: "банк" },
      { word: "katt", translation: "кошка" },
    ]);
    // «bank — берег» не дубль «bank — банк»: другое значение
    expect(res.words.map((w) => w.word)).toEqual(["Hund", "bank"]);
    expect(res.duplicates.map((d) => d.line)).toEqual([2, 4]);
  });

  it("диакритика различает слова", () => {
    const res = parseImportText("for\tдля\nfør\tдо", [{ word: "for", translation: "для" }]);
    expect(res.words.map((w) => w.word)).toEqual(["før"]);
  });

  it("лишние столбцы (например, теги Anki) не мешают", () => {
    const res = parseImportText("hund\tсобака\tdyr\tHunden sover\tsubstantiv\ttag1 tag2");
    expect(res.words[0]).toEqual({ word: "hund", translation: "собака", explanation: "dyr", example: "Hunden sover", partOfSpeech: "substantiv" });
  });

  it("ничего не распознано — пустой список слов, все строки в пропущенных", () => {
    const res = parseImportText("просто текст\nещё строка");
    expect(res.words).toEqual([]);
    expect(res.skipped).toHaveLength(2);
  });
});

// Ответ ИИ вставляется без правки, даже если ИИ не послушался промпта (docs/specs/15-words-tab.md, С4)
describe("parseImportText: ответ ИИ", () => {
  const card = "en bok; книга; Noe man leser; Jeg leser en bok; noun";

  it("блок кода вокруг списка", () => {
    const res = parseImportText("```csv\n" + card + "\nå lese; читать; Å se på tekst; Hun leser; verb\n```");
    expect(res.words.map((w) => w.word)).toEqual(["en bok", "å lese"]);
    expect(res.skipped).toEqual([]);
  });

  it("нумерация и маркеры списка в начале строки", () => {
    const res = parseImportText("1. en bok; книга\n2) et hus; дом\n- en katt; кошка\n* å gå; идти\n• rask; быстрый");
    expect(res.words.map((w) => w.word)).toEqual(["en bok", "et hus", "en katt", "å gå", "rask"]);
    expect(res.skipped).toEqual([]);
  });

  it("строка-заголовок на любом языке интерфейса и вступление с двоеточием", () => {
    for (const header of ["word; translation; explanation; example; part of speech", "Слово; Перевод; Объяснение", "Ord; Oversettelse", "Žodis; Vertimas"]) {
      const res = parseImportText(`Вот список слов:\n${header}\n${card}`);
      expect(res.words.map((w) => w.word)).toEqual(["en bok"]);
      expect(res.skipped).toEqual([]);
    }
  });

  it("настоящая карточка со словом «word» не принимается за заголовок", () => {
    expect(parseImportText("word; слово").words).toHaveLength(1);
  });

  it("таблица Markdown", () => {
    const res = parseImportText("| Слово | Перевод |\n|---|:---:|\n| en bok | книга |\n| et hus | дом |");
    expect(res.words.map((w) => [w.word, w.translation])).toEqual([
      ["en bok", "книга"],
      ["et hus", "дом"],
    ]);
    expect(res.skipped).toEqual([]);
  });

  it("жирное слово и BOM в начале файла", () => {
    const res = parseImportText("\uFEFF**en bok**; книга");
    expect(res.words[0]).toMatchObject({ word: "en bok", translation: "книга" });
  });

  it("номер строки — по вставленному тексту, а в пропущенных строка как есть", () => {
    const res = parseImportText("```\n1. en bok\n```");
    expect(res.skipped).toEqual([{ line: 2, text: "1. en bok" }]);
  });
});

describe("normalizeWord", () => {
  it("ударение не делает слово другим", () => {
    expect(normalizeWord("Молоко́")).toBe(normalizeWord("молоко"));
    expect(normalizeWord("ёлка")).not.toBe(normalizeWord("елка"));
  });

  it("повтор при импорте находится и с ударением", () => {
    const r = parseImportText("молоко; milk", [{ word: "молоко́", translation: "milk" }]);
    expect(r.words).toHaveLength(0);
    expect(r.duplicates).toHaveLength(1);
  });
});
