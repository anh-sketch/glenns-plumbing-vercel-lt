import { Icon } from "@/components/ui/Icon";
import { BIZ } from "@/lib/biz";

/**
 * Sticky mobile action bar — visible below lg on every page that renders it
 * (Home, Pricing, ServiceDetail, and both emergency landing pages).
 *
 * Call is deliberately dominant: two thirds of the bar, solid blue, and the only
 * element carrying an icon. The quote path stays available but subordinate — at
 * 1am with water on the floor, a form is the wrong answer.
 *
 * Occlusion: this component is the LAST element on every page above, so the
 * spacer below reserves flow space at the very end of the document. That lets
 * the BookForm submit button, the SMS consent checkbox and the final footer
 * link all scroll fully clear of the bar without touching any page file.
 * The bar itself is `fixed`, so it never reflows content after paint.
 *
 * `call_click` fires automatically on the tel: anchor via the global handler in
 * lib/track.ts; data-track-name only distinguishes it in the data.
 */
export function MobileCallButton() {
  return (
    <>
      {/* Reserves the bar's own height (+ iOS safe area) at the end of the page. */}
      <div
        aria-hidden="true"
        className="lg:hidden"
        style={{ height: "calc(73px + env(safe-area-inset-bottom))" }}
      />

      <div
        className="lg:hidden fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-navy-deep/95 backdrop-blur supports-[backdrop-filter]:bg-navy-deep/80"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-stretch gap-2.5 px-3 py-2.5">
          <a
            href={BIZ.phoneHref}
            data-track-name="sticky_bar_call"
            aria-label={`Call ${BIZ.name} now at ${BIZ.phone} — available 24/7`}
            className="btn flex-[2] min-h-[52px] inline-flex flex-col items-center justify-center rounded-xl bg-blue px-4 py-2 leading-none text-white shadow-lift hover:bg-blue-deep active:bg-blue-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40"
          >
            <span className="inline-flex items-center gap-2 font-display text-[17px] font-extrabold">
              <span className="pulse-dot inline-flex text-white">
                <Icon name="phone-call" className="h-[19px] w-[19px]" />
              </span>
              Call now
            </span>
            <span className="mt-1 text-[11px] font-semibold text-white/75">
              24/7 · a master plumber picks up
            </span>
          </a>

          <a
            href="#book"
            data-track-name="sticky_bar_quote"
            aria-label="Get a free quote — jump to the request form"
            className="btn flex-1 min-h-[52px] inline-flex items-center justify-center rounded-xl border border-white/25 px-3 py-2 text-center font-display text-[14px] font-bold leading-tight text-white hover:bg-white/10 active:bg-white/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40"
          >
            Free quote
          </a>
        </div>
      </div>
    </>
  );
}
