import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { ArrowRight, CheckCircle2, ChevronDown, Copy, FileUp, Sparkles, Upload } from "lucide-react";
import { motion } from "framer-motion";
import { useI18n } from "../contexts/I18nContext";
import { getLanguageInfo } from "../locales/languages";
import { plural } from "../utils/plural";
import { parseImportText, type ImportedWord } from "../utils/importText";
import { IMPORT_FILE_ACCEPT, readImportFile, type ImportFileError } from "../utils/importFile";
import { buildAiPrompt, type AiPromptMode } from "../utils/aiPrompt";
import { PRESET_LEVELS, parsePresetId } from "../presets/levels";
import { starterWords } from "../data/starterWords";
import { DUR, tween } from "../design/motion";
import { Alert, Button, Field, Input, Modal, Segmented, Select, Text, Textarea, cx } from "../ui";

interface ImportCardsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (words: ImportedWord[]) => void;
  existing: readonly { word: string; translation: string }[]; // слова набора — чтобы не добавить их второй раз
  lang: string; // изучаемый язык по-человечески («норвежский») — в подсказке и в промпте для ИИ
  courseCode: string; // код курса — пример в пустом поле на изучаемом языке, правила слова в промпте
  presetId?: string; // набор из «Наборов Kolo» — уровень и тема для промпта ИИ
}

const PREVIEW = 3;
const COUNTS = [10, 20, 30, 50] as const;

// Импорт списком: по слову в строке, поля через табуляцию, «;», тире или «=» (src/utils/importText.ts).
// Пока вставляешь, окно показывает, что распознано: сколько слов, первые строки так, как их поняли,
// и строки, которые не вышло разобрать. Ноль слов — не «успех», а подсказка о формате
// (docs/specs/06-audit-fixes.md, шаг 2).
//
// Ещё два пути к тому же полю (docs/specs/15-words-tab.md, С4): промпт для ИИ (свои слова или слова на тему,
// с языком перевода, уровнем и кодами частей речи — ответ вставляется без правки) и файл (.csv, .tsv, .txt,
// свой .json-экспорт) кнопкой или перетаскиванием в окно. Файл не добавляет слова сразу — его строки
// попадают в поле, и дальше тот же предпросмотр
export default function ImportCardsModal({ isOpen, onClose, onImport, existing, lang, courseCode, presetId }: ImportCardsModalProps) {
  const { t, language } = useI18n();
  const m = t.words.editCollection.modals;
  // Пример в пустом поле — первые слова первого набора на изучаемом языке (src/data/starterWords.ts), как в окне
  // «Новое слово»: раньше в любом курсе стоял норвежский «skrive; писать; …». Для языка без готовых слов примера нет
  const starter = starterWords(courseCode, t.home.firstSteps.guides.words.starter)?.slice(0, 3);
  const placeholder = starter?.map((s) => `${s.word}; ${s.translation}`).join("\n");
  const locale = getLanguageInfo(language).htmlLang;
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);

  // ── Промпт для ИИ: уровень и тема — от готового набора, если набор оттуда; человек может их сменить
  const preset = presetId ? parsePresetId(presetId) : null;
  const presetTopic = preset ? ((t.words.ready.topics as Record<string, string>)[preset.topic] ?? "") : "";
  const [aiOpen, setAiOpen] = useState(false);
  const [mode, setMode] = useState<AiPromptMode>("words");
  const [ownWords, setOwnWords] = useState("");
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState<number>(20);
  const [level, setLevel] = useState("");
  // Набор приходит после первого кадра (окно смонтировано раньше, чем загрузился набор)
  useEffect(() => {
    setLevel(preset?.level ?? "");
    setTopic(presetTopic);
  }, [preset?.level, presetTopic]);

  // ── Файл
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<ImportFileError | null>(null);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);

  const parsed = useMemo(() => parseImportText(text, existing), [text, existing]);
  const found = parsed.words.length;
  const hasText = text.trim().length > 0;

  const copyPrompt = () => {
    const prompt = buildAiPrompt({ text: m.ai.prompt, rules: m.ai.rules, course: courseCode, lang, level, mode, words: ownWords, topic, count });
    navigator.clipboard.writeText(prompt).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => undefined,
    );
  };

  // Строки файла дописываются к тому, что уже в поле: вставленное руками не пропадает, повторы отсеет разборщик
  const loadFile = async (file: File) => {
    setReading(true);
    const res = await readImportFile(file);
    setReading(false);
    if ("error" in res) {
      setFileError(res.error);
      return;
    }
    setFileError(null);
    setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${res.text}` : res.text));
  };

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // тот же файл можно выбрать ещё раз
    if (file) void loadFile(file);
  };

  // Перетаскивание — во всё окно браузера, пока открыт импорт: файл, брошенный мимо карточки окна, иначе
  // открылся бы во вкладке вместо приложения. loadFile трогает только сеттеры состояния — подписка одна на открытие
  useEffect(() => {
    if (!isOpen) return;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false); // курсор ушёл за окно браузера
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) void loadFile(file);
    };
    document.addEventListener("dragover", over);
    document.addEventListener("dragleave", leave);
    document.addEventListener("drop", drop);
    return () => {
      document.removeEventListener("dragover", over);
      document.removeEventListener("dragleave", leave);
      document.removeEventListener("drop", drop);
      setDragging(false);
    };
  }, [isOpen]);

  return (
    <Modal open={isOpen} onClose={onClose} title={m.importTitle} size="lg">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (found === 0) return;
          onImport(parsed.words);
          setText("");
        }}
        className="relative grid gap-4"
      >
        <Text size="sm" tone="muted" className="-mt-2">
          {m.importSubtitle}
        </Text>

        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" loading={reading} onClick={() => fileRef.current?.click()} iconLeft={<FileUp size={16} />}>
              {m.file.choose}
            </Button>
            <Button
              variant="soft"
              size="sm"
              onClick={() => setAiOpen((v) => !v)}
              aria-expanded={aiOpen}
              iconLeft={<Sparkles size={16} />}
              iconRight={<ChevronDown size={16} className={cx("transition-transform", aiOpen && "rotate-180")} />}
            >
              {m.ai.open}
            </Button>
          </div>
          {/* На телефоне файл не перетащить — подсказка только для широкого экрана */}
          <p className="hidden text-xs text-faint sm:block">{m.file.dropHint}</p>
          <input ref={fileRef} type="file" accept={IMPORT_FILE_ACCEPT} className="hidden" onChange={onPick} />
        </div>

        {aiOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={tween(DUR.base)}
            className="grid gap-3 rounded-2xl border border-line p-4"
          >
            <p className="text-xs leading-relaxed text-muted">{m.ai.hint}</p>
            <Segmented
              value={mode}
              onChange={setMode}
              label={m.ai.modeLabel}
              fill
              options={[
                { id: "words", label: m.ai.modeWords },
                { id: "topic", label: m.ai.modeTopic },
              ]}
            />
            {mode === "words" ? (
              <Field label={m.ai.wordsLabel} hint={m.ai.wordsHint} htmlFor="import-ai-words">
                <Textarea
                  id="import-ai-words"
                  rows={3}
                  value={ownWords}
                  onChange={(e) => setOwnWords(e.target.value)}
                  placeholder={starter?.map((s) => s.word).join("\n")}
                  className="font-mono"
                />
              </Field>
            ) : (
              <Field label={m.ai.topicLabel} htmlFor="import-ai-topic">
                <Input id="import-ai-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={m.ai.topicPlaceholder} />
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label={m.ai.levelLabel} htmlFor="import-ai-level">
                <Select id="import-ai-level" value={level} onChange={(e) => setLevel(e.target.value)}>
                  <option value="">{m.ai.levelAny}</option>
                  {PRESET_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </Select>
              </Field>
              {mode === "topic" && (
                <Field label={m.ai.countLabel} htmlFor="import-ai-count">
                  <Select id="import-ai-count" value={count} onChange={(e) => setCount(Number(e.target.value))}>
                    {COUNTS.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
            <Button variant="inverse" fullWidth onClick={copyPrompt} iconLeft={copied ? <CheckCircle2 size={18} /> : <Copy size={18} />}>
              {copied ? m.promptCopied : m.copyPrompt}
            </Button>
          </motion.div>
        )}

        <div className="rounded-2xl bg-inset p-4">
          <code className="block break-words font-mono text-xs text-fg">{m.formatPattern}</code>
          <p className="mt-1 text-xs leading-relaxed text-muted">{m.formatHint.replace("{lang}", lang)}</p>
        </div>

        <Textarea
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          aria-label={m.importTitle}
          className="font-mono"
        />

        {fileError && <Alert tone="warning">{m.file.errors[fileError]}</Alert>}

        {/* Что распознано — сразу, пока вставляешь */}
        {hasText && (
          <div aria-live="polite" className="grid gap-3">
            {found > 0 ? (
              <>
                <p className="text-sm">
                  <span className="font-semibold text-success">{plural(locale, found, m.importFound)}</span>
                  {parsed.skipped.length > 0 && <span className="text-muted"> · {plural(locale, parsed.skipped.length, m.importSkipped)}</span>}
                  {parsed.duplicates.length > 0 && (
                    <span className="text-muted"> · {plural(locale, parsed.duplicates.length, m.importDuplicates)}</span>
                  )}
                </p>
                <div className="grid gap-1.5 rounded-2xl border border-line p-3">
                  <p className="text-xs font-semibold text-muted">{m.importPreview}</p>
                  <ul className="grid gap-1">
                    {parsed.words.slice(0, PREVIEW).map((w, i) => (
                      <li key={i} className="flex min-w-0 items-center gap-2 text-sm">
                        <span className="truncate font-semibold text-fg">{w.word}</span>
                        <ArrowRight size={14} className="shrink-0 text-faint" aria-hidden />
                        <span className="truncate text-muted">{w.translation}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : (
              <Alert tone="warning">
                {parsed.duplicates.length > 0 && parsed.skipped.length === 0 ? m.importAllDuplicates : m.importNothing}
              </Alert>
            )}
            {parsed.skipped.length > 0 && (
              <div className="grid gap-1">
                <p className="text-xs font-semibold text-muted">{m.importSkippedLines}</p>
                <ul className="grid gap-0.5">
                  {parsed.skipped.slice(0, PREVIEW).map((s) => (
                    <li key={s.line} className="flex min-w-0 gap-2 font-mono text-xs text-muted">
                      <span className="shrink-0 tabular-nums text-faint">{m.importLine.replace("{n}", String(s.line))}</span>
                      <span className="truncate">{s.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <Button type="submit" size="lg" fullWidth disabled={found === 0} iconLeft={<Upload size={18} />}>
          {found > 0 ? plural(locale, found, m.importButton) : m.importButtonIdle}
        </Button>

        {/* Файл над окном: вся форма — место, куда его бросить */}
        {dragging && (
          <div className="pointer-events-none absolute -inset-2 flex justify-center rounded-3xl border-2 border-dashed border-accent bg-accent-soft/95 p-6 text-center">
            {/* Форма длиннее экрана — подпись держится на виду */}
            <p className="sticky top-1/3 flex h-fit items-center gap-2 text-sm font-semibold text-fg">
              <FileUp size={18} className="shrink-0 text-accent" aria-hidden />
              {m.file.drop}
            </p>
          </div>
        )}
      </form>
    </Modal>
  );
}
