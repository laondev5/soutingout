import crypto from "crypto"
import { NextResponse } from "next/server"
import { BookingModel, DelegateModel } from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { logActivity } from "@/lib/activity-log"
import { getAccommodationIntegration } from "@/lib/accommodation-crm"

export const dynamic = "force-dynamic"

/**
 * Signed booking events from the LFF Accommodation platform.
 *
 * Payload: { event, data: { code, status, ... }, sentAt }, signed with
 * HMAC-SHA256 of the raw body in `x-lff-signature`. We only act on the
 * booking code we issued, so a shared platform notifying several systems is
 * harmless. Status changes (extended, checked out, cancelled, expired) are
 * mirrored onto the delegate so both dashboards agree.
 */
export async function POST(request: Request) {
  const raw = await request.text()

  const config = await getAccommodationIntegration()

  if (config?.webhookSecret) {
    const provided = request.headers.get("x-lff-signature") ?? ""
    const expected = crypto.createHmac("sha256", config.webhookSecret).update(raw).digest("hex")

    const a = Buffer.from(provided, "utf8")
    const b = Buffer.from(expected, "utf8")
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json({ ok: false, error: "Bad signature" }, { status: 401 })
    }
  }

  let body: { event?: string; data?: { code?: string; status?: string } }
  try {
    body = JSON.parse(raw)
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }

  const code = body.data?.code
  if (!body.event || !code) {
    return NextResponse.json({ ok: false, error: "Missing event or booking code" }, { status: 400 })
  }

  await connectDB()

  const delegate = await DelegateModel.findOne({ accommodationBookingCode: code })
  if (!delegate) {
    // Not one of ours — another system on the same platform.
    return NextResponse.json({ ok: true, ignored: true })
  }

  const status =
    body.data?.status ??
    (body.event === "booking.cancelled"
      ? "cancelled"
      : body.event === "booking.expired"
        ? "expired"
        : body.event === "booking.checked_out"
          ? "checked_out"
          : delegate.accommodationBookingStatus)

  if (status !== delegate.accommodationBookingStatus) {
    delegate.accommodationBookingStatus = status ?? null
    delegate.accommodationSyncedAt = new Date()
    await delegate.save()
  }

  await BookingModel.updateOne(
    { delegateId: delegate._id, status: "confirmed" },
    { $set: { externalCode: code, externalStatus: status ?? null } }
  )

  await logActivity({
    action: `accommodation.webhook.${body.event}`,
    entityType: "delegate",
    entityId: String(delegate._id),
    details: { code, status },
  })

  return NextResponse.json({ ok: true })
}
