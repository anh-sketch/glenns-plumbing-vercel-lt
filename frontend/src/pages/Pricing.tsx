import { BookForm } from "@/components/forms/BookForm";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { MobileCallButton } from "@/components/layout/MobileCallButton";
import { GuaranteeStrip } from "@/components/pricing/GuaranteeStrip";
import { PricingCategory } from "@/components/pricing/PricingCategory";
import { PricingIntro } from "@/components/pricing/PricingIntro";
import { RevealObserver } from "@/components/ui/RevealObserver";
import { SECTIONS } from "@/lib/data";

// Head tags for this route live in src/lib/seo.ts (see <SeoManager /> in App.tsx).
export default function Pricing() {
  return (
    <>
      <RevealObserver />
      <Header variant="pricing" />
      <main>
        <PricingIntro />
        {SECTIONS.map((section, i) => (
          <PricingCategory key={section.name} section={section} index={i} />
        ))}
        <GuaranteeStrip />
        <BookForm variant="pricing" heading="Same-day slots fill fast" source="pricing" />
      </main>
      <Footer variant="pricing" />
      <MobileCallButton />
    </>
  );
}
