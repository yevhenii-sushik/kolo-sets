import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Card, Collection } from "../../types";
import { getCollections } from "../../utils/storage";
import { AnswerOutcome, memoryStrength } from "../../utils/srs";
import { canMakeChoices, distractorsFor } from "../../utils/gameUtils";
import { plural } from "../../utils/plural";
import { getSoundEnabled, playSound } from "../../utils/sounds";
import { hasVoiceFor, isTTSSupported } from "../../utils/tts";
import { useAuth } from "../../contexts/AuthContext";
import { useData } from "../../contexts/DataContext";
import { useI18n } from "../../contexts/I18nContext";
import { getLanguageInfo } from "../../locales/languages";
import { courseCodeFromLanguage } from "../../courses/languages";
import SessionShell from "../../components/session/SessionShell";
import LeaveSessionDialog from "../../components/session/LeaveSessionDialog";
import { useOnLeave } from "../../components/session/useOnLeave";
import { packSession, readSaved, restoreSession, RestoredSession, strengthsOf, writeSaved } from "../../perigee/saved";
import { leaveState } from "../../../server/core/counting";
import SessionLoadError from "../../components/session/SessionLoadError";
import SessionLoading from "../../components/session/SessionLoading";
import { withVariant } from "../../utils/answerCheck";
import { useSrsWriter } from "../../components/session/useSrsWriter";
import AnswerSheet, { SHEET_MAX } from "../../components/session/AnswerSheet";
import { ChoiceStep, ClozeStep, FlashStep, IntroStep, ListenStep, StepMeta, TypeStep } from "../../components/perigee/Steps";
import PerigeeResult, { PerigeeOutcome } from "../../components/perigee/PerigeeResult";
import { setPlan } from "../../perigee/setPlan";
import { coachSeen, markCoachSeen } from "../../utils/firstRun";
import { answer, dueTomorrow, isFinished, pickCards, SessionState, startSession, summarize, answerSheet } from "../../perigee/plan";

// Сессия Perigee — главная тренировка: до 20 слов из всех наборов курса, формат по силе памяти,
// ошибки возвращаются в той же сессии (docs/specs/perigee.md). Логика — в src/perigee/plan.ts.
// ?set=<id> — та же сессия по одному набору (кнопка «Учить» в наборе)

export default function PerigeeSessionPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { t, language } = useI18n();
  const p = t.words.perigee;
  const { reportSession, activeCourse, coursesReady, voiceForCollection, prefs } = useData();
  const writer = useSrsWriter();
  const setId = params.get("set") ?? undefined;
  const leave = () => (setId ? navigate(-1) : navigate("/"));

  const [state, setState] = useState<SessionState | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [outcome, setOutcome] = useState<PerigeeOutcome | null>(null);
  const [round, setRound] = useState(0); // номер сессии на странице — ключи шагов не совпадут со «Ещё сессией»
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [pool, setPool] = useState<Card[]>([]);
  const [collections, setCollections] = useState<Map<string, Collection>>(new Map());
  // Ответ читает актуальное состояние из ref: шаги зовут onAnswer из таймера, а запись в расписание
  // не должна выполняться дважды (апдейтер setState в StrictMode вызывается два раза)
  const stateRef = useRef<SessionState | null>(null);
  const startedAt = useRef(Date.now());
  // Серия проверенных ответов подряд (самооценка во флэшкарте её не двигает: правило «не награждать
  // самооценку»). В ref — шаги зовут onAnswer из таймера со старым замыканием
  const [streak, setStreak] = useState(0);
  const streakRef = useRef(0);
  const bestStreakRef = useRef(0);
  // Первая сессия: строка о том, как она устроена; после первого ответа больше не показываем
  const [coach, setCoach] = useState(() => !coachSeen("perigee"));

  // Сила памяти слов на начало сессии: после перезагрузки в наборах уже новые интервалы
  const strengthRef = useRef<Record<string, number>>({});
  const scopeRef = useRef(""); // курс или набор, которому принадлежит сессия

  // Аудирование — только если звук не выключен и у браузера есть голос языка курса
  const listenIn = (all: Collection[]) => {
    const byId = new Map(all.map((c) => [c.id, c]));
    return (pc: { collectionId: string }) => {
      const col = byId.get(pc.collectionId);
      return getSoundEnabled() && !!col && hasVoiceFor(voiceForCollection(col));
    };
  };

  // Показать сессию — новую или продолженную после перезагрузки
  const open = (all: Collection[], { state: next, meta }: RestoredSession) => {
    writer.load(all);
    setPool(all.flatMap((c) => c.cards));
    setCollections(new Map(all.map((c) => [c.id, c])));
    stateRef.current = next;
    setState(next);
    setOutcome(null);
    setRound((r) => r + 1);
    startedAt.current = Date.now() - meta.sec * 1000;
    strengthRef.current = meta.strength;
    streakRef.current = meta.streak;
    bestStreakRef.current = meta.best;
    setStreak(meta.streak);
  };

  const begin = (all: Collection[], extra: boolean) => {
    // Темп новых слов — выбор человека (5 / 12 / 20 в день)
    let cards = pickCards(all, new Date(), extra, setId, prefs.dailyNew);
    // В набор пришли сознательно: если новые слова не влезают в дневной лимит — берём их сверх лимита
    if (cards.length === 0 && setId && !extra) cards = pickCards(all, new Date(), true, setId);
    if (cards.length === 0) {
      leave();
      return;
    }
    const everyCard = all.flatMap((c) => c.cards);
    const fresh = startSession(cards, Math.random, {
      canChoose: canMakeChoices(everyCard, "translation") && canMakeChoices(everyCard, "word"),
      canListen: listenIn(all),
      // Выбор — по слову: у слова с синонимами может не хватить трёх вариантов, тогда спрашиваем иначе
      choosable: (pc) => ({
        word: distractorsFor(pc.card, everyCard, "word").length >= 3,
        translation: distractorsFor(pc.card, everyCard, "translation").length >= 3,
      }),
    });
    open(all, { state: fresh, meta: { scope: scopeRef.current, sec: 0, streak: 0, best: 0, strength: strengthsOf(fresh) } });
  };

  // Начатая сегодня сессия этого курса или набора: страницу перезагрузили, телефон выгрузил приложение или вышли,
  // не дойдя до зачёта, — продолжаем с того же слова
  const resume = (all: Collection[]): boolean => {
    const saved = user ? readSaved(user.uid) : null;
    const restored = saved && restoreSession(saved, all, { scope: scopeRef.current, now: new Date(), canListen: listenIn(all) });
    if (!restored) return false;
    open(all, restored);
    return true;
  };

  // Что уже сделано — на устройство, после каждого ответа
  const keep = (s: SessionState | null) => {
    if (!user) return;
    const meta = {
      scope: scopeRef.current,
      sec: Math.floor((Date.now() - startedAt.current) / 1000),
      streak: streakRef.current,
      best: bestStreakRef.current,
      strength: strengthRef.current,
    };
    writeSaved(user.uid, s && packSession(s, meta, new Date()));
  };

  // Наборы одного курса: активного или того, к которому относится набор из «Учить». Набор старой
  // версии без courseId относим к курсу по языку
  const load = async () => {
    setLoadError(false);
    try {
      const every = await getCollections();
      const courseOf = (c: Collection) => c.courseId ?? courseCodeFromLanguage(c.language);
      const set = setId ? every.find((c) => c.id === setId) : undefined;
      const course = set ? courseOf(set) : setId ? undefined : activeCourse?.id;
      if (!course) {
        navigate(setId ? "/words" : "/");
        return;
      }
      scopeRef.current = setId ?? course;
      const inCourse = every.filter((c) => courseOf(c) === course);
      if (!resume(inCourse)) begin(inCourse, params.get("extra") === "1");
    } catch (err) {
      console.error("Не удалось загрузить наборы", err);
      setLoadError(true);
    }
  };

  // Голоса браузер грузит не сразу — просим список заранее, к началу сессии он будет готов
  useEffect(() => {
    if (isTTSSupported()) window.speechSynthesis.getVoices();
  }, []);

  const startedRef = useRef(false);
  useEffect(() => {
    if (!coursesReady || startedRef.current) return;
    startedRef.current = true;
    load();
  }, [coursesReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Отправить тренировку: законченную или ту, из которой вышли с середины (тогда — только завершённые слова)
  const report = (s: SessionState, partial: boolean) => {
    const summary = summarize(s);
    const words = Object.values(s.cards).filter((c) => !partial || s.progress[c.key]?.done);
    return reportSession({
      kind: "perigee",
      collectionIds: [...new Set(words.map((c) => c.collectionId))],
      cards: summary.done,
      correct: summary.correctFirst,
      allKnow: !partial && summary.correctFirst === summary.cards,
      durationSec: Math.max(1, Math.floor((Date.now() - startedAt.current) / 1000)),
      ...(partial ? { partial } : {}),
    });
  };

  // Начатое засчитывается: ушёл с десятью словами — тренировка. Меньше — сессия ждёт до конца дня (keep)
  const sendStarted = useOnLeave(() => {
    const s = stateRef.current;
    if (!s || !user || isFinished(s)) return false;
    const { done, cards } = summarize(s);
    const { counted, partial } = leaveState("perigee", done, cards - done);
    if (!counted) return false;
    keep(null);
    report(s, partial).catch((err) => console.error("Не удалось отправить тренировку", err));
    return true;
  });

  const finish = (s: SessionState) => {
    writer.commit();
    keep(null);
    playSound("session-complete");
    const summary = summarize(s);
    const latest = writer.collections();
    const now = new Date();
    const scope = latest.filter((c) => !setId || c.id === setId);
    const hasNew = scope.some((c) => c.cards.some((card) => !card.srsData || card.srsData.interval === 0));
    // Что сдвинулось: знакомые слова, которые окрепли, и знакомые с ошибкой (вернутся завтра)
    let grew = 0;
    let back = 0;
    for (const pc of Object.values(s.cards)) {
      if (pc.isNew) continue;
      const after = writer.card(pc.collectionId, pc.card.id);
      if (after && memoryStrength(after) > (strengthRef.current[pc.key] ?? 0)) grew += 1;
      if (s.progress[pc.key]?.first === false) back += 1;
    }
    const tough = summary.tough.map((key) => {
      const pc = s.cards[key];
      const col = collections.get(pc.collectionId);
      const voice = col && hasVoiceFor(voiceForCollection(col)) ? voiceForCollection(col) : undefined;
      return { key, word: pc.card.word, translation: pc.card.translation, voice };
    });
    const setNow = setId ? latest.find((c) => c.id === setId) : undefined;
    setOutcome({
      summary,
      tomorrow: dueTomorrow(scope, now),
      next: pickCards(latest, now, false, setId, prefs.dailyNew).length > 0 ? "again" : hasNew ? "extra" : "sets",
      grew,
      back,
      bestStreak: bestStreakRef.current,
      tough,
      plan: setNow ? setPlan(setNow.cards, now) : undefined,
    });
    if (user) report(s, false);
  };

  const onAnswer = (result: AnswerOutcome | null) => {
    const current = stateRef.current;
    if (!current || isFinished(current)) return;
    const { state: next, effect } = answer(current, result);
    if (effect) writer.record(effect.collectionId, effect.cardId, effect.level);
    // Серия — по проверенным ответам; знакомство и самооценка её не двигают
    if (result && result.kind !== "self") {
      const right = result.kind === "choice" ? result.correct : result.kind === "type" ? result.result !== "wrong" : false;
      streakRef.current = right ? streakRef.current + 1 : 0;
      bestStreakRef.current = Math.max(bestStreakRef.current, streakRef.current);
      setStreak(streakRef.current);
    }
    if (coach) {
      markCoachSeen("perigee");
      setCoach(false);
    }
    stateRef.current = next;
    setState(next);
    if (isFinished(next)) finish(next);
    else keep(next);
  };

  // «Добавить в карточку» после неверного ввода: ответ остаётся ошибкой, а вариант дописывается в слово
  // карточки (в расписании Perigee карточка та же) — со следующего раза проверка примет его сама
  const addVariant = (key: string, answer: string) => {
    const current = stateRef.current;
    const pc = current?.cards[key];
    if (!current || !pc) return;
    const latest = writer.card(pc.collectionId, pc.card.id) ?? pc.card;
    const word = withVariant(latest.word, answer);
    writer.restore(pc.collectionId, { ...latest, word });
    const next = { ...current, cards: { ...current.cards, [key]: { ...pc, card: { ...pc.card, word } } } };
    stateRef.current = next;
    setState(next);
    setPool((prev) => prev.map((c) => (c.id === pc.card.id ? { ...c, word } : c)));
  };

  const others = useMemo(() => pool.map((c) => c.word), [pool]);

  if (loadError) return <SessionLoadError onRetry={load} onExit={leave} />;
  if (!state) return <SessionLoading onExit={leave} />;

  const step = state.queue[Math.min(state.pos, state.queue.length - 1)];
  const item = state.cards[step.key];
  const collection = collections.get(item.collectionId);
  const voice = collection ? voiceForCollection(collection) : undefined;
  const total = Object.keys(state.cards).length;
  const done = Object.values(state.progress).filter((x) => x.done).length;
  const locale = getLanguageInfo(language).htmlLang;
  // Начал сессию — перед выходом скажем, засчитается ли она (LeaveSessionDialog)
  const leaving = leaveState("perigee", done, total - done);
  const exitStarted = () => {
    sendStarted();
    leave();
  };
  const requestExit = () => (state.pos > 0 && !outcome ? setConfirmLeave(true) : leave());

  const again = {
    again: { label: p.result.again, run: () => begin(writer.collections(), false) },
    extra: { label: p.result.extra, run: () => begin(writer.collections(), true) },
    sets: { label: p.result.toSets, run: () => navigate("/words") },
  }[outcome?.next ?? "sets"];

  // Что в сессии — в шапке: «12 на повторение · 6 новых». Раньше там прыгало название набора текущего слова
  const all = Object.values(state.cards);
  const composition = [
    all.some((c) => !c.isNew) && plural(locale, all.filter((c) => !c.isNew).length, p.due),
    all.some((c) => c.isNew) && plural(locale, all.filter((c) => c.isNew).length, p.fresh),
  ]
    .filter(Boolean)
    .join(" · ");
  const setCount = new Set(all.map((c) => c.collectionId)).size;
  const meta: StepMeta = {
    strength: memoryStrength(writer.card(item.collectionId, item.card.id) ?? item.card),
    streak,
    // Набор слова — на карточке, когда слова из нескольких наборов
    setName: setCount > 1 ? collection?.name : undefined,
    coach: coach ? p.coach : undefined,
  };

  return (
    <SessionShell
      title={p.title}
      subtitle={setId && collection ? `${collection.name} · ${composition}` : composition}
      onClose={requestExit}
      progress={state.pos / state.queue.length}
      // Лист ответов, как в тесте и флэшкартах: клетка на слово, зелёная — верно с первого раза
      bar={
        total <= SHEET_MAX ? (
          // Своя оценка во флэшкарте — синим: это не проверенный ответ
          <AnswerSheet
            marks={answerSheet(state).map((m) => (m === "right" ? "success" : m === "self" ? "info" : "danger"))}
            total={total}
            current={done}
            label={`${done} / ${total}`}
          />
        ) : undefined
      }
      meta={`${done} / ${total}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`${round}:${step.id}`}
          className="flex min-h-0 flex-1 flex-col"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.16 }}
        >
          {step.kind === "intro" && <IntroStep card={item.card} voice={voice} meta={meta} onNext={() => onAnswer(null)} />}
          {step.kind === "choice" && (
            <ChoiceStep card={item.card} pool={pool} reverse={step.reverse} meta={meta} onAnswer={(correct) => onAnswer({ kind: "choice", correct })} />
          )}
          {step.kind === "type" && (
            <TypeStep
              card={item.card}
              others={others}
              voice={voice}
              meta={meta}
              onAnswer={(result) => onAnswer({ kind: "type", result })}
              onAddVariant={(answer) => addVariant(step.key, answer)}
            />
          )}
          {step.kind === "flash" && (
            <FlashStep card={item.card} voice={voice} graded={step.graded} onRate={(level) => onAnswer({ kind: "self", level })} />
          )}
          {step.kind === "cloze" && <ClozeStep card={item.card} pool={pool} meta={meta} onAnswer={(correct) => onAnswer({ kind: "choice", correct })} />}
          {step.kind === "listen" && (
            <ListenStep card={item.card} pool={pool} voice={voice} meta={meta} onAnswer={(correct) => onAnswer({ kind: "choice", correct })} />
          )}
        </motion.div>
      </AnimatePresence>

      <PerigeeResult outcome={outcome} againLabel={again.label} onAgain={again.run} onExit={leave} />

      <LeaveSessionDialog open={confirmLeave && !outcome} done={done} total={total} answered={done} more={leaving.more ?? 0} resumable onStay={() => setConfirmLeave(false)} onLeave={exitStarted} />
    </SessionShell>
  );
}
