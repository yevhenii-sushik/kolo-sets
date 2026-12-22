import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Check, Clock, GraduationCap, X } from "lucide-react";
import { Alert, Badge, Button, Card, Heading, Input, Modal, Ring, Spinner, Text, cx } from "../../ui";
import SessionShell from "../../components/session/SessionShell";
import ChoiceButton from "../../components/session/ChoiceButton";
import QuestionCard, { QuestionPrompt } from "../../components/session/QuestionCard";
import { useData } from "../../contexts/DataContext";
import { useI18n } from "../../contexts/I18nContext";
import { finishExam, refusalOf, startExam, type Answer, type ExamFinish, type ExamRefusal, type ExamStart } from "../../api/exams";
import { EXAM_COURSES, examLevels } from "../../../server/core/exam";
import { EXAM_MINUTES, isExamLevel, toPresetLevel, unlocksLevel, type ExamLevel, type ExamPlan } from "../../exams/levels";
import { useCourseExam } from "../../exams/useCourseExam";
import { useExamTexts } from "../../exams/texts";
import { courseName } from "../../courses/languages";
import { answerOf, dropDraft, examMistakes, formatLeft, readDraft, saveDraft } from "../../exams/run";

// Экран — внутри <main> макета (EmptyLayout), поэтому свои блоки — div
// Вариант засчитывается не сразу: выбор подсвечивается, чтобы было видно, что нажалось, — и следующий вопрос
const PICK_MS = 180;
// Меньше пяти минут — таймер краснеет
const HURRY_MS = 5 * 60_000;

type Result = { kind: "graded"; reply: ExamFinish } | { kind: "expired"; retryAt: string };

// Экзамен уровня (docs/specs/15-words-tab.md, С7.2): /exam/:course/:level, где level — уровень, который экзамен
// подтверждает (как в /api/exam-start: «экзамен A1» открывает A2; сборный — если ниже ничего не подтверждено).
// Вопрос за вопросом, без подсказок и без правильного ответа до конца; итог — процент, порог, разбор ошибок
// и что дальше. Вопросы и проверку держит сервер: здесь только показ
export default function ExamRoute() {
  const { course, level } = useParams();
  // Другой экзамен по ссылке «Перейти к нему» — с чистого листа: без прежнего отказа и ответов
  return <ExamPage key={`${course}/${level}`} />;
}

function ExamPage() {
  const params = useParams();
  const course = params.course ?? "";
  const level = params.level ?? "";
  const valid = course in EXAM_COURSES && isExamLevel(level);
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const texts = useExamTexts();
  const ex = texts.ex;
  const { applyExam, refreshProfile } = useData();
  const { confirmed, retryAt } = useCourseExam(course);

  const [run, setRun] = useState<ExamStart | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [index, setIndex] = useState(0);
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [refusal, setRefusal] = useState<ExamRefusal | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [leaving, setLeaving] = useState(false);
  const sentRef = useRef(false);

  const examLevel = level as ExamLevel;
  // До ответа сервера план — по профилю; после — какой прислал сервер (он и решает)
  const plan: ExamPlan = run
    ? { level: run.level, levels: run.levels }
    : { level: examLevel, levels: (valid && examLevels(confirmed, examLevel)) || [examLevel] };
  const already = valid && !run && !result && !examLevels(confirmed, examLevel);
  const next = unlocksLevel(plan.level);
  // Вкладка «Наборы Kolo» на уровне, который экзамен открывает: там его карточка (или уже открытые наборы)
  const home = next ?? plan.level;
  const backToSets = useCallback(
    (to?: ExamLevel | null) => navigate(`/words?tab=kolo${to ? `&level=${to}` : ""}`, { replace: true }),
    [navigate],
  );
  // Закрыть до начала — туда, откуда пришли; если экзамен открыли по ссылке — во вкладку «Наборы Kolo»
  const close = () => (location.key !== "default" ? navigate(-1) : backToSets(home));

  const begin = async () => {
    if (starting) return;
    setStarting(true);
    setRefusal(null);
    try {
      const reply = await startExam(course, examLevel);
      const draft = readDraft(reply.id, reply.questions.length);
      sentRef.current = false;
      setRun(reply);
      setAnswers(draft.answers);
      setIndex(draft.index);
    } catch (err) {
      const why = refusalOf(err);
      if (why.code === "retry-later") applyExam(course, { retryAt: why.retryAt });
      if (why.code === "already-confirmed") void refreshProfile().catch(() => {});
      setRefusal(why);
    } finally {
      setStarting(false);
    }
  };

  const send = useCallback(
    async (list: Answer[]) => {
      if (!run || sentRef.current) return;
      sentRef.current = true;
      setSending(true);
      setSendFailed(false);
      try {
        const reply = await finishExam(run.id, list);
        dropDraft(run.id);
        applyExam(course, reply.status === "passed" ? { courseLevel: reply.courseLevel, retryAt: null } : { retryAt: reply.retryAt ?? null });
        setResult({ kind: "graded", reply });
      } catch (err) {
        const why = refusalOf(err);
        if (why.code === "expired") {
          dropDraft(run.id);
          applyExam(course, { retryAt: why.retryAt });
          setResult({ kind: "expired", retryAt: why.retryAt });
        } else if (why.code === "finished") {
          dropDraft(run.id);
          void refreshProfile().catch(() => {});
          setRefusal(why);
          setRun(null);
        } else {
          // Сеть: ответы остаются на экране, отправить можно ещё раз
          sentRef.current = false;
          setSendFailed(true);
        }
      } finally {
        setSending(false);
      }
    },
    [run, course, applyExam, refreshProfile],
  );

  const answer = (raw: number | string | null) => {
    if (!run || sending || result) return;
    const q = run.questions[index];
    const list = [...answers];
    list[index] = answerOf(q, raw);
    const nextIndex = index + 1;
    setAnswers(list);
    setIndex(nextIndex);
    saveDraft(run.id, { answers: list, index: nextIndex });
    if (nextIndex >= run.questions.length) void send(list);
  };

  // Таймер: по сроку сервера. Время вышло — отправляем, что есть (сервер ждёт ещё 2 минуты сверху)
  const [now, setNow] = useState(() => Date.now());
  const expiresAt = run ? new Date(run.expiresAt).getTime() : 0;
  const running = !!run && !result;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const left = expiresAt - now;
  useEffect(() => {
    // После неудачной отправки (сеть) не повторяем каждую секунду — человек жмёт «Повторить» сам
    if (running && left <= 0 && !sentRef.current && !sendFailed) void send(answers);
  }, [running, left, answers, send, sendFailed]);

  if (!valid) {
    return (
      <SessionShell title={ex.notFound} onClose={() => backToSets()}>
        <Centered>
          <Text tone="muted">{ex.notFound}</Text>
          <Button onClick={() => backToSets()}>{ex.toSets}</Button>
        </Centered>
      </SessionShell>
    );
  }

  const title = texts.title(plan);

  // Выйти посреди экзамена можно: он остаётся открытым до срока. Окно говорит, до какого времени вернуться
  const leaveDialog = (
    <Modal
      open={leaving}
      onClose={() => setLeaving(false)}
      size="sm"
      title={ex.leaveTitle}
      footer={
        <>
          <Button variant="secondary" fullWidth onClick={() => backToSets(home)}>
            {ex.leave}
          </Button>
          <Button fullWidth onClick={() => setLeaving(false)}>
            {ex.stay}
          </Button>
        </>
      }
    >
      <Text tone="muted">{ex.leaveText.replace("{time}", texts.time(new Date(expiresAt)))}</Text>
    </Modal>
  );

  // ── Итог ──
  if (result) {
    return (
      <SessionShell title={title} onClose={() => backToSets(home)}>
        <ExamResult
          result={result}
          questions={run?.questions ?? []}
          plan={plan}
          voice={course}
          translation={EXAM_COURSES[course].translation}
          onDone={(to) => backToSets(to)}
        />
      </SessionShell>
    );
  }

  // ── Вопросы ──
  if (run && index < run.questions.length && !sending && !sendFailed) {
    const q = run.questions[index];
    const total = run.questions.length;
    // Норвежское — на норвежском (озвучка и шрифт), русское — на русском
    const promptLang = q.kind === "pick-translation" ? course : EXAM_COURSES[course].translation;
    const optionLang = q.kind === "pick-translation" ? EXAM_COURSES[course].translation : course;
    return (
      <SessionShell
        title={title}
        onClose={() => setLeaving(true)}
        progress={index / total}
        meta={
          <>
            <span>
              {index + 1} / {total}
            </span>
            <span className={cx("flex items-center gap-1", left < HURRY_MS && "text-danger")} aria-label={ex.timeLeft.replace("{time}", formatLeft(left))}>
              <Clock size={15} aria-hidden />
              <span aria-hidden>{formatLeft(left)}</span>
            </span>
          </>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-auto px-4 pb-6 pt-3 sm:px-6 sm:py-6">
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 sm:flex-none sm:gap-6">
            {run.resumed && index === 0 && answers.every((a) => a === null) && <Alert tone="info">{ex.resumed}</Alert>}
            <QuestionCard label={ex.kinds[q.kind]}>
              <span lang={promptLang}>
                <QuestionPrompt>{q.prompt}</QuestionPrompt>
              </span>
            </QuestionCard>
            {q.options ? (
              <Options key={index} options={q.options} lang={optionLang} onPick={answer} dontKnow={ex.dontKnow} />
            ) : (
              <Written key={index} placeholder={ex.placeholder} lang={course} next={t.next} dontKnow={ex.dontKnow} onSubmit={answer} />
            )}
          </div>
        </div>
        {leaveDialog}
      </SessionShell>
    );
  }

  // ── Отправка ──
  if (run) {
    return (
      <SessionShell title={title} onClose={() => setLeaving(true)} progress={1}>
        <Centered>
          {sendFailed ? (
            <>
              <Alert>{ex.sendFailed}</Alert>
              <Button onClick={() => void send(answers)}>{t.error.retry}</Button>
            </>
          ) : (
            <>
              <Spinner size={28} />
              <Text tone="muted" role="status">
                {ex.sending}
              </Text>
            </>
          )}
        </Centered>
        {leaveDialog}
      </SessionShell>
    );
  }

  // ── Перед началом: что за экзамен, правила, кнопка ──
  const blocked = refusal?.code === "retry-later" ? new Date(refusal.retryAt) : retryAt;
  return (
    <SessionShell title={courseName(course, texts.locale)} onClose={close}>
      <div className="flex min-h-0 flex-1 flex-col overflow-auto px-4 pb-8 pt-4 sm:px-6 sm:py-8">
        <div className="mx-auto grid w-full max-w-xl gap-6">
          <div className="grid justify-items-start gap-3">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
              <GraduationCap size={28} aria-hidden />
            </span>
            <Heading size={1}>{title}</Heading>
            <Text tone="muted">
              {next ? ex.opens.replace("{level}", toPresetLevel(next)) : ex.confirms.replace("{level}", toPresetLevel(plan.level))}
            </Text>
            <span className="rounded-full bg-inset px-3 py-1 text-sm font-semibold tabular-nums text-muted">{texts.facts(plan)}</span>
          </div>

          <ul className="grid gap-3">
            {[ex.rules.words, texts.passLine(texts.total(plan)), ex.rules.time.replace("{minutes}", String(EXAM_MINUTES)), ex.rules.hints, ex.rules.retry].map(
              (line) => (
                <li key={line} className="flex items-start gap-3">
                  <Check size={18} aria-hidden className="mt-0.5 shrink-0 text-accent-ink" />
                  <span className="text-fg">{line}</span>
                </li>
              ),
            )}
          </ul>

          {refusal && refusal.code !== "retry-later" && <RefusalNote refusal={refusal} onOpen={(l) => navigate(`/exam/${course}/${l}`, { replace: true })} />}

          {already ? (
            <Alert tone="success">{ex.alreadyConfirmed}</Alert>
          ) : (
            <div className="grid gap-2">
              <Button size="lg" fullWidth iconRight={<ArrowRight size={18} />} loading={starting} disabled={!!blocked} onClick={begin}>
                {ex.start}
              </Button>
              {blocked && (
                <Text size="sm" tone="muted" className="text-center">
                  {texts.retry(blocked)}
                </Text>
              )}
            </div>
          )}
        </div>
      </div>
    </SessionShell>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="mx-auto grid w-full max-w-md flex-1 content-center justify-items-center gap-4 px-4 text-center">{children}</div>;
}

// Отказ сервера словами: открыт другой экзамен (перейти к нему), почта не подтверждена, нет сети
function RefusalNote({ refusal, onOpen }: { refusal: ExamRefusal; onOpen: (level: ExamLevel) => void }) {
  const texts = useExamTexts();
  const ex = texts.ex;
  if (refusal.code === "exam-open") {
    return (
      <Alert tone="warning">
        <div className="grid justify-items-start gap-3">
          {ex.examOpen.replace("{exam}", refusal.level.toUpperCase()).replace("{time}", refusal.expiresAt ? texts.time(new Date(refusal.expiresAt)) : "")}
          <Button size="sm" variant="secondary" onClick={() => onOpen(refusal.level)}>
            {ex.goToOpen}
          </Button>
        </div>
      </Alert>
    );
  }
  const text =
    refusal.code === "already-confirmed"
      ? ex.alreadyConfirmed
      : refusal.code === "verify-email"
        ? ex.verifyEmail
        : refusal.code === "finished"
          ? ex.finished
          : ex.unavailable;
  return <Alert tone={refusal.code === "already-confirmed" ? "success" : "danger"}>{text}</Alert>;
}

// Варианты: 1–4 с клавиатуры. Выбор подсвечивается и через миг уходит — без оценки, верно ли
function Options({ options, lang, onPick, dontKnow }: { options: string[]; lang: string; onPick: (i: number | null) => void; dontKnow: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = useCallback(
    (i: number | null) => {
      if (picked !== null) return;
      setPicked(i ?? -1);
      setTimeout(() => onPick(i), PICK_MS);
    },
    [picked, onPick],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= options.length) pick(n - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [options.length, pick]);
  return (
    <div className="grid gap-3">
      <div className="grid gap-2.5 sm:grid-cols-2" lang={lang}>
        {options.map((option, i) => (
          <ChoiceButton
            key={i}
            label={option}
            hint={String(i + 1)}
            state={picked === null ? "idle" : picked === i ? "picked" : "dim"}
            onClick={() => pick(i)}
          />
        ))}
      </div>
      <Button variant="ghost" size="sm" disabled={picked !== null} onClick={() => pick(null)} className="justify-self-center">
        {dontKnow}
      </Button>
    </div>
  );
}

function Written({
  placeholder,
  lang,
  next,
  dontKnow,
  onSubmit,
}: {
  placeholder: string;
  lang: string;
  next: string;
  dontKnow: string;
  onSubmit: (text: string | null) => void;
}) {
  const [text, setText] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit(text);
      }}
      className="grid gap-3"
    >
      <Input
        autoFocus
        lang={lang}
        dir="auto"
        value={text}
        maxLength={100}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        // Иначе телефон «исправляет» норвежское слово на слово своего языка и ставит заглавную
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
      />
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" size="lg" onClick={() => onSubmit(null)}>
          {dontKnow}
        </Button>
        <Button type="submit" size="lg" disabled={!text.trim()} iconRight={<ArrowRight size={18} />}>
          {next}
        </Button>
      </div>
    </form>
  );
}

// Итог: кольцо с процентом, порог, что открылось или когда снова, разбор ошибок
function ExamResult({
  result,
  questions,
  plan,
  voice,
  translation,
  onDone,
}: {
  result: Result;
  questions: ExamStart["questions"];
  plan: ExamPlan;
  voice: string;
  translation: string;
  onDone: (level: ExamLevel | null) => void;
}) {
  const texts = useExamTexts();
  const ex = texts.ex;
  const reply = result.kind === "graded" ? result.reply : null;
  const passed = reply?.status === "passed";
  const percent = reply?.percent ?? 0;
  const next = unlocksLevel(plan.level);
  const mistakes = reply ? examMistakes(questions, reply.review) : [];
  const retryAt = result.kind === "expired" ? result.retryAt : reply?.retryAt;

  const headline = result.kind === "expired" ? ex.resultExpired : passed ? ex.resultPassed : ex.resultFailed;
  const target = next ?? plan.level;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto px-4 pb-8 pt-4 sm:px-6 sm:py-8">
      <div className="mx-auto grid w-full max-w-xl gap-6">
        <Card padding="lg" className="grid justify-items-center gap-3 text-center">
          <Ring value={percent / 100} size={132} stroke={10} tone={passed ? "success" : "accent"} label={texts.percent(percent)}>
            <span className="font-display text-3xl font-extrabold tabular-nums text-fg">{texts.percent(percent)}</span>
          </Ring>
          <Heading size={2} as="h2">
            {headline}
          </Heading>
          {reply ? (
            <Text tone="muted" className="tabular-nums">
              {ex.score
                .replace("{correct}", String(reply.correct))
                .replace("{total}", String(reply.total))
                .replace("{percent}", texts.percent(reply.passPercent))}
            </Text>
          ) : (
            <Text tone="muted">{ex.expiredText.replace("{minutes}", String(EXAM_MINUTES))}</Text>
          )}
          {passed ? (
            <Badge tone="success" className="px-3 py-1.5 text-sm">
              <Check size={16} aria-hidden />
              {next ? ex.opened.replace("{level}", toPresetLevel(next)) : ex.confirmed.replace("{level}", toPresetLevel(plan.level))}
            </Badge>
          ) : (
            retryAt && <p className="text-sm font-semibold text-fg">{texts.retry(new Date(retryAt))}</p>
          )}
          <Button size="lg" className="mt-2" iconRight={<ArrowRight size={18} />} onClick={() => onDone(target)}>
            {passed && next ? ex.toLevel.replace("{level}", toPresetLevel(next)) : ex.toSets}
          </Button>
        </Card>

        {reply && (
          <section className="grid gap-3" aria-labelledby="exam-mistakes">
            <Heading size={4} as="h2" id="exam-mistakes">
              {ex.mistakes}
            </Heading>
            {mistakes.length === 0 ? (
              <Text tone="muted">{ex.noMistakes}</Text>
            ) : (
              <ul className="divide-y divide-line rounded-3xl border border-line bg-surface">
                {mistakes.map((m) => {
                  // Норвежское — на норвежском: в вопросе «выбери перевод» это вопрос, в остальных — ответ
                  const promptLang = m.kind === "pick-translation" ? voice : translation;
                  const answerLang = m.kind === "pick-translation" ? translation : voice;
                  return (
                    <li key={m.index} className="grid gap-1.5 px-4 py-3 sm:px-5">
                      <span lang={promptLang} className="font-semibold text-fg">
                        {m.prompt}
                      </span>
                      <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
                        <span className="text-faint">{ex.yourAnswer}</span>
                        <span lang={answerLang} className={cx("inline-flex items-center gap-1 font-medium", m.given ? "text-danger" : "text-faint")}>
                          <X size={14} aria-hidden className="shrink-0 self-center" />
                          {m.given ?? ex.noAnswer}
                        </span>
                      </span>
                      <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
                        <span className="text-faint">{ex.rightAnswer}</span>
                        <span lang={answerLang} className="inline-flex items-center gap-1 font-semibold text-success">
                          <Check size={14} aria-hidden className="shrink-0 self-center" />
                          {m.expected}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
