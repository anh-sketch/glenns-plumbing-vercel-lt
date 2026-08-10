import { Icon } from "@/components/ui/Icon";
import { Reveal } from "@/components/ui/Reveal";
import { BIZ } from "@/lib/biz";

export function HomeHero() {
  return (
    <section id="top" className="relative overflow-hidden bg-navy-deep">
      {/* Photo background + dark overlay */}
      <div
        className="absolute inset-0 hero-photo"
        style={{ backgroundImage: "url('/images/hero-pipe-leak-repair.jpg')" }}
      ></div>
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(100deg, rgba(15,28,46,.94) 0%, rgba(15,28,46,.86) 42%, rgba(21,41,63,.55) 100%)",
        }}
      ></div>
      <div
        className="absolute inset-0"
        style={{ background: "linear-gradient(0deg, rgba(15,28,46,.85) 0%, transparent 38%)" }}
      ></div>

      <div className="relative mx-auto max-w-7xl px-5 sm:px-8 pt-16 sm:pt-20 lg:pt-24 pb-16 lg:pb-24">
        <div className="max-w-2xl">
          <Reveal>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 backdrop-blur px-3.5 py-1.5">
              <span className="pulse-dot text-emerald-400 inline-flex">
                <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span>
              </span>
              {/* "24/7" is carried by the CTA and the sticky bar — not repeated here. */}
              <span className="text-[13px] font-bold text-white/90">
                Master plumber on call now
              </span>
            </div>
          </Reveal>

          <Reveal delay={80}>
            <h1 className="mt-6 font-display font-extrabold text-white leading-[1.05] text-[38px] sm:text-[50px] lg:text-[58px]">
              NYC's Licensed Master Plumber.{" "}
              <br className="hidden sm:block" />
              <span className="text-amber-soft">Same-day repairs,</span> upfront flat-rate pricing.
            </h1>
          </Reveal>

          <Reveal delay={160}>
            <p className="mt-5 text-[18px] lg:text-[19px] text-white/75 leading-relaxed max-w-xl">
              {/* The flat-rate promise is stated precisely at the price grid and on
                  every service card, so the hero no longer repeats it. */}
              No hourly meter, no surprises. Serving {BIZ.areas.slice(0, 3).join(", ")} &amp;{" "}
              {BIZ.areas[3]}.
            </p>
          </Reveal>

          <Reveal delay={240}>
            {/*
              Below lg the phone leads: solid white on the dark hero is the
              highest-contrast element in the first viewport, and the quote
              drops to a ghost button. At lg+ the order flips back — the desktop
              header already carries the phone as a blue primary button, so
              leading with it twice would only cost the form path.
            */}
            <div className="mt-8 flex flex-col sm:flex-row gap-3.5">
              <a
                href="#book"
                data-track-name="hero_quote"
                className="btn sheen order-2 lg:order-1 inline-flex items-center justify-center gap-2.5 px-7 py-4 rounded-2xl border border-white/25 bg-transparent text-white lg:border-transparent lg:bg-blue lg:shadow-lift font-bold text-[17px] hover:bg-white/10 lg:hover:bg-blue-deep"
              >
                Get a Free Quote
                <Icon name="arrow-right" className="w-5 h-5" />
              </a>
              <a
                href={BIZ.phoneHref}
                data-track-name="hero_call"
                aria-label={`Call ${BIZ.name} now at ${BIZ.phone} — available 24/7`}
                className="btn order-1 lg:order-2 inline-flex items-center justify-center gap-2.5 px-7 py-4 rounded-2xl bg-white text-navy font-bold text-[17px] shadow-lift lg:shadow-soft hover:bg-white/90"
              >
                <span className="pulse-dot inline-flex text-blue">
                  <Icon name="phone-call" className="w-5 h-5" />
                </span>
                Call 24/7
              </a>
            </div>
          </Reveal>

          {/*
            The old inline trust row lived here. At 390×844 it fell behind the
            sticky call bar, so it earned nothing above the fold — those signals
            now live in one deliberate <TrustStrip/> further down the page.
          */}
        </div>
      </div>
    </section>
  );
}
