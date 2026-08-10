import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/Icon";
import { Reveal } from "@/components/ui/Reveal";
import { BIZ } from "@/lib/biz";
import { SERVICE_DETAILS } from "@/lib/data";

/**
 * Symptom-first entry for the homepage.
 *
 * Deliberately NOT a reuse of <Problems/>: that component is typed to a single
 * ServiceDetail and renders a 3-column card grid on six service pages.
 * Generalizing it would risk all six and force a card grid here — and the
 * section directly below this one is already a card grid.
 *
 * Chips, not cards, and titles without descriptions: someone standing in water
 * at 1am scans, they do not read. Every label below is a real problem title
 * already in data.ts — resolved by lookup so this can never drift out of sync
 * with the source of truth (data.ts itself stays untouched).
 */
const PICKS: { slug: string; problem: string }[] = [
  { slug: "pipe-leak-sump-pump", problem: "Wet & flooding basement" },
  { slug: "drain-cleaning", problem: "Blocked main sewer line" },
  { slug: "pipe-leak-sump-pump", problem: "Burst & hidden pipe leaks" },
  { slug: "water-heater-installation", problem: "No or weak hot water" },
  { slug: "heating-hvac", problem: "Cold rooms & radiators" },
  { slug: "plumbing-repair", problem: "Running & weak toilets" },
];

const CHIPS = PICKS.map(({ slug, problem }) => {
  const svc = SERVICE_DETAILS.find((s) => s.slug === slug);
  const p = svc?.problems.find((x) => x.title === problem);
  return p && svc ? { title: p.title, icon: p.icon, slug: svc.slug } : null;
}).filter((c): c is { title: string; icon: string; slug: string } => c !== null);

export function Symptoms() {
  return (
    <section className="bg-mist border-b border-line">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 py-14 lg:py-16">
        <div className="lg:flex lg:items-start lg:gap-14">
          <Reveal className="lg:w-[38%] lg:shrink-0">
            <h2 className="font-display font-extrabold text-navy text-[28px] sm:text-[34px] leading-[1.1]">
              What's happening right now?
            </h2>
            {/* The generous bit: the one thing that saves a floor before we arrive. */}
            <p className="mt-4 text-[15px] text-muted leading-relaxed">
              Water spreading? Shut your main valve, then call — we'll talk you through it.
            </p>
            <a
              href={BIZ.phoneHref}
              data-track-name="symptoms_call"
              className="mt-4 inline-flex items-center gap-2 font-bold text-blue hover:text-blue-deep"
            >
              <Icon name="phone-call" className="w-[18px] h-[18px]" />
              {BIZ.phone}
            </a>
          </Reveal>

          <Reveal delay={80} className="mt-8 lg:mt-0 lg:flex-1">
            <div className="flex flex-wrap gap-2.5">
              {CHIPS.map((c) => (
                <Link
                  key={c.title}
                  to={`/services/${c.slug}`}
                  data-track-name="symptom_chip"
                  className="btn group inline-flex min-h-[44px] items-center gap-2.5 rounded-full border border-line bg-white pl-4 pr-3.5 py-2.5 text-[14.5px] font-bold text-navy shadow-soft hover:border-blue hover:text-blue focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue/20"
                >
                  <Icon name={c.icon} className="w-[18px] h-[18px] shrink-0 text-blue" />
                  {c.title}
                  <Icon
                    name="arrow-right"
                    className="w-4 h-4 shrink-0 text-navy/25 transition-transform group-hover:translate-x-0.5 group-hover:text-blue"
                  />
                </Link>
              ))}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
