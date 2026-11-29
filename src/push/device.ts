// Push-напоминания на этом устройстве (шаг 10 в docs/specs/06-audit-fixes.md).
//
// Время и включение напоминания — в аккаунте (prefs.reminder), а разрешение на уведомления и подписка push — у
// каждого устройства свои. Подписку вместе с часовым поясом и языком устройства получает сервер: раз в 15 минут он
// решает, кому пора напомнить, и пишет текст (server/push.ts). Показывает уведомление service worker (public/push-sw.js),
// поэтому оно приходит и при закрытом приложении. Прежний таймер в открытой вкладке (ReminderScheduler) убран.
//
// Держит подписку в согласии с аккаунтом PushSync в App.tsx; настройки зовут syncDevicePush сами, чтобы сразу
// показать ошибку.
import { removePushDevice, savePushDevice } from "../api/push";
import { VAPID_PUBLIC_KEY } from "./vapid";

/** granted / default / denied — разрешение браузера; install — iPhone/iPad без установки на экран «Домой»; unsupported — push нет */
export type PushAccess = NotificationPermission | "install" | "unsupported";

const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export function getPushAccess(): PushAccess {
  // В Safari на iPhone и iPad push есть только у приложения, добавленного на экран «Домой» (iOS 16.4+)
  if (!pushSupported()) return isIOS() && !isStandalone() ? "install" : "unsupported";
  return Notification.permission;
}

export async function requestPushPermission(): Promise<boolean> {
  if (!pushSupported()) return false;
  if (Notification.permission !== "default") return Notification.permission === "granted";
  return (await Notification.requestPermission()) === "granted";
}

// Ждём service worker не вечно: в режиме разработки его нет вовсе (vite.config.ts → devOptions)
const READY_TIMEOUT_MS = 10_000;
// Выход из аккаунта не должен зависнуть из-за отписки
const FORGET_TIMEOUT_MS = 3_000;

const within = <T>(promise: Promise<T>, ms: number): Promise<T> =>
  Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

const sameKey = (current: ArrayBuffer | null, expected: Uint8Array) =>
  !!current && current.byteLength === expected.length && new Uint8Array(current).every((b, i) => b === expected[i]);

// Что уже отправлено серверу в этом запуске (аккаунт и язык) и что отправляется сейчас: PushSync и настройки могут
// позвать одновременно — запрос уходит один
let synced: string | null = null;
let running: { key: string; promise: Promise<void> } | null = null;

/** Подписать устройство или освежить у сервера его пояс и язык. Ошибка — подписаться не вышло */
export function syncDevicePush(uid: string, lang: string): Promise<void> {
  const key = `${uid}|${lang}`;
  if (synced === key) return Promise.resolve();
  if (running?.key === key) return running.promise;
  const promise = (async () => {
    const registration = await within(navigator.serviceWorker.ready, READY_TIMEOUT_MS);
    const appKey = keyBytes(VAPID_PUBLIC_KEY);
    let subscription = await registration.pushManager.getSubscription();
    // Подписка на прежний ключ VAPID (ключи сменили) — служба push её не примет: подписываемся заново
    if (subscription && !sameKey(subscription.options.applicationServerKey, appKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
    await savePushDevice(subscription.toJSON(), Intl.DateTimeFormat().resolvedOptions().timeZone, lang);
    synced = key;
  })().finally(() => {
    if (running?.promise === promise) running = null;
  });
  running = { key, promise };
  return promise;
}

/**
 * Забыть подписку этого устройства: напоминание выключили, выходят из аккаунта или удаляют его.
 * tellServer: false — при удалении аккаунта сервер стирает все подписки сам (account-cleanup)
 */
export async function forgetDevicePush({ tellServer = true } = {}): Promise<void> {
  synced = null;
  if (!pushSupported()) return;
  try {
    await within(
      (async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (!subscription) return;
        // Сервер не ответил — не страшно: после отписки адрес мёртв, и сервер забудет его по ответу службы push
        if (tellServer) await removePushDevice(subscription.endpoint).catch(() => {});
        await subscription.unsubscribe();
      })(),
      FORGET_TIMEOUT_MS,
    );
  } catch {
    // Браузер не ответил за 3 секунды. Если и сервер не услышал, запись останется, пока на этом устройстве не войдёт
    // другой аккаунт (дубль адреса уберёт плановая функция) или пока не выключат напоминание
  }
}
