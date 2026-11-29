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

// Подписка и отписка идут строго по очереди: иначе после быстрого «выключил — включил» отписка заканчивалась позже
// новой подписки и оставляла устройство без неё при включённом напоминании
let queue: Promise<unknown> = Promise.resolve();
function inTurn(run: () => Promise<void>): Promise<void> {
  const turn = queue.then(run);
  queue = turn.catch(() => {});
  return turn;
}

// Что уже отправлено серверу в этом запуске (аккаунт и язык): PushSync и настройки зовут вместе — запрос уходит один
let synced: string | null = null;

/** Подписать устройство или освежить у сервера его пояс и язык. Ошибка — подписаться не вышло */
export function syncDevicePush(uid: string, lang: string): Promise<void> {
  const key = `${uid}|${lang}`;
  return inTurn(async () => {
    if (synced === key) return;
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
  });
}

/**
 * Забыть подписку этого устройства: напоминание выключили, выходят из аккаунта или удаляют его.
 * tellServer: false — при удалении аккаунта сервер стирает все подписки сам (account-cleanup)
 */
export async function forgetDevicePush({ tellServer = true } = {}): Promise<void> {
  if (!pushSupported()) return;
  const forget = inTurn(async () => {
    synced = null;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    // Сервер не ответил — не страшно: после отписки адрес мёртв, и сервер забудет его по ответу службы push
    if (tellServer) await within(removePushDevice(subscription.endpoint), FORGET_TIMEOUT_MS).catch(() => {});
    await subscription.unsubscribe();
  });
  // Дольше не ждём: выход из аккаунта не должен зависнуть. Отписка в браузере закончится сама
  await within(forget, 2 * FORGET_TIMEOUT_MS).catch(() => {});
}
