import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "../../ui";
import { DUR, tween } from "../../design/motion";
import { useI18n } from "../../contexts/I18nContext";

// «Отмена» и «Сохранить» висят над нижним меню, пока новое называют прямо в списке (набор, папка) —
// так же, как правка профиля (ProfileHeader). На компьютере то же клавишами: Enter — в поле, Esc — здесь,
// если поверх не открыто окно (у него свой Esc)
export default function DraftBar({
  open,
  canSave,
  onCancel,
  onSave,
}: {
  open: boolean;
  canSave: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[aria-modal="true"]')) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="draft-bar"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={tween(DUR.base)}
          className="pointer-events-none fixed inset-x-0 bottom-24 z-60 flex justify-center px-4 md:bottom-6"
        >
          {/* mousedown не уводит фокус из поля: клавиатура телефона не прячется до нажатия */}
          <div
            onMouseDown={(e) => e.preventDefault()}
            className="pointer-events-auto flex w-full max-w-sm gap-2 rounded-full border border-line bg-surface/95 p-2 shadow-xl backdrop-blur"
          >
            <Button variant="ghost" className="flex-1" onClick={onCancel}>
              {t.cancel}
            </Button>
            <Button className="flex-1" onClick={onSave} disabled={!canSave}>
              {t.save}
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
