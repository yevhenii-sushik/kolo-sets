import { POS_CODES } from "../data/partsOfSpeech";

// Промпт для ИИ-ассистента в окне импорта (docs/specs/15-words-tab.md, С4, 4.1). Прежний промпт не называл
// язык перевода, просил часть речи на изучаемом языке (разборщик её не узнавал) и не запрещал заголовок,
// нумерацию и блок кода — ответ приходилось править руками. Теперь промпт собирается из курса, уровня
// и языка интерфейса, а ответ — ровно те строки, которые понимает src/utils/importText.ts.
//
// Перевод — на языке интерфейса: его название уже вписано в текст каждого языка (en — «in English»,
// ru — «на русском»), поэтому склонять названия языков не нужно.

export interface AiPromptText {
  intro: string; // {lang}
  level: string; // {level}
  format: string;
  word: string; // {lang}
  translation: string;
  explanation: string; // {lang}
  explanationLevel: string; // {lang} {level}
  example: string; // {lang}
  pos: string; // {codes}
  output: string;
  words: string; // {lang}
  topic: string; // {n} {topic}
  topicAny: string; // {n} — тема не указана
}

// Особые правила языка: как в готовых наборах Kolo (docs/specs/13-norwegian-b2.md) — существительное с артиклем,
// глагол с å. Без них «bok» и «en bok» стали бы разными карточками, а ИИ писал бы то так, то так
export interface AiPromptCourseRules {
  nb: string;
}

export type AiPromptMode = "words" | "topic";

export interface AiPromptInput {
  text: AiPromptText;
  rules: AiPromptCourseRules;
  course: string; // код курса: 'nb', 'en'…
  lang: string; // изучаемый язык по-человечески на языке интерфейса: «норвежский»
  level?: string; // A1…B2; нет — не указываем
  mode: AiPromptMode;
  words?: string; // режим «У меня есть слова»: свои слова, по одному в строке; пусто — человек допишет их в чате
  topic?: string; // режим «Придумай слова»
  count?: number;
}

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

export function buildAiPrompt(p: AiPromptInput): string {
  const level = p.level?.trim() ?? "";
  const vars = {
    lang: p.lang,
    level,
    codes: POS_CODES.join(", "),
    n: String(p.count ?? 20),
    topic: p.topic?.trim() ?? "",
  };
  const t = p.text;
  const rule = p.course in p.rules ? p.rules[p.course as keyof AiPromptCourseRules] : "";
  const fields = [
    t.word + (rule ? ` ${rule}` : ""),
    t.translation,
    level ? t.explanationLevel : t.explanation,
    t.example,
    t.pos,
  ].map((f) => `- ${fill(f, vars)}`);

  const task =
    p.mode === "topic"
      ? fill(vars.topic ? t.topic : t.topicAny, vars)
      : [fill(t.words, vars), p.words?.trim() ?? ""].filter(Boolean).join("\n");

  return [
    [fill(t.intro, vars), level ? fill(t.level, vars) : ""].filter(Boolean).join(" "),
    t.format,
    fields.join("\n"),
    t.output,
    task,
  ].join("\n\n");
}
