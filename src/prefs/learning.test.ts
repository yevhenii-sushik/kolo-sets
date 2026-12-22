import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFS,
  devicePrefsFrom,
  hasDroppedPref,
  missingFromAccount,
  parsePrefs,
  resolvePrefs,
  writeDevicePrefsTo,
} from "./learning";

describe("parsePrefs", () => {
  it("берёт годные значения и отбрасывает негодные по одному", () => {
    expect(
      parsePrefs({
        dailyNew: 20,
        sound: false,
        reminder: { enabled: true, hour: 8, minute: 30 },
      }),
    ).toEqual({ dailyNew: 20, sound: false, reminder: { enabled: true, hour: 8, minute: 30 } });

    expect(parsePrefs({ dailyNew: 7, sound: "no", reminder: { enabled: true, hour: 25, minute: 0 } })).toEqual({});
    expect(parsePrefs({ dailyNew: 5, sound: 1 })).toEqual({ dailyNew: 5 });
  });

  it("объяснения на родном языке — только да или нет", () => {
    expect(parsePrefs({ nativeExplanations: true })).toEqual({ nativeExplanations: true });
    expect(parsePrefs({ nativeExplanations: false, sound: true })).toEqual({ nativeExplanations: false, sound: true });
    expect(parsePrefs({ nativeExplanations: "ru" })).toEqual({});
    expect(DEFAULT_PREFS.nativeExplanations).toBe(false);
  });

  it("убранная цель дня не читается, но её видно, чтобы стереть из аккаунта", () => {
    expect(parsePrefs({ dailyNew: 5, dailyGoal: 15 })).toEqual({ dailyNew: 5 });
    expect(hasDroppedPref({ dailyNew: 5, dailyGoal: 15 })).toBe(true);
    expect(hasDroppedPref({ dailyNew: 5 })).toBe(false);
    expect(hasDroppedPref(undefined)).toBe(false);
  });

  it("пустое и не-объект — пустые настройки", () => {
    expect(parsePrefs(undefined)).toEqual({});
    expect(parsePrefs(null)).toEqual({});
    expect(parsePrefs("x")).toEqual({});
  });
});

describe("resolvePrefs", () => {
  it("аккаунт важнее устройства, устройство важнее умолчания", () => {
    const p = resolvePrefs({ sound: false }, { sound: true, dailyNew: 5 });
    expect(p.sound).toBe(false);
    expect(p.dailyNew).toBe(5);
    expect(p.reminder).toEqual(DEFAULT_PREFS.reminder);
  });
});

describe("missingFromAccount", () => {
  it("переносит только то, чего в аккаунте нет", () => {
    expect(missingFromAccount({ sound: false }, { sound: true, dailyNew: 20 })).toEqual({ dailyNew: 20 });
    expect(missingFromAccount({ sound: true, dailyNew: 5 }, { sound: false })).toEqual({});
    expect(missingFromAccount({}, {})).toEqual({});
  });
});

describe("копия на устройстве", () => {
  const store = (init: Record<string, string> = {}) => {
    const data = new Map(Object.entries(init));
    return {
      data,
      read: (k: string) => data.get(k) ?? null,
      write: (k: string, v: string) => void data.set(k, v),
    };
  };

  it("читает прежние ключи, записанные до шага 9", () => {
    const s = store({
      kolo_daily_new: "20",
      kolo_daily_goal: "30", // убранная цель дня — мимо
      soundEnabled: "false",
      kolo_reminder_v1: JSON.stringify({ enabled: true, hour: 21, minute: 15 }),
    });
    expect(devicePrefsFrom(s.read)).toEqual({
      dailyNew: 20,
      sound: false,
      reminder: { enabled: true, hour: 21, minute: 15 },
    });
  });

  it("незаписанное и испорченное — как будто нет", () => {
    expect(devicePrefsFrom(store().read)).toEqual({});
    expect(devicePrefsFrom(store({ kolo_daily_new: "7", soundEnabled: "maybe", kolo_reminder_v1: "{" }).read)).toEqual({});
  });

  it("пишет только то, что передали, и читается обратно тем же", () => {
    const s = store();
    writeDevicePrefsTo(s.write, { sound: true, reminder: { enabled: false, hour: 7, minute: 45 } });
    expect([...s.data.keys()].sort()).toEqual(["kolo_reminder_v1", "soundEnabled"]);
    expect(devicePrefsFrom(s.read)).toEqual({ sound: true, reminder: { enabled: false, hour: 7, minute: 45 } });
  });

  it("объяснения на устройство не пишутся: их держит аккаунт (и его копия в кэше профиля)", () => {
    const s = store();
    writeDevicePrefsTo(s.write, { nativeExplanations: true });
    expect(s.data.size).toBe(0);
    expect(missingFromAccount({}, devicePrefsFrom(s.read))).toEqual({});
  });
});
