import { BackupError, parseBackup } from "../backup/backup";

// Импорт слов файлом (docs/specs/15-words-tab.md, С4, 4.2). Файл не разбирается отдельно: он превращается
// в тот же текст, что вставляют руками (поля через табуляцию, строка — слово), и попадает в поле импорта.
// Дальше работает обычный разборщик src/utils/importText.ts с предпросмотром — человек видит, что прочитано,
// и может поправить до того, как слова добавятся.
//
// .csv, .tsv — таблицы (Excel, Google Таблицы, Quizlet); .txt — выгрузка Anki «Заметки как текст» или любой
// список; .json — свой «Экспорт» набора (src/backup/backup.ts): набор выгружается и загружается обратно.
// .xlsx — не сейчас: нужна библиотека

export const IMPORT_FILE_ACCEPT = ".csv,.tsv,.txt,.json";
// Больше 1 МБ слов не бывает — это десятки тысяч строк; файл крупнее скорее всего не тот
export const IMPORT_FILE_MAX = 1024 * 1024;

export type ImportFileError = "type" | "tooBig" | "notKolo" | "empty" | "read";
export type ImportFileResult = { text: string } | { error: ImportFileError };

const extOf = (name: string) => name.toLowerCase().match(/\.([a-z]+)$/)?.[1] ?? "";

// Поле в одну строку: табуляция и перевод строки внутри поля сломали бы строку текста
const flat = (s: string) => s.replace(/\s+/g, " ").trim();

// Разбор таблицы с кавычками по RFC 4180: поле в кавычках может содержать разделитель и перевод строки,
// "" внутри — одна кавычка
export function parseDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let atStart = true; // кавычка открывает поле, только если стоит первой
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && atStart) {
      quoted = true;
      atStart = false;
    } else if (ch === sep) {
      row.push(field);
      field = "";
      atStart = true;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      atStart = true;
    } else {
      field += ch;
      atStart = false;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// Разделитель CSV: в русской и норвежской локали Excel пишет «;», в английской — «,», Google Таблицы и
// Quizlet — табуляцию. Побеждает тот, которого больше всего в первых строках вне кавычек
export function detectSeparator(text: string): string {
  const head = text.split(/\r?\n/).slice(0, 5).join("\n").replace(/"[^"]*"/g, "");
  const count = (c: string) => head.split(c).length - 1;
  return ["\t", ";", ","].reduce((best, c) => (count(c) > count(best) ? c : best), "\t");
}

// В Anki с «#html:true» поля — HTML: <b>, <br>, &nbsp;
const stripHtml = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

const ANKI_SEPARATORS: Record<string, string> = { tab: "\t", semicolon: ";", comma: ",", space: " ", pipe: "|", colon: ":" };

// Выгрузка Anki «Заметки как текст»: шапка из строк «#ключ:значение». Столбцы guid, типа заметки, колоды и
// меток стоят среди полей — их убираем, иначе первым «словом» стал бы guid
function fromAnki(text: string): string | null {
  const lines = text.split(/\r?\n/);
  const meta = new Map<string, string>();
  let i = 0;
  for (; i < lines.length && lines[i].startsWith("#"); i++) {
    const m = lines[i].match(/^#([^:]+):(.*)$/);
    if (m) meta.set(m[1].trim().toLowerCase(), m[2].trim());
  }
  const sep = ANKI_SEPARATORS[meta.get("separator")?.toLowerCase() ?? ""];
  if (!sep) return null;
  const html = meta.get("html")?.toLowerCase() === "true";
  const drop = new Set(
    ["guid column", "notetype column", "deck column", "tags column"].map((k) => Number(meta.get(k)) - 1).filter((n) => n >= 0),
  );
  return parseDelimited(lines.slice(i).join("\n"), sep)
    .map((row) => row.filter((_, n) => !drop.has(n)).map((f) => flat(html ? stripHtml(f) : f)))
    .filter((row) => row.some(Boolean))
    .map((row) => row.join("\t"))
    .join("\n");
}

const rowsToText = (rows: string[][]) =>
  rows
    .map((row) => row.map(flat))
    .filter((row) => row.some(Boolean))
    .map((row) => row.join("\t"))
    .join("\n");

// Свой «Экспорт» (или резервная копия из настроек): слова всех наборов файла. Прогресс повторений не переносим —
// слова добавляются в этот набор как новые; копию с прогрессом восстанавливают в настройках
function fromKoloJson(text: string): ImportFileResult {
  try {
    const { collections } = parseBackup(text);
    const lines = collections.flatMap((c) =>
      c.cards.map((card) => [card.word, card.translation, card.explanation, card.example, card.partOfSpeech].map(flat).join("\t")),
    );
    return lines.length ? { text: lines.join("\n") } : { error: "empty" };
  } catch (e) {
    if (e instanceof BackupError) return { error: "notKolo" };
    throw e;
  }
}

/** Содержимое файла → текст для поля импорта */
export function importFileToText(name: string, content: string): ImportFileResult {
  const text = content.replace(/^\uFEFF/, "");
  const ext = extOf(name);
  let out: string;
  if (ext === "json") return fromKoloJson(text);
  if (ext === "csv") out = fromAnki(text) ?? rowsToText(parseDelimited(text, detectSeparator(text)));
  else if (ext === "tsv") out = fromAnki(text) ?? rowsToText(parseDelimited(text, "\t"));
  // .txt — как вставленный текст: разделитель в каждой строке свой. Выгрузка Anki — по своей шапке
  else if (ext === "txt") out = fromAnki(text) ?? text;
  else return { error: "type" };
  return out.trim() ? { text: out } : { error: "empty" };
}

/** Прочитать файл: тип, размер, UTF-8 (BOM убирается) */
export async function readImportFile(file: File): Promise<ImportFileResult> {
  if (!IMPORT_FILE_ACCEPT.split(",").includes(`.${extOf(file.name)}`)) return { error: "type" };
  if (file.size > IMPORT_FILE_MAX) return { error: "tooBig" };
  let content: string;
  try {
    content = await file.text();
  } catch {
    return { error: "read" };
  }
  return importFileToText(file.name, content);
}
