// Тексты push-напоминания — те же, что в настройках (settings.reminder.notify), на всех языках интерфейса: перевод живёт в одном
// месте, сервер берёт его оттуда. Полноту проверяет push.test.ts
import type { Language } from "../../src/locales/languages";
import type { PluralForms } from "../../src/utils/plural";
import de from "../../src/locales/de/other/settings.json";
import en from "../../src/locales/en/other/settings.json";
import es from "../../src/locales/es/other/settings.json";
import fr from "../../src/locales/fr/other/settings.json";
import lt from "../../src/locales/lt/other/settings.json";
import no from "../../src/locales/no/other/settings.json";
import ptBR from "../../src/locales/pt-BR/other/settings.json";
import ru from "../../src/locales/ru/other/settings.json";
import uk from "../../src/locales/uk/other/settings.json";

export interface ReminderTexts {
  /** Есть слова к повторению: {n} — сколько */
  due: PluralForms[];
  /** Слов больше, чем в одной сессии: зовём на сессию, число не называем */
  many: string[];
  /** Повторять нечего — просто позвать позаниматься */
  idle: string[];
}

export const REMINDER_TEXTS: Record<Language, ReminderTexts> = {
  de: de.reminder.notify,
  en: en.reminder.notify,
  es: es.reminder.notify,
  fr: fr.reminder.notify,
  lt: lt.reminder.notify,
  no: no.reminder.notify,
  "pt-BR": ptBR.reminder.notify,
  ru: ru.reminder.notify,
  uk: uk.reminder.notify,
};
