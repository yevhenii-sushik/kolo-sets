import type { Collection } from "../types";
import { isNewCard } from "../utils/srs";
import { setPlan, type SetPlan } from "../perigee/setPlan";
import type { PresetSet } from "./levels";

// Учёба по наборам Kolo (docs/specs/15-words-tab.md, С3): что из готовых наборов уже у человека и как оно учится.
// Считаем только по его наборам в памяти — тем же, что видны в «Моих наборах»: удалил набор — он сразу снова «не
// добавлен». Чистые функции: вкладка «Наборы Kolo» и будущая карточка экзамена уровня (С6–С7) считают одинаково

export interface PresetProgress {
  collectionId: string; // свой набор, который открывает колода Kolo
  plan: SetPlan; // план своего набора — как кольцо на своей колоде
  started: number; // слова из готового набора, уже взятые в работу (свои добавленные слова не в счёт)
  learned: boolean; // все слова крепкие (memoryStrength === 3)
}

/** id готового набора → его копия у человека. Копий несколько (перенос пробы в аккаунт, копия из резервной
 *  копии) — берём ту, где учёба дальше: её человек и учит, а колода не должна показывать «0 в работе» */
export function presetProgress(collections: readonly Collection[], now: Date = new Date()): Map<string, PresetProgress> {
  const out = new Map<string, PresetProgress>();
  for (const c of collections) {
    if (!c.preset) continue;
    const plan = setPlan(c.cards, now);
    const started = c.cards.filter((card) => card.presetCardId && !isNewCard(card)).length;
    const prev = out.get(c.preset.id);
    if (prev && prev.plan.total - prev.plan.fresh >= plan.total - plan.fresh) continue;
    out.set(c.preset.id, { collectionId: c.id, plan, started, learned: plan.total > 0 && plan.strong === plan.total });
  }
  return out;
}

export interface LevelProgress {
  sets: number;
  added: number;
  words: number; // слов во всех наборах уровня
  started: number; // из них в работе
}

/** Прогресс уровня — по учёбе: слова уровня в работе из всех слов уровня; добавленные наборы — отдельно.
 *  Слова набора, которых в готовом уже нет (обновили тему), сверх его размера не считаем */
export function levelProgress(sets: readonly PresetSet[], progress: ReadonlyMap<string, PresetProgress>): LevelProgress {
  let added = 0;
  let words = 0;
  let started = 0;
  for (const set of sets) {
    words += set.cards.length;
    const p = progress.get(set.id);
    if (!p) continue;
    added += 1;
    started += Math.min(p.started, set.cards.length);
  }
  return { sets: sets.length, added, words, started };
}
