import { describe, expect, it } from "vitest";
import { textForSpeech, wordForSpeech } from "./tts";

describe("wordForSpeech", () => {
  it("слово с вариантами читаем по первому варианту и без скобок", () => {
    expect(wordForSpeech("glad / lykkelig")).toBe("glad");
    expect(wordForSpeech("hus; heim")).toBe("hus");
    expect(wordForSpeech("(to) run")).toBe("to run");
    expect(wordForSpeech("å gå")).toBe("å gå");
    expect(wordForSpeech(" / ")).toBe("/");
  });
});

describe("textForSpeech", () => {
  it("знак ударения убираем, остальные знаки — нет", () => {
    expect(textForSpeech("соба́ка")).toBe("собака");
    expect(textForSpeech("Я пью молоко́.")).toBe("Я пью молоко.");
    expect(textForSpeech("ёлка")).toBe("ёлка");
    expect(textForSpeech("café")).toBe("café");
    expect(textForSpeech("cafe\u0301")).toBe("café"); // разложенная é — это буква, а не ударение
  });
});
