import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useI18n } from "../../contexts/I18nContext";
import { useAuth } from "../../contexts/AuthContext";
import { useData } from "../../contexts/DataContext";
import { getLanguageInfo } from "../../locales/languages";
import { plural } from "../../utils/plural";
import { lookFrom } from "../../progression/lookSlots";
import type { AheadRow } from "../../progression/ahead";
import { AvatarFrame } from "../rewards/AvatarFrame";
import { CapsuleArt } from "../rewards/CapsuleArt";
import { Heading, Ring, Text } from "../../ui";

// Части главной «Сегодня» (docs/specs/16-home.md): светлая шапка с аватаром (у новичка, над «Первыми шагами»;
// у остальных аватар — на небе, components/home/OrbitHero) и «Уже близко» плитками с настоящими капсулой и медалью

// ── Шапка: аватар в надетом кольце со спутниками (как в профиле), приветствие по времени суток, имя ──
export function HomeHeader() {
  const { t } = useI18n();
  const h = t.home;
  const { user } = useAuth();
  const { profile, profileLoading, loot } = useData();
  const look = useMemo(() => lookFrom(loot.equipped), [loot.equipped]);
  // Имя из профиля, а если его там нет (старые аккаунты) — из аккаунта, как в профиле
  const fullName = profile?.displayName || user?.displayName || "";
  const name = fullName.split(" ")[0] || (profileLoading ? "…" : h.guest);
  const photo = profile?.photoURL || user?.photoURL || "";

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    const period = hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 18 ? "afternoon" : hour >= 18 && hour < 23 ? "evening" : "night";
    const options = h.greeting[period];
    return options[(hour + new Date().getDate()) % options.length];
  }, [h.greeting]);


  return (
    <header>
      <Link to="/profile" className="group inline-flex min-w-0 max-w-full items-center gap-3 rounded-full pr-2">
        <AvatarFrame size={56} ring={look.ring} satellites={look.satellites} label={name}>
          <div className="h-full w-full overflow-hidden rounded-full bg-accent-soft">
            {photo ? (
              <img src={photo} alt="" draggable={false} className="h-full w-full object-cover" />
            ) : (
              <div className="grid h-full w-full place-items-center font-display text-xl font-extrabold text-accent-ink">
                {name.charAt(0).toUpperCase()}
              </div>
            )}
          </div>
        </AvatarFrame>
        <div className="min-w-0">
          <Text size="sm" tone="muted" className="truncate">
            {greeting}
          </Text>
          <Heading size={1} className="truncate">
            {name}
          </Heading>
        </div>
      </Link>
    </header>
  );
}

// ── «Уже близко»: две плитки рядом — настоящая капсула за уровень и медаль в кольце прогресса ──
export function AheadTiles({ rows }: { rows: (AheadRow & { icon?: string })[] }) {
  const { t, language } = useI18n();
  const a = t.home.ahead;
  const locale = getLanguageInfo(language).htmlLang;
  if (rows.length === 0) return null;
  return (
    <section className="grid gap-3">
      <h2 className="px-1 text-sm font-semibold text-muted">{a.title}</h2>
      <div className={rows.length > 1 ? "grid grid-cols-2 gap-3 sm:gap-4" : "grid sm:grid-cols-2"}>
        {rows.map((row) => {
          const pct = Math.min(100, Math.round((row.done / row.target) * 100));
          if (row.kind === "level")
            return (
              <Tile
                key="level"
                to="/rewards"
                art={<CapsuleArt size={64} glow={pct >= 75} />}
                title={t.orbit.moments.level.replace("{n}", String(row.level))}
                text={plural(locale, row.left, a.level.left)}
                pct={pct}
              />
            );
          const medal = (t.profile.achievementsList as Record<string, { name: string; description: string } | undefined>)[row.id];
          return (
            <Tile
              key="medal"
              to="/profile"
              art={
                <Ring value={pct / 100} size={64} stroke={6} label={medal?.name ?? ""}>
                  <span className="text-2xl leading-none">{row.icon}</span>
                </Ring>
              }
              title={medal?.name ?? ""}
              text={`${medal?.description ?? ""} · ${row.done}/${row.target}`}
              pct={pct}
            />
          );
        })}
      </div>
    </section>
  );
}

function Tile({ to, art, title, text, pct }: { to: string; art: ReactNode; title: string; text: string; pct: number }) {
  return (
    <Link
      to={to}
      className="group grid content-start justify-items-start gap-2 rounded-4xl border border-line bg-surface p-4 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5"
    >
      <span className="grid h-16 place-items-center transition-transform duration-300 group-hover:scale-105">{art}</span>
      <span className="line-clamp-2 font-display text-lg font-extrabold leading-tight text-fg">{title}</span>
      <span className="line-clamp-3 text-sm leading-snug text-muted">{text}</span>
      <span className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-track">
        <motion.span
          className="block h-full rounded-full bg-accent"
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        />
      </span>
    </Link>
  );
}
