// Банк слов экзаменов (docs/specs/15-words-tab.md, С6): все карточки готовых наборов норвежского курса по уровням.
// Функции не понимают import.meta.glob из src/presets/index.ts (это Vite), поэтому JSON наборов импортируются
// явно — esbuild Netlify кладёт их в бандл функций экзамена. Новый набор в src/presets/nb без строки здесь
// ловит examBank.test.ts
import type { PresetFile } from "../../src/presets/levels";
import { type ExamBank, type ExamLevel, type ExamWord } from "./exam";
import nb_a1_adjectives from "../../src/presets/nb/a1/adjectives.json";
import nb_a1_city from "../../src/presets/nb/a1/city.json";
import nb_a1_clothes from "../../src/presets/nb/a1/clothes.json";
import nb_a1_food from "../../src/presets/nb/a1/food.json";
import nb_a1_greetings from "../../src/presets/nb/a1/greetings.json";
import nb_a1_health from "../../src/presets/nb/a1/health.json";
import nb_a1_home from "../../src/presets/nb/a1/home.json";
import nb_a1_leisure from "../../src/presets/nb/a1/leisure.json";
import nb_a1_numbers from "../../src/presets/nb/a1/numbers.json";
import nb_a1_people from "../../src/presets/nb/a1/people.json";
import nb_a1_shopping from "../../src/presets/nb/a1/shopping.json";
import nb_a1_small_words from "../../src/presets/nb/a1/small-words.json";
import nb_a1_time from "../../src/presets/nb/a1/time.json";
import nb_a1_verbs from "../../src/presets/nb/a1/verbs.json";
import nb_a1_weather from "../../src/presets/nb/a1/weather.json";
import nb_a1_work from "../../src/presets/nb/a1/work.json";
import nb_a2_adjectives_a2 from "../../src/presets/nb/a2/adjectives-a2.json";
import nb_a2_appearance from "../../src/presets/nb/a2/appearance.json";
import nb_a2_celebrations from "../../src/presets/nb/a2/celebrations.json";
import nb_a2_communication from "../../src/presets/nb/a2/communication.json";
import nb_a2_cooking from "../../src/presets/nb/a2/cooking.json";
import nb_a2_daily_routine from "../../src/presets/nb/a2/daily-routine.json";
import nb_a2_dates_numbers from "../../src/presets/nb/a2/dates-numbers.json";
import nb_a2_directions from "../../src/presets/nb/a2/directions.json";
import nb_a2_doctor from "../../src/presets/nb/a2/doctor.json";
import nb_a2_feelings from "../../src/presets/nb/a2/feelings.json";
import nb_a2_frequency from "../../src/presets/nb/a2/frequency.json";
import nb_a2_friends from "../../src/presets/nb/a2/friends.json";
import nb_a2_furniture from "../../src/presets/nb/a2/furniture.json";
import nb_a2_housework from "../../src/presets/nb/a2/housework.json";
import nb_a2_in_the_shop from "../../src/presets/nb/a2/in-the-shop.json";
import nb_a2_jobs from "../../src/presets/nb/a2/jobs.json";
import nb_a2_linking_words from "../../src/presets/nb/a2/linking-words.json";
import nb_a2_nature from "../../src/presets/nb/a2/nature.json";
import nb_a2_restaurant from "../../src/presets/nb/a2/restaurant.json";
import nb_a2_roads from "../../src/presets/nb/a2/roads.json";
import nb_a2_school from "../../src/presets/nb/a2/school.json";
import nb_a2_services from "../../src/presets/nb/a2/services.json";
import nb_a2_sport from "../../src/presets/nb/a2/sport.json";
import nb_a2_travel from "../../src/presets/nb/a2/travel.json";
import nb_a2_verbs_a2 from "../../src/presets/nb/a2/verbs-a2.json";
import nb_b1_abstract from "../../src/presets/nb/b1/abstract.json";
import nb_b1_adjectives_b1 from "../../src/presets/nb/b1/adjectives-b1.json";
import nb_b1_books_films from "../../src/presets/nb/b1/books-films.json";
import nb_b1_career from "../../src/presets/nb/b1/career.json";
import nb_b1_city_life from "../../src/presets/nb/b1/city-life.json";
import nb_b1_complaints from "../../src/presets/nb/b1/complaints.json";
import nb_b1_connectors from "../../src/presets/nb/b1/connectors.json";
import nb_b1_culture from "../../src/presets/nb/b1/culture.json";
import nb_b1_education from "../../src/presets/nb/b1/education.json";
import nb_b1_emergencies from "../../src/presets/nb/b1/emergencies.json";
import nb_b1_environment from "../../src/presets/nb/b1/environment.json";
import nb_b1_expressions from "../../src/presets/nb/b1/expressions.json";
import nb_b1_family_life from "../../src/presets/nb/b1/family-life.json";
import nb_b1_hobbies from "../../src/presets/nb/b1/hobbies.json";
import nb_b1_housing from "../../src/presets/nb/b1/housing.json";
import nb_b1_job_search from "../../src/presets/nb/b1/job-search.json";
import nb_b1_life_in_norway from "../../src/presets/nb/b1/life-in-norway.json";
import nb_b1_lifestyle from "../../src/presets/nb/b1/lifestyle.json";
import nb_b1_media from "../../src/presets/nb/b1/media.json";
import nb_b1_money from "../../src/presets/nb/b1/money.json";
import nb_b1_nutrition from "../../src/presets/nb/b1/nutrition.json";
import nb_b1_opinions from "../../src/presets/nb/b1/opinions.json";
import nb_b1_outdoors from "../../src/presets/nb/b1/outdoors.json";
import nb_b1_paperwork from "../../src/presets/nb/b1/paperwork.json";
import nb_b1_personality from "../../src/presets/nb/b1/personality.json";
import nb_b1_relationships from "../../src/presets/nb/b1/relationships.json";
import nb_b1_science from "../../src/presets/nb/b1/science.json";
import nb_b1_society from "../../src/presets/nb/b1/society.json";
import nb_b1_technology from "../../src/presets/nb/b1/technology.json";
import nb_b1_travel_trouble from "../../src/presets/nb/b1/travel-trouble.json";
import nb_b1_verbs_b1 from "../../src/presets/nb/b1/verbs-b1.json";
import nb_b1_workplace from "../../src/presets/nb/b1/workplace.json";
import nb_b2_abstract_b2 from "../../src/presets/nb/b2/abstract-b2.json";
import nb_b2_adjectives_b2 from "../../src/presets/nb/b2/adjectives-b2.json";
import nb_b2_adverbs_b2 from "../../src/presets/nb/b2/adverbs-b2.json";
import nb_b2_argumentation from "../../src/presets/nb/b2/argumentation.json";
import nb_b2_arts from "../../src/presets/nb/b2/arts.json";
import nb_b2_behaviour from "../../src/presets/nb/b2/behaviour.json";
import nb_b2_beliefs from "../../src/presets/nb/b2/beliefs.json";
import nb_b2_business from "../../src/presets/nb/b2/business.json";
import nb_b2_climate from "../../src/presets/nb/b2/climate.json";
import nb_b2_connectors_b2 from "../../src/presets/nb/b2/connectors-b2.json";
import nb_b2_consumption from "../../src/presets/nb/b2/consumption.json";
import nb_b2_crime from "../../src/presets/nb/b2/crime.json";
import nb_b2_digital from "../../src/presets/nb/b2/digital.json";
import nb_b2_economy from "../../src/presets/nb/b2/economy.json";
import nb_b2_education_system from "../../src/presets/nb/b2/education-system.json";
import nb_b2_emotions_b2 from "../../src/presets/nb/b2/emotions-b2.json";
import nb_b2_energy from "../../src/presets/nb/b2/energy.json";
import nb_b2_equality from "../../src/presets/nb/b2/equality.json";
import nb_b2_formal from "../../src/presets/nb/b2/formal.json";
import nb_b2_healthcare from "../../src/presets/nb/b2/healthcare.json";
import nb_b2_history from "../../src/presets/nb/b2/history.json";
import nb_b2_housing_market from "../../src/presets/nb/b2/housing-market.json";
import nb_b2_idioms from "../../src/presets/nb/b2/idioms.json";
import nb_b2_international from "../../src/presets/nb/b2/international.json";
import nb_b2_landscape from "../../src/presets/nb/b2/landscape.json";
import nb_b2_language from "../../src/presets/nb/b2/language.json";
import nb_b2_law from "../../src/presets/nb/b2/law.json";
import nb_b2_media_debate from "../../src/presets/nb/b2/media-debate.json";
import nb_b2_migration from "../../src/presets/nb/b2/migration.json";
import nb_b2_particle_verbs from "../../src/presets/nb/b2/particle-verbs.json";
import nb_b2_politics from "../../src/presets/nb/b2/politics.json";
import nb_b2_prepositions from "../../src/presets/nb/b2/prepositions.json";
import nb_b2_psychology from "../../src/presets/nb/b2/psychology.json";
import nb_b2_research from "../../src/presets/nb/b2/research.json";
import nb_b2_trends from "../../src/presets/nb/b2/trends.json";
import nb_b2_urban from "../../src/presets/nb/b2/urban.json";
import nb_b2_verbs_b2_more from "../../src/presets/nb/b2/verbs-b2-more.json";
import nb_b2_verbs_b2 from "../../src/presets/nb/b2/verbs-b2.json";
import nb_b2_welfare from "../../src/presets/nb/b2/welfare.json";
import nb_b2_working_life from "../../src/presets/nb/b2/working-life.json";

type Topics = readonly (readonly [string, unknown])[];

// Тема → файл набора. Порядок неважен: экзамен берёт слова случайно
export const NB_FILES: Record<ExamLevel, Topics> = {
  a1: [
    ["adjectives", nb_a1_adjectives],
    ["city", nb_a1_city],
    ["clothes", nb_a1_clothes],
    ["food", nb_a1_food],
    ["greetings", nb_a1_greetings],
    ["health", nb_a1_health],
    ["home", nb_a1_home],
    ["leisure", nb_a1_leisure],
    ["numbers", nb_a1_numbers],
    ["people", nb_a1_people],
    ["shopping", nb_a1_shopping],
    ["small-words", nb_a1_small_words],
    ["time", nb_a1_time],
    ["verbs", nb_a1_verbs],
    ["weather", nb_a1_weather],
    ["work", nb_a1_work],
  ],
  a2: [
    ["adjectives-a2", nb_a2_adjectives_a2],
    ["appearance", nb_a2_appearance],
    ["celebrations", nb_a2_celebrations],
    ["communication", nb_a2_communication],
    ["cooking", nb_a2_cooking],
    ["daily-routine", nb_a2_daily_routine],
    ["dates-numbers", nb_a2_dates_numbers],
    ["directions", nb_a2_directions],
    ["doctor", nb_a2_doctor],
    ["feelings", nb_a2_feelings],
    ["frequency", nb_a2_frequency],
    ["friends", nb_a2_friends],
    ["furniture", nb_a2_furniture],
    ["housework", nb_a2_housework],
    ["in-the-shop", nb_a2_in_the_shop],
    ["jobs", nb_a2_jobs],
    ["linking-words", nb_a2_linking_words],
    ["nature", nb_a2_nature],
    ["restaurant", nb_a2_restaurant],
    ["roads", nb_a2_roads],
    ["school", nb_a2_school],
    ["services", nb_a2_services],
    ["sport", nb_a2_sport],
    ["travel", nb_a2_travel],
    ["verbs-a2", nb_a2_verbs_a2],
  ],
  b1: [
    ["abstract", nb_b1_abstract],
    ["adjectives-b1", nb_b1_adjectives_b1],
    ["books-films", nb_b1_books_films],
    ["career", nb_b1_career],
    ["city-life", nb_b1_city_life],
    ["complaints", nb_b1_complaints],
    ["connectors", nb_b1_connectors],
    ["culture", nb_b1_culture],
    ["education", nb_b1_education],
    ["emergencies", nb_b1_emergencies],
    ["environment", nb_b1_environment],
    ["expressions", nb_b1_expressions],
    ["family-life", nb_b1_family_life],
    ["hobbies", nb_b1_hobbies],
    ["housing", nb_b1_housing],
    ["job-search", nb_b1_job_search],
    ["life-in-norway", nb_b1_life_in_norway],
    ["lifestyle", nb_b1_lifestyle],
    ["media", nb_b1_media],
    ["money", nb_b1_money],
    ["nutrition", nb_b1_nutrition],
    ["opinions", nb_b1_opinions],
    ["outdoors", nb_b1_outdoors],
    ["paperwork", nb_b1_paperwork],
    ["personality", nb_b1_personality],
    ["relationships", nb_b1_relationships],
    ["science", nb_b1_science],
    ["society", nb_b1_society],
    ["technology", nb_b1_technology],
    ["travel-trouble", nb_b1_travel_trouble],
    ["verbs-b1", nb_b1_verbs_b1],
    ["workplace", nb_b1_workplace],
  ],
  b2: [
    ["abstract-b2", nb_b2_abstract_b2],
    ["adjectives-b2", nb_b2_adjectives_b2],
    ["adverbs-b2", nb_b2_adverbs_b2],
    ["argumentation", nb_b2_argumentation],
    ["arts", nb_b2_arts],
    ["behaviour", nb_b2_behaviour],
    ["beliefs", nb_b2_beliefs],
    ["business", nb_b2_business],
    ["climate", nb_b2_climate],
    ["connectors-b2", nb_b2_connectors_b2],
    ["consumption", nb_b2_consumption],
    ["crime", nb_b2_crime],
    ["digital", nb_b2_digital],
    ["economy", nb_b2_economy],
    ["education-system", nb_b2_education_system],
    ["emotions-b2", nb_b2_emotions_b2],
    ["energy", nb_b2_energy],
    ["equality", nb_b2_equality],
    ["formal", nb_b2_formal],
    ["healthcare", nb_b2_healthcare],
    ["history", nb_b2_history],
    ["housing-market", nb_b2_housing_market],
    ["idioms", nb_b2_idioms],
    ["international", nb_b2_international],
    ["landscape", nb_b2_landscape],
    ["language", nb_b2_language],
    ["law", nb_b2_law],
    ["media-debate", nb_b2_media_debate],
    ["migration", nb_b2_migration],
    ["particle-verbs", nb_b2_particle_verbs],
    ["politics", nb_b2_politics],
    ["prepositions", nb_b2_prepositions],
    ["psychology", nb_b2_psychology],
    ["research", nb_b2_research],
    ["trends", nb_b2_trends],
    ["urban", nb_b2_urban],
    ["verbs-b2-more", nb_b2_verbs_b2_more],
    ["verbs-b2", nb_b2_verbs_b2],
    ["welfare", nb_b2_welfare],
    ["working-life", nb_b2_working_life],
  ],};

const BANKS: Record<string, Record<ExamLevel, Topics>> = { nb: NB_FILES };

function wordsOf(topics: Topics, translation: string): ExamWord[] {
  return topics.flatMap(([topic, file]) =>
    (file as PresetFile).cards.flatMap((c) => {
      const t = c.translation[translation as keyof typeof c.translation];
      // Карточка без перевода на язык курса в вопрос не годится
      return t ? [{ key: `${topic}/${c.id}`, word: c.word, pos: c.partOfSpeech, translation: t }] : [];
    }),
  );
}

const cache = new Map<string, ExamBank>();

// Слова курса с переводом на translation; null — у курса нет экзаменов
export function examBank(course: string, translation: string): ExamBank | null {
  const files = BANKS[course];
  if (!files) return null;
  const id = `${course}:${translation}`;
  let bank = cache.get(id);
  if (!bank) {
    const words = (l: ExamLevel) => wordsOf(files[l], translation);
    bank = { a1: words("a1"), a2: words("a2"), b1: words("b1"), b2: words("b2") };
    cache.set(id, bank);
  }
  return bank;
}
