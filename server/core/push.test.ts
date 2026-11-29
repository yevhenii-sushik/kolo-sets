import { describe, expect, it } from "vitest";
import { LANGUAGES } from "../../src/locales/languages";
import {
  MAX_DEVICES,
  MAX_FAILURES,
  afterFailure,
  dueCount,
  duplicateDevices,
  extraDevices,
  isPushEndpoint,
  noLongerNeeded,
  parseDevice,
  reminderDay,
  reminderMessage,
  type ReminderCheck,
} from "./push";
import { REMINDER_TEXTS } from "./reminderTexts";

const sub = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
  keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" },
};

describe("подписка устройства", () => {
  it("принимает подписку, пояс и язык", () => {
    expect(parseDevice({ subscription: sub, timezone: "Europe/Oslo", lang: "no" })).toEqual({
      endpoint: sub.endpoint,
      keys: sub.keys,
      timezone: "Europe/Oslo",
      lang: "no",
    });
  });

  it("кривой пояс — UTC, незнакомый язык — английский", () => {
    expect(parseDevice({ subscription: sub, timezone: "Mars/Olympus", lang: "xx" })).toMatchObject({ timezone: "UTC", lang: "en" });
  });

  it("адреса — только известных служб push и только https", () => {
    expect(isPushEndpoint("https://web.push.apple.com/QGuQyavXutnMH")).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isPushEndpoint("https://wns2-db5p.notify.windows.com/w/?token=x")).toBe(true);
    expect(isPushEndpoint("http://fcm.googleapis.com/fcm/send/x")).toBe(false);
    expect(isPushEndpoint("https://evil.example/fcm.googleapis.com")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com.evil.example/x")).toBe(false);
    expect(parseDevice({ subscription: { ...sub, endpoint: "https://169.254.169.254/latest" } })).toBeNull();
  });

  it("без ключей или с мусором в ключах — отказ", () => {
    expect(parseDevice({ subscription: { endpoint: sub.endpoint } })).toBeNull();
    expect(parseDevice({ subscription: { ...sub, keys: { p256dh: "a b", auth: "x" } } })).toBeNull();
    expect(parseDevice(null)).toBeNull();
    expect(parseDevice({})).toBeNull();
  });
});

describe("кому пора напомнить", () => {
  // 2026-12-01 19:00 UTC = 20:00 в Осло (зимнее время, UTC+1)
  const base: ReminderCheck = {
    now: new Date("2026-12-01T19:00:00Z"),
    prefs: { reminder: { enabled: true, hour: 20, minute: 0 } },
    deviceTz: "Europe/Oslo",
    accountTz: "Europe/Oslo",
    lastStudyDay: "2026-11-30",
    triedDay: "2026-11-30",
  };

  it("время пришло, сегодня ещё не занимался — напоминаем за сегодняшний день", () => {
    expect(reminderDay(base)).toBe("2026-12-01");
  });

  it("опоздавший запуск ещё в окне напоминает; после окна и до времени — нет", () => {
    expect(reminderDay({ ...base, now: new Date("2026-12-01T19:30:00Z") })).toBe("2026-12-01");
    expect(reminderDay({ ...base, now: new Date("2026-12-01T19:45:00Z") })).toBeNull();
    expect(reminderDay({ ...base, now: new Date("2026-12-01T18:45:00Z") })).toBeNull();
  });

  it("сегодня уже занимался или уже пробовали напомнить — молчим", () => {
    expect(reminderDay({ ...base, lastStudyDay: "2026-12-01" })).toBeNull();
    expect(reminderDay({ ...base, triedDay: "2026-12-01" })).toBeNull();
  });

  it("выключено или в аккаунте нет настройки — молчим", () => {
    expect(reminderDay({ ...base, prefs: { reminder: { enabled: false, hour: 20, minute: 0 } } })).toBeNull();
    expect(reminderDay({ ...base, prefs: undefined })).toBeNull();
  });

  it("время — по поясу устройства: в Токио 20:00 наступает в 11:00 UTC", () => {
    const tokyo = { ...base, deviceTz: "Asia/Tokyo", accountTz: "Asia/Tokyo" };
    expect(reminderDay({ ...tokyo, now: new Date("2026-12-01T11:00:00Z") })).toBe("2026-12-01");
    expect(reminderDay(tokyo)).toBeNull();
  });

  it("пояса со сдвигом на 30 и 45 минут попадают в запуски раз в 15 минут", () => {
    // Катманду UTC+5:45: 20:00 = 14:15 UTC
    const kathmandu = { ...base, deviceTz: "Asia/Kathmandu", accountTz: "Asia/Kathmandu", now: new Date("2026-12-01T14:15:00Z") };
    expect(reminderDay(kathmandu)).toBe("2026-12-01");
  });

  it("окно не переходит через полночь: напоминание на 23:45 в 00:15 не приходит", () => {
    const late = { ...base, prefs: { reminder: { enabled: true, hour: 23, minute: 45 } } };
    expect(reminderDay({ ...late, now: new Date("2026-12-01T22:45:00Z") })).toBe("2026-12-01");
    expect(reminderDay({ ...late, now: new Date("2026-12-01T23:15:00Z") })).toBeNull();
  });

  it("без пояса аккаунта «сегодня» считаем по устройству", () => {
    expect(reminderDay({ ...base, accountTz: undefined, lastStudyDay: "2026-12-01" })).toBeNull();
  });
});

describe("сколько слов ждёт", () => {
  const card = (nextReview: unknown, interval = 3) => ({ srsData: { interval, nextReview } });
  const now = new Date("2026-12-01T19:00:00Z");

  it("считает начатые слова со сроком сегодня и раньше по всем наборам", () => {
    const sets = [
      { cards: [card(new Date("2026-12-01T22:00:00Z")), card(new Date("2026-11-20T08:00:00Z"))] },
      { cards: [card(new Date("2026-12-03T08:00:00Z")), card(new Date("2026-11-01"), 0), { term: "без srs" }] },
      null,
      { cards: "не массив" },
    ];
    expect(dueCount(sets, now, "UTC")).toBe(2);
    expect(dueCount(sets, now, "Asia/Tokyo")).toBe(2);
  });

  it("«сегодня» — по поясу устройства", () => {
    // Сейчас 1 декабря 19:00 UTC, а в Токио уже 2-е, 04:00: слово со сроком 2-го ждёт в Токио, но не в UTC
    const sets = [{ cards: [card(new Date("2026-12-02T01:00:00Z"))] }];
    expect(dueCount(sets, now, "UTC")).toBe(0);
    expect(dueCount(sets, now, "Asia/Tokyo")).toBe(1);
  });

  it("понимает Timestamp из Firestore", () => {
    const ts = { toDate: () => new Date("2026-11-30T10:00:00Z") };
    expect(dueCount([{ cards: [card(ts)] }], now, "UTC")).toBe(1);
  });
});

describe("текст напоминания", () => {
  it("тексты есть на всех языках интерфейса", () => {
    for (const { code } of LANGUAGES) {
      const t = REMINDER_TEXTS[code];
      expect(t.due.length, code).toBeGreaterThan(0);
      expect(t.idle.length, code).toBeGreaterThan(0);
      expect(t.many.length, code).toBeGreaterThan(0);
      t.many.forEach((text) => expect(text, code).not.toContain("{n}"));
      t.due.forEach((forms) => expect(forms.other, code).toContain("{n}"));
    }
  });

  it("есть слова — число со склонением; нет — зов позаниматься; ведёт на главную", () => {
    const due = reminderMessage("ru", 5, "2026-12-01");
    expect(due.body).toMatch(/^.*5 слов/);
    expect(due.url).toBe("/");
    expect(REMINDER_TEXTS.en.idle).toContain(reminderMessage("en", 0, "2026-12-01").body);
  });

  it("слов больше, чем в одной сессии, — зов на сессию без числа", () => {
    expect(reminderMessage("ru", 20, "2026-12-01").body).toContain("20");
    for (const due of [21, 312]) {
      const { body } = reminderMessage("ru", due, "2026-12-01");
      expect(REMINDER_TEXTS.ru.many).toContain(body);
      expect(body).not.toMatch(/\d/);
    }
  });

  it("каждый день — следующий вариант текста", () => {
    expect(reminderMessage("en", 0, "2026-12-01").body).not.toBe(reminderMessage("en", 0, "2026-12-02").body);
  });
});

describe("уборка адресов", () => {
  it("адрес у двух аккаунтов — остаётся свежая запись", () => {
    const rows = [
      { id: "d1", uid: "old", updatedAt: 1 },
      { id: "d1", uid: "new", updatedAt: 5 },
      { id: "d2", uid: "old", updatedAt: 2 },
    ];
    expect(duplicateDevices(rows)).toEqual([rows[0]]);
  });

  it("сверх лимита устройств забываем самые давние", () => {
    const rows = Array.from({ length: MAX_DEVICES + 2 }, (_, i) => ({ updatedAt: i }));
    expect(extraDevices(rows).map((r) => r.updatedAt)).toEqual([1, 0]);
  });

  it("напоминание выключено — адрес старше суток забываем, свежий и при включённом оставляем", () => {
    const now = new Date("2026-12-02T12:00:00Z");
    const hoursAgo = (h: number) => now.getTime() - h * 3_600_000;
    const off = { reminder: { enabled: false, hour: 20, minute: 0 } };
    const on = { reminder: { enabled: true, hour: 20, minute: 0 } };
    expect(noLongerNeeded(off, hoursAgo(25), now)).toBe(true);
    expect(noLongerNeeded(undefined, hoursAgo(25), now)).toBe(true);
    expect(noLongerNeeded(off, hoursAgo(1), now)).toBe(false);
    expect(noLongerNeeded(on, hoursAgo(24 * 90), now)).toBe(false);
  });

  it("404 и 410 — забыть сразу; прочие отказы — после недели подряд", () => {
    expect(afterFailure(410, 0)).toBe("forget");
    expect(afterFailure(404, 0)).toBe("forget");
    expect(afterFailure(500, 0)).toBe("count");
    expect(afterFailure(403, MAX_FAILURES - 1)).toBe("forget");
    expect(afterFailure(undefined, MAX_FAILURES - 2)).toBe("count");
  });
});
