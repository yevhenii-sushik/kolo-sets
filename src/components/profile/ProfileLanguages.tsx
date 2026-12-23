import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useI18n } from "../../contexts/I18nContext";
import { useData } from "../../contexts/DataContext";
import { getLanguageInfo } from "../../locales/languages";
import { courseFlag, courseName } from "../../courses/languages";
import { memoryStrength, type Strength } from "../../utils/srs";
import { plural } from "../../utils/plural";
import { Card, Heading, cx } from "../../ui";
import { CourseLevelBadge } from "../exams/CourseLevelBadge";
import FlagMark from "../other/FlagMark";

// Сила памяти слов курса — та же шкала, что значок на флэшкарте (srs.ts → memoryStrength): крепкие, крепнут,
// учатся, новые. Полоска показывает, как слова переезжают слева направо
const STRENGTHS: { level: Strength; key: "strong" | "growing" | "learning" | "new"; bar: string }[] = [
  { level: 3, key: "strong", bar: "bg-accent" },
  { level: 2, key: "growing", bar: "bg-accent/60" },
  { level: 1, key: "learning", bar: "bg-accent/30" },
  { level: 0, key: "new", bar: "bg-track" },
];

// «Мои языки» в профиле: по курсу — флаг, сколько слов и насколько они крепкие. Тап — слова этого курса
export function ProfileLanguages() {
  const { t, language } = useI18n();
  const p = t.profile;
  const locale = getLanguageInfo(language).htmlLang;
  const navigate = useNavigate();
  const { courses, allCollections, setActiveCourse } = useData();

  const rows = useMemo(
    () =>
      courses.map((course) => {
        const counts: Record<Strength, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
        for (const set of allCollections) {
          if (set.courseId !== course.id) continue;
          for (const card of set.cards ?? []) counts[memoryStrength(card)] += 1;
        }
        const total = counts[0] + counts[1] + counts[2] + counts[3];
        return { course, counts, total };
      }),
    [courses, allCollections],
  );

  if (rows.length === 0) return null;

  const open = (id: string) => {
    void setActiveCourse(id);
    navigate("/words");
  };

  return (
    <Card padding="lg" className="grid content-start gap-4">
      <Heading size={4} as="h2">
        {p.languages.title}
      </Heading>
      <ul className="grid gap-2">
        {rows.map(({ course, counts, total }) => (
          <li key={course.id}>
            <button
              type="button"
              onClick={() => open(course.id)}
              className="-mx-2 grid w-[calc(100%+1rem)] gap-2 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-inset/60"
            >
              <span className="flex items-center gap-3">
                <FlagMark flag={courseFlag(course.id, course.voice)} code={course.id} size="lg" className="text-2xl" />
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="min-w-0 truncate font-semibold text-fg">{courseName(course.id, locale)}</span>
                  {/* Уровень, подтверждённый экзаменом (docs/specs/15-words-tab.md, С7.3) */}
                  <CourseLevelBadge course={course.id} />
                </span>
                <span className="shrink-0 text-sm tabular-nums text-muted">{plural(locale, total, t.words.collectionCard.words)}</span>
                <ChevronRight size={16} className="shrink-0 text-faint" aria-hidden />
              </span>
              <span aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-track">
                {total > 0 &&
                  STRENGTHS.map(({ level, bar }) =>
                    counts[level] > 0 ? <span key={level} className={cx("h-full", bar)} style={{ flexGrow: counts[level] }} /> : null,
                  )}
              </span>
              {total > 0 && (
                <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-faint">
                  {STRENGTHS.filter(({ level }) => counts[level] > 0).map(({ level, key, bar }) => (
                    <span key={level} className="inline-flex items-center gap-1.5">
                      <span aria-hidden className={cx("h-2 w-2 rounded-full", bar)} />
                      {p.languages.legend[key]} <span className="font-semibold tabular-nums text-muted">{counts[level]}</span>
                    </span>
                  ))}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
