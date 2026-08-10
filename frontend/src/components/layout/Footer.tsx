import { Link } from "react-router-dom";
import { Icon } from "@/components/ui/Icon";
import { BIZ } from "@/lib/biz";
import { SERVICE_DETAILS } from "@/lib/data";

export type FooterVariant = "home" | "pricing" | "service";

// Footer (02 §Footer): column 3 + bottom links differ per page.
export function Footer({ variant }: { variant: FooterVariant }) {
  const year = new Date().getFullYear();
  return (
    <footer className="bg-navy-deep text-white/70 border-t border-white/10">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 py-14">
        <div className="grid md:grid-cols-[1.5fr_1fr_1fr] gap-10">
          <div>
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/glenns-logo.png"
                alt="Glenn's Plumbing Services"
                className="h-[46px] w-auto object-contain"
                style={{ filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.35))" }}
              />
              <div className="leading-none">
                <div className="font-display font-extrabold text-[18px] text-white">
                  Glenn's Plumbing
                </div>
                <div className="text-[10.5px] font-bold tracking-[0.2em] text-white/45 uppercase mt-1">
                  Master Plumber · Lic# {BIZ.licenseNo}
                </div>
              </div>
            </div>
            <p className="mt-5 text-[14.5px] leading-relaxed max-w-sm">
              Honest, around-the-clock plumbing for NYC. Licensed master plumber under {BIZ.owner},
              fully insured, and trusted by {BIZ.homes} local homes.
            </p>
            <a
              href={BIZ.phoneHref}
              className="mt-5 inline-flex items-center gap-2.5 px-5 py-3 rounded-xl bg-blue text-white font-bold hover:bg-blue-deep transition-colors"
            >
              <span className="pulse-dot text-white inline-flex">
                <Icon name="phone-call" className="w-4 h-4" />
              </span>
              24/7 line · {BIZ.phone}
            </a>
          </div>

          <div>
            <div className="font-display font-bold text-white text-[15px]">Visit & contact</div>
            <ul className="mt-4 space-y-3 text-[14px]">
              <li className="flex items-start gap-2.5">
                <Icon name="map-pin" className="w-[18px] h-[18px] mt-0.5 text-white/45 shrink-0" />
                <span>{BIZ.address}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Icon name="clock" className="w-[18px] h-[18px] mt-0.5 text-white/45 shrink-0" />
                <span>Open {BIZ.hours}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Icon name="mail" className="w-[18px] h-[18px] mt-0.5 text-white/45 shrink-0" />
                <a
                  href={"mailto:" + BIZ.email}
                  className="hover:text-white transition-colors break-all"
                >
                  {BIZ.email}
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <Icon name="badge-check" className="w-[18px] h-[18px] mt-0.5 text-white/45 shrink-0" />
                <span>NYC Licensed Master Plumber · Lic# {BIZ.licenseNo}</span>
              </li>
            </ul>
          </div>

          <div>
            {variant === "service" ? (
              <>
                <div className="font-display font-bold text-white text-[15px]">Services</div>
                <ul className="mt-4 space-y-2.5 text-[14px]">
                  {SERVICE_DETAILS.map((s) => (
                    <li key={s.slug}>
                      <Link
                        to={`/services/${s.slug}`}
                        className="inline-flex items-center gap-2.5 hover:text-white transition-colors"
                      >
                        <Icon name={s.icon} className="w-[16px] h-[16px] text-white/45 shrink-0" />{" "}
                        {s.nav}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <div className="font-display font-bold text-white text-[15px]">Service areas</div>
                <ul className="mt-4 space-y-2.5 text-[14px]">
                  {BIZ.areas.map((a) => (
                    <li key={a} className="flex items-center gap-2.5">
                      <Icon name="map-pin" className="w-[16px] h-[16px] text-white/45 shrink-0" />{" "}
                      {a}
                    </li>
                  ))}
                </ul>
                <a
                  href="#book"
                  className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-bold text-white hover:text-amber-soft transition-colors"
                >
                  {variant === "pricing" ? "Book a service" : "Get a free quote"}{" "}
                  <Icon name="arrow-right" className="w-4 h-4" />
                </a>
              </>
            )}
          </div>
        </div>

        {/* Emergency band. Deliberately full-width rather than a fourth column:
            these two pages are the ones people land on at 2am, and they were
            previously reachable only by typing the URL — no page on this site
            linked to them, so Google discovered them and never crawled them. */}
        <div className="mt-12 pt-7 border-t border-white/10">
          <div className="font-display font-bold text-white text-[15px]">
            Burst pipe at 2am?
          </div>
          <div className="mt-3.5 flex flex-col sm:flex-row gap-2.5">
            <Link
              to="/24-hour-plumber-nyc"
              className="group inline-flex items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-[14px] font-bold text-white hover:border-blue/50 hover:bg-white/10 transition-colors"
            >
              <Icon name="clock" className="w-[17px] h-[17px] text-amber-soft shrink-0" />
              {/* Boroughs are derived from BIZ.areas, never written out by hand — a
                  hardcoded borough count is exactly what shipped the wrong number
                  to production and sat on the live homepage. */}
              24-hour emergency plumber in {BIZ.areas.slice(0, 3).join(", ")} &amp;{" "}
              {BIZ.areas[3]}
              <Icon
                name="arrow-right"
                className="w-4 h-4 text-white/45 group-hover:text-white transition-colors"
              />
            </Link>
            <Link
              to="/emergency-plumber-brooklyn"
              className="group inline-flex items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-[14px] font-bold text-white hover:border-blue/50 hover:bg-white/10 transition-colors"
            >
              <Icon name="map-pin" className="w-[17px] h-[17px] text-amber-soft shrink-0" />
              Emergency plumber in Brooklyn
              <Icon
                name="arrow-right"
                className="w-4 h-4 text-white/45 group-hover:text-white transition-colors"
              />
            </Link>
          </div>
        </div>

        <div className="mt-10 pt-7 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-[13px] text-white/45">
          <div>
            © {year} {BIZ.legalName}. All rights reserved.
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            {variant === "home" ? (
              <Link to="/pricing" className="hover:text-white/80 transition-colors">
                Pricing
              </Link>
            ) : (
              <Link to="/" className="hover:text-white/80 transition-colors">
                Home
              </Link>
            )}
            <Link to="/privacy" className="hover:text-white/80 transition-colors">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-white/80 transition-colors">
              Terms &amp; Conditions
            </Link>
            <span>Lic# {BIZ.licenseNo}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
