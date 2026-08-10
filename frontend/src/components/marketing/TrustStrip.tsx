import { Icon } from "@/components/ui/Icon";
import { Reveal } from "@/components/ui/Reveal";
import { BIZ } from "@/lib/biz";

/**
 * One consolidated trust strip for the homepage — replaces the scattered
 * signals that previously sat in the hero row and the four-card <Why/> grid.
 *
 * Placed directly after the price grid on purpose: doubt about a stranger's
 * invoice peaks the moment a number appears, and this is the answer to it.
 *
 * The rating renders as a bare figure with NO platform attribution — the site
 * does not claim a verified star count on any named review platform.
 */
const ITEMS = [
  { icon: "shield-check", label: "Licensed master plumber", value: `NYC Lic# ${BIZ.licenseNo}` },
  { icon: "badge-check", label: "Bonded & insured", value: "Fully covered" },
  { icon: "home", label: "NYC homes served", value: BIZ.homes },
  { icon: "star", label: "Homeowner rating", value: `${BIZ.rating}★` },
  { icon: "receipt", label: "Backed in writing", value: "12-month guarantee" },
];

export function TrustStrip() {
  return (
    // id="why" is inherited from the <Why/> section this replaced: Header still
    // renders three "Why Glenn's" links at #why / /#why, and inbound links may
    // exist. This strip is what now answers "why trust you", so the anchor
    // lands on the right content instead of nowhere.
    <section id="why" className="bg-navy">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 py-8 lg:py-9">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-5 gap-y-6">
          {ITEMS.map((it, i) => (
            <Reveal key={it.label} delay={(i % 5) * 60}>
              <div className="flex items-start gap-3">
                <Icon name={it.icon} className="mt-0.5 w-[20px] h-[20px] shrink-0 text-amber-soft" />
                <div className="leading-tight">
                  <div className="font-display font-extrabold text-white text-[15px]">
                    {it.value}
                  </div>
                  <div className="mt-1 text-[12.5px] text-white/55">{it.label}</div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
