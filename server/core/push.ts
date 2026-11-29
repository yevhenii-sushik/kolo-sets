// Push-напоминания (шаг 10 в docs/specs/06-audit-fixes.md) — чистые правила без I/O: разбор подписки устройства,
// кому сейчас пора напомнить, сколько слов ждёт и текст уведомления. Запись и отправка — server/push.ts.
//
// Время и включение напоминания — в аккаунте (prefs.reminder, src/prefs/learning.ts), а часовой пояс и язык —
// у каждого устройства свои: напоминание на 20:00 приходит в 20:00 там, где сейчас телефон, и на языке, который
// на нём выбран.
import { parsePrefs } from "../../src/prefs/learning";
import { isNewCard, toDate } from "../../src/utils/srs";
import { genericIndex } from "../../src/motivation/nudge";
import { SESSION_CARDS } from "../../src/perigee/plan";
import { plural } from "../../src/utils/plural";
import { DEFAULT_LANGUAGE, LANGUAGES, getLanguageInfo, type Language } from "../../src/locales/languages";
import type { Card } from "../../src/types";
import { dayKey, minutesIn, safeTimeZone } from "./time";
import { REMINDER_TEXTS } from "./reminderTexts";

export interface PushDevice {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  timezone: string;
  lang: Language;
}

// Принимаем адреса только известных служб push (Chrome и браузеры на его основе, Firefox, Safari, Edge). Сервер сам
// шлёт запрос на присланный адрес, и без списка подписка стала бы способом заставить нашу функцию каждый день
// стучаться куда угодно
export const PUSH_HOSTS = ["fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];

// Сколько устройств помнить на аккаунт: при новой подписке сверх этого забываем самое давнее
export const MAX_DEVICES = 10;

// Служба push отказывает столько дней подряд — адрес мёртв (например, сменили ключи VAPID): забываем его.
// 404 и 410 значат «подписки больше нет» — такие забываем сразу
export const MAX_FAILURES = 7;

// Напоминание в аккаунте выключено — адреса всех устройств больше не нужны, и Политика обещает их не хранить. Сутки —
// запас: включая напоминание, устройство присылает адрес сразу, а сама настройка без сети доходит до базы позже
export const OFF_GRACE_MS = 24 * 60 * 60 * 1000;

// Окно после времени напоминания: если запуск раз в 15 минут опоздал или пропал, напомнит следующий. Через
// полночь окно не переходит: напоминание на 23:45 иначе пришло бы в 00:15 уже за новый день
export const WINDOW_MINUTES = 45;

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export function isPushEndpoint(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

const languageOf = (v: unknown): Language => LANGUAGES.find((l) => l.code === v)?.code ?? DEFAULT_LANGUAGE;

const keyOf = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.length > 0 && v.length <= max && BASE64URL.test(v) ? v : null;

/** Тело /api/push-subscribe: { subscription: PushSubscription.toJSON(), timezone, lang } */
export function parseDevice(body: unknown): PushDevice | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const sub = b.subscription as Record<string, unknown> | null | undefined;
  if (!sub || typeof sub !== "object") return null;
  const endpoint = sub.endpoint;
  if (typeof endpoint !== "string" || endpoint.length > 1024 || !isPushEndpoint(endpoint)) return null;
  const keys = (sub.keys ?? {}) as Record<string, unknown>;
  const p256dh = keyOf(keys.p256dh, 200);
  const auth = keyOf(keys.auth, 100);
  if (!p256dh || !auth) return null;
  return { endpoint, keys: { p256dh, auth }, timezone: safeTimeZone(b.timezone), lang: languageOf(b.lang) };
}

export interface ReminderCheck {
  now: Date;
  /** Поле профиля prefs — как лежит в базе */
  prefs: unknown;
  /** Часовой пояс устройства */
  deviceTz: unknown;
  /** Часовой пояс аккаунта: в нём сервер пишет день последней тренировки */
  accountTz: unknown;
  lastStudyDay: unknown;
  /** День, когда этому устройству уже пробовали напомнить */
  triedDay: unknown;
}

/** День (по устройству), за который этому устройству пора напомнить, или null — не сейчас */
export function reminderDay(c: ReminderCheck): string | null {
  const reminder = parsePrefs(c.prefs).reminder;
  if (!reminder?.enabled) return null;
  const tz = safeTimeZone(c.deviceTz);
  const at = reminder.hour * 60 + reminder.minute;
  const minutes = minutesIn(c.now, tz);
  if (minutes < at || minutes >= at + WINDOW_MINUTES) return null;
  const day = dayKey(c.now, tz);
  if (c.triedDay === day) return null;
  // Сегодня уже занимался — не беспокоим (решение шага 10: напоминание только тому, кто ещё не учился)
  const studyTz = typeof c.accountTz === "string" && c.accountTz ? safeTimeZone(c.accountTz) : tz;
  if (c.lastStudyDay === dayKey(c.now, studyTz)) return null;
  return day;
}

/** Напоминание в аккаунте выключено (или его нет), и адрес старше суток — забыть */
export function noLongerNeeded(prefs: unknown, updatedAt: number, now: Date): boolean {
  return !parsePrefs(prefs).reminder?.enabled && now.getTime() - updatedAt > OFF_GRACE_MS;
}

/** Сколько слов ждёт повторения сегодня по всем наборам — как isDueAt в src/utils/srs.ts, но по дням пояса устройства */
export function dueCount(sets: readonly unknown[], now: Date, timeZone: string): number {
  const today = dayKey(now, timeZone);
  let n = 0;
  for (const set of sets) {
    const cards: unknown[] = Array.isArray((set as { cards?: unknown } | null)?.cards) ? (set as { cards: unknown[] }).cards : [];
    for (const raw of cards) {
      if (!raw || typeof raw !== "object") continue;
      const card = raw as Card;
      if (isNewCard(card)) continue;
      const next = toDate(card.srsData.nextReview);
      if (next && dayKey(next, timeZone) <= today) n++;
    }
  }
  return n;
}

export interface ReminderMessage {
  title: string;
  body: string;
  /** Куда ведёт нажатие: на главную — там кнопка тренировки по активному курсу */
  url: string;
  /** Новое напоминание заменяет вчерашнее, а не копится рядом */
  tag: string;
}

/** Текст на языке устройства; вариантов несколько, каждый день — следующий (как было в настройках). Слов больше, чем
 *  в одной сессии, — число не называем: «312 слов ждут» отпугивает, а предстоит одна короткая сессия (шаг 12) */
export function reminderMessage(lang: Language, due: number, day: string): ReminderMessage {
  const texts = REMINDER_TEXTS[lang] ?? REMINDER_TEXTS[DEFAULT_LANGUAGE];
  const body =
    due > SESSION_CARDS
      ? texts.many[genericIndex(day, texts.many.length)]
      : due > 0
      ? plural(getLanguageInfo(lang).htmlLang, due, texts.due[genericIndex(day, texts.due.length)])
      : texts.idle[genericIndex(day, texts.idle.length)];
  return { title: "Kolo", body, url: "/", tag: "kolo-daily-reminder" };
}

export interface DeviceRow {
  /** id записи — хэш адреса push: одно устройство — один id */
  id: string;
  uid: string;
  updatedAt: number;
}

/** Один адрес push — у одного аккаунта. На общем устройстве он мог остаться за прежним: оставляем свежую запись */
export function duplicateDevices<T extends DeviceRow>(rows: readonly T[]): T[] {
  const newest = new Map<string, T>();
  for (const r of rows) {
    const cur = newest.get(r.id);
    if (!cur || r.updatedAt > cur.updatedAt) newest.set(r.id, r);
  }
  return rows.filter((r) => newest.get(r.id) !== r);
}

/** Устройства аккаунта сверх MAX_DEVICES — самые давние */
export function extraDevices<T extends { updatedAt: number }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => b.updatedAt - a.updatedAt).slice(MAX_DEVICES);
}

/** Что делать с адресом после отказа службы push: забыть или посчитать отказ */
export function afterFailure(status: number | undefined, failures: number): "forget" | "count" {
  if (status === 404 || status === 410) return "forget";
  return failures + 1 >= MAX_FAILURES ? "forget" : "count";
}
