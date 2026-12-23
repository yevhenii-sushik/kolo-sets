import { useCallback, useMemo } from "react";
import { useData } from "../contexts/DataContext";
import type { Achievement } from "../types";
import { getAchievementProgress } from "../utils/achievements";
import { countCards } from "../../server/core/cards";

// Прогресс к медали — один расчёт для профиля («почти получено», полка) и главной («Уже близко»).
// Медали за слова и наборы сервер считает по начатым словам (server/core/cards.ts) — прогресс считаем так же,
// иначе после готового набора полоса «50 слов» полная, а медаль закрыта (docs/specs/06-audit-fixes.md, шаг 1).
// Слова и наборы — всех курсов: медали — про весь аккаунт
export function useAchievementProgress() {
  const { profile, allCollections: collections, progression } = useData();
  const started = useMemo(() => countCards(collections), [collections]);
  const orbit = progression?.orbit;
  return useCallback(
    (a: Achievement) =>
      getAchievementProgress(a, profile ?? {}, started.startedCards, {
        collectionsCount: started.startedSets,
        hasCollection: collections.length > 0,
        orbit,
      }),
    [profile, started, collections.length, orbit],
  );
}
