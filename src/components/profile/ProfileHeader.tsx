import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Ban, Camera, Check, ChevronRight, Globe, ImageIcon, Orbit, Pencil, Quote, type LucideIcon } from "lucide-react";
import { updateProfile } from "firebase/auth";
import { useAuth } from "../../contexts/AuthContext";
import { useI18n } from "../../contexts/I18nContext";
import { useData } from "../../contexts/DataContext";
import { useToast } from "../../hooks/useToast";
import { useKeyboardTop } from "../../hooks/useKeyboard";
import { updateUserProfile } from "../../firebase/firestore";
import { uploadAvatar, AvatarUploadError } from "../../utils/avatarUpload";
import { saveLook } from "../../api/progress";
import { playSound } from "../../utils/sounds";
import { DUR, tween } from "../../design/motion";
import {
  LOOK_SLOTS,
  isWorn,
  lookFrom,
  lookGroups,
  sameLook,
  toLook,
  wear,
  type LookDraft,
  type LookSlot,
} from "../../progression/lookSlots";
import { SATELLITE_LEVELS, satelliteSlots } from "../../../server/core/loot";
import type { ItemKind } from "../../../server/core/items";
import { AvatarFrame } from "../rewards/AvatarFrame";
import { BackgroundArt, ItemArt, TitleBadge } from "../rewards/ItemArt";
import { TeamBadges } from "./TeamBadges";
import Toast from "../ui/Toast";
import { Button, ButtonLink, Card, Heading, IconButton, Segmented, Spinner, cx } from "../../ui";

export interface ProfileStat {
  value: ReactNode;
  label: string;
  to?: string;
}

// Имя — одной типографикой в просмотре и в поле правки: карточка не прыгает
const NAME = "font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl";
const AVATAR = 112;
// Иконка вкладки на каждый вид: новый вид предметов без иконки не соберётся
const SLOT_ICON: Record<ItemKind, LucideIcon> = {
  background: ImageIcon,
  ring: Orbit,
  satellite: Globe,
  title: Quote,
};

// Шапка профиля (docs/specs/08-profile-orbit-motion.md → «Профиль»): одна и та же карточка в просмотре и в правке.
// В правке на ней появляются точки правки, под ней — панель вида, внизу экрана — «Отмена» и «Сохранить».
// Примеренное сразу видно на карточке; сохраняется одним запросом, отмена возвращает надетое
// onEditing — правка открыта или закрыта: под шапкой на это время прячется карточка «Сделай профиль своим»
export function ProfileHeader({ stats, onEditing }: { stats: ProfileStat[]; onEditing?: (editing: boolean) => void }) {
  const { t } = useI18n();
  const p = t.profile;
  // Пока открыта клавиатура, «Отмена / Сохранить» стоит вплотную над ней, а не над спрятанным меню (hooks/useKeyboard)
  const kbTop = useKeyboardTop();
  const lk = p.look;
  const { user } = useAuth();
  const { profile: raw, refreshProfile, progression, loot, applyLoot } = useData();
  const { success, error, toastState, hideToast } = useToast();
  const reduce = useReducedMotion();

  const savedName = user?.displayName || raw?.displayName || "";
  const savedPhoto = user?.photoURL || raw?.photoURL || "";
  const worn = useMemo(() => lookFrom(loot.equipped), [loot.equipped]);
  const level = progression?.xp ?? null;
  const slots = satelliteSlots(level?.level ?? 1);

  const [editing, setEditing] = useState(false);
  const [slot, setSlot] = useState<ItemKind>(LOOK_SLOTS[0].kind);
  const [draft, setDraft] = useState<LookDraft>(worn);
  const [name, setName] = useState(savedName);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // «Изменить профиль» в настройках ведёт сюда с ?edit=1: правка открывается сразу, а не ждёт второго нажатия.
  // Метку снимаем, чтобы «Назад» и обновление страницы не открывали правку снова
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("edit") !== "1") return;
    setEditing(true);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("edit");
        return next;
      },
      { replace: true },
    );
  }, [params, setParams]);

  useEffect(() => onEditing?.(editing), [editing, onEditing]);

  // Вне правки карточка показывает сохранённое
  useEffect(() => {
    if (!editing) {
      setName(savedName);
      setDraft(worn);
    }
  }, [editing, savedName, worn]);

  // Esc — отмена, если не открыто окно поверх
  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[aria-modal="true"]') && !saving) setEditing(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [editing, saving]);

  const shown = editing ? draft : worn;
  const shownName = (editing ? name : savedName) || t.home.guest;

  const pick = (kind: ItemKind) => {
    setSlot(kind);
    requestAnimationFrame(() =>
      panelRef.current?.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "nearest",
      }),
    );
  };

  // Фото сохраняется сразу: файл в хранилище и так заменяется по тому же адресу, отменить его нельзя
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // сброс — иначе повторный выбор того же файла не сработает
    if (!file || !user) return;
    setUploading(true);
    try {
      const url = await uploadAvatar(user.uid, file);
      await updateProfile(user, { photoURL: url });
      await updateUserProfile(user.uid, { photoURL: url });
      await refreshProfile();
    } catch (err) {
      error(err instanceof AvatarUploadError ? p.errors[err.code] : p.errors.avatarGeneric);
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const trimmed = name.trim();
      if (trimmed !== savedName) {
        await updateProfile(user, { displayName: trimmed });
        await updateUserProfile(user.uid, { displayName: trimmed });
        await refreshProfile();
      }
      if (!sameLook(draft, worn)) {
        applyLoot((await saveLook(toLook(draft))).loot);
        playSound("item-equip");
      }
      setEditing(false);
      success(p.toast.success);
    } catch {
      error(p.toast.error);
    } finally {
      setSaving(false);
    }
  };

  const fade = {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: tween(DUR.fast),
  };
  // Точка правки поверх рисунка: светлая плашка читается на любом фоне
  const spot =
    "inline-flex h-9 items-center gap-1.5 rounded-full bg-surface/90 px-3 text-sm font-semibold text-fg shadow-md backdrop-blur transition-colors hover:bg-surface";

  return (
    <>
      <Card padding="none" className="overflow-hidden">
        {/* ── Фон: надетое небо или мягкий фирменный градиент ── */}
        <div className="relative h-28 sm:h-36">
          <div aria-hidden className="absolute inset-0 bg-linear-to-br from-accent-soft to-special-soft" />
          <AnimatePresence initial={false}>
            {shown.background && (
              <motion.div key={shown.background} className="absolute inset-0" {...fade} transition={tween(DUR.base)}>
                <BackgroundArt id={shown.background} />
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {editing && (
              <motion.button
                key="bg"
                type="button"
                onClick={() => pick("background")}
                className={cx(spot, "absolute bottom-3 right-3")}
                {...fade}
              >
                <ImageIcon size={16} aria-hidden />
                {lk.tabs.background}
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <div className="px-5 pb-6 sm:px-8 sm:pb-8">
          {/* ── Аватар заходит на фон; кнопка «Изменить» — справа на его нижней линии ── */}
          <div className="flex items-end justify-between gap-3">
            <div className="relative -mt-14 shrink-0 rounded-full bg-surface p-1">
              <AvatarFrame size={AVATAR} ring={shown.ring} satellites={shown.satellites} label={shownName}>
                <div className="h-full w-full overflow-hidden rounded-full bg-accent-soft">
                  {savedPhoto ? (
                    <img src={savedPhoto} alt="" draggable={false} className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center font-display text-4xl font-extrabold text-accent-ink">
                      {shownName.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
              </AvatarFrame>
              {uploading && (
                <div className="absolute inset-3 grid place-items-center rounded-full bg-scrim/50 text-on-accent">
                  <Spinner size={22} />
                </div>
              )}
              <AnimatePresence>
                {editing && (
                  <motion.div key="avatar-spots" {...fade}>
                    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
                    <IconButton
                      size="sm"
                      variant="surface"
                      label={p.changePhoto}
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                      className="absolute bottom-0 right-0 shadow-md"
                    >
                      <Camera size={16} />
                    </IconButton>
                    <IconButton
                      size="sm"
                      variant="surface"
                      label={lk.tabs.ring}
                      onClick={() => pick("ring")}
                      className="absolute bottom-0 left-0 shadow-md"
                    >
                      <Orbit size={16} />
                    </IconButton>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <AnimatePresence initial={false}>
              {!editing && (
                <motion.div key="edit" className="pb-1" {...fade}>
                  <Button
                    variant="secondary"
                    size="sm"
                    iconLeft={<Pencil size={15} />}
                    onClick={() => setEditing(true)}
                    aria-label={p.edit}
                  >
                    {p.editShort}
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* ── Имя и титул ── */}
          <div className="mt-3 grid gap-2">
            {editing ? (
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
                autoComplete="name"
                aria-label={p.nameLabel}
                placeholder={t.home.guest}
                className={cx(
                  NAME,
                  "-mx-2 w-[calc(100%+1rem)] rounded-xl bg-inset px-2 text-fg outline-none ring-accent placeholder:text-hint focus:ring-2",
                )}
              />
            ) : (
              <Heading size={1} className="break-words">
                {shownName}
              </Heading>
            )}
            <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
              <TeamBadges />
              {editing ? (
                <button
                  type="button"
                  onClick={() => pick("title")}
                  className="rounded-full ring-accent focus-visible:ring-2 focus-visible:outline-none"
                >
                  {shown.title ? (
                    <TitleBadge id={shown.title} />
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-dashed border-line px-2.5 py-0.5 text-sm font-semibold text-muted">
                      {lk.pickTitle}
                    </span>
                  )}
                </button>
              ) : (
                shown.title && <TitleBadge id={shown.title} />
              )}
            </div>
          </div>

          {/* ── Три коротких числа и уровень; на широком экране — в одну строку ── */}
          <div className="mt-5 grid gap-5 lg:grid-cols-2 lg:items-center lg:gap-8">
            <ul className="grid grid-cols-3 divide-x divide-line rounded-2xl bg-inset py-3">
              {stats.map((s) => {
                const body = (
                  <>
                    <span className="font-display text-xl font-extrabold tabular-nums text-fg">{s.value}</span>
                    <span className="text-xs leading-tight text-muted">{s.label}</span>
                  </>
                );
                const cell = "grid content-start justify-items-center gap-0.5 px-2 text-center";
                return (
                  <li key={s.label} className="min-w-0">
                    {s.to ? (
                      <Link to={s.to} className={cx(cell, "rounded-xl transition-opacity hover:opacity-75")}>
                        {body}
                      </Link>
                    ) : (
                      <div className={cell}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>

            {level && (
              <div className="grid gap-2">
                <p className="font-display text-lg font-extrabold text-fg">{p.level.label.replace("{n}", String(level.level))}</p>
                <div className="h-2 overflow-hidden rounded-full bg-track">
                  <div
                    className="h-full rounded-full bg-special transition-[width] duration-500 ease-out"
                    style={{
                      width: `${Math.round((level.into / level.next) * 100)}%`,
                    }}
                  />
                </div>
                <p className="text-sm text-muted">
                  {p.level.toNext.replace("{into}", String(level.into)).replace("{next}", String(level.next))}
                </p>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* ── Панель вида: вкладки по видам косметики, внутри — найденное по коллекциям ── */}
      <AnimatePresence initial={false}>
        {editing && (
          <motion.div
            key="look"
            ref={panelRef}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={tween(DUR.slow)}
            className="-mt-4 overflow-hidden sm:-mt-5"
          >
            <Card padding="lg" className="mt-4 grid grid-cols-1 gap-5 sm:mt-5">
              <Segmented
                value={slot}
                onChange={setSlot}
                label={lk.label}
                fill
                options={LOOK_SLOTS.map((s) => {
                  const Icon = SLOT_ICON[s.kind];
                  return {
                    id: s.kind,
                    label: (
                      <>
                        <Icon size={18} aria-hidden />
                        {lk.tabs[s.kind]}
                      </>
                    ),
                  };
                })}
              />
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={slot}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={tween(DUR.fast)}
                >
                  <SlotItems
                    slot={LOOK_SLOTS.find((s) => s.kind === slot) ?? LOOK_SLOTS[0]}
                    draft={draft}
                    slots={slots}
                    onWear={(id) => setDraft((d) => wear(d, slot, id, slots))}
                  />
                </motion.div>
              </AnimatePresence>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── «Отмена» и «Сохранить» висят над нижним меню, пока идёт правка ── */}
      <AnimatePresence>
        {editing && (
          <motion.div
            key="bar"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={tween(DUR.base)}
            className={cx("pointer-events-none fixed inset-x-0 z-60 flex justify-center px-4", kbTop === null ? "bottom-24 md:bottom-6" : "-translate-y-full pb-2")}
            style={kbTop === null ? undefined : { top: kbTop }}
          >
            <div className="pointer-events-auto flex w-full max-w-sm gap-2 rounded-full border border-line bg-surface/95 p-2 shadow-xl backdrop-blur">
              <Button variant="ghost" className="flex-1" onClick={() => setEditing(false)} disabled={saving}>
                {p.cancel}
              </Button>
              <Button className="flex-1" onClick={save} loading={saving} disabled={uploading}>
                {p.save}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Toast {...toastState} onClose={hideToast} />
    </>
  );
}

// Найденное одного вида: «без …», потом группы коллекций; о ненайденном — строка со ссылкой на награды
function SlotItems({
  slot,
  draft,
  slots,
  onWear,
}: {
  slot: LookSlot;
  draft: LookDraft;
  slots: number;
  onWear: (id: string | null) => void;
}) {
  const { t } = useI18n();
  const lk = t.profile.look;
  const r = t.rewards;
  const { loot } = useData();
  const groups = lookGroups(slot.kind, loot.inventory);
  const nothingOn = slot.kind === "satellite" ? draft.satellites.length === 0 : !draft[slot.kind];
  const nextSlotAt = SATELLITE_LEVELS[slots];

  if (groups.length === 0)
    return (
      <div className="grid justify-items-start gap-3">
        <p className="text-sm text-muted">{lk.empty}</p>
        <ButtonLink to="/rewards" variant="soft" size="sm">
          {lk.toRewards}
        </ButtonLink>
      </div>
    );

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <button
          type="button"
          aria-pressed={nothingOn}
          onClick={() => onWear(null)}
          className={cx(
            "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors",
            nothingOn ? "border-accent bg-accent-soft text-accent-ink" : "border-line text-muted hover:bg-inset hover:text-fg",
          )}
        >
          <Ban size={15} aria-hidden />
          {lk.none[slot.kind]}
        </button>
        {slot.multi && (
          <p className="text-sm text-muted">
            {r.satellites.slots.replace("{n}", String(draft.satellites.length)).replace("{max}", String(slots))}
            {nextSlotAt !== undefined && ` · ${r.satellites.next.replace("{level}", String(nextSlotAt))}`}
          </p>
        )}
      </div>

      {groups.map((g) => (
        <section key={g.key} className="grid gap-2.5">
          <h3 className="text-sm font-semibold text-muted">{g.collection ? r.collections.names[g.collection] : r.special.title}</h3>
          {slot.chips ? (
            <div className="flex flex-wrap gap-2">
              {g.owned.map((item) => {
                const on = isWorn(draft, slot.kind, item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onWear(item.id)}
                    className={cx("rounded-full p-0.5 ring-2 transition-shadow", on ? "ring-accent" : "ring-transparent hover:ring-line")}
                  >
                    <TitleBadge id={item.id} />
                  </button>
                );
              })}
            </div>
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
              {g.owned.map((item) => {
                const on = isWorn(draft, slot.kind, item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => onWear(item.id)}
                      className={cx(
                        "relative grid w-full justify-items-center gap-1.5 rounded-2xl border p-2 text-center transition-colors",
                        on ? "border-accent bg-accent-soft" : "border-line hover:bg-inset",
                      )}
                    >
                      {on && (
                        <span className="absolute right-1.5 top-1.5 z-10 grid h-5 w-5 place-items-center rounded-full bg-accent text-on-accent">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      )}
                      <ItemArt id={item.id} size={56} />
                      <span className="line-clamp-2 text-xs font-semibold leading-tight text-fg">
                        {r.items[item.id as keyof typeof r.items]}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {g.missing > 0 && g.collection && (
            <Link to="/rewards" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-accent-ink hover:underline">
              {lk.more.replace("{n}", String(g.missing)).replace("{name}", r.collections.names[g.collection])}
              <ChevronRight size={14} aria-hidden />
            </Link>
          )}
        </section>
      ))}
    </div>
  );
}
