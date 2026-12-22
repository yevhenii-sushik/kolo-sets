import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  BookOpenCheck,
  Check,
  Clock,
  CloudUpload,
  Compass,
  Database,
  Download,
  Sprout,
  GraduationCap,
  KeyRound,
  Languages,
  LifeBuoy,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Share,
  SquarePlus,
  Sun,
  Trash2,
  Upload,
  UserRound,
  Volume2,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useData } from "../../contexts/DataContext";
import { useI18n } from "../../contexts/I18nContext";
import { useConfirm } from "../../hooks/useConfirm";
import { useToast } from "../../hooks/useToast";
import { getCollections, getThemePref, setTheme as saveTheme } from "../../utils/storage";
import { downloadJSON, readJSONFile } from "../../utils/exportImport";
import { buildBackup, parseBackup, planRestore, restoreConflicts, type Backup, type RestoreMode } from "../../backup/backup";
import { getUserCollections, saveUserCollection } from "../../firebase/firestore";
import { getPushAccess, requestPushPermission, syncDevicePush, type PushAccess } from "../../push/device";
import type { ReminderPrefs } from "../../prefs/learning";
import { withIcons } from "../../components/InstallPrompt";
import { playSound } from "../../utils/sounds";
import { APP_LANGUAGES, getLanguageInfo } from "../../locales/languages";
import { courseCodeFromLanguage, courseFlag, courseName } from "../../courses/languages";
import { plural } from "../../utils/plural";
import { Button, Modal, Select, Switch, Text, cx } from "../../ui";
import ConfirmDialog from "../../components/ConfirmDialog";
import Toast from "../../components/ui/Toast";
import { PageHeader } from "../../components/other/PageSection";
import { Segmented, SettingsGroup, SettingsRow } from "../../components/other/SettingsList";
import { DAILY_NEW_OPTIONS, DailyNew } from "../../prefs/learning";
import { restartOnboarding } from "../../utils/firstRun";
import { openSaveProgress } from "../../components/auth/SaveProgress";
import { useLangPhrase } from "../../components/cards/Explanation";

type Theme = "light" | "dark" | "system";

const pad = (n: number) => String(n).padStart(2, "0");

// Разделы страницы — для оглавления на широком экране
const SECTIONS = [
  { id: "account", icon: UserRound },
  { id: "appearance", icon: Palette },
  { id: "learning", icon: GraduationCap },
  { id: "notifications", icon: Bell },
  { id: "data", icon: Database },
  { id: "help", icon: LifeBuoy },
] as const;

// Настройки — сгруппированный список, как в системных настройках: аккаунт, оформление, обучение,
// уведомления, данные, помощь и отдельно в самом низу — удаление аккаунта. Длинный выбор (язык)
// открывается в окне. На эту страницу ссылаются юридические документы («Ещё → Настройки»)
export default function SettingsPage() {
  const { t, language, setLanguage } = useI18n();
  const navigate = useNavigate();
  const s = t.settings;
  const locale = getLanguageInfo(language).htmlLang;
  const { user, isTrial, logout, resetPassword, deleteAccount } = useAuth();
  // Настройки обучения — из аккаунта (src/prefs/learning.ts): одинаковые на всех устройствах
  const { profile, activeCourse, refreshCollections, prefs, setPrefs, allFolders, addFolders, allCollections } = useData();
  const { sound: soundEnabled, dailyNew, reminder, nativeExplanations } = prefs;
  const { phrase } = useLangPhrase();
  // «Объяснения всегда на русском» (docs/specs/15-words-tab.md, С5б) — только тем, у кого есть такие объяснения:
  // наборы Kolo норвежского A1–A2 с русским переводом. Язык и курс — из такого набора, а не зашиты
  const nativeSource = useMemo(() => allCollections.find((c) => c.preset && c.cards.some((card) => card.explanationNative)), [allCollections]);
  const { confirm, confirmState, handleConfirm, handleCancel } = useConfirm();
  const { success, error, toastState, hideToast } = useToast();

  const [currentTheme, setCurrentTheme] = useState<Theme>(getThemePref());
  const [notifAccess, setNotifAccess] = useState<PushAccess>(getPushAccess);
  const [busy, setBusy] = useState<"export" | "import" | "password" | "delete" | null>(null);
  const [picker, setPicker] = useState<"language" | null>(null);
  const [activeSection, setActiveSection] = useState<string>("account");
  const fileRef = useRef<HTMLInputElement>(null);
  // Восстановление ждёт ответа: часть наборов из файла уже есть (шаг 19). Данные держим и после закрытия окна —
  // оно ещё доигрывает анимацию
  const [restore, setRestore] = useState<{ backup: Backup; existingIds: string[]; names: string[] } | null>(null);
  const [restoreOpen, setRestoreOpen] = useState(false);

  const hasPassword = !!user?.providerData.some((p) => p.providerId === "password");
  const hasGoogle = !!user?.providerData.some((p) => p.providerId === "google.com");
  // Без имени — «Гость», как на главной и в профиле: @имя спрятано до соцфункций (06-audit-fixes.md, шаг 15)
  const name = user?.displayName || profile?.displayName || t.home.guest;
  const photo = user?.photoURL || profile?.photoURL || "";

  // Оглавление подсвечивает раздел, который сейчас в верхней части экрана
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActiveSection(e.target.id)),
      { rootMargin: "-15% 0px -70% 0px", threshold: 0 },
    );
    SECTIONS.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const handleThemeChange = (theme: Theme) => {
    setCurrentTheme(theme);
    saveTheme(theme);
  };

  const handleSoundToggle = (next: boolean) => {
    setPrefs({ sound: next });
    // Включили — сразу слышно, как звучит (копия на устройстве уже обновлена)
    if (next) playSound("answer-correct");
  };

  // Время и включение — в аккаунте; подписку этого устройства держит PushSync в App (src/push/device.ts)
  const updateReminder = (patch: Partial<ReminderPrefs>) => setPrefs({ reminder: { ...reminder, ...patch } });

  // Подписываем устройство сразу, а не ждём PushSync: если не вышло, человек видит это здесь же
  const subscribeDevice = () => {
    if (user) syncDevicePush(user.uid, language).catch(() => error(s.reminder.failed));
  };

  // «Включить» на строке напоминания: разрешение на этом устройстве и сразу включённое напоминание — ради него и нажимали
  const handleEnableNotifications = async () => {
    const granted = await requestPushPermission();
    setNotifAccess(granted ? "granted" : getPushAccess());
    if (!granted) return;
    updateReminder({ enabled: true });
    subscribeDevice();
  };

  const handleReminderToggle = (enabled: boolean) => {
    updateReminder({ enabled });
    if (enabled) subscribeDevice();
  };

  // ── Аккаунт

  const handlePassword = async () => {
    if (!user?.email) return;
    setBusy("password");
    try {
      await resetPassword(user.email);
      success(s.account.passwordSent.replace("{email}", user.email));
    } catch {
      error(s.account.passwordError);
    } finally {
      setBusy(null);
    }
  };

  // Из пробного аккаунта не выйти и не вернуться: войти в него можно только с этого устройства. Поэтому выход
  // из пробы — удаление со всеми данными, с предупреждением и предложением сначала сохранить прогресс
  const handleLeaveTrial = async () => {
    const confirmed = await confirm({
      title: s.account.trial.leaveTitle,
      message: s.account.trial.leaveText,
      type: "danger",
      confirmText: s.account.trial.leave,
      cancelText: t.cancel,
    });
    if (!confirmed) return;
    setBusy("delete");
    try {
      await deleteAccount();
      navigate("/welcome", { replace: true });
    } catch {
      error(s.account.deleteError);
    } finally {
      setBusy(null);
    }
  };

  const handleLogout = async () => {
    if (await confirm({ title: t.profile.logoutTitle, message: t.profile.logoutConfirm, type: "warning" })) {
      await logout();
      navigate("/login");
    }
  };

  const handleDeleteAccount = async () => {
    const confirmed = await confirm({
      title: s.account.confirmTitle,
      message: s.account.confirmMessage,
      type: "danger",
      confirmText: s.account.delete,
      cancelText: t.cancel,
    });
    if (!confirmed) return;
    setBusy("delete");
    try {
      await deleteAccount();
      navigate("/welcome", { replace: true });
    } catch {
      error(s.account.deleteError);
    } finally {
      setBusy(null);
    }
  };

  // ── Резервная копия

  const handleExport = async () => {
    setBusy("export");
    try {
      const collections = await getCollections();
      if (collections.length === 0) {
        error(s.data.noCollections);
        return;
      }
      downloadJSON(buildBackup(collections, allFolders), `kolo-backup-${new Date().toISOString().split("T")[0]}.json`);
      success(s.data.exportSuccess);
    } catch {
      error(s.data.exportError);
    } finally {
      setBusy(null);
    }
  };

  // Папки — первыми: иначе самолечение курсов (courses/plan.ts) увидит набор в несуществующей папке и вынет его
  const runRestore = async (backup: Backup, existingIds: string[], mode: RestoreMode) => {
    if (!user) return;
    setBusy("import");
    try {
      const plan = planRestore(
        backup,
        { collectionIds: existingIds, folderIds: allFolders.map((f) => f.id) },
        mode,
        (name) => s.data.copyName.replace("{name}", name),
      );
      addFolders(plan.folders);
      for (const coll of plan.collections) await saveUserCollection(user.uid, coll);
      await refreshCollections();
      success(plural(locale, plan.collections.length, s.data.importSuccess));
    } catch {
      error(s.data.importError);
    } finally {
      setBusy(null);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // иначе повторный выбор того же файла не сработает
    if (!file) return;
    if (!user) {
      error(s.data.signInToImport);
      return;
    }
    setBusy("import");
    let backup: Backup;
    let existingIds: string[];
    try {
      backup = parseBackup(await readJSONFile(file));
      // Прямо с сервера и с ошибкой при сбое: пустой список вместо ошибки молча затёр бы живые наборы
      existingIds = (await getUserCollections(user.uid)).map((c) => c.id);
    } catch {
      error(s.data.importError);
      setBusy(null);
      return;
    }
    setBusy(null);
    const conflicts = restoreConflicts(backup, existingIds);
    if (conflicts.length === 0) return runRestore(backup, existingIds, "add");
    setRestore({ backup, existingIds, names: conflicts.map((c) => c.name) });
    setRestoreOpen(true);
  };

  const handleRestoreChoice = async (mode: RestoreMode) => {
    if (!restore) return;
    setRestoreOpen(false);
    if (mode === "replace") {
      const confirmed = await confirm({
        title: s.data.replaceTitle,
        message: s.data.replaceText,
        type: "danger",
        confirmText: s.data.replace,
        cancelText: t.cancel,
      });
      if (!confirmed) return;
    }
    await runRestore(restore.backup, restore.existingIds, mode);
  };

  const method = [hasPassword && s.account.methods.password, hasGoogle && s.account.methods.google].filter(Boolean).join(" · ");
  const currentLanguage = getLanguageInfo(language);

  return (
    <div className="mx-auto lg:flex lg:max-w-232 lg:items-start lg:gap-10">
      {/* Оглавление — только на широком экране */}
      <nav aria-label={s.title} className="sticky top-24 hidden w-48 shrink-0 lg:block">
        <ul className="grid gap-0.5">
          {SECTIONS.map(({ id, icon: Icon }) => {
            const active = activeSection === id;
            return (
              <li key={id}>
                <a
                  href={`#${id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  aria-current={active || undefined}
                  className={cx(
                    "flex items-center gap-2.5 rounded-full px-3 py-2 text-sm transition-colors",
                    active ? "bg-accent-soft font-semibold text-accent-ink" : "text-muted hover:bg-inset hover:text-fg",
                  )}
                >
                  <Icon size={16} />
                  {s.groups[id]}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="grid min-w-0 max-w-2xl flex-1 grid-cols-1 gap-7">
        <PageHeader title={s.title} subtitle={s.subtitle} />

        {/* ── Аккаунт ── */}
        <SettingsGroup id="account" title={s.groups.account}>
          <div className="flex items-center gap-4 px-4 py-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-accent-soft font-display text-2xl font-extrabold text-accent-ink">
              {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : name.charAt(0).toUpperCase()}
            </span>
            <span className="grid min-w-0 gap-0.5">
              <span className="truncate font-semibold text-fg">{name}</span>
              <span className="truncate text-sm text-muted">{user?.email}</span>
              {method && <span className="truncate text-xs text-faint">{s.account.method}: {method}</span>}
              {isTrial && <span className="text-xs text-faint">{s.account.trial.method}</span>}
            </span>
          </div>
          <SettingsRow icon={<UserRound size={16} />} tone="accent" title={t.profile.edit} to="/profile?edit=1" />
          {hasPassword && (
            <SettingsRow
              icon={<KeyRound size={16} />}
              tone="info"
              title={s.account.changePassword}
              description={s.account.changePasswordDesc}
              onClick={handlePassword}
              loading={busy === "password"}
              disabled={busy !== null}
            />
          )}
          {isTrial && (
            <SettingsRow
              icon={<CloudUpload size={16} />}
              tone="success"
              title={s.account.trial.save}
              description={s.account.trial.saveDesc}
              onClick={openSaveProgress}
              disabled={busy !== null}
            />
          )}
          <SettingsRow
            icon={<LogOut size={16} />}
            title={isTrial ? s.account.trial.leaveRow : s.account.logout}
            onClick={isTrial ? handleLeaveTrial : handleLogout}
            loading={isTrial && busy === "delete"}
            disabled={busy !== null}
          />
        </SettingsGroup>

        {/* ── Оформление ── */}
        <SettingsGroup id="appearance" title={s.groups.appearance} footnote={s.language.hint}>
          <SettingsRow
            icon={<Palette size={16} />}
            tone="special"
            title={s.appearance.theme}
            below={
              <Segmented<Theme>
                label={s.appearance.theme}
                value={currentTheme}
                onChange={handleThemeChange}
                options={[
                  { value: "light", label: s.appearance.light, icon: <Sun size={15} /> },
                  { value: "system", label: s.appearance.auto, icon: <Monitor size={15} /> },
                  { value: "dark", label: s.appearance.dark, icon: <Moon size={15} /> },
                ]}
              />
            }
          />
          <SettingsRow
            icon={<Languages size={16} />}
            tone="info"
            title={s.language.title}
            value={`${currentLanguage.flag} ${currentLanguage.label}`}
            onClick={() => setPicker("language")}
          />
        </SettingsGroup>

        {/* ── Обучение ── */}
        <SettingsGroup id="learning" title={s.groups.learning}>
          {/* Темп новых слов: сколько новых Perigee начинает в день (docs/specs/perigee.md, «План набора и темп») */}
          <SettingsRow
            icon={<Sprout size={16} />}
            tone="info"
            title={t.words.setPlan.dailyNew}
            description={t.words.setPlan.dailyNewHint}
            below={
              <Segmented<string>
                label={t.words.setPlan.dailyNew}
                value={String(dailyNew)}
                onChange={(v) => {
                  setPrefs({ dailyNew: Number(v) as DailyNew });
                }}
                options={DAILY_NEW_OPTIONS.map((n) => ({ value: String(n), label: String(n) }))}
              />
            }
          />
          {activeCourse && (
            <SettingsRow
              icon={<BookOpenCheck size={16} />}
              tone="success"
              title={s.courses.title}
              value={`${courseFlag(activeCourse.id, activeCourse.voice) ?? ""} ${courseName(activeCourse.id, locale)}`.trim()}
              to="/courses"
            />
          )}
          {nativeSource?.preset && (
            <SettingsRow
              icon={<Languages size={16} />}
              tone="special"
              title={s.explanations.title.replace("{lang}", phrase(nativeSource.preset.lang))}
              description={s.explanations.desc.replace("{course}", phrase(nativeSource.courseId ?? courseCodeFromLanguage(nativeSource.language)))}
              control={
                <Switch
                  checked={nativeExplanations}
                  onChange={(next) => setPrefs({ nativeExplanations: next })}
                  label={s.explanations.title.replace("{lang}", phrase(nativeSource.preset.lang))}
                />
              }
            />
          )}
          <SettingsRow
            icon={<Volume2 size={16} />}
            tone="warning"
            title={s.sound.effects}
            description={s.sound.effectsDesc}
            control={<Switch checked={soundEnabled} onChange={handleSoundToggle} label={s.sound.effects} />}
          />
        </SettingsGroup>

        {/* ── Уведомления ── */}
        <SettingsGroup
          id="notifications"
          title={s.groups.notifications}
          footnote={
            notifAccess === "denied"
              ? s.reminder.blockedText
              : notifAccess === "unsupported"
                ? s.reminder.unsupported
                : notifAccess === "install"
                  ? withIcons(s.reminder.install, { share: <Share size={13} />, add: <SquarePlus size={13} /> })
                  : s.reminder.intro
          }
        >
          {notifAccess === "granted" ? (
            <>
              <SettingsRow
                icon={<Bell size={16} />}
                tone="danger"
                title={s.reminder.toggle}
                control={<Switch checked={reminder.enabled} onChange={handleReminderToggle} label={s.reminder.toggle} />}
              />
              {reminder.enabled && (
                <SettingsRow
                  icon={<Clock size={16} />}
                  title={s.reminder.time}
                  control={
                    <span className="flex items-center gap-1.5">
                      <Select
                        aria-label={s.reminder.hour}
                        value={reminder.hour}
                        onChange={(e) => updateReminder({ hour: Number(e.target.value) })}
                        className="w-20"
                      >
                        {Array.from({ length: 24 }, (_, h) => (
                          <option key={h} value={h}>
                            {pad(h)}
                          </option>
                        ))}
                      </Select>
                      <span className="font-semibold text-faint">:</span>
                      <Select
                        aria-label={s.reminder.minute}
                        value={reminder.minute}
                        onChange={(e) => updateReminder({ minute: Number(e.target.value) })}
                        className="w-20"
                      >
                        {[0, 15, 30, 45].map((m) => (
                          <option key={m} value={m}>
                            {pad(m)}
                          </option>
                        ))}
                      </Select>
                    </span>
                  }
                />
              )}
            </>
          ) : (
            // Разрешения ещё нет — строка спрашивает его; запрещено, нужна установка на экран «Домой» (iPhone, iPad)
            // или не поддерживается — короткий статус, подробности в пояснении под группой
            <SettingsRow
              icon={<Bell size={16} />}
              tone="danger"
              title={s.reminder.toggle}
              value={
                notifAccess === "default"
                  ? s.reminder.status.enable
                  : notifAccess === "denied"
                    ? s.reminder.status.blocked
                    : notifAccess === "install"
                      ? s.reminder.status.install
                      : s.reminder.status.unsupported
              }
              onClick={notifAccess === "default" ? handleEnableNotifications : undefined}
            />
          )}
        </SettingsGroup>

        {/* ── Данные ── */}
        <SettingsGroup id="data" title={s.groups.data} footnote={`${s.data.importNote} ${s.data.importDesc}.`}>
          <SettingsRow
            icon={<Download size={16} />}
            tone="info"
            title={s.data.export}
            description={s.data.exportDesc}
            onClick={handleExport}
            loading={busy === "export"}
            disabled={busy !== null}
          />
          <SettingsRow
            icon={<Upload size={16} />}
            tone="info"
            title={s.data.import}
            onClick={() => fileRef.current?.click()}
            loading={busy === "import"}
            disabled={busy !== null}
          />
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={handleFile} />
        </SettingsGroup>

        {/* ── Помощь: тур открывается на главной — сбрасываем отметку «знакомство пройдено» ── */}
        <SettingsGroup id="help" title={s.groups.help}>
          <SettingsRow
            icon={<Compass size={16} />}
            tone="special"
            title={s.tour.title}
            description={s.tour.hint}
            onClick={() => {
              restartOnboarding(user?.uid);
              navigate("/");
            }}
          />
          <SettingsRow icon={<LifeBuoy size={16} />} tone="success" title={t.other.support} to="/other/support" />
        </SettingsGroup>

        {/* ── Удаление аккаунта — отдельно и в самом низу ── */}
        <SettingsGroup footnote={s.account.deleteDesc}>
          <SettingsRow
            icon={<Trash2 size={16} />}
            danger
            title={busy === "delete" ? s.account.deleting : s.account.delete}
            onClick={handleDeleteAccount}
            loading={busy === "delete"}
            disabled={busy !== null && busy !== "delete"}
          />
        </SettingsGroup>
      </div>

      {/* Язык интерфейса */}
      <Modal open={picker === "language"} onClose={() => setPicker(null)} title={s.language.title} size="sm">
        <div className="grid gap-1">
          {APP_LANGUAGES.map((lang) => {
            const active = language === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => {
                  setLanguage(lang.code);
                  setPicker(null);
                }}
                aria-pressed={active}
                className={cx(
                  "flex h-12 items-center gap-3 rounded-2xl px-4 text-left font-medium transition-colors",
                  active ? "bg-accent-soft text-accent-ink" : "text-fg hover:bg-inset",
                )}
              >
                <span aria-hidden className="text-xl leading-none">
                  {lang.flag}
                </span>
                <span lang={lang.code} className="flex-1 truncate">
                  {lang.label}
                </span>
                {active && <Check size={18} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      </Modal>

      {/* Часть наборов из файла уже есть: копией рядом или заменить (шаг 19 в docs/specs/06-audit-fixes.md) */}
      <Modal
        open={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        title={s.data.conflictTitle}
        size="sm"
        footer={
          <>
            <Button variant="danger" onClick={() => handleRestoreChoice("replace")}>
              {s.data.replace}
            </Button>
            <Button onClick={() => handleRestoreChoice("add")}>{s.data.addCopies}</Button>
          </>
        }
      >
        {restore && (
          <>
            <Text>{plural(locale, restore.names.length, s.data.conflictText)}</Text>
            <ul className="mt-2 grid gap-1">
              {restore.names.map((name, i) => (
                <li key={i} className="truncate font-semibold text-fg">
                  {name}
                </li>
              ))}
            </ul>
            <Text tone="muted" size="sm" className="mt-3">
              {s.data.conflictHint}
            </Text>
          </>
        )}
      </Modal>

      <ConfirmDialog {...confirmState} onConfirm={handleConfirm} onCancel={handleCancel} />
      <Toast {...toastState} onClose={hideToast} />
    </div>
  );
}
