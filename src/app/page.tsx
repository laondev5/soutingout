import { SectionRenderer } from "@/components/cms/SectionRenderer"
import { SiteHeader } from "@/components/SiteHeader"
import { SiteFooter } from "@/components/SiteFooter"
import { getNavPages, getSection } from "@/lib/cms"
import { listAccommodationOptions } from "@/lib/accommodation"

// Content and bed counts both come from the database, so render per request.
// The content itself is cached and only refetched when the landing is published.
export const dynamic = "force-dynamic"

export default async function HomePage() {
  const [sections, navPages, accommodations] = await Promise.all([
    getSection("home.landing"),
    getNavPages(),
    listAccommodationOptions(),
  ])

  // The pricing cards read these live, so a price or bed count changed in the
  // dashboard shows up here without anyone touching the landing copy.
  const pricing = accommodations.map((a) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    pricePerPerson: a.pricePerPerson,
    pricingMode: a.pricingMode,
    isFree: a.isFree,
    bedsAvailable: a.bedsAvailable,
  }))

  return (
    <>
      <SiteHeader navPages={navPages} />

      <main className="flex-1 cms-canvas">
        <SectionRenderer sections={sections} asCanvas={false} context={{ pricing }} />
      </main>

      <SiteFooter />
    </>
  )
}
