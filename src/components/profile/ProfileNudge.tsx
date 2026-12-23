import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import { Check, X } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useData } from "../../contexts/DataContext";
import { useI18n } from "../../contexts/I18nContext";
import { hideProfileNudge, profileNudgeHidden } from "../../utils/firstRun";
import { lookFrom } from "../../progression/lookSlots";
import { Button, Card, Heading, IconButton, Ring, cx } from "../../ui";

// Подтолкнуть заполнить профиль (решение 2026-12-23): пока нет имени, фото или надетого предмета — карточка
// с тем, чего не хватает, и кнопкой сразу в правку. Не награда: награды только за занятия. Шаг «вид» —
// только если есть что надеть. Пробному аккаунту не показываем: правка профиля у него — после регистрации.
// «Скрыть» — на этом устройстве, как остальные подсказки первых дней (src/utils/firstRun.ts)
export function ProfileNudge({ editing }: { editing: boolean }) {
  const { t } = useI18n();
  const n = t.profile.nudge;
  const { user, isTrial } = useAuth();
  const { profile: raw, loot } = useData();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [hidden, setHidden] = useState(() => !user || profileNudgeHidden(user.uid));

  const worn = lookFrom(loot.equipped);
  const steps = [
    { key: "name", label: n.name, done: !!(user?.displayName || raw?.displayName) },
    { key: "photo", label: n.photo, done: !!(user?.photoURL || raw?.photoURL) },
    ...(Object.keys(loot.inventory).length > 0
      ? [{ key: "look", label: n.look, done: !!(worn.background || worn.ring || worn.title || worn.satellites.length > 0) }]
      : []),
  ];
  const done = steps.filter((s) => s.done).length;
  if (!user || isTrial || hidden || editing || done === steps.length) return null;

  const progress = n.progress.replace("{n}", String(done)).replace("{total}", String(steps.length));
  // Правку открывает шапка профиля по ?edit=1 — тот же путь, что у «Изменить профиль» в настройках
  const edit = () => {
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    navigate({ search: "?edit=1" });
  };

  // На узком экране «Заполнить» — своей строкой во всю ширину, крестик — справа сверху; с sm — всё в одну строку
  return (
    <Card padding="sm" className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-3 sm:grid-cols-[auto_1fr_auto_auto] sm:px-6">
      <Ring value={done / steps.length} size={48} label={progress}>
        <span className="text-xs font-bold tabular-nums text-fg">
          {done}/{steps.length}
        </span>
      </Ring>
      <div className="grid min-w-0 gap-1.5">
        <Heading size={4} as="h2">
          {n.title}
        </Heading>
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {steps.map((s) => (
            <li key={s.key} className={cx("flex items-center gap-1 text-sm", s.done ? "text-faint line-through" : "text-muted")}>
              {s.done ? <Check size={14} aria-hidden className="text-success" /> : <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" />}
              {s.label}
            </li>
          ))}
        </ul>
      </div>
      <IconButton
        label={n.hide}
        size="sm"
        className="self-start sm:order-last sm:self-center"
        onClick={() => {
          hideProfileNudge(user.uid);
          setHidden(true);
        }}
      >
        <X size={16} />
      </IconButton>
      <Button size="sm" className="order-last col-span-full sm:order-none sm:col-span-1" onClick={edit}>
        {n.action}
      </Button>
    </Card>
  );
}
