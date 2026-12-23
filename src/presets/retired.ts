// Тексты Kolo, убранные из готовых наборов: без упоминаний России, её городов и мест (решение 2026-12-23).
// Добавленный набор — копия, поэтому старый пример остался бы у тех, кто взял набор раньше. Сверка
// (syncPresetCollection) меняет поле на текст из файла, только если в карточке слово в слово старый текст Kolo:
// правку человека не трогаем. Старые тексты хранятся хешем, чтобы их не было ни в коде, ни в сборке.
// Набор → карточка (id в файле) → поле → хеш старого текста (textHash)

export type RetiredField = "example" | "explanation";

export const RETIRED_TEXTS: Record<string, Record<string, Partial<Record<RetiredField, string>>>> = {
  "ru-a1-city": { gorod: { example: "ea58e2fb" } },
  "ru-a1-numbers": { dvadtsat: { example: "e045336a" } },
  "ru-a1-people": { roditeli: { example: "72ef95e8" } },
  "ru-a1-small-words": { v: { example: "435d1c77" }, iz: { explanation: "a667546a" } },
  "nb-a2-frequency": { tidligere: { example: "5f626bc7" } },
  "nb-a2-services": { frimerke: { example: "1b19175f" } },
  "nb-b1-expressions": { "ikke-sant": { example: "e2138e47" } },
  "nb-b1-family-life": { fodt: { example: "3bf44b5a" }, "vokse-opp": { example: "f91dbf16" } },
};

// FNV-1a, 32 бита, по обрезанному тексту: для сравнения хватает, криптостойкость не нужна
export function textHash(text: string): string {
  const s = text.trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export const presetHasRetiredTexts = (id: string): boolean => id in RETIRED_TEXTS;
