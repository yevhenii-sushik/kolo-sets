import { Card } from "../types";
import { ARTICLES } from "../utils/answerCheck";

// Пропуск в примере (docs/specs/perigee.md, этап C): находим слово карточки в её примере и прячем его.
// Слово в примере часто стоит в другой форме («hus» → «huset», «å spise» → «spiser»), поэтому ищем
// сначала точное совпадение, потом слово с той же основой. Сомневаемся (ни одного или несколько
// кандидатов) — пропуска нет: лучше обычный шаг, чем задание с ошибкой.

export interface Cloze {
  before: string;
  answer: string; // как слово написано в примере
  after: string;
}

const TOKEN = /[\p{L}\p{M}'’-]+/gu;

// «å spise» → «spise», «en bil» → «bil», «l'homme» → «homme»
function bare(word: string): string {
  const w = word.trim();
  if (/^l['’]\S/i.test(w)) return w.slice(2);
  const space = w.indexOf(" ");
  return space > 0 && ARTICLES.has(w.slice(0, space).toLowerCase()) ? w.slice(space + 1).trim() : w;
}

// Сравниваем без регистра и без знака ударения: «соба́ка» найдётся в «Соба́ку» и в «собаку»
const STRESS = /\u0301/g;
const plain = (s: string) => s.replace(STRESS, "").toLowerCase();

// Основа слова. Норвежский и другие: короткие слова целиком, длинные — без последней буквы (spise → spis-er, -te).
// Русский и другие кириллические меняют окончание чаще и сильнее (рука → руку, читать → читаю, новый → новая):
// отрезаем окончание инфинитива или прилагательного, иначе — конечные гласные; основа — не короче трёх букв
function stemOf(target: string): string {
  if (!/\p{Script=Cyrillic}/u.test(target)) return target.length <= 4 ? target : target.slice(0, -1);
  const cut = (s: string, re: RegExp) => {
    const shorter = s.replace(re, "");
    return Array.from(shorter).length >= 3 ? shorter : s;
  };
  let stem = cut(target, /(ся|сь)$/u);
  const verb = cut(stem, /[аяеиыоу]?ть$|ти$|чь$/u);
  stem = verb !== stem ? verb : cut(stem, /(ый|ий|ой|ая|яя|ое|ее|ые|ие)$/u);
  return cut(stem, /[аеёиоуыэюяйь]+$/u);
}

// Пропуск в одном варианте слова. Варианты («чита́ть / прочита́ть», «glad / lykkelig») пробуем по очереди
function blankOne(example: string, word: string): Cloze | null {
  const base = bare(word);
  if (Array.from(plain(base)).length < 2) return null;
  const target = plain(base);

  // Фраза из нескольких слов — только целиком и ровно один раз. Ищем в тексте без ударений, а вырезаем
  // из исходного: map — где в исходном тексте стоит каждая буква текста без ударений
  if (/\s/.test(base)) {
    const map: number[] = [];
    let flat = "";
    Array.from(example).reduce((at, ch) => {
      if (ch !== "\u0301") {
        for (let k = 0; k < ch.length; k++) map.push(at + k);
        flat += ch;
      }
      return at + ch.length;
    }, 0);
    const lower = flat.toLowerCase();
    const at = lower.indexOf(target);
    if (at === -1 || lower.indexOf(target, at + 1) !== -1) return null;
    const from = map[at];
    let to = map[at + target.length - 1] + 1;
    while (example[to] === "\u0301") to++;
    return { before: example.slice(0, from), answer: example.slice(from, to), after: example.slice(to) };
  }

  const tokens = [...example.matchAll(TOKEN)].map((m) => ({ text: m[0], at: m.index ?? 0 }));
  const exact = tokens.filter((t) => plain(t.text) === target);
  const stem = stemOf(target);
  const similar = tokens.filter((t) => {
    const w = plain(t.text);
    return w.startsWith(stem) && w.length <= target.length + 3;
  });
  const found = exact.length === 1 ? exact : exact.length === 0 && similar.length === 1 ? similar : [];
  if (found.length !== 1) return null;
  const { text, at } = found[0];
  return { before: example.slice(0, at), answer: text, after: example.slice(at + text.length) };
}

export function blankExample(card: Pick<Card, "word" | "example">): Cloze | null {
  const example = card.example?.trim().normalize("NFC");
  const word = (card.word ?? "").normalize("NFC");
  if (!example) return null;
  const whole = blankOne(example, word);
  if (whole || !/[,;/]/.test(word)) return whole;
  for (const part of word.split(/[,;/]/)) {
    const found = part.trim() && blankOne(example, part);
    if (found) return found;
  }
  return null;
}
