import { useEffect, useState } from "react";
import { useData } from "../contexts/DataContext";
import { courseLevelOf, hasExams, retryAtOf, type ExamLevel } from "./levels";

export interface CourseExam {
  gated: boolean; // у курса есть экзамены — уровни выше открытого закрыты
  confirmed: ExamLevel | null;
  retryAt: Date | null; // до этого времени экзамен не начать
  picked: string | undefined; // уровень, названный при первом входе
}

// Уровень курса из профиля (поля пишет только сервер: courseLevels, examRetryAt) и выбор первого входа.
// Срок пересдачи истекает сам: экран перерисовывается, когда он прошёл, — кнопка экзамена оживает без перезагрузки
export function useCourseExam(courseId?: string): CourseExam {
  const { profile, activeCourse, courses } = useData();
  const id = courseId ?? activeCourse?.id;
  const [now, setNow] = useState(() => new Date());
  const retryAt = retryAtOf(profile, id, now);
  const retryMs = retryAt?.getTime();
  useEffect(() => {
    if (!retryMs) return;
    // setTimeout не дождётся больше ~24,8 суток; пересдача — через сутки, но проверяем раз в час на всякий случай
    const timer = setTimeout(() => setNow(new Date()), Math.min(retryMs - Date.now() + 500, 3_600_000));
    return () => clearTimeout(timer);
  }, [retryMs, now]);
  return {
    gated: hasExams(id),
    confirmed: courseLevelOf(profile, id),
    retryAt,
    picked: courses.find((c) => c.id === id)?.pickedLevel,
  };
}
