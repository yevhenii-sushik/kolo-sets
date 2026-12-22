// Настройки обучения — в аккаунте (шаг 9 в docs/specs/06-audit-fixes.md, находка Р6): темп новых слов,
// звук и напоминание одинаковы на всех устройствах человека, а по времени напоминания из аккаунта сервер
// будет слать push (шаг 10). Источник правды — поле профиля `prefs`; клиент правит его сам (в firestore.rules
// оно не среди серверных полей).
//
// На устройстве остаётся копия под прежними ключами localStorage: звук и темп читают синхронно места без React
// (playSound, начало сессии), и настройки работают до ответа сервера и без сети. Копия хранит только то, что
// есть в аккаунте, а не значения по умолчанию: иначе умолчание застыло бы в аккаунте навсегда.
//
// Перенос: значения, выставленные на устройстве до шага 9, при первом запуске уходят в аккаунт — но только те,
// которых в аккаунте ещё нет (первое устройство заполняет, остальные подхватывают).
//
// Разбор чистый, без браузера и Firebase: его возьмёт и сервер для напоминаний.

import { DAILY_NEW } from "../perigee/plan";

export const DAILY_NEW_OPTIONS = [5, 12, 20] as const;
export type DailyNew = (typeof DAILY_NEW_OPTIONS)[number];

export interface ReminderPrefs {
  enabled: boolean;
  hour: number;
  minute: number;
}

export interface LearningPrefs {
  /** Сколько новых слов Perigee начинает в день (docs/specs/perigee.md) */
  dailyNew: DailyNew;
  /** Звуки и озвучка */
  sound: boolean;
  reminder: ReminderPrefs;
  /** Объяснение слова сразу на родном языке, а не на изучаемом (docs/specs/15-words-tab.md, С5): решение
   *  пользователя 2026-12-22 — по умолчанию объяснение на изучаемом языке, родной — по кнопке или насовсем */
  nativeExplanations: boolean;
}

/** Что лежит в аккаунте или на устройстве: каждой настройки может не быть */
export type StoredPrefs = Partial<LearningPrefs>;
export type PrefKey = keyof LearningPrefs;

export const DEFAULT_PREFS: LearningPrefs = {
  dailyNew: DAILY_NEW as DailyNew,
  sound: true,
  reminder: { enabled: false, hour: 20, minute: 0 },
  nativeExplanations: false,
};

const PREF_KEYS: PrefKey[] = ["dailyNew", "sound", "reminder", "nativeExplanations"];

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

function parseReminder(raw: unknown): ReminderPrefs | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.enabled !== "boolean" || !isInt(r.hour, 0, 23) || !isInt(r.minute, 0, 59)) return undefined;
  return { enabled: r.enabled, hour: r.hour, minute: r.minute };
}

/** Поле профиля → настройки; негодное значение отбрасываем по одному, остальные остаются */
export function parsePrefs(raw: unknown): StoredPrefs {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: StoredPrefs = {};
  if ((DAILY_NEW_OPTIONS as readonly unknown[]).includes(r.dailyNew)) out.dailyNew = r.dailyNew as DailyNew;
  if (typeof r.sound === "boolean") out.sound = r.sound;
  const reminder = parseReminder(r.reminder);
  if (reminder) out.reminder = reminder;
  if (typeof r.nativeExplanations === "boolean") out.nativeExplanations = r.nativeExplanations;
  return out;
}

/** Что показывать и чем пользоваться: аккаунт, потом устройство (ещё не перенесённое), потом умолчание */
export function resolvePrefs(account: StoredPrefs, device: StoredPrefs): LearningPrefs {
  return { ...DEFAULT_PREFS, ...device, ...account };
}

/** Перенос с устройства: настройки, которые на нём выставлены, а в аккаунте их ещё нет */
export function missingFromAccount(account: StoredPrefs, device: StoredPrefs): StoredPrefs {
  const out: Record<string, unknown> = {};
  for (const key of PREF_KEYS) {
    if (account[key] === undefined && device[key] !== undefined) out[key] = device[key];
  }
  return out as StoredPrefs;
}

// ── Копия на устройстве ─────────────────────────────────────────────────────
// Ключи прежние: под ними настройки жили до шага 9, они же перечислены в политике cookie. Копия нужна только
// настройкам, которые читают без React (звук, темп); у объяснений её нет: их показывает интерфейс, а профиль
// с prefs и так лежит в кэше устройства (profileCache) — и новый ключ не пришлось бы вписывать в политику

const DEVICE_KEYS: Record<Exclude<PrefKey, "nativeExplanations">, string> = {
  dailyNew: "kolo_daily_new",
  sound: "soundEnabled",
  reminder: "kolo_reminder_v1",
};

type Read = (key: string) => string | null;
type Write = (key: string, value: string) => void;

const json = (raw: string | null): unknown => {
  try {
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
};

/** Копия с устройства — только то, что там действительно записано */
export function devicePrefsFrom(read: Read): StoredPrefs {
  const sound = read(DEVICE_KEYS.sound);
  return parsePrefs({
    dailyNew: Number(read(DEVICE_KEYS.dailyNew) ?? NaN),
    sound: sound === "true" ? true : sound === "false" ? false : undefined,
    reminder: json(read(DEVICE_KEYS.reminder)),
  });
}

export function writeDevicePrefsTo(write: Write, prefs: StoredPrefs) {
  if (prefs.dailyNew !== undefined) write(DEVICE_KEYS.dailyNew, String(prefs.dailyNew));
  if (prefs.sound !== undefined) write(DEVICE_KEYS.sound, String(prefs.sound));
  if (prefs.reminder !== undefined) write(DEVICE_KEYS.reminder, JSON.stringify(prefs.reminder));
}

export function readDevicePrefs(): StoredPrefs {
  try {
    return devicePrefsFrom((key) => localStorage.getItem(key));
  } catch {
    return {}; // хранилище недоступно (приватный режим) — живём на аккаунте и умолчаниях
  }
}

export function writeDevicePrefs(prefs: StoredPrefs) {
  try {
    writeDevicePrefsTo((key, value) => localStorage.setItem(key, value), prefs);
  } catch {
    // Хранилище недоступно — копии не будет, аккаунт всё равно помнит
  }
}

// Цель дня в карточках убрали (шаг 12 в docs/specs/06-audit-fixes.md): она ничего не давала и спорила с целью недели.
// Прежнее значение не храним — ни на устройстве, ни в аккаунте: в политиках его больше нет
export const DROPPED_PREF = "dailyGoal";
const DROPPED_DEVICE_KEY = "kolo_daily_goal";

/** В аккаунте осталась убранная настройка */
export const hasDroppedPref = (raw: unknown): boolean => !!raw && typeof raw === "object" && DROPPED_PREF in raw;

export function forgetDroppedDevicePref() {
  try {
    localStorage.removeItem(DROPPED_DEVICE_KEY);
  } catch {
    // Хранилище недоступно — и забывать нечего
  }
}

/** Звук для мест без React (playSound): копия на устройстве, а её держит в согласии с аккаунтом DataContext */
export function deviceSoundEnabled(): boolean {
  return readDevicePrefs().sound ?? DEFAULT_PREFS.sound;
}
