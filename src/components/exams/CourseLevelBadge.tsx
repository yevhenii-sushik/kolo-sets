import { Check } from "lucide-react";
import { Badge, cx } from "../../ui";
import { useI18n } from "../../contexts/I18nContext";
import { useCourseExam } from "../../exams/useCourseExam";

// Значок уровня курса «A2 ✓» (docs/specs/15-words-tab.md, С7.3): только по courseLevels — уровню, подтверждённому
// экзаменом на сервере. Выбор при первом входе значка не даёт: уровень проверяется экзаменом
export function CourseLevelBadge({ course, className }: { course: string; className?: string }) {
  const { t } = useI18n();
  const { confirmed } = useCourseExam(course);
  if (!confirmed) return null;
  const level = confirmed.toUpperCase();
  const label = t.words.exam.badge.replace("{level}", level);
  return (
    <Badge tone="success" title={label} className={cx("shrink-0 tabular-nums", className)}>
      <span aria-hidden className="inline-flex items-center gap-1">
        {level}
        <Check size={12} strokeWidth={3} />
      </span>
      <span className="sr-only">{label}</span>
    </Badge>
  );
}
