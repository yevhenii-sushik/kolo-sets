// Push-напоминания (шаг 10 в docs/specs/06-audit-fixes.md): подписки устройств и отправка раз в 15 минут.
// Подписки — users/{uid}/push/{id}, пишет только сервер (клиент туда не допущен, firestore.rules); id — хэш адреса
// push, поэтому одно устройство — одна запись. Правила (кому пора, текст, уборка) — server/core/push.ts.
import { createHash } from "node:crypto";
import type { DocumentData, DocumentReference, Timestamp } from "firebase-admin/firestore";
import webpush from "web-push";
import { VAPID_PUBLIC_KEY } from "../src/push/vapid";
import { db } from "./admin";
import {
  afterFailure,
  dueCount,
  duplicateDevices,
  extraDevices,
  noLongerNeeded,
  reminderDay,
  reminderMessage,
  type PushDevice,
} from "./core/push";
import { safeTimeZone } from "./core/time";
import { DEFAULT_LANGUAGE, LANGUAGES, type Language } from "../src/locales/languages";

// Контакт для служб push (обязателен в VAPID): адрес сайта, а не чья-то почта
const SUBJECT = "https://kolo.dakuta.dev";
// Напоминание, которое не доставили за 3 часа (телефон был выключен), уже ни к чему — служба push его выбросит
const TTL_SECONDS = 3 * 60 * 60;
// Один медленный адрес не должен съесть 30 секунд плановой функции
const SEND_TIMEOUT_MS = 10_000;

const devicesOf = (uid: string) => db().collection(`users/${uid}/push`);
const deviceId = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 40);
const millis = (v: unknown) => (v && typeof (v as Timestamp).toMillis === "function" ? (v as Timestamp).toMillis() : 0);

/** Подписка или её обновление (пояс, язык): устройство присылает её при каждом запуске, пока напоминание включено */
export async function savePushDevice(uid: string, device: PushDevice, now = new Date()): Promise<void> {
  const col = devicesOf(uid);
  // merge — чтобы не потерять день последней попытки: иначе запуск приложения после напоминания вызвал бы второе
  await col.doc(deviceId(device.endpoint)).set({ ...device, updatedAt: now, failures: 0 }, { merge: true });
  const all = await col.get();
  const extra = extraDevices(all.docs.map((d) => ({ ref: d.ref, updatedAt: millis(d.get("updatedAt")) })));
  await Promise.all(extra.map((d) => d.ref.delete()));
}

/** Устройство выключило напоминание или из аккаунта вышли */
export async function deletePushDevice(uid: string, endpoint: string): Promise<void> {
  await devicesOf(uid).doc(deviceId(endpoint)).delete();
}

/** Удаление аккаунта: все устройства */
export async function deletePushDevices(uid: string): Promise<void> {
  await db().recursiveDelete(devicesOf(uid));
}

interface Row {
  id: string;
  uid: string;
  ref: DocumentReference;
  data: DocumentData;
  updatedAt: number;
}

export interface ReminderRun {
  devices: number;
  sent: number;
  failed: number;
  /** Забытые адреса: подписки больше нет, дубли, аккаунт удалён, напоминание выключено */
  forgotten: number;
}

const languageOf = (v: unknown): Language => LANGUAGES.find((l) => l.code === v)?.code ?? DEFAULT_LANGUAGE;

// Каждые 15 минут: все подписки → профили их владельцев → кому сейчас пора напомнить → слова к повторению → отправка.
// Читаем все подписки за запуск — при десятках устройств это дёшево. Когда их станут тысячи, стоит хранить у
// подписки ближайшее время напоминания в UTC и выбирать запросом (заметка в docs/specs/06-audit-fixes.md, шаг 10)
export async function sendReminders(now = new Date()): Promise<ReminderRun> {
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!privateKey) throw new Error("VAPID_PRIVATE_KEY is not set");
  const store = db();
  const snap = await store.collectionGroup("push").get();
  const rows: Row[] = snap.docs.flatMap((d) => {
    const user = d.ref.parent.parent;
    // Только users/{uid}/push — другая коллекция с тем же именем сюда не относится
    if (!user || user.parent.id !== "users") return [];
    return [{ id: d.id, uid: user.id, ref: d.ref, data: d.data(), updatedAt: millis(d.get("updatedAt")) }];
  });
  const run: ReminderRun = { devices: rows.length, sent: 0, failed: 0, forgotten: 0 };

  const dupes = new Set(duplicateDevices(rows));
  await Promise.all([...dupes].map((r) => r.ref.delete()));
  run.forgotten += dupes.size;
  const live = rows.filter((r) => !dupes.has(r));

  const profiles = new Map<string, DocumentData | undefined>();
  const uids = [...new Set(live.map((r) => r.uid))];
  for (let i = 0; i < uids.length; i += 100) {
    const snaps = await store.getAll(...uids.slice(i, i + 100).map((uid) => store.doc(`users/${uid}`)));
    snaps.forEach((s) => profiles.set(s.id, s.exists ? s.data() : undefined));
  }

  const due: { row: Row; day: string }[] = [];
  for (const row of live) {
    const profile = profiles.get(row.uid);
    if (!profile || noLongerNeeded(profile.prefs, row.updatedAt, now)) {
      // Профиля нет — аккаунт удалён, а подписка осталась; или напоминание выключили на другом устройстве: забываем
      await row.ref.delete();
      run.forgotten++;
      continue;
    }
    const day = reminderDay({
      now,
      prefs: profile.prefs,
      deviceTz: row.data.timezone,
      accountTz: profile.timezone,
      lastStudyDay: profile.lastStudyDay,
      triedDay: row.data.triedDay,
    });
    if (day) due.push({ row, day });
  }
  if (due.length === 0) return run;

  // Наборы — один раз на человека, даже если устройств у него несколько
  const sets = new Map<string, unknown[]>();
  for (const uid of new Set(due.map((d) => d.row.uid))) {
    sets.set(uid, (await store.collection(`users/${uid}/collections`).get()).docs.map((d) => d.data()));
  }

  await Promise.all(
    due.map(async ({ row, day }) => {
      const tz = safeTimeZone(row.data.timezone);
      const message = reminderMessage(languageOf(row.data.lang), dueCount(sets.get(row.uid) ?? [], now, tz), day);
      try {
        await webpush.sendNotification({ endpoint: row.data.endpoint, keys: row.data.keys }, JSON.stringify(message), {
          vapidDetails: { subject: SUBJECT, publicKey: VAPID_PUBLIC_KEY, privateKey },
          TTL: TTL_SECONDS,
          urgency: "normal",
          // Недоставленное вчерашнее напоминание служба push заменит сегодняшним
          topic: "daily-reminder",
          timeout: SEND_TIMEOUT_MS,
        });
        await row.ref.update({ triedDay: day, sentAt: now, failures: 0 });
        run.sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        const failures = typeof row.data.failures === "number" ? row.data.failures : 0;
        if (afterFailure(status, failures) === "forget") {
          await row.ref.delete();
          run.forgotten++;
          return;
        }
        // Одна попытка в день: отказ сегодня — следующая завтра (MAX_FAILURES дней подряд — адрес забываем)
        await row.ref.update({ triedDay: day, failures: failures + 1 });
        run.failed++;
        console.error("[push-reminders] send failed", status ?? (err as Error).message);
      }
    }),
  );
  return run;
}
