import { APP_TITLE } from './pageMeta';
import type { ReminderPrefs } from '../prefs/learning';

// Время и включение напоминания — в аккаунте (src/prefs/learning.ts); планирует ReminderScheduler в App
export type ReminderSettings = ReminderPrefs;

export type NotificationAccess = NotificationPermission | 'unsupported';

export const getNotificationAccess = (): NotificationAccess => {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission;
};

export const requestNotificationPermission = async (): Promise<boolean> => {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const result = await Notification.requestPermission();
  return result === 'granted';
};

let scheduledTimer: ReturnType<typeof setTimeout> | null = null;

export const cancelReminder = (): void => {
  if (scheduledTimer !== null) {
    clearTimeout(scheduledTimer);
    scheduledTimer = null;
  }
};

// dueCount считаем колбэком В МОМЕНТ срабатывания (а не при планировании),
// иначе число протухает за часы ожидания таймера. Геттер регистрирует
// ReminderScheduler в App.
let dueCountGetter: () => number = () => 0;

export const registerDueCountGetter = (fn: () => number): void => {
  dueCountGetter = fn;
};

// Текст — тоже в момент срабатывания и на языке интерфейса: язык мог смениться за часы ожидания.
// Собирает его ReminderScheduler в App из переводов (settings.reminder.notify)
let reminderText: (dueCount: number) => string = () => '';

export const registerReminderText = (fn: (dueCount: number) => string): void => {
  reminderText = fn;
};

export const scheduleReminder = (settings: ReminderSettings): void => {
  cancelReminder();
  if (!settings.enabled || !('Notification' in window) || Notification.permission !== 'granted') return;

  const now = new Date();
  const target = new Date();
  target.setHours(settings.hour, settings.minute, 0, 0);
  // Время на сегодня уже прошло — планируем на завтра
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  scheduledTimer = setTimeout(() => {
    scheduledTimer = null;
    try {
      const dueCount = dueCountGetter();
      new Notification(APP_TITLE, {
        body: reminderText(dueCount),
        icon: '/icon-192.png',
        badge: '/badge-96.png', // белый силуэт знака: Android сам красит значок
        tag: 'kolo-daily-reminder',
      });
    } catch {
      // Some browsers restrict Notification constructor
    }
    // Ежедневный повтор: перепланируем на следующее срабатывание,
    // пока вкладка жива
    scheduleReminder(settings);
  }, target.getTime() - now.getTime());
};
