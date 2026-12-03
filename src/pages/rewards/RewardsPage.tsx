import { useState } from "react";
import { ChevronDown, Medal, Orbit, Shield, Sparkles, TrendingUp } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useI18n } from "../../contexts/I18nContext";
import { useData } from "../../contexts/DataContext";
import { useConfirm } from "../../hooks/useConfirm";
import { useToast } from "../../hooks/useToast";
import { getLanguageInfo } from "../../locales/languages";
import { plural } from "../../utils/plural";
import { playSound } from "../../utils/sounds";
import ConfirmDialog from "../../components/ConfirmDialog";
import Toast from "../../components/ui/Toast";
import { Badge, Button, Card, Heading, Loading, Skeleton, Text, cx, useReveal } from "../../ui";
import { buyShield, craftItem, equipItem, saveSatellites } from "../../api/progress";
import { CapsuleArt } from "../../components/rewards/CapsuleArt";
import { CapsuleOpenModal } from "../../components/rewards/CapsuleOpenModal";
import { ItemArt, RarityChip } from "../../components/rewards/ItemArt";
import { COLLECTIONS, RARITIES, REWARD_ITEMS, collectionItems, type Item } from "../../../server/core/items";
import { CRAFT_COST, ODDS, ORBIT_MILESTONES, PITY_AT, SATELLITE_LEVELS, SHIELD_COST, satelliteSlots, satellitesOf } from "../../../server/core/loot";
import { MAX_SHIELDS } from "../../../server/core/orbit";

// Награды (docs/specs/02-progression.md → «2b»): капсулы, звёздная пыль, коллекции. Всё пишет сервер
export default function RewardsPage() {
  const { t, language } = useI18n();
  const r = t.rewards;
  const locale = getLanguageInfo(language).htmlLang;
  const { loot, applyLoot, progression, applyProgression, profile, profileLoading } = useData();
  const { confirm, confirmState, handleConfirm, handleCancel } = useConfirm();
  const { success, error, toastState, hideToast } = useToast();
  const [opening, setOpening] = useState(false);
  const [oddsOpen, setOddsOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const reveal = useReveal(!profile && profileLoading);

  const shields = progression?.orbit.shields ?? 0;
  const name = (id: string) => r.items[id as keyof typeof r.items];

  // Спутников на орбите может быть несколько: места открываются с уровнем (SATELLITE_LEVELS)
  const sats = satellitesOf(loot.equipped);
  const slots = satelliteSlots(progression?.xp.level ?? 1);
  const nextSlotAt = SATELLITE_LEVELS[slots];
  const isOn = (item: Item) => (item.kind === "satellite" ? sats.includes(item.id) : loot.equipped[item.kind] === item.id);
  const noRoom = (item: Item) => item.kind === "satellite" && !sats.includes(item.id) && sats.length >= slots;

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    try {
      await action();
    } catch {
      error(r.dust.error);
    } finally {
      setBusy(null);
    }
  };

  const shield = () =>
    run("shield", async () => {
      const res = await buyShield();
      applyLoot({ ...loot, dust: res.loot.dust });
      applyProgression(res.progression, false);
      playSound("shield");
      success(r.dust.shieldDone);
    });

  const craft = async (item: Item, cost: number) => {
    const ok = await confirm({
      title: name(item.id),
      message: r.dust.craftConfirm.replace("{n}", String(cost)).replace("{item}", name(item.id)),
      type: "info",
      confirmText: r.dust.craft.replace("{n}", String(cost)),
    });
    if (!ok) return;
    await run(item.id, async () => {
      const res = await craftItem(item.id);
      applyLoot(res.loot);
      playSound(`reveal-${item.rarity}`);
      success(r.dust.crafted.replace("{item}", name(item.id)));
    });
  };

  const toggle = (item: Item) =>
    run(item.id, async () => {
      // Звук — только когда предмет надет; снятие проходит тихо
      const on = !isOn(item);
      if (item.kind === "satellite") {
        const next = on ? [...sats, item.id] : sats.filter((id) => id !== item.id);
        applyLoot((await saveSatellites(next)).loot);
      } else {
        applyLoot((await equipItem(item.kind, on ? item.id : null)).loot);
      }
      if (on) playSound("item-equip");
    });

  const left = PITY_AT - loot.pity;

  const header = (
    <header className="grid gap-1">
      <Heading size={1}>{r.title}</Heading>
      <Text tone="muted">{r.subtitle}</Text>
    </header>
  );

  // Первый вход с устройства: капсулы, пыль и предметы живут в профиле — без него показали бы нули.
  // Дальше профиль берётся из копии, и скелетона не видно
  if (!profile && profileLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:gap-5">
        {header}
        <Loading label={t.loading}>
          <div className="grid gap-4 sm:gap-5">
            <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-[3fr_2fr]">
              <Skeleton className="h-64 rounded-4xl" />
              <Skeleton tone="surface" className="h-64 rounded-4xl" />
            </div>
            <Skeleton tone="surface" className="h-72 rounded-4xl" />
          </div>
        </Loading>
      </div>
    );
  }

  // grid-cols-1 = minmax(0, 1fr): длинные названия не растягивают колонку шире экрана
  return (
    <div className={cx("grid grid-cols-1 gap-4 sm:gap-5", reveal)}>
      {header}

      <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-[3fr_2fr]">
        {/* ── Капсулы ── */}
        <Card tone="inverse" padding="lg" className="grid content-between gap-5">
          <div className="flex items-center gap-5">
            <CapsuleArt size={104} glow={loot.capsules > 0} />
            <div className="grid gap-1">
              <p className="text-sm text-on-inverse/70">{r.capsules.title}</p>
              <p className="font-display text-3xl font-extrabold tabular-nums">{plural(locale, loot.capsules, r.capsules.count)}</p>
              {loot.capsules > 0 && (
                <p className="text-sm text-on-inverse/70">
                  {left <= 1 ? r.capsules.pityNow : plural(locale, left, r.capsules.pity)}
                </p>
              )}
            </div>
          </div>
          {loot.capsules > 0 ? (
            <Button onClick={() => setOpening(true)} iconLeft={<Sparkles size={16} />}>
              {r.capsules.open}
            </Button>
          ) : (
            <p className="text-sm text-on-inverse/70">{r.capsules.none}</p>
          )}
          <div>
            <button
              type="button"
              onClick={() => setOddsOpen((o) => !o)}
              aria-expanded={oddsOpen}
              className="flex items-center gap-1 text-sm font-semibold text-on-inverse/80 hover:text-on-inverse"
            >
              {r.capsules.odds}
              <ChevronDown size={15} className={cx("transition-transform", oddsOpen && "rotate-180")} />
            </button>
            <AnimatePresence initial={false}>
              {oddsOpen && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-4">
                    {RARITIES.map((rarity) => (
                      <div key={rarity} className="flex items-baseline justify-between gap-2">
                        <dt className="text-on-inverse/70">{r.rarity[rarity]}</dt>
                        <dd className="font-semibold tabular-nums">{ODDS[rarity]} %</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-3 text-sm leading-relaxed text-on-inverse/70">{r.capsules.oddsText}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </Card>

        {/* ── Звёздная пыль ── */}
        <Card padding="lg" className="grid content-between gap-5">
          <div className="grid gap-2">
            <p className="text-sm text-muted">{r.dust.title}</p>
            <p className="flex items-center gap-2 font-display text-3xl font-extrabold tabular-nums text-fg">
              <Sparkles size={24} className="text-special" aria-hidden />
              {loot.dust}
            </p>
            <p className="text-sm leading-relaxed text-muted">{r.dust.hint}</p>
          </div>
          <div className="grid gap-2">
            <Button
              variant="secondary"
              iconLeft={<Shield size={16} />}
              loading={busy === "shield"}
              disabled={shields >= MAX_SHIELDS || loot.dust < SHIELD_COST || !!busy}
              onClick={shield}
            >
              {shields >= MAX_SHIELDS ? r.dust.shieldFull : r.dust.shield.replace("{n}", String(SHIELD_COST))}
            </Button>
            <p className="text-xs text-faint">{r.dust.shieldHint}</p>
          </div>
        </Card>
      </div>

      {/* ── За что приходят награды: одна схема вместо правил, разбросанных по подсказкам (06-audit-fixes.md, шаг 15).
          Числа — из тех же констант, что считает сервер (server/core/loot.ts, capsulesEarned) ── */}
      <Card padding="lg" className="grid grid-cols-1 gap-5">
        <Heading size={3} as="h2">
          {r.how.title}
        </Heading>
        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: <TrendingUp size={18} />, ...r.how.xp },
            { icon: <Orbit size={18} />, title: r.how.orbit.title, text: r.how.orbit.text.replace("{list}", new Intl.ListFormat(locale, { type: "conjunction" }).format(ORBIT_MILESTONES.map(String))) },
            { icon: <Medal size={18} />, ...r.how.medals },
            { icon: <Sparkles size={18} />, ...r.how.capsule },
          ].map((step) => (
            <li key={step.title} className="flex gap-3 sm:grid sm:content-start">
              <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-ink">
                {step.icon}
              </span>
              <div className="grid gap-1">
                <p className="font-semibold leading-snug text-fg">{step.title}</p>
                <p className="text-sm leading-relaxed text-muted">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      {/* ── Коллекции ── */}
      <Heading size={2} className="mt-4">
        {r.collections.title}
      </Heading>
      {COLLECTIONS.map((c) => {
        const items = collectionItems(c.id);
        const owned = items.filter((i) => loot.inventory[i.id]).length;
        const complete = loot.medals.includes(c.medal);
        return (
          <Card key={c.id} padding="lg" className="grid grid-cols-1 gap-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="grid gap-1">
                <Heading size={3} as="h3">
                  {r.collections.names[c.id]}
                </Heading>
                <p className="text-sm text-muted">
                  {c.title ? r.collections.reward.replace("{title}", name(c.title)) : r.collections.rewardMedal}
                </p>
              </div>
              {complete ? (
                <Badge tone="success">
                  <Medal size={13} aria-hidden />
                  {r.collections.complete}
                </Badge>
              ) : (
                <Badge tone="neutral" className="tabular-nums">
                  {r.collections.progress.replace("{n}", String(owned)).replace("{total}", String(items.length))}
                </Badge>
              )}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-track">
              <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${(owned / items.length) * 100}%` }} />
            </div>
            {c.kind === "satellite" && owned > 0 && (
              <p className="-mt-2 text-sm text-muted">
                {r.satellites.slots.replace("{n}", String(sats.length)).replace("{max}", String(slots))}
                {nextSlotAt !== undefined && ` · ${r.satellites.next.replace("{level}", String(nextSlotAt))}`}
              </p>
            )}

            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {items.map((item) => {
                const has = !!loot.inventory[item.id];
                const on = isOn(item);
                const cost = CRAFT_COST[item.rarity];
                return (
                  <li
                    key={item.id}
                    className={cx(
                      "grid grid-cols-1 content-start justify-items-center gap-2 rounded-2xl border p-3 text-center",
                      on ? "border-accent bg-accent-soft" : "border-line",
                    )}
                  >
                    {/* Ячейка не шире своей колонки (grid-cols-1 — это minmax(0, 1fr)) и на телефоне 360px:
                        длинное название переносится, подпись кнопки встаёт в две строки, а отступ кнопки — px-2!
                        (с «!», потому что px-4 из buttonStyles идёт в CSS позже и иначе побеждает) */}
                    <ItemArt id={item.id} size={64} className={cx(!has && "opacity-25 grayscale")} />
                    <p className={cx("text-sm font-semibold leading-tight break-words hyphens-auto", has ? "text-fg" : "text-faint")}>{name(item.id)}</p>
                    <RarityChip rarity={item.rarity} />
                    {has ? (
                      <Button
                        size="sm"
                        variant={on ? "ghost" : "secondary"}
                        loading={busy === item.id}
                        disabled={!!busy || noRoom(item)}
                        onClick={() => toggle(item)}
                        className="mt-1 w-full px-2!"
                      >
                        <span className="whitespace-normal leading-tight">
                          {on ? r.equip.off : noRoom(item) ? r.satellites.noRoom : r.equip.on}
                        </span>
                      </Button>
                    ) : cost !== undefined ? (
                      <Button
                        size="sm"
                        variant="soft"
                        loading={busy === item.id}
                        disabled={loot.dust < cost || !!busy}
                        title={loot.dust < cost ? r.dust.notEnough : undefined}
                        onClick={() => craft(item, cost)}
                        className="mt-1 w-full px-2!"
                      >
                        <span className="whitespace-normal leading-tight">{r.dust.craft.replace("{n}", String(cost))}</span>
                      </Button>
                    ) : (
                      <p className="mt-1 text-xs text-faint">{r.collections.missing}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}

      {/* ── Особые награды: титулы за полный сбор и бета-тестерам — только надеть ── */}
      {REWARD_ITEMS.some((i) => loot.inventory[i.id]) && (
        <Card padding="lg" className="grid grid-cols-1 gap-5">
          <div className="grid gap-1">
            <Heading size={3} as="h3">
              {r.special.title}
            </Heading>
            <p className="text-sm text-muted">{r.special.hint}</p>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {REWARD_ITEMS.filter((i) => loot.inventory[i.id]).map((item) => {
              const on = isOn(item);
              return (
                <li
                  key={item.id}
                  className={cx(
                    "grid content-start justify-items-center gap-2 rounded-2xl border p-3 text-center",
                    on ? "border-accent bg-accent-soft" : "border-line",
                  )}
                >
                  <ItemArt id={item.id} size={64} />
                  <p className="text-sm font-semibold leading-tight text-fg">{name(item.id)}</p>
                  <RarityChip rarity={item.rarity} exclusive={!!item.exclusive} />
                  <Button
                    size="sm"
                    variant={on ? "ghost" : "secondary"}
                    loading={busy === item.id}
                    disabled={!!busy || noRoom(item)}
                    onClick={() => toggle(item)}
                    className="mt-1 w-full"
                  >
                    {on ? r.equip.off : noRoom(item) ? r.satellites.noRoom : r.equip.on}
                  </Button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <CapsuleOpenModal open={opening} onClose={() => setOpening(false)} />
      <ConfirmDialog {...confirmState} onConfirm={handleConfirm} onCancel={handleCancel} />
      <Toast {...toastState} onClose={hideToast} />
    </div>
  );
}
