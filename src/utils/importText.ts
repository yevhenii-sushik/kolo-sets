import { withoutStress } from "./stress";

// Импорт списка слов — чистая логика без React и Firebase (docs/specs/06-audit-fixes.md, шаг 2).
//
// Раньше понимали только «;», и список из Excel, Google Таблиц, Quizlet или Anki (там поля через табуляцию)
// давал «Слова импортированы: 0». Теперь разделитель определяется в каждой строке: табуляция, «;», тире
// с пробелами вокруг (« — », « – », « - ») или «=». Тире без пробелов не разделитель: e-mail и
// составные слова остаются целыми. Запятая — тоже нет: переводы часто через запятую («писать, записывать»).

export interface ImportedWord {
  word: string;
  translation: string;
  explanation: string;
  example: string;
  partOfSpeech: string;
}

export interface ImportLine {
  line: number; // номер строки во вставленном тексте, с 1
  text: string;
}

export interface ParsedImport {
  words: ImportedWord[];
  skipped: ImportLine[]; // нет слова или перевода — показать, что исправить
  duplicates: ImportLine[]; // такое слово с таким же переводом уже есть в наборе или выше в списке
}

// Порядок важен: табуляция побеждает — в строке из таблицы «;» или тире могут быть внутри примера
const SEPARATORS: RegExp[] = [/\t/, /;/, /\s+—\s+/, /\s+–\s+/, /\s+-\s+/, /\s*=\s*/];

// Поле из CSV может прийти в кавычках: "word" → word. ИИ любит выделять слово жирным или как код: **hund**, `hund`
const unquote = (s: string) => {
  let t = s.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) t = t.slice(1, -1).trim();
  const wrap = t.match(/^(\*\*|__|`)(.+)\1$/);
  return wrap ? wrap[2].trim() : t;
};

/** Разбить одну строку на поля; null — разделителя нет */
export function splitLine(line: string): string[] | null {
  // Таблица Markdown — так ИИ отвечает, если не просить иначе: | hund | собака |
  if (line.startsWith("|")) return line.replace(/^\|/, "").replace(/\|$/, "").split("|").map(unquote);
  for (const sep of SEPARATORS) {
    if (sep.test(line)) return line.split(sep).map(unquote);
  }
  return null;
}

// Что ИИ добавляет к ответу, даже когда просят только строки (docs/specs/15-words-tab.md, С4):
// ``` вокруг списка, нумерацию или маркеры, строку-заголовок, вступление «Вот список:».
// Такие строки пропускаем молча, а номер и маркер срезаем — иначе каждая строка ушла бы в «не распознаны»
const FENCE = /^(```|~~~)/;
const TABLE_RULE = /^\|?[\s:|-]*-[\s:|-]*\|?$/; // |---|:---| — линейка под заголовком таблицы
const LIST_MARK = /^(\d{1,4}[.)]|[-*•–—])\s+/;

// Подписи столбцов на языках интерфейса и в выгрузках Anki/Quizlet. Заголовок — строка, где и слово,
// и перевод — такие подписи: настоящая карточка «word — перевод» сюда не попадёт
const WORD_HEADERS = new Set(["word", "слово", "ord", "žodis", "term", "front", "термин"]);
const TRANSLATION_HEADERS = new Set(["translation", "перевод", "oversettelse", "vertimas", "definition", "meaning", "back", "значение"]);
const isHeader = (parts: string[]) =>
  WORD_HEADERS.has(normalizeWord(parts[0] ?? "")) && TRANSLATION_HEADERS.has(normalizeWord(parts[1] ?? ""));

// Дубль — то же слово с тем же переводом без учёта регистра и лишних пробелов. Только слово сравнивать нельзя:
// «bank» — берег и «bank» — банк — разные карточки. Диакритику не убираем: в норвежском for и før — разные слова
// Без ударений: своё «молоко» и «молоко́» из набора Kolo — одно слово
export const normalizeWord = (s: string) => withoutStress(s).trim().replace(/\s+/g, " ").toLocaleLowerCase();
const keyOf = (word: string, translation: string) => `${normalizeWord(word)}\u0000${normalizeWord(translation)}`;

export function parseImportText(text: string, existing: readonly { word: string; translation: string }[] = []): ParsedImport {
  const seen = new Set(existing.map((c) => keyOf(c.word, c.translation)));
  const result: ParsedImport = { words: [], skipped: [], duplicates: [] };

  // BOM в начале — от файла, сохранённого в Excel или Блокноте
  text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((raw, i) => {
    const trimmed = raw.trim();
    // Пустые строки, служебные строки Anki («#separator:tab», «#html:false») и заголовки Markdown пропускаем молча
    if (!trimmed || trimmed.startsWith("#") || FENCE.test(trimmed) || TABLE_RULE.test(trimmed)) return;
    const line = trimmed.replace(LIST_MARK, "");
    const ref = { line: i + 1, text: trimmed };
    const parts = splitLine(line);
    // Вступление без разделителя («Here is your list:») — не слово, показывать его в «не распознаны» незачем
    if (!parts && line.endsWith(":")) return;
    if (parts && isHeader(parts)) return;
    const [word = "", translation = "", explanation = "", example = "", partOfSpeech = ""] = parts ?? [];
    if (!word || !translation) {
      result.skipped.push(ref);
      return;
    }
    const key = keyOf(word, translation);
    if (seen.has(key)) {
      result.duplicates.push(ref);
      return;
    }
    seen.add(key);
    result.words.push({ word, translation, explanation, example, partOfSpeech });
  });

  return result;
}
