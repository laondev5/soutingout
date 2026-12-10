import "server-only"
import { z } from "zod"
import {
  AccommodationModel,
  BookingModel,
  DelegateModel,
  SettingModel,
} from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { logActivity } from "@/lib/activity-log"
import { open, seal } from "@/lib/secret-box"

/**
 * Client for the LFF Accommodation (booking platform) API.
 *
 * The sorting-out CRM keeps its own accommodation rows so registration can be
 * priced and bed-counted exactly as before. Rows mirrored from the booking
 * platform carry `source: "accommodation_crm"` and stay editable here — the
 * CRM owns the name, price and details, while the platform supplies the link
 * and live availability. When a delegate's payment is confirmed, the booking
 * is pushed to the platform so its admin dashboard gets the same booking, its
 * occupancy updates, and its staff are notified.
 */

const INTEGRATION_KEY = "accommodation.integration"

export type AccommodationIntegration = {
  baseUrl: string
  /** Decrypted key. Never render this; use hasApiKey for the UI. */
  apiKey: string
  eventId: string
  eventName: string
  eventStartsOn: string
  eventEndsOn: string
  webhookSecret: string
  autoBook: boolean
  lastSyncedAt: string | null
}

export type IntegrationView = Omit<AccommodationIntegration, "apiKey" | "webhookSecret"> & {
  hasApiKey: boolean
  hasWebhookSecret: boolean
}

const integrationSchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .url("Enter the accommodation server URL, e.g. https://lff-accommodation.vercel.app"),
  apiKey: z.string().trim().optional(),
  eventId: z
    .string()
    .trim()
    .regex(/^[a-f\d]{24}$/i, "The event id is the 24-character id shown in the accommodation dashboard."),
  eventName: z.string().trim().default(""),
  eventStartsOn: z.string().trim().default(""),
  eventEndsOn: z.string().trim().default(""),
  webhookSecret: z.string().trim().optional(),
  autoBook: z.boolean().default(true),
})

export type IntegrationInput = z.input<typeof integrationSchema>

async function readRaw(): Promise<AccommodationIntegration | null> {
  await connectDB()
  const doc = await SettingModel.findOne({ key: INTEGRATION_KEY }).lean()
  if (!doc?.value) return null

  const value = doc.value as Record<string, unknown>
  return {
    baseUrl: String(value.baseUrl ?? ""),
    apiKey: open(String(value.apiKeyCipher ?? "")),
    eventId: String(value.eventId ?? ""),
    eventName: String(value.eventName ?? ""),
    eventStartsOn: String(value.eventStartsOn ?? ""),
    eventEndsOn: String(value.eventEndsOn ?? ""),
    webhookSecret: open(String(value.webhookSecretCipher ?? "")),
    autoBook: value.autoBook !== false,
    lastSyncedAt: (value.lastSyncedAt as string | undefined) ?? null,
  }
}

export async function getAccommodationIntegration(): Promise<AccommodationIntegration | null> {
  const value = await readRaw()
  return value && value.baseUrl && value.eventId ? value : null
}

export async function getIntegrationView(): Promise<IntegrationView | null> {
  const value = await readRaw()
  if (!value) return null

  const { apiKey, webhookSecret, ...rest } = value
  return {
    ...rest,
    hasApiKey: Boolean(apiKey),
    hasWebhookSecret: Boolean(webhookSecret),
  }
}

export async function saveAccommodationIntegration(
  input: IntegrationInput,
  actorUserId?: string | null
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = integrationSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the integration form." }
  }

  const existing = await readRaw()
  const apiKey = parsed.data.apiKey?.trim() || existing?.apiKey || ""
  const webhookSecret = parsed.data.webhookSecret?.trim() || existing?.webhookSecret || ""

  if (!apiKey) {
    return { ok: false, error: "Paste the API key generated for this event in the accommodation dashboard." }
  }

  await connectDB()
  await SettingModel.updateOne(
    { key: INTEGRATION_KEY },
    {
      $set: {
        value: {
          baseUrl: parsed.data.baseUrl.replace(/\/+$/, ""),
          apiKeyCipher: seal(apiKey),
          eventId: parsed.data.eventId,
          eventName: parsed.data.eventName,
          eventStartsOn: parsed.data.eventStartsOn,
          eventEndsOn: parsed.data.eventEndsOn,
          webhookSecretCipher: webhookSecret ? seal(webhookSecret) : "",
          autoBook: parsed.data.autoBook,
          lastSyncedAt: existing?.lastSyncedAt ?? null,
        },
      },
    },
    { upsert: true }
  )

  await logActivity({
    actorUserId: actorUserId ?? null,
    action: "accommodation.integration_saved",
    entityType: "setting",
    entityId: INTEGRATION_KEY,
    details: { baseUrl: parsed.data.baseUrl, eventId: parsed.data.eventId },
  })

  return { ok: true }
}

// ── HTTP ─────────────────────────────────────────────────────────────

type ExternalAccommodation = {
  id: string
  name: string
  description: string
  type: string
  capacity: number
  totalUnits: number
  unitsLeft: number
  isFull: boolean
  pricePerDay: number
  basePricePerDay: number
  amenities: string[]
  images: string[]
  genderPolicy?: "mixed" | "male_only" | "female_only"
  /** How this tier is sold: per head, or the whole unit once. */
  pricingMode?: "per_person" | "flat"
  maleBedsLeft?: number
  femaleBedsLeft?: number
}

function pricingModeFor(item: ExternalAccommodation): "per_person" | "flat" {
  if (item.pricingMode === "per_person" || item.pricingMode === "flat") return item.pricingMode
  // Without an explicit mode, a room that sleeps several people is a shared
  // dorm sold per head; a single-bed unit is private and sold whole.
  return Math.max(1, item.capacity || 1) > 1 ? "per_person" : "flat"
}

export type EventCatalog = {
  event: { id: string; name: string; startDate: string; endDate: string }
  accommodations: ExternalAccommodation[]
}

async function crmFetch<T>(
  config: AccommodationIntegration,
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<T> {
  const root = config.baseUrl.replace(/\/+$/, "")
  const base = root.endsWith("/api/v1") ? root : `${root}/api/v1`

  const response = await fetch(`${base}${path}`, {
    method: init.method ?? "GET",
    headers: {
      "x-api-key": config.apiKey,
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  })

  const payload = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: T; message?: string }
    | null

  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.message || `Accommodation server returned ${response.status}.`)
  }

  return payload?.data as T
}

/** The event this key is scoped to, with every accommodation open for it. */
export async function fetchEventCatalog(): Promise<{
  config: AccommodationIntegration
  catalog: EventCatalog
}> {
  const config = await getAccommodationIntegration()
  if (!config) throw new Error("The accommodation integration is not configured yet.")

  const catalog = await crmFetch<EventCatalog>(config, "/event")
  return { config, catalog }
}

// ── Sync ─────────────────────────────────────────────────────────────

function nightsBetween(startIso: string, endIso: string) {
  const start = new Date(startIso).getTime()
  const end = new Date(endIso).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 1
  return Math.max(1, Math.round((end - start) / 86_400_000))
}

/** A short, unique prefix for the delegate accommodation code. */
async function uniquePrefix(name: string, selfId?: string) {
  const letters = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()

  const base = (letters.slice(0, 4) || "ACC").padEnd(3, "X")

  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = attempt === 0 ? base : `${base}${attempt + 1}`.slice(0, 6)
    const clash = await AccommodationModel.findOne({
      codePrefix: candidate,
      ...(selfId ? { _id: { $ne: selfId } } : {}),
    }).select("_id")
    if (!clash) return candidate.slice(0, 6)
  }

  return `E${Date.now().toString(36).slice(-4).toUpperCase()}`
}

export type SyncResult = {
  created: number
  updated: number
  hidden: number
  eventName: string
  nights: number
}

/**
 * Mirror the event's catalogue into local accommodation rows. The platform
 * supplies the link and live availability; the catalogue itself — name, price,
 * details, photos, beds — stays under CRM control once a row exists.
 */
export async function syncAccommodationsFromCrm(actorUserId?: string | null): Promise<SyncResult> {
  const { catalog } = await fetchEventCatalog()

  await connectDB()

  const nights = nightsBetween(catalog.event.startDate, catalog.event.endDate)
  const seen: string[] = []
  let created = 0
  let updated = 0

  for (const item of catalog.accommodations) {
    seen.push(item.id)

    // Link, in order of certainty: the row we mirrored before, then a local
    // row with the same name that was seeded before the platforms were
    // joined. Adopting the local row keeps every delegate and booking that
    // already points at it.
    const existing =
      (await AccommodationModel.findOne({ externalId: item.id })) ??
      (await AccommodationModel.findOne({ name: item.name, externalId: null }))

    const pricePerPerson = Math.max(0, Math.round(item.pricePerDay * nights))
    const capacity = Math.max(1, item.capacity || 1)
    const totalUnits = Math.max(1, item.totalUnits || 1)

    // The CRM's own catalogue is authoritative once a row exists; the platform
    // supplies pricing only for rows it introduces.
    const platformPricing = {
      pricePerPerson,
      pricingMode: pricingModeFor(item),
      isFree: pricePerPerson === 0,
    }

    const inventory = {
      source: "accommodation_crm" as const,
      externalId: item.id,
      externalEventId: catalog.event.id,
      externalPricePerDay: item.pricePerDay,
      externalTotalUnits: totalUnits,
      externalUnitsLeft: item.unitsLeft,
      externalMaleBedsLeft: typeof item.maleBedsLeft === "number" ? item.maleBedsLeft : null,
      externalFemaleBedsLeft: typeof item.femaleBedsLeft === "number" ? item.femaleBedsLeft : null,
      externalSyncedAt: new Date(),
    }

    const catalogue = {
      name: item.name,
      description: item.description ?? "",
      capacityPerUnit: capacity,
      genderPolicy:
        item.genderPolicy === "male_only" || item.genderPolicy === "female_only"
          ? item.genderPolicy
          : ("mixed" as const),
      totalBeds: totalUnits * capacity,
      images: (item.images ?? [])
        .filter((url) => typeof url === "string" && url.length > 0)
        .slice(0, 5)
        .map((url) => ({ url, publicId: `external:${item.id}` })),
    }

    if (existing) {
      existing.set(inventory)
      await existing.save()
      updated++
    } else {
      await AccommodationModel.create({
        ...inventory,
        ...catalogue,
        ...platformPricing,
        codePrefix: await uniquePrefix(item.name),
        isActive: true,
        sortOrder: 0,
      })
      created++
    }
  }

  const hidden = await AccommodationModel.updateMany(
    {
      source: "accommodation_crm",
      externalEventId: catalog.event.id,
      externalId: { $nin: seen },
      isActive: true,
    },
    { $set: { isActive: false } }
  )

  const raw = await readRaw()
  if (raw) {
    await SettingModel.updateOne(
      { key: INTEGRATION_KEY },
      {
        $set: {
          "value.eventName": catalog.event.name,
          "value.eventStartsOn": catalog.event.startDate,
          "value.eventEndsOn": catalog.event.endDate,
          "value.lastSyncedAt": new Date().toISOString(),
        },
      }
    )
  }

  await logActivity({
    actorUserId: actorUserId ?? null,
    action: "accommodation.synced",
    entityType: "setting",
    entityId: INTEGRATION_KEY,
    details: { created, updated, hidden: hidden.modifiedCount, event: catalog.event.name },
  })

  return {
    created,
    updated,
    hidden: hidden.modifiedCount,
    eventName: catalog.event.name,
    nights,
  }
}

// ── Booking push ─────────────────────────────────────────────────────

export type PushResult =
  | { ok: true; code: string; status: string }
  | { ok: false; skipped: true; reason: string }
  | { ok: false; skipped: false; error: string }

type ExternalBooking = {
  id: string
  code: string
  status: string
  totalAmount: number
}

/**
 * Create the matching booking on the accommodation platform. Called once per
 * confirmed delegate; idempotent because the delegate keeps the code it got.
 */
export async function pushDelegateBooking(delegateId: string): Promise<PushResult> {
  const config = await getAccommodationIntegration()
  if (!config) return { ok: false, skipped: true, reason: "Integration is not configured." }
  if (!config.autoBook) return { ok: false, skipped: true, reason: "Automatic booking is switched off." }

  await connectDB()
  const delegate = await DelegateModel.findById(delegateId)
  if (!delegate) return { ok: false, skipped: true, reason: "Delegate not found." }
  if (delegate.accommodationBookingCode) {
    return { ok: true, code: delegate.accommodationBookingCode, status: delegate.accommodationBookingStatus ?? "active" }
  }

  const accommodation = delegate.accommodationId
    ? await AccommodationModel.findById(delegate.accommodationId)
    : null

  if (!accommodation || accommodation.source !== "accommodation_crm" || !accommodation.externalId) {
    return { ok: false, skipped: true, reason: "This accommodation is not managed by LFF Accommodation." }
  }

  const nights = nightsBetween(
    config.eventStartsOn || new Date().toISOString(),
    config.eventEndsOn || new Date().toISOString()
  )

  // The gender split travels with the booking so the platform can place the
  // party in single-sex rooms exactly as this CRM counted them.
  const localBooking = await BookingModel.findOne({ delegateId: delegate._id, status: "confirmed" })

  try {
    const created = await crmFetch<{ booking: ExternalBooking }>(config, "/bookings", {
      method: "POST",
      body: {
        accommodationId: accommodation.externalId,
        startDate: config.eventStartsOn || new Date().toISOString(),
        durationDays: nights,
        paymentMethod: "cash",
        visitor: {
          name: delegate.fullName,
          email: delegate.email,
          phone: delegate.phoneNumber,
          whatsapp: delegate.whatsappNumber,
          gender:
            delegate.gender === "Male" ? "male" : delegate.gender === "Female" ? "female" : undefined,
        },
        bedsMale: localBooking && localBooking.bedsMale > 0 ? localBooking.bedsMale : undefined,
        bedsFemale: localBooking && localBooking.bedsFemale > 0 ? localBooking.bedsFemale : undefined,
      },
    })

    const booking = created.booking

    delegate.accommodationBookingCode = booking.code
    delegate.accommodationBookingStatus = booking.status
    delegate.accommodationSyncedAt = new Date()
    delegate.accommodationSyncError = null
    await delegate.save()

    await BookingModel.updateOne(
      { delegateId: delegate._id, status: "confirmed" },
      { $set: { externalId: booking.id, externalCode: booking.code, externalStatus: booking.status } }
    )

    await logActivity({
      action: "accommodation.booking_pushed",
      entityType: "delegate",
      entityId: String(delegate._id),
      details: { code: booking.code, accommodation: accommodation.name },
    })

    return { ok: true, code: booking.code, status: booking.status }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error"
    delegate.accommodationSyncError = message
    delegate.accommodationSyncedAt = new Date()
    await delegate.save()

    await logActivity({
      action: "accommodation.booking_failed",
      entityType: "delegate",
      entityId: String(delegate._id),
      details: { error: message, accommodation: accommodation.name },
    })

    return { ok: false, skipped: false, error: message }
  }
}

export async function cancelExternalBooking(code: string) {
  const config = await getAccommodationIntegration()
  if (!config) throw new Error("The accommodation integration is not configured yet.")
  return crmFetch<{ status: string }>(config, `/bookings/${encodeURIComponent(code)}/cancel`, {
    method: "POST",
  })
}

export async function fetchExternalBooking(code: string) {
  const config = await getAccommodationIntegration()
  if (!config) throw new Error("The accommodation integration is not configured yet.")
  return crmFetch<Record<string, unknown>>(config, `/bookings/${encodeURIComponent(code)}`)
}
