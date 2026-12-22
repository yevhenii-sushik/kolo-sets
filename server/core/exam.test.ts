import { describe, expect, it } from "vitest";
import {
  buildExam,
  cleanAnswers,
  confirmedLevel,
  examLevels,
  gradeExam,
  isLate,
  expiresAfter,
  parseFinish,
  parseStart,
  questionView,
  retryAfter,
  splitTotal,
  type Answer,
  type ExamBank,
  type StoredQuestion,
} from "./exam";
import { answerVariants } from "../../src/utils/answerCheck";
import { examBank } from "./examBank";

// Повторяемая случайность: mulberry32
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const bank = examBank("nb", "ru") as ExamBank;
const byKey = new Map(Object.entries(bank).flatMap(([level, words]) => words.map((w) => [`${level}:${w.key}`, w] as const)));
const wordOf = (q: StoredQuestion) => byKey.get(`${q.level}:${q.key}`)!;
const overlap = (a: string, b: string) => answerVariants(a).some((v) => answerVariants(b).includes(v));

// Правильный ответ на вопрос — как его дал бы знающий человек
const rightAnswer = (q: StoredQuestion): Answer => (q.kind === "write" ? q.accepted![0] : q.correct!);
const wrongAnswer = (q: StoredQuestion): Answer => (q.kind === "write" ? "zzzzzz" : (q.correct! + 1) % 4);

describe("examLevels", () => {
  it("покрывает уровни от следующего за подтверждённым до заданного", () => {
    expect(examLevels(null, "a1")).toEqual(["a1"]);
    expect(examLevels(null, "a2")).toEqual(["a1", "a2"]); // сразу на B1
    expect(examLevels(null, "b1")).toEqual(["a1", "a2", "b1"]); // сразу на B2
    expect(examLevels("a1", "a2")).toEqual(["a2"]);
    expect(examLevels("a1", "b1")).toEqual(["a2", "b1"]);
    expect(examLevels("b1", "b2")).toEqual(["b2"]);
  });

  it("подтверждённый уровень и ниже — не экзамен", () => {
    expect(examLevels("a2", "a2")).toBeNull();
    expect(examLevels("a2", "a1")).toBeNull();
    expect(examLevels("b2", "b2")).toBeNull();
  });
});

describe("splitTotal", () => {
  it("40 у обычного, 60 поровну у сборного", () => {
    expect(splitTotal(1)).toEqual([40]);
    expect(splitTotal(2)).toEqual([30, 30]);
    expect(splitTotal(3)).toEqual([20, 20, 20]);
    expect(splitTotal(4)).toEqual([15, 15, 15, 15]);
  });
});

describe("buildExam", () => {
  it("экзамен уровня — 40 вопросов из слов уровня, без повторов, виды поровну", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const qs = buildExam(bank, ["a2"], seeded(seed));
      expect(qs).toHaveLength(40);
      expect(qs.every((q) => q.level === "a2" && wordOf(q))).toBe(true);
      expect(new Set(qs.map((q) => q.key)).size).toBe(40);
      const kinds = qs.map((q) => q.kind);
      for (const k of ["pick-translation", "pick-word", "write"]) {
        expect(kinds.filter((x) => x === k).length).toBeGreaterThanOrEqual(13);
      }
    }
  });

  it("сборный — 60 поровну по уровням, одно написание — один раз", () => {
    const qs = buildExam(bank, ["a1", "a2", "b1"], seeded(7));
    expect(qs).toHaveLength(60);
    for (const l of ["a1", "a2", "b1"]) expect(qs.filter((q) => q.level === l)).toHaveLength(20);
    const words = qs.map((q) => wordOf(q).word.toLowerCase());
    expect(new Set(words).size).toBe(60);
  });

  it("варианты: 4 разных, верный — на своём месте, отвлекатели того же уровня и той же части речи", () => {
    let samePos = 0;
    let all = 0;
    for (let seed = 1; seed <= 30; seed++) {
      for (const q of buildExam(bank, ["b1"], seeded(seed))) {
        if (q.kind === "write") continue;
        const w = wordOf(q);
        const field = q.kind === "pick-translation" ? "translation" : "word";
        expect(q.prompt).toBe(q.kind === "pick-translation" ? w.word : w.translation);
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options).size).toBe(4);
        expect(q.options![q.correct!]).toBe(w[field]);
        const level = bank.b1;
        q.options!.forEach((o, i) => {
          if (i === q.correct) return;
          const d = level.find((x) => x[field] === o)!;
          expect(d).toBeTruthy();
          // Верных вариантов не два: ни перевод, ни слово отвлекателя не совпадает с правильным
          expect(overlap(d.translation, w.translation)).toBe(false);
          expect(overlap(d.word, w.word)).toBe(false);
          all++;
          if (d.pos === w.pos) samePos++;
        });
      }
    }
    // Почти всегда та же часть речи; иначе — только у редких частей речи, где на уровне мало слов
    expect(samePos / all).toBeGreaterThan(0.97);
  });

  it("редкая часть речи: отвлекатели добираются словами уровня", () => {
    const tiny: ExamBank = {
      a1: [
        { key: "t/1", word: "jeg", pos: "pronoun", translation: "я" },
        { key: "t/2", word: "hus", pos: "noun", translation: "дом" },
        { key: "t/3", word: "bil", pos: "noun", translation: "машина" },
        { key: "t/4", word: "katt", pos: "noun", translation: "кошка" },
      ],
      a2: [],
      b1: [],
      b2: [],
    };
    const qs = buildExam(tiny, ["a1"], seeded(3));
    expect(qs).toHaveLength(4); // слов меньше 40 — сколько есть
    const q = qs.find((x) => x.key === "t/1" && x.kind !== "write");
    if (q) expect(q.options).toHaveLength(4);
  });

  it("письменный вопрос принимает синонимы — слова курса с тем же переводом", () => {
    const syn: ExamBank = {
      a1: [
        { key: "t/1", word: "glad", pos: "adjective", translation: "радостный" },
        { key: "t/2", word: "lykkelig", pos: "adjective", translation: "радостный, счастливый" },
        { key: "t/3", word: "trist", pos: "adjective", translation: "грустный" },
      ],
      a2: [],
      b1: [],
      b2: [],
    };
    // Третий по кругу вид — write; ищем зерно, где «glad» попал в письменный
    for (let seed = 1; seed < 200; seed++) {
      const q = buildExam(syn, ["a1"], seeded(seed)).find((x) => x.key === "t/1" && x.kind === "write");
      if (!q) continue;
      expect(q.accepted).toEqual(["glad", "lykkelig"]);
      return;
    }
    throw new Error("no write question for glad");
  });

  it("клиент не видит ответов", () => {
    for (const q of buildExam(bank, ["a1"], seeded(5))) {
      const v = questionView(q);
      expect(v).not.toHaveProperty("correct");
      expect(v).not.toHaveProperty("accepted");
      expect(v).not.toHaveProperty("key");
      expect(JSON.stringify(v)).not.toContain(q.kind === "write" ? `"${q.accepted![0]}"` : "correct");
    }
  });
});

describe("gradeExam", () => {
  const qs = buildExam(bank, ["a1"], seeded(11));

  it("все верно — 100 %, сдан", () => {
    const g = gradeExam(qs, qs.map(rightAnswer), bank);
    expect(g).toMatchObject({ correct: 40, total: 40, percent: 100, passed: true });
    expect(g.review.every((r) => r.ok)).toBe(true);
  });

  it("порог 80 %: 32 из 40 — сдан, 31 — нет", () => {
    const answers = (right: number) => qs.map((q, i) => (i < right ? rightAnswer(q) : wrongAnswer(q)));
    expect(gradeExam(qs, answers(32), bank)).toMatchObject({ correct: 32, percent: 80, passed: true });
    expect(gradeExam(qs, answers(31), bank)).toMatchObject({ correct: 31, percent: 77, passed: false });
  });

  it("сборный: 48 из 60 — сдан, 47 — 78 % и нет", () => {
    const big = buildExam(bank, ["a1", "a2"], seeded(2));
    const answers = (right: number) => big.map((q, i) => (i < right ? rightAnswer(q) : wrongAnswer(q)));
    expect(gradeExam(big, answers(48), bank).passed).toBe(true);
    expect(gradeExam(big, answers(47), bank)).toMatchObject({ percent: 78, passed: false });
  });

  it("письменный: опечатка в одну букву и без «å» — засчитано «почти»; другое слово уровня — ошибка", () => {
    const write = (word: string): StoredQuestion => ({ kind: "write", level: "a1", key: "x", prompt: "?", accepted: [word] });
    const one = (q: StoredQuestion, a: string) => gradeExam([q], [a], bank).review[0];
    expect(one(write("å spise"), "å spise")).toEqual({ ok: true, given: "å spise", expected: "å spise" });
    expect(one(write("å spise"), "spise")).toMatchObject({ ok: true, close: true });
    expect(one(write("smørbrød"), "smorbrød")).toMatchObject({ ok: true, close: true });
    expect(one(write("kjøleskap"), "kjoleskap")).toMatchObject({ ok: true, close: true });
    expect(one(write("vinter"), "vintr")).toMatchObject({ ok: true, close: true });
    expect(one(write("vinter"), "sommer")).toMatchObject({ ok: false });
    expect(one(write("hus"), "hsu")).toMatchObject({ ok: false }); // короткое слово — опечаток не прощаем, как в тесте
  });

  it("нет ответа, мусор и чужой номер — ошибка", () => {
    const answers = cleanAnswers([7, -1, 1.5, "", "   ", { a: 1 }, true], qs.length);
    expect(answers.slice(0, 8)).toEqual([null, null, null, null, null, null, null, null]);
    expect(gradeExam(qs, answers, bank)).toMatchObject({ correct: 0, percent: 0, passed: false });
  });

  it("разбор: что ответил, что было верно", () => {
    const g = gradeExam(qs, qs.map(wrongAnswer), bank);
    g.review.forEach((r, i) => {
      expect(r.ok).toBe(false);
      expect(r.expected).toEqual(rightAnswer(qs[i]));
    });
  });
});

describe("cleanAnswers", () => {
  it("номера 0–3, текст до 100 знаков, остальное — null; длина — по числу вопросов", () => {
    expect(cleanAnswers([0, 3, 4, "hus", "x".repeat(150)], 6)).toEqual([0, 3, null, "hus", "x".repeat(100), null]);
    expect(cleanAnswers("nope", 2)).toEqual([null, null]);
    expect(cleanAnswers([0, 1, 2], 2)).toEqual([0, 1]);
  });
});

describe("разбор запросов", () => {
  it("start: курс и уровень", () => {
    expect(parseStart({ course: "nb", level: "a2" })).toEqual({ course: "nb", level: "a2" });
    expect(parseStart({ course: "nb", level: "A2" })).toBeNull();
    expect(parseStart({ course: "nb", level: "c1" })).toBeNull();
    expect(parseStart({ course: 1, level: "a1" })).toBeNull();
    expect(parseStart(null)).toBeNull();
  });

  it("finish: id и список ответов", () => {
    expect(parseFinish({ id: "abc123", answers: [0, "hus", null] })).toEqual({ id: "abc123", answers: [0, "hus", null] });
    expect(parseFinish({ id: "../x", answers: [] })).toBeNull();
    expect(parseFinish({ id: "abc", answers: "0" })).toBeNull();
    expect(parseFinish({ id: "abc", answers: Array(61).fill(0) })).toBeNull();
  });

  it("подтверждённый уровень из профиля", () => {
    expect(confirmedLevel({ nb: { level: "a2", at: new Date() } }, "nb")).toBe("a2");
    expect(confirmedLevel({ nb: { level: "c9" } }, "nb")).toBeNull();
    expect(confirmedLevel({ en: { level: "a2" } }, "nb")).toBeNull();
    expect(confirmedLevel(undefined, "nb")).toBeNull();
  });
});

describe("сроки", () => {
  it("60 минут и 2 минуты запаса; пересдача через сутки", () => {
    const start = new Date("2026-12-22T10:00:00Z");
    const end = expiresAfter(start);
    expect(end.toISOString()).toBe("2026-12-22T11:00:00.000Z");
    expect(isLate(end, new Date("2026-12-22T11:01:59Z"))).toBe(false);
    expect(isLate(end, new Date("2026-12-22T11:02:01Z"))).toBe(true);
    expect(retryAfter(end).toISOString()).toBe("2026-12-23T11:00:00.000Z");
  });
});
