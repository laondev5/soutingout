"use server"

import { DelegateModel } from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { trySendEmail } from "@/lib/email"
import { counsellingLinkEmail } from "@/lib/email-templates"
import { logActivity } from "@/lib/activity-log"

type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string }

/**
 * "Continue later" on the congratulations page. The delegate already has the
 * link in their payment-confirmation email, but someone who clicked through
 * to this page may have lost it — this sends it again on demand, addressed to
 * the email already on their registration.
 */
export async function emailCounsellingLink(token: string): Promise<ActionResult<{ email: string }>> {
  await connectDB()

  const delegate = await DelegateModel.findOne({ statusToken: token }).select(
    "fullName email lffId registrationStatus statusToken"
  )

  if (!delegate || delegate.registrationStatus !== "confirmed") {
    return { ok: false, error: "We could not find a confirmed registration for this link." }
  }

  const message = counsellingLinkEmail({
    fullName: delegate.fullName,
    lffId: delegate.lffId ?? null,
    statusToken: delegate.statusToken ?? token,
  })

  const result = await trySendEmail({ to: delegate.email, ...message })
  if (!result.sent) {
    return {
      ok: false,
      error: "We could not send the email just now. Try again, or use the button on this page to continue.",
    }
  }

  await logActivity({
    action: "delegate.counselling_link_emailed",
    entityType: "delegate",
    entityId: String(delegate._id),
    details: { email: delegate.email },
  })

  return { ok: true, email: delegate.email }
}
