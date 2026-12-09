import mongoose from "mongoose"
import { AccommodationModel, BookingModel, type AccommodationGenderPolicy } from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import type { PartyGenderSplit } from "@/lib/pricing"

export type AccommodationOption = {
  id: string
  name: string
  description: string
  codePrefix: string
  pricePerPerson: number
  pricingMode: "per_person" | "flat"
  capacityPerUnit: number
  isFree: boolean
  genderPolicy: AccommodationGenderPolicy
  totalBeds: number
  bedsTaken: number
  bedsAvailable: number
  /**
   * Beds a man (or a woman) can still take in a room that stays single-sex.
   * Equal to bedsAvailable on private tiers; on a shared tier it is what makes
   * a women's room invisible to men, and vice versa.
   */
  maleBedsAvailable: number
  femaleBedsAvailable: number
  images: { url: string }[]
}

type BedBooking = {
  status: string
  beds?: number | null
  bedsMale?: number | null
  bedsFemale?: number | null
}

export type BedAvailability = {
  bedsAvailable: number
  maleBedsAvailable: number
  femaleBedsAvailable: number
}

const floor0 = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0)

/**
 * Beds "taken" counts confirmed reservations plus bookings still held by
 * unpaid registrations. Counting held bookings is what stops a popular tier
 * being promised to more people than it can hold while payments clear.
 *
 * For a tier mirrored from the LFF Accommodation platform, its last known
 * unit count already includes every booking made anywhere on that platform
 * (including the ones we pushed), so it is compared against — not added to —
 * our confirmed reservations. Unpaid local holds still stack on top.
 */
export function bedsTakenFor(
  accommodation: {
    source?: string | null
    bedsReserved?: number | null
    capacityPerUnit?: number | null
    externalTotalUnits?: number | null
    externalUnitsLeft?: number | null
  },
  heldBeds: number
) {
  const confirmed = accommodation.bedsReserved ?? 0

  if (
    accommodation.source === "accommodation_crm" &&
    typeof accommodation.externalTotalUnits === "number" &&
    typeof accommodation.externalUnitsLeft === "number"
  ) {
    const unitsTaken = Math.max(0, accommodation.externalTotalUnits - accommodation.externalUnitsLeft)
    const platformBeds = unitsTaken * (accommodation.capacityPerUnit ?? 1)
    return Math.max(platformBeds, confirmed) + heldBeds
  }

  return confirmed + heldBeds
}

/**
 * Rooms, not beds, are the scarce thing on a shared tier — and a room may
 * never hold both men and women unless they registered as one party (a couple
 * or a family), which keeps its rooms to itself. Returns the same shape the
 * accommodation platform uses for its availability service.
 */
function roomStats(bookings: BedBooking[], capacity: number) {
  const cap = Math.max(1, capacity)
  let beds = 0
  let exclusiveRooms = 0
  let maleBeds = 0
  let femaleBeds = 0

  for (const booking of bookings) {
    beds += floor0(Number(booking.beds ?? 0))
    const male = floor0(Number(booking.bedsMale ?? 0))
    const female = floor0(Number(booking.bedsFemale ?? 0))

    if (male + female === 0) {
      // Booking made before genders were recorded: treat the whole unit as
      // taken. Conservative, but it can never seat a woman in a men's room.
      exclusiveRooms += 1
      continue
    }

    if (male > 0 && female > 0) {
      // One party of both genders (a couple or a family) keeps its own rooms.
      exclusiveRooms += Math.ceil((male + female) / cap)
      continue
    }

    maleBeds += male
    femaleBeds += female
  }

  return { beds, exclusiveRooms, maleBeds, femaleBeds }
}

type AvailabilityShape = {
  source?: string | null
  totalBeds: number
  bedsReserved?: number | null
  capacityPerUnit?: number | null
  genderPolicy?: AccommodationGenderPolicy | null
  externalTotalUnits?: number | null
  externalUnitsLeft?: number | null
  externalMaleBedsLeft?: number | null
  externalFemaleBedsLeft?: number | null
}

/**
 * Availability for a tier, given the bookings that consume it.
 *
 * Local tiers are packed here exactly as the accommodation platform packs its
 * rooms; mirrored tiers use the platform's own last-known per-gender numbers,
 * minus holds that have not been pushed there yet.
 */
export function availabilityOf(accommodation: AvailabilityShape, bookings: BedBooking[]): BedAvailability {
  const capacity = Math.max(1, accommodation.capacityPerUnit ?? 1)
  const policy = accommodation.genderPolicy ?? "mixed"

  let bedsAvailable: number
  let maleBedsAvailable: number
  let femaleBedsAvailable: number

  if (accommodation.source === "accommodation_crm" && accommodation.externalTotalUnits != null) {
    const totalUnits = floor0(accommodation.externalTotalUnits)
    const unitsLeft = floor0(accommodation.externalUnitsLeft ?? 0)
    const heldBeds = bookings.reduce((sum, booking) => sum + floor0(Number(booking.beds ?? 0)), 0)
    const heldMale = bookings.reduce((sum, booking) => sum + floor0(Number(booking.bedsMale ?? 0)), 0)
    const heldFemale = bookings.reduce((sum, booking) => sum + floor0(Number(booking.bedsFemale ?? 0)), 0)

    bedsAvailable = Math.max(
      0,
      totalUnits * capacity - bedsTakenFor(accommodation, heldBeds)
    )

    // A platform that predates gender data reports only totals; in that case
    // the honest pool for either gender is whatever is left overall.
    const malePool = accommodation.externalMaleBedsLeft ?? unitsLeft * capacity
    const femalePool = accommodation.externalFemaleBedsLeft ?? unitsLeft * capacity
    maleBedsAvailable = Math.max(0, malePool - heldMale)
    femaleBedsAvailable = Math.max(0, femalePool - heldFemale)
  } else {
    const stats = roomStats(bookings, capacity)
    const units =
      capacity > 1 ? Math.floor(floor0(accommodation.totalBeds) / capacity) : floor0(accommodation.totalBeds)

    bedsAvailable = Math.max(0, floor0(accommodation.totalBeds) - stats.beds)

    const femaleRooms = Math.ceil(stats.femaleBeds / capacity)
    const maleRooms = Math.ceil(stats.maleBeds / capacity)
    maleBedsAvailable = Math.max(
      0,
      (units - stats.exclusiveRooms - femaleRooms) * capacity - stats.maleBeds
    )
    femaleBedsAvailable = Math.max(
      0,
      (units - stats.exclusiveRooms - maleRooms) * capacity - stats.femaleBeds
    )
  }

  if (policy === "male_only") femaleBedsAvailable = 0
  if (policy === "female_only") maleBedsAvailable = 0

  return { bedsAvailable, maleBedsAvailable, femaleBedsAvailable }
}

/** Bookings that count against a tier locally: held (unpaid) ones first, then confirmed ones. */
const LOCAL_STATUSES = ["held", "confirmed"] as const
/** Only unpaid holds are still missing from the platform's own numbers. */
const MIRRORED_STATUSES = ["held"] as const

export async function listAccommodationOptions(
  options: { includeInactive?: boolean } = {}
): Promise<AccommodationOption[]> {
  await connectDB()

  const filter = options.includeInactive ? {} : { isActive: true }
  const [accommodations, bookings] = await Promise.all([
    AccommodationModel.find(filter).sort({ sortOrder: 1, name: 1 }).lean(),
    BookingModel.find({ status: { $in: LOCAL_STATUSES } })
      .select("accommodationId status beds bedsMale bedsFemale")
      .lean<({ accommodationId: mongoose.Types.ObjectId } & BedBooking)[]>(),
  ])

  const bookingsByAccommodation = new Map<string, BedBooking[]>()
  for (const booking of bookings) {
    const key = String(booking.accommodationId)
    const list = bookingsByAccommodation.get(key) ?? []
    list.push(booking)
    bookingsByAccommodation.set(key, list)
  }

  return accommodations.map((accommodation) => {
    const scoped = (bookingsByAccommodation.get(String(accommodation._id)) ?? []).filter((booking) =>
      accommodation.source === "accommodation_crm"
        ? (MIRRORED_STATUSES as readonly string[]).includes(booking.status)
        : true
    )

    const availability = availabilityOf(accommodation, scoped)

    return {
      id: String(accommodation._id),
      name: accommodation.name,
      description: accommodation.description ?? "",
      codePrefix: accommodation.codePrefix,
      pricePerPerson: accommodation.pricePerPerson,
      pricingMode: (accommodation.pricingMode ?? "per_person") as "per_person" | "flat",
      capacityPerUnit: accommodation.capacityPerUnit ?? 1,
      isFree: accommodation.isFree ?? false,
      genderPolicy: accommodation.genderPolicy ?? "mixed",
      totalBeds: accommodation.totalBeds,
      bedsTaken: Math.max(0, accommodation.totalBeds - availability.bedsAvailable),
      bedsAvailable: availability.bedsAvailable,
      maleBedsAvailable: availability.maleBedsAvailable,
      femaleBedsAvailable: availability.femaleBedsAvailable,
      images: (accommodation.images ?? []).map((image) => ({ url: image.url })),
    }
  })
}

/**
 * Availability for one tier, ignoring a delegate's own booking when they are
 * being edited (their beds are already counted as taken; a party change should
 * only be judged on the difference).
 */
export async function availabilityFor(
  accommodationId: string | mongoose.Types.ObjectId,
  options: { excludeDelegateId?: string | mongoose.Types.ObjectId } = {}
): Promise<BedAvailability> {
  await connectDB()

  const accommodation = await AccommodationModel.findById(accommodationId).lean()
  if (!accommodation) return { bedsAvailable: 0, maleBedsAvailable: 0, femaleBedsAvailable: 0 }

  const match: Record<string, unknown> = {
    accommodationId: new mongoose.Types.ObjectId(String(accommodationId)),
    status: { $in: LOCAL_STATUSES },
  }
  if (options.excludeDelegateId) {
    match.delegateId = { $ne: new mongoose.Types.ObjectId(String(options.excludeDelegateId)) }
  }

  const bookings = await BookingModel.find(match)
    .select("status beds bedsMale bedsFemale")
    .lean<BedBooking[]>()

  const scoped = accommodation.source === "accommodation_crm"
    ? bookings.filter((booking) => (MIRRORED_STATUSES as readonly string[]).includes(booking.status))
    : bookings

  return availabilityOf(accommodation, scoped)
}

/**
 * The single rule for whether a party may take a tier. Returns a message shown
 * to whoever is registering or editing, or null when the stay is fine.
 */
export function accommodationProblem(input: {
  name: string
  pricingMode: "per_person" | "flat"
  capacityPerUnit: number
  genderPolicy?: AccommodationGenderPolicy | null
  availability: BedAvailability
  split: PartyGenderSplit
  partySize: number
  bedsRequired: number
}): string | null {
  const { name, availability, split } = input
  const policy = input.genderPolicy ?? "mixed"

  if (availability.bedsAvailable < input.bedsRequired) {
    return `${name} no longer has room for ${input.bedsRequired} ${
      input.bedsRequired === 1 ? "person" : "people"
    }. Please choose another accommodation.`
  }

  // A private room or lodge is taken whole — the party is the only people in
  // it, so mixing genders inside one party is fine and no gender is needed.
  const shared = input.pricingMode === "per_person" && Math.max(1, input.capacityPerUnit) > 1

  if (policy === "male_only" && split.female > 0) {
    return `${name} is a men-only accommodation.`
  }

  if (policy === "female_only" && split.male > 0) {
    return `${name} is a women-only accommodation.`
  }

  if (!shared) return null

  if (split.unknown > 0) {
    return `${name} is shared, so we need the gender of everyone in the party to keep men's and women's rooms separate.`
  }

  if (split.male > availability.maleBedsAvailable || split.female > availability.femaleBedsAvailable) {
    const want = [
      split.male > 0 ? `${split.male} ${split.male === 1 ? "man" : "men"}` : null,
      split.female > 0 ? `${split.female} ${split.female === 1 ? "woman" : "women"}` : null,
    ]
      .filter(Boolean)
      .join(" and ")
    return `${name} cannot take ${want} without putting men and women in the same room. Please choose another accommodation.`
  }

  return null
}
