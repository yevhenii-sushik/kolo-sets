import { describe, expect, it } from "vitest";
import { pickLanguage, startLanguage } from "./languages";
import { languageForTimeZone } from "./regionLanguages";

describe("pickLanguage: язык при первом заходе", () => {
  it("английский браузер — решает страна", () => {
    expect(pickLanguage(["en-US", "en"], "Europe/Oslo")).toBe("no");
    expect(pickLanguage(["en-GB"], "Europe/Vilnius")).toBe("lt");
    expect(pickLanguage(["en"], "Europe/Moscow")).toBe("ru");
  });

  it("страны, языка которой нет, — английский", () => {
    expect(pickLanguage(["en-US"], "Europe/Warsaw")).toBe("en");
    expect(pickLanguage(["en-US"], "America/New_York")).toBe("en");
    expect(pickLanguage(["pl-PL", "pl"], "Europe/Warsaw")).toBe("en");
  });

  // С 2026-12-22 немецкий, испанский, французский, португальский и украинский на паузе
  it("языки на паузе — как языки, которых нет", () => {
    expect(pickLanguage(["en"], "Europe/Kyiv")).toBe("en");
    expect(pickLanguage(["en"], "Europe/Zurich")).toBe("en");
    expect(pickLanguage(["de-DE", "de"], "Europe/Berlin")).toBe("en");
    expect(pickLanguage(["uk-UA", "en"], "Europe/Oslo")).toBe("no");
    expect(pickLanguage(["pt-PT"], "Europe/Paris")).toBe("en");
  });

  it("браузер на одном из наших языков, кроме английского, важнее страны", () => {
    expect(pickLanguage(["ru-RU", "en"], "Europe/Oslo")).toBe("ru");
    expect(pickLanguage(["ru"], "Europe/Berlin")).toBe("ru");
    expect(pickLanguage(["nb-NO"], "America/New_York")).toBe("no");
    expect(pickLanguage(["lt"], "Europe/Paris")).toBe("lt");
  });

  it("неизвестный язык браузера пропускаем и смотрим следующий", () => {
    expect(pickLanguage(["pl-PL", "lt"], "Europe/Oslo")).toBe("lt");
    expect(pickLanguage(["pl-PL", "en"], "Europe/Oslo")).toBe("no");
  });

  it("без пояса и без языков браузера — английский", () => {
    expect(pickLanguage([], undefined)).toBe("en");
    expect(pickLanguage(["en"], undefined)).toBe("en");
    expect(pickLanguage([], "Europe/Vilnius")).toBe("lt");
  });
});

describe("startLanguage: язык при запуске", () => {
  const device = { browserTags: ["en-US", "en"], timeZone: "Europe/Oslo" };

  it("выбранный язык важнее всего", () => {
    expect(startLanguage({ ...device, saved: "ru", returning: false })).toBe("ru");
  });

  it("сохранённый язык на паузе не считается выбором", () => {
    expect(startLanguage({ ...device, saved: "uk", returning: false })).toBe("no");
    expect(startLanguage({ browserTags: ["de-DE"], timeZone: "Europe/Berlin", saved: "de", returning: false })).toBe("en");
  });

  it("новичок без выбора — по стране", () => {
    expect(startLanguage({ ...device, saved: null, returning: false })).toBe("no");
  });

  it("кто пользовался Kolo до 0.4.1 и язык не выбирал, остаётся на языке браузера", () => {
    expect(startLanguage({ ...device, saved: null, returning: true })).toBe("en");
    expect(startLanguage({ browserTags: ["pl-PL"], timeZone: "Europe/Oslo", saved: null, returning: true })).toBe("en");
    expect(startLanguage({ browserTags: ["ru-RU"], timeZone: "Europe/Oslo", saved: null, returning: true })).toBe("ru");
  });

  it("незнакомое сохранённое значение не считается выбором", () => {
    expect(startLanguage({ ...device, saved: "xx", returning: false })).toBe("no");
  });
});

describe("languageForTimeZone", () => {
  it("знает и старые, и новые имена поясов", () => {
    expect(languageForTimeZone("Europe/Oslo")).toBe("no");
    expect(languageForTimeZone("Arctic/Longyearbyen")).toBe("no");
    expect(languageForTimeZone("Europe/Kiev")).toBeUndefined(); // украинский на паузе
    expect(languageForTimeZone("Europe/Madrid")).toBeUndefined(); // испанский на паузе
  });

  it("русский — там, где он официальный", () => {
    expect(languageForTimeZone("Europe/Moscow")).toBe("ru");
    expect(languageForTimeZone("Europe/Minsk")).toBe("ru");
    expect(languageForTimeZone("Asia/Almaty")).toBe("ru");
    expect(languageForTimeZone("Asia/Tashkent")).toBeUndefined();
  });
});
