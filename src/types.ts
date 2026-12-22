// Типы для приложения изучения слов

// Типы заданий для Quiz
export enum TaskType {
  WORD_BY_TRANSLATION = 'word_by_translation',
  TRANSLATION_BY_WORD = 'translation_by_word',
  WORD_BY_EXPLANATION = 'word_by_explanation',
  WRITE_WORD_BY_TRANSLATION = 'write_word_by_translation',
  WRITE_WORD_BY_EXPLANATION = 'write_word_by_explanation',
  LISTEN = 'listen', // услышать слово и выбрать перевод — только если есть голос для языка
}

// Оценка знания слова (для флешкарточек)
export enum KnowledgeLevel {
  DONT_KNOW = 'dont_know',      // Не знаю
  FORGOT = 'forgot',             // Забыл
  REMEMBER = 'remember',         // Помню
  KNOW = 'know'                  // Знаю
}

// Типы достижений
export enum AchievementType {
  // First steps
  FIRST_COLLECTION = 'first_collection',
  FIRST_STUDY = 'first_study',
  // Орбиты подряд
  ORBITS_2 = 'orbits_2',
  ORBITS_4 = 'orbits_4',
  ORBITS_8 = 'orbits_8',
  ORBITS_12 = 'orbits_12',
  ORBITS_26 = 'orbits_26',
  ORBITS_52 = 'orbits_52',
  // Дни подряд — больше не выдаются, остались у тех, кто успел получить (шаг 13 в 06-audit-fixes.md)
  STREAK_3 = 'streak_3',
  STREAK_7 = 'streak_7',
  STREAK_14 = 'streak_14',
  STREAK_30 = 'streak_30',
  STREAK_60 = 'streak_60',
  STREAK_100 = 'streak_100',
  // Card count milestones
  CARDS_10 = 'cards_10',
  CARDS_25 = 'cards_25',
  CARDS_50 = 'cards_50',
  CARDS_100 = 'cards_100',
  CARDS_200 = 'cards_200',
  CARDS_500 = 'cards_500',
  CARDS_1000 = 'cards_1000',
  // Flashcard sessions
  FLASHCARDS_1 = 'flashcards_1',
  FLASHCARDS_10 = 'flashcards_10',
  FLASHCARDS_50 = 'flashcards_50',
  FLASHCARDS_100 = 'flashcards_100',
  // Quiz sessions
  QUIZ_1 = 'quiz_1',
  QUIZ_10 = 'quiz_10',
  QUIZ_50 = 'quiz_50',
  QUIZ_100 = 'quiz_100',
  // Perfect quizzes
  PERFECT_QUIZ = 'perfect_quiz',
  PERFECT_QUIZZES_3 = 'perfect_quizzes_3',
  PERFECT_QUIZZES_10 = 'perfect_quizzes_10',
  // Collections
  COLLECTIONS_3 = 'collections_3',
  COLLECTIONS_5 = 'collections_5',
  // Special session-based
  NIGHT_OWL = 'night_owl',
  EARLY_BIRD = 'early_bird',
  MARATHON = 'marathon',
  SPEED_DEMON = 'speed_demon',
  ALL_KNOW = 'all_know',
  COMEBACK = 'comeback',
}

// Контекст сессии для проверки особых достижений
export interface SessionExtras {
  duration?: number;       // seconds — for MARATHON, SPEED_DEMON
  allKnow?: boolean;       // сессия Perigee без единой ошибки — для ALL_KNOW (самооценка флэшкарт не в счёт)
  quizQuestions?: number;  // question count — for SPEED_DEMON check
  quizCorrect?: number;    // верных ответов — «Скоростной демон» только при точности от 80%
  blitzAnswers?: number;   // ответов за раунд Блица — «Скоростной демон» и за игру
  blitzCorrect?: number;
  isComeback?: boolean;    // returning after 7+ day gap — for COMEBACK
  hour?: number;           // час тренировки в часовом поясе пользователя — для NIGHT_OWL / EARLY_BIRD
}

// Достижение
export interface Achievement {
  id: AchievementType;
  icon: string;
  unlockedAt?: Date;
}

// Данные для алгоритма интервального повторения (SRS)
export interface SRSData {
  easinessFactor: number;   // Коэффициент легкости (2.5 по умолчанию)
  interval: number;         // Интервал в днях
  repetitions: number;      // Количество успешных повторений
  nextReview: Date;         // Дата следующего повторения
  lastReviewed?: Date;      // Дата последнего повторения
  totalReviews?: number;    // Всего показов этой карточки
  correctReviews?: number;  // Успешных (quality >= 3)
  introducedAt?: Date;      // Первая оценка — для дневного лимита новых слов (docs/specs/perigee.md)
}

// Карточка слова
export interface Card {
  id: string;
  word: string;              // Слово на изучаемом языке
  translation: string;       // Перевод
  explanation: string;       // Объяснение на изучаемом языке
  example: string;           // Пример использования
  partOfSpeech: string;      // Часть речи
  srsData: SRSData;         // Данные для интервального повторения
  createdAt: Date;
  explanationNative?: string; // объяснение на родном языке ученика — только у готовых наборов (docs/specs/15-words-tab.md, С5); его показывает кнопка «на русском»
  presetCardId?: string;     // id карточки в готовом наборе Kolo — по нему исправляем текст, не трогая расписание (docs/specs/05-ready-sets.md)
}

// Откуда взят готовый набор Kolo: какой, какой версии и с переводом на какой язык
export interface CollectionPreset {
  id: string;      // 'nb-a1-food'
  version: number;
  lang: string;    // язык перевода — код языка интерфейса: 'ru', 'pt-BR'…
}

// Папка для группировки коллекций
export interface Folder {
  id: string;
  name: string;
  color: string; // hex or tailwind token: '#3B82F6', '#22C55E', etc.
  createdAt: Date;
  courseId?: string; // курс, к которому относится папка (docs/specs/01-courses.md)
}

// Курс — изучаемый язык: свои наборы и папки. id — код языка ('nb', 'en'…), см. src/courses/languages.ts
export interface Course {
  id: string;
  voice: string; // вариант произношения для озвучки: 'en-GB', 'pt-BR'…
  addedAt: Date;
  // Уровень, который человек назвал своим при первом входе ('a2', 'b1'…). Уровень не открывает — открывает только
  // экзамен; по нему вкладка «Наборы Kolo» подсказывает, какой экзамен сдать (docs/specs/15-words-tab.md, С7.5)
  pickedLevel?: string;
}

// Коллекция карточек
export interface Collection {
  id: string;
  name: string;
  language: string;          // Код языка для TTS (например 'en-US', 'nb-NO')
  cards: Card[];
  createdAt: Date;
  lastStudied?: Date;
  isFavorite?: boolean;      // Добавлена в избранное
  order?: number;            // Позиция для ручной сортировки
  folderId?: string;         // ID папки (undefined = без папки)
  courseId?: string;         // ID курса; у старых наборов нет — проставляется при загрузке
  preset?: CollectionPreset; // набор взят из готовых наборов Kolo
  sharedFrom?: string;        // копия набора по ссылке: id ссылки (docs/specs/07-shared-sets.md)
}

// Статистика сессии флешкарточек
export interface FlashcardStats {
  totalCards: number;
  dontKnow: number;
  forgot: number;
  remember: number;
  know: number;
  duration: number;  // В секундах
}

// Профиль пользователя
export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  // @имя — только у аккаунтов, созданных до 0.6.0 (docs/specs/11-database.md); у новых пустая строка до соцфункций
  username: string;
  createdAt: Date;
  stats: UserStats;
  achievements: AchievementType[];
  studyHistory: StudyDay[];
}

// Статистика пользователя
export interface UserStats {
  totalCards: number;
  cardsLearned: number;
  quizzesTaken: number;
  flashcardSessions: number;
  totalStudyTime: number; // В секундах
  perfectQuizzes: number;
  gamesPlayed?: number;     // раунды Блица (и старых игр) — считает сервер
}

// День изучения (для календаря активности)
export interface StudyDay {
  date: string; // YYYY-MM-DD
  sessions: number;
  cardsStudied: number;
  timeSpent: number; // В секундах
}
