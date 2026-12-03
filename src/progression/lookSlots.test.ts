import { describe, expect, it } from "vitest";
import { CAPSULE_ITEMS, ITEMS } from "../../server/core/items";
import { LOOK_SLOTS, lookFrom, lookGroups, missingOfKind, sameLook, toLook, wear } from "./lookSlots";

const empty = { satellites: [] };

describe("примерка вида", () => {
  it("обычный слот: надеть, снять повторным тапом, снять «без»", () => {
    const on = wear(empty, "ring", "ring_mint", 1);
    expect(on.ring).toBe("ring_mint");
    expect(wear(on, "ring", "ring_mint", 1).ring).toBeUndefined();
    expect(wear(on, "ring", "ring_sky", 1).ring).toBe("ring_sky");
    expect(wear(on, "ring", null, 1).ring).toBeUndefined();
  });

  it("спутники: мест нет — новый встаёт вместо самого раннего", () => {
    const one = wear(empty, "satellite", "sat_moon", 1);
    expect(wear(one, "satellite", "sat_mars", 1).satellites).toEqual(["sat_mars"]);
    const two = wear(wear(one, "satellite", "sat_mars", 2), "satellite", "sat_venus", 2);
    expect(two.satellites).toEqual(["sat_mars", "sat_venus"]);
    expect(wear(two, "satellite", "sat_mars", 2).satellites).toEqual(["sat_venus"]);
    expect(wear(two, "satellite", null, 2).satellites).toEqual([]);
  });

  it("вид для сервера: снятое — null; старое поле спутника читается", () => {
    const d = lookFrom({ ring: "ring_mint", satellite: "sat_moon", showcase: [] });
    expect(toLook(d)).toEqual({ ring: "ring_mint", background: null, title: null, satellites: ["sat_moon"] });
    expect(sameLook(d, { ...d, satellites: ["sat_moon"] })).toBe(true);
    expect(sameLook(d, { ...d, satellites: ["sat_mars"] })).toBe(false);
  });

  it("группы: только найденное, коллекции по каталогу, особые награды отдельно", () => {
    const inv = { title_curious: { n: 1 }, title_beta_tester: { n: 1 }, title_system_master: { n: 1 } };
    const groups = lookGroups("title", inv);
    expect(groups.map((g) => g.key)).toEqual(["voices", "special"]);
    expect(groups[0].owned.map((i) => i.id)).toEqual(["title_curious"]);
    expect(groups[0].missing).toBe(CAPSULE_ITEMS.filter((i) => i.collection === "voices").length - 1);
    expect(groups[1].owned.map((i) => i.id).sort()).toEqual(["title_beta_tester", "title_system_master"]);
    expect(lookGroups("ring", {})).toEqual([]);
    expect(missingOfKind("ring", {})).toBe(CAPSULE_ITEMS.filter((i) => i.kind === "ring").length);
  });

  it("у каждого вида предметов каталога есть вкладка", () => {
    const kinds = new Set(ITEMS.map((i) => i.kind));
    expect(new Set(LOOK_SLOTS.map((s) => s.kind))).toEqual(kinds);
  });
});
