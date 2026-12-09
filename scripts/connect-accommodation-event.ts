/**
 * Plug a freshly minted LFF Accommodation event key into this CRM and mirror
 * its catalogue. The key is minted by the accommodation platform
 * (seed-sorting-out.ts prints it once), not here.
 *
 * Run:
 *   node --conditions=react-server \
 *     --env-file-if-exists=.env --env-file-if-exists=.env.local \
 *     --import tsx scripts/connect-accommodation-event.ts \
 *     --key=lff_live_... --secret=<webhookSecret> [--base=http://localhost:4000]
 *
 * `--conditions=react-server` makes `server-only` resolve to its empty stub so
 * this script can reuse the exact sync code the dashboard button runs.
 */
import { saveAccommodationIntegration, syncAccommodationsFromCrm } from "../src/lib/accommodation-crm"
import { AccommodationModel } from "../src/lib/db-models"
import { connectDB } from "../src/lib/mongoose"
import mongoose from "mongoose"

function arg(name: string) {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`))
  return hit?.slice(name.length + 3)
}

async function main() {
  const key = arg("key")
  const secret = arg("secret") ?? ""
  const baseUrl = (arg("base") ?? "http://localhost:4000").replace(/\/+$/, "")

  if (!key) {
    throw new Error("Pass the event API key: --key=lff_live_...")
  }

  const response = await fetch(`${baseUrl}/api/v1/event`, {
    headers: { "x-api-key": key },
    cache: "no-store",
  })
  const payload = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: { event: { id: string; name: string; startDate: string; endDate: string }; accommodations: { name: string }[] }; message?: string }
    | null

  if (!response.ok || !payload?.data) {
    throw new Error(payload?.message || `The accommodation platform answered ${response.status}.`)
  }

  const { event, accommodations } = payload.data
  console.log(`Event:   ${event.name} (${event.id})  ${event.startDate} → ${event.endDate}`)
  console.log(`Open:    ${accommodations.map((row) => row.name).join(", ")}`)

  const saved = await saveAccommodationIntegration({
    baseUrl,
    apiKey: key,
    eventId: event.id,
    eventName: event.name,
    eventStartsOn: event.startDate,
    eventEndsOn: event.endDate,
    webhookSecret: secret,
    autoBook: true,
  })
  if (!saved.ok) throw new Error(saved.error)
  console.log("Integration saved (key sealed with AUTH_SECRET).")

  const result = await syncAccommodationsFromCrm()
  console.log(
    `Sync:    ${result.created} created, ${result.updated} updated, ${result.hidden} hidden (${result.nights} nights)`
  )

  await connectDB()
  const rows = await AccommodationModel.find({ isActive: true })
    .sort({ sortOrder: 1, name: 1 })
    .select("name codePrefix pricingMode capacityPerUnit totalBeds genderPolicy externalId externalUnitsLeft externalMaleBedsLeft externalFemaleBedsLeft pricePerPerson")
    .lean()

  console.log("\nLocal catalogue now:")
  for (const row of rows) {
    const linked = row.externalId ? "linked" : "local "
    console.log(
      `  ${linked} ${String(row.codePrefix).padEnd(5)} ${row.name.padEnd(28)} ` +
        `${row.pricingMode} cap ${row.capacityPerUnit} beds ${row.totalBeds} ` +
        `@ ₦${row.pricePerPerson} · ${row.genderPolicy}` +
        (row.externalId
          ? ` · units left ${row.externalUnitsLeft} · male ${row.externalMaleBedsLeft} / female ${row.externalFemaleBedsLeft}`
          : "")
    )
  }

  await mongoose.disconnect()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
