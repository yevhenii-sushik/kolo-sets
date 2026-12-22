// Тексты push-напоминания — те же, что в настройках (settings.reminder.notify), на всех языках интерфейса: перевод живёт в одном
// месте, сервер берёт его оттуда. Полноту проверяет push.test.ts
import type { Language } from "../../src/locales/languages";
import type { PluralForms } from "../../src/utils/plural";
import en from "../../src/locales/en/other/settings.json";
import lt from "../../src/locales/lt/other/settings.json";
import no from "../../src/locales/no/other/settings.json";
import ru from "../../src/locales/ru/other/settings.json";

export interface ReminderTexts {
  /** Есть слова к повторению: {n} — сколько */
  due: PluralForms[];
  /** Слов больше, чем в одной сессии: зовём на сессию, число не называем */
  many: string[];
  /** Повторять нечего — просто позвать позаниматься */
  idle: string[];
}

export const REMINDER_TEXTS: Record<Language, ReminderTexts> = {
  en: en.reminder.notify,
  lt: lt.reminder.notify,
  no: no.reminder.notify,
  ru: ru.reminder.notify,
};
