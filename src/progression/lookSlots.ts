// Вид профиля и его правка (docs/specs/08-profile-orbit-motion.md → «Профиль»). Вкладки панели — виды косметики,
// внутри — коллекции этого вида из каталога. Новая коллекция появляется во вкладке сама; новый вид косметики —
// строка в LOOK_SLOTS, слот в Equipped и setLook (server/core/loot.ts) и рисунок в ItemArt
import { CAPSULE_ITEMS, REWARD_ITEMS, type CollectionId, type Item, type ItemKind } from "../../server/core/items";
import { satellitesOf, type Equipped, type Look } from "../../server/core/loot";

export interface LookSlot {
  kind: ItemKind;
  multi?: boolean; // несколько сразу (спутники — по числу открытых мест)
  chips?: boolean; // показываем подписью, а не рисунком (титулы)
}

export const LOOK_SLOTS: readonly LookSlot[] = [
  { kind: "background" },
  { kind: "ring" },
  { kind: "satellite", multi: true },
  { kind: "title", chips: true },
];

// Черновик вида: то, что примеряем в правке, и то, что показывает карточка
export interface LookDraft {
  background?: string;
  ring?: string;
  title?: string;
  satellites: string[];
}

export const lookFrom = (e: Partial<Equipped> | undefined): LookDraft => ({
  background: e?.background,
  ring: e?.ring,
  title: e?.title,
  satellites: satellitesOf(e),
});

export const toLook = (d: LookDraft): Look => ({
  background: d.background ?? null,
  ring: d.ring ?? null,
  title: d.title ?? null,
  satellites: d.satellites,
});

export const sameLook = (a: LookDraft, b: LookDraft) =>
  a.background === b.background &&
  a.ring === b.ring &&
  a.title === b.title &&
  a.satellites.length === b.satellites.length &&
  a.satellites.every((id, i) => b.satellites[i] === id);

export const isWorn = (d: LookDraft, kind: ItemKind, id: string) =>
  kind === "satellite" ? d.satellites.includes(id) : d[kind] === id;

// Тап по предмету. Обычный слот: надеть или снять. Спутники: добавить или убрать; мест нет — новый встаёт
// вместо самого раннего (при одном месте это просто замена). id = null — снять всё из вкладки
export function wear(d: LookDraft, kind: ItemKind, id: string | null, slots: number): LookDraft {
  if (kind !== "satellite") return { ...d, [kind]: id === null || d[kind] === id ? undefined : id };
  if (id === null) return { ...d, satellites: [] };
  if (d.satellites.includes(id)) return { ...d, satellites: d.satellites.filter((x) => x !== id) };
  const next = [...d.satellites, id];
  return { ...d, satellites: next.slice(Math.max(0, next.length - slots)) };
}

export interface LookGroup {
  key: string;
  collection?: CollectionId; // нет — особые награды
  owned: Item[];
  missing: number; // ещё не найдено в коллекции
}

// Найденные предметы вида по группам: коллекции в порядке каталога, потом особые награды.
// Пустые группы не показываем; о ненайденном — только счётчик
export function lookGroups(kind: ItemKind, inventory: Record<string, unknown>): LookGroup[] {
  const has = (i: Item) => !!inventory[i.id];
  const ofKind = CAPSULE_ITEMS.filter((i) => i.kind === kind);
  const collections = [...new Set(ofKind.map((i) => i.collection).filter((c): c is CollectionId => !!c))];
  const groups: LookGroup[] = collections.map((c) => {
    const items = ofKind.filter((i) => i.collection === c);
    const owned = items.filter(has);
    return { key: c, collection: c, owned, missing: items.length - owned.length };
  });
  groups.push({ key: "special", owned: REWARD_ITEMS.filter((i) => i.kind === kind && has(i)), missing: 0 });
  return groups.filter((g) => g.owned.length > 0);
}

// Сколько ещё не найдено в коллекциях вида — для пустой вкладки
export const missingOfKind = (kind: ItemKind, inventory: Record<string, unknown>) =>
  CAPSULE_ITEMS.filter((i) => i.kind === kind && !inventory[i.id]).length;
