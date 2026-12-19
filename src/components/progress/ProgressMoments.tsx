import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { AchievementType } from "../../types";
import { useMomentsHeld } from "../../utils/momentsHold";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { FlaskConical, Medal, Orbit, Share2, Shield, Sparkles, Wrench } from "lucide-react";
import { useI18n } from "../../contexts/I18nContext";
import { getLanguageInfo } from "../../locales/languages";
import { plural } from "../../utils/plural";
import { playSound, type SoundId } from "../../utils/sounds";
import { Ring } from "../../ui";
import type { Progression } from "../../api/progress";
import { ORBIT_BONUS } from "../../../server/core/xp";
import { REPAIR_SESSIONS } from "../../../server/core/orbit";
import { SATELLITE_LEVELS } from "../../../server/core/loot";
import { OrbitRing } from "./OrbitRing";
import { CapsuleArt } from "../rewards/CapsuleArt";
import { getAchievement } from "../../utils/achievements";
import { openOrbitShare } from "./ShareOrbitModal";

// Празднования этапа 2 (docs/specs/02-progression.md): орбита замкнута, новый уровень, починка удалась,
// а после подведения итогов недели — щит сработал или серию можно починить. Не каждый день, а то, что важно.
export const PROGRESS_MOMENTS_EVENT = "kolo:progress-moments";

export type Moment =
  | { kind: "orbit"; streak: number; goal: number; shield: boolean }
  | { kind: "level"; level: number }
  | { kind: "repaired"; streak: number }
  | { kind: "shieldUsed" }
  | { kind: "repair"; left: number }
  | { kind: "capsule"; count: number }
  | { kind: "beta" }
  // Новые медали одной тренировки — одним окном, а не цепочкой баннеров (шаг 14, docs/specs/06-audit-fixes.md)
  | { kind: "medals"; ids: AchievementType[] }
  // Первая тренировка: стартовая капсула, медаль бета-тестера и новый уровень — одним окном с объяснением,
  // а не три праздника подряд (решение пользователя 2026-11-28)
  | { kind: "welcome"; capsules: number; beta: boolean; level: number | null; medals: AchievementType[] };

// Порядок в очереди: сначала неделя (щит, починка, орбита), потом уровень, медали и в конце капсула — её
// окно зовёт в «Награды», это последний шаг
export function momentsOf(p: Progression | null, medals: AchievementType[] = []): Moment[] {
  const out: Moment[] = [];
  const known = medals.filter((id) => getAchievement(id));
  if (!p) return known.length > 0 ? [{ kind: "medals", ids: known }] : [];
  const e = p.events;
  if (e.includes("shieldUsed")) out.push({ kind: "shieldUsed" });
  if (e.includes("repairAvailable") && p.orbit.repair) out.push({ kind: "repair", left: REPAIR_SESSIONS - p.orbit.repair.sessions });
  if (e.includes("repaired")) out.push({ kind: "repaired", streak: p.orbit.streak });
  if (e.includes("orbitClosed")) out.push({ kind: "orbit", streak: p.orbit.streak, goal: p.orbit.goal, shield: e.includes("shieldEarned") });
  if (p.xp.levelUp) out.push({ kind: "level", level: p.xp.level });
  if (known.length > 0) out.push({ kind: "medals", ids: known });
  if (p.capsules?.gained > 0) out.push({ kind: "capsule", count: p.capsules.gained });
  return out;
}

// Особые медали, выданные при синхронизации (бета-тестерам)
export function announceMedals(granted: string[]) {
  const moments: Moment[] = granted.includes("beta_tester") ? [{ kind: "beta" }] : [];
  if (moments.length > 0) window.dispatchEvent(new CustomEvent(PROGRESS_MOMENTS_EVENT, { detail: moments }));
}

// Итог тренировки или пересчёта: p — что праздновать по прогрессу (null — ничего), medals — новые медали
export function announceProgress(p: Progression | null, medals: AchievementType[] = []) {
  const moments = momentsOf(p, medals);
  if (moments.length > 0) window.dispatchEvent(new CustomEvent(PROGRESS_MOMENTS_EVENT, { detail: moments }));
}

// Выход из аккаунта: чужие праздники не должны достаться следующему
export function clearProgressMoments() {
  window.dispatchEvent(new CustomEvent(PROGRESS_MOMENTS_EVENT, { detail: "clear" }));
}

// Итог первой тренировки: капсула, бета-медаль, уровень и первые медали сливаются в «Первые награды», остальное —
// как обычно
export function announceFirstSession(p: Progression, granted: string[], medals: AchievementType[]) {
  const beta = granted.includes("beta_tester");
  const rest = momentsOf(p).filter((m) => m.kind !== "capsule" && m.kind !== "level");
  const capsules = p.capsules?.gained ?? 0;
  const welcome: Moment[] =
    capsules > 0 || beta || medals.length > 0
      ? [{ kind: "welcome", capsules, beta, level: p.xp.levelUp ? p.xp.level : null, medals }]
      : momentsOf(p).filter((m) => m.kind === "level");
  const moments = [...rest, ...welcome];
  if (moments.length > 0) window.dispatchEvent(new CustomEvent(PROGRESS_MOMENTS_EVENT, { detail: moments }));
}

// Звук момента. «Серию можно починить» — без звука: это подсказка, а не награда
const MOMENT_SOUND: Partial<Record<Moment["kind"], SoundId>> = {
  orbit: "orbit-closed",
  level: "level-up",
  repaired: "orbit-repaired",
  shieldUsed: "shield",
  capsule: "achievement",
  beta: "achievement",
  medals: "achievement",
  welcome: "achievement",
};

// Глобальный хост на уровне App: страницы тренировок идут без MainLayout. Моменты — по очереди
let seq = 0;

export function ProgressMomentsHost() {
  const [queue, setQueue] = useState<{ id: number; moment: Moment }[]>([]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<Moment[] | "clear">).detail;
      if (detail === "clear") return setQueue([]);
      setQueue((q) => [...q, ...(detail ?? []).map((moment) => ({ id: ++seq, moment }))]);
    };
    window.addEventListener(PROGRESS_MOMENTS_EVENT, handler);
    return () => window.removeEventListener(PROGRESS_MOMENTS_EVENT, handler);
  }, []);

  const next = useCallback(() => setQueue((q) => q.slice(1)), []);
  // Посреди тренировки праздники ждут её итога (utils/momentsHold.ts)
  const held = useMomentsHeld();
  const current = held ? undefined : queue[0];

  return (
    <AnimatePresence mode="wait">
      {current && <MomentCard key={current.id} moment={current.moment} onClose={next} />}
    </AnimatePresence>
  );
}

function MomentCard({ moment, onClose }: { moment: Moment; onClose: () => void }) {
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const m = t.orbit.moments;
  const locale = getLanguageInfo(language).htmlLang;
  const [filled, setFilled] = useState(false);
  const sounded = useRef(false);

  // Ref переживает двойной запуск эффекта в StrictMode — звук у момента один
  useEffect(() => {
    if (sounded.current) return;
    sounded.current = true;
    const sound = MOMENT_SOUND[moment.kind];
    if (sound) playSound(sound);
  }, [moment.kind]);

  // Кольцо стартует пустым и замыкается; через 4,5 секунды карточка закрывается сама. «Первые награды» и
  // несколько медалей разом — нет: там список, его надо успеть прочитать
  const reading = moment.kind === "welcome" || (moment.kind === "medals" && moment.ids.length > 1);
  useEffect(() => {
    const fill = setTimeout(() => setFilled(true), 150);
    const close = reading ? undefined : setTimeout(onClose, 4500);
    return () => {
      clearTimeout(fill);
      if (close) clearTimeout(close);
    };
  }, [onClose, reading]);

  // Esc закрывает, как любое окно. Но не тот Esc, что закрыл окно перед ним: праздник ждал этого окна, появился
  // посреди того же нажатия и иначе закрылся бы, не показавшись
  useEffect(() => {
    const shownAt = performance.now();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && e.timeStamp > shownAt && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  let visual: ReactNode;
  let title: string;
  let text: ReactNode;
  switch (moment.kind) {
    case "orbit":
      title = m.orbitTitle;
      visual = (
        <OrbitRing goal={moment.goal} done={filled ? moment.goal : 0} closed={filled} size={148}>
          <span className="font-display text-5xl font-extrabold leading-none text-fg">{moment.streak}</span>
        </OrbitRing>
      );
      text = (
        <>
          <span className="font-display text-xl font-extrabold text-fg">{plural(locale, moment.streak, t.orbit.inRow)}</span>
          <span className="mx-auto mt-1 w-fit rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent-ink">
            {m.xp.replace("{n}", String(ORBIT_BONUS))}
          </span>
          {moment.shield && (
            <span className="mt-2 flex items-start gap-2 text-left text-sm text-muted">
              <Shield size={16} className="mt-0.5 shrink-0 text-info" />
              {m.shieldEarned}
            </span>
          )}
          {/* Замкнутая орбита — лучший момент, чтобы ей поделиться (ShareOrbitModal) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              openOrbitShare();
            }}
            className="mx-auto mt-3 flex items-center gap-1.5 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
          >
            <Share2 size={15} />
            {t.orbit.share.action}
          </button>
        </>
      );
      break;
    case "level":
      title = m.levelTitle;
      visual = (
        <Ring value={filled ? 1 : 0} size={148} stroke={10} tone="special" label={m.level.replace("{n}", String(moment.level))}>
          <span className="grid justify-items-center">
            <Sparkles size={22} className="text-special" />
            <span className="font-display text-5xl font-extrabold leading-none text-fg">{moment.level}</span>
          </span>
        </Ring>
      );
      text = (
        <>
          <span className="font-display text-xl font-extrabold text-fg">{m.level.replace("{n}", String(moment.level))}</span>
          {/* С этого уровня на орбите помещается ещё один спутник */}
          {moment.level > 1 && SATELLITE_LEVELS.includes(moment.level) && (
            <span className="mt-2 flex items-start gap-2 text-left text-sm text-muted">
              <Orbit size={16} className="mt-0.5 shrink-0 text-special" />
              {m.satelliteSlot}
            </span>
          )}
        </>
      );
      break;
    case "repaired":
      title = m.repairedTitle;
      visual = (
        <Ring value={filled ? 1 : 0} size={148} stroke={10} tone="success" label={plural(locale, moment.streak, t.orbit.inRow)}>
          <span className="font-display text-5xl font-extrabold leading-none text-fg">{moment.streak}</span>
        </Ring>
      );
      text = <span className="font-display text-xl font-extrabold text-fg">{plural(locale, moment.streak, t.orbit.inRow)}</span>;
      break;
    case "shieldUsed":
      title = m.shieldUsedTitle;
      visual = <Emblem icon={<Shield size={48} className="fill-info-soft text-info" />} />;
      text = <span className="text-sm text-muted">{m.shieldUsedText}</span>;
      break;
    case "repair":
      title = m.repairTitle;
      visual = <Emblem icon={<Wrench size={44} className="text-accent" />} />;
      text = <span className="text-sm text-muted">{plural(locale, moment.left, m.repairText)}</span>;
      break;
    case "beta":
      title = t.rewards.moment.medalTitle;
      visual = <Emblem icon={<FlaskConical size={48} className="text-special" />} />;
      text = (
        <>
          <span className="font-display text-xl font-extrabold text-fg">{t.rewards.medal.beta.name}</span>
          <span className="mt-1 text-sm text-muted">{t.rewards.moment.betaText}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              navigate("/rewards");
            }}
            className="mx-auto mt-3 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
          >
            {t.rewards.moment.open}
          </button>
        </>
      );
      break;
    case "medals": {
      const list = moment.ids.map((id) => ({ id, icon: getAchievement(id)?.icon, ...t.profile.achievementsList[id] }));
      if (list.length === 1) {
        const [one] = list;
        title = t.rewards.moment.medalTitle;
        visual = <Emblem icon={<span className="text-6xl leading-none">{one.icon}</span>} />;
        text = (
          <>
            <span className="font-display text-xl font-extrabold text-fg">{one.name}</span>
            <span className="mt-1 text-sm text-muted">{one.description}</span>
          </>
        );
      } else {
        title = t.rewards.moment.medalsTitle;
        visual = <Emblem icon={<Medal size={48} className="text-accent" />} />;
        text = (
          <span className="mt-1 grid gap-2 text-left">
            {list.map((m) => (
              <span key={m.id} className="flex items-start gap-3">
                <span aria-hidden className="text-2xl leading-none">
                  {m.icon}
                </span>
                <span className="grid">
                  <span className="font-semibold leading-tight text-fg">{m.name}</span>
                  <span className="text-sm leading-snug text-muted">{m.description}</span>
                </span>
              </span>
            ))}
          </span>
        );
      }
      break;
    }
    case "welcome":
      title = t.rewards.moment.welcomeTitle;
      visual = <CapsuleArt size={132} glow />;
      text = (
        <>
          {moment.level !== null && (
            <span className="mx-auto mb-1 w-fit rounded-full bg-special-soft px-3 py-1 text-sm font-semibold text-special">
              {m.level.replace("{n}", String(moment.level))}
            </span>
          )}
          {moment.capsules > 0 && <span className="text-sm text-muted">{plural(locale, moment.capsules, t.rewards.moment.welcomeCapsule)}</span>}
          {/* Первые медали — здесь же, а не отдельными баннерами следом */}
          {moment.medals.length > 0 && (
            <span className="mt-2 grid gap-1 text-left text-sm text-muted">
              <span className="font-semibold text-fg">{t.rewards.moment.welcomeMedals}</span>
              {moment.medals.map((id) => (
                <span key={id} className="flex items-start gap-2">
                  <Medal size={16} className="mt-0.5 shrink-0 text-accent" />
                  {t.profile.achievementsList[id]?.name ?? id}
                </span>
              ))}
            </span>
          )}
          {moment.beta && (
            <span className="mt-2 flex items-start gap-2 text-left text-sm text-muted">
              <FlaskConical size={16} className="mt-0.5 shrink-0 text-special" />
              {t.rewards.moment.welcomeBeta}
            </span>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              navigate("/rewards");
            }}
            className="mx-auto mt-3 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
          >
            {t.rewards.moment.open}
          </button>
        </>
      );
      break;
    case "capsule":
      title = plural(locale, moment.count, t.rewards.moment.title);
      visual = <CapsuleArt size={132} glow />;
      text = (
        <>
          <span className="text-sm text-muted">{t.rewards.moment.text}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              navigate("/rewards");
            }}
            className="mx-auto mt-3 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
          >
            {t.rewards.moment.open}
          </button>
        </>
      );
      break;
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.3 } }}
      onClick={onClose}
      role="dialog"
      aria-live="polite"
      aria-label={title}
      className="fixed inset-0 z-[500] grid place-items-center bg-scrim/60 p-4 backdrop-blur-sm"
    >
      <motion.div
        initial={{ scale: 0.85, opacity: 0, y: 24 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.9, opacity: 0 }}
        transition={{ type: "spring", damping: 20, stiffness: 200 }}
        className="grid max-h-[calc(100dvh-2rem)] w-full max-w-xs justify-items-center gap-4 overflow-y-auto rounded-4xl border border-line bg-surface p-8 text-center shadow-2xl"
      >
        {visual}
        <div className="grid gap-1">
          <h2 className="text-sm font-semibold text-accent-ink">{title}</h2>
          {text}
        </div>
        <p className="text-xs text-faint">{m.tap}</p>
      </motion.div>
    </motion.div>
  );
}

function Emblem({ icon }: { icon: ReactNode }) {
  return <span className="grid h-32 w-32 place-items-center rounded-full bg-inset">{icon}</span>;
}
