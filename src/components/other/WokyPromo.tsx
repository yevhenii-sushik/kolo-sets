import { ArrowRight } from "lucide-react";
import { useI18n } from "../../contexts/I18nContext";
import { Heading } from "../../ui";
import { DakutaLogo } from "../brand/DakutaLogo";

// «Узнать больше» во вкладке «Ещё»: сразу Woky, без промежуточной страницы (Bøy! убран — docs/Решения.md, 2026-12-22).
// Карточка нарисована в стиле самого Woky (woky.dakuta.dev): бумага в клетку, скотч, наклонённые карточки глав,
// засечки и кнопка с жёсткой тенью. Его цвета — в BRAND_HEX (scripts/check-design.mjs), шрифт — токен font-woky.
// Тема Kolo на карточку не влияет: это кусочек чужого бренда, как кнопка Google

// Клетка тетради Woky: линии его синего с прозрачностью 7%, шаг 28px
const PAPER = {
  backgroundImage:
    "linear-gradient(rgba(47, 94, 158, 0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(47, 94, 158, 0.07) 1px, transparent 1px)",
  backgroundSize: "28px 28px",
};

// Первые три главы учебника — как на главной Woky: слово-пример, название по-норвежски
const CHAPTERS = [
  { n: 1, word: "hus", name: "Substantiv", tile: "bg-[#2F5E9E] text-[#F6EFDD] -rotate-6 translate-y-1" },
  { n: 2, word: "jeg", name: "Pronomen", tile: "bg-[#A5BF98] text-[#1B1A17] rotate-2 -translate-y-2" },
  { n: 3, word: "stor", name: "Adjektiv", tile: "bg-[#EDC945] text-[#1B1A17] rotate-6" },
];

export function WokyPromo() {
  const { t } = useI18n();
  const p = t.explore.promo;
  const w = t.explore.woky;

  return (
    <section className="grid content-start gap-3">
      <Heading size={4} as="h2" className="px-1 text-muted">
        {p.title}
      </Heading>
      <a
        href="https://woky.dakuta.dev"
        target="_blank"
        rel="noopener noreferrer"
        style={PAPER}
        className="group relative grid gap-7 rounded-lg border border-[#E2D6BC] bg-[#F4EDDC] px-6 pb-7 pt-9 text-[#1B1A17] shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:grid-cols-[1fr_auto] sm:gap-x-10 sm:px-10 sm:pb-9 sm:pt-11"
      >
        {/* Полоска скотча сверху — как у карточек на сайте Woky */}
        <span aria-hidden className="absolute left-1/2 top-0 h-6 w-24 -translate-x-1/2 -translate-y-1/2 -rotate-2 bg-[#FFFBF2]/85 shadow-xs" />

        <div className="grid justify-items-start gap-3">
          <img src="/brand/woky-logo.webp" alt="Woky" width={930} height={353} className="h-10 w-auto -rotate-2" />
          <p className="font-woky text-2xl font-bold leading-tight sm:text-3xl">{w.category}</p>
          <p className="max-w-sm text-sm leading-relaxed text-[#4A453C]">{w.tagline}</p>
          <p className="-rotate-1 font-woky text-base italic text-[#C23E63]">{w.free}</p>
        </div>

        {/* Справа на широком экране, между текстом и кнопкой — на телефоне */}
        <div aria-hidden className="grid justify-items-center gap-4 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:self-center">
          <div className="flex items-end pl-3">
            {CHAPTERS.map((c) => (
              <span
                key={c.n}
                className={`-ml-3 grid h-32 w-24 content-between rounded-sm p-3 shadow-md transition-transform duration-300 group-hover:-translate-y-1 sm:h-36 sm:w-28 ${c.tile}`}
              >
                <span className="text-2xs font-bold uppercase tracking-wider opacity-75">Kapittel {c.n}</span>
                <span className="grid gap-1">
                  <span className="font-woky text-3xl font-bold leading-none sm:text-4xl">{c.word}</span>
                  <span className="font-woky text-2xs font-bold sm:text-xs">{c.name}</span>
                </span>
              </span>
            ))}
          </div>
          <span className="text-xs font-semibold text-[#4A453C]">{w.stats}</span>
        </div>

        <span className="inline-flex h-11 items-center gap-2 justify-self-start rounded-xl border-2 border-[#1B1A17] bg-[#2F5E9E] px-5 text-sm font-semibold text-[#F6EFDD] shadow-[0_4px_0_#1B1A17] transition-[translate,box-shadow,gap] group-hover:-translate-y-0.5 group-hover:gap-3 group-hover:shadow-[0_6px_0_#1B1A17] group-active:translate-y-1 group-active:shadow-none">
          {p.cta}
          <ArrowRight size={16} />
        </span>

        {/* Подпись студии, как в подвале Woky: «Woky by Dakuta» — название бренда, не переводится */}
        <span className="flex items-center justify-between gap-3 border-t border-dashed border-[#E2D6BC] pt-4 text-xs text-[#4A453C] sm:col-span-2">
          <span className="flex items-center gap-2">
            <DakutaLogo size={18} className="text-[#1B1A17]" />
            <span>
              Woky by <span className="font-semibold text-[#2F5E9E]">Dakuta</span>
            </span>
          </span>
          <span className="font-medium">woky.dakuta.dev</span>
        </span>
      </a>
    </section>
  );
}
