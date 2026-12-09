"use server"

import { revalidatePath } from "next/cache"
import { requireUser, can } from "@/lib/permissions"
import {
  fetchEventCatalog,
  pushDelegateBooking,
  saveAccommodationIntegration,
  syncAccommodationsFromCrm,
  type IntegrationInput,
} from "@/lib/accommodation-crm"

type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string }

async function requireManager() {
  const user = await requireUser()
  if (!can(user, "accommodations.manage")) {
    return { ok: false as const, error: "You do not have permission to manage accommodation." }
  }
  return { ok: true as const, user }
}

export async function saveAccommodationIntegrationAction(
  input: IntegrationInput
): Promise<ActionResult> {
  const guard = await requireManager()
  if (!guard.ok) return guard

  const result = await saveAccommodationIntegration(input, guard.user.id)
  if (!result.ok) return result

  revalidatePath("/dashboard/accommodations")
  return { ok: true }
}

/** Read the event catalogue without writing anything — proves the key works. */
export async function testAccommodationIntegration(): Promise<
  ActionResult<{ eventName: string; count: number; startsOn: string; endsOn: string }>
> {
  const guard = await requireManager()
  if (!guard.ok) return guard

  try {
    const { catalog } = await fetchEventCatalog()
    return {
      ok: true,
      eventName: catalog.event.name,
      count: catalog.accommodations.length,
      startsOn: catalog.event.startDate,
      endsOn: catalog.event.endDate,
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not reach the accommodation server." }
  }
}

export async function syncAccommodationFromCrm(): Promise<
  ActionResult<{ created: number; updated: number; hidden: number; eventName: string; nights: number }>
> {
  const guard = await requireManager()
  if (!guard.ok) return guard

  try {
    const result = await syncAccommodationsFromCrm(guard.user.id)
    revalidatePath("/dashboard/accommodations")
    revalidatePath("/register")
    return { ok: true, ...result }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Sync failed." }
  }
}

/** Re-attempt the push for a delegate whose booking never reached the platform. */
export async function retryDelegateAccommodationPush(
  delegateId: string
): Promise<ActionResult<{ code: string }>> {
  const guard = await requireManager()
  if (!guard.ok) return guard

  const result = await pushDelegateBooking(delegateId)

  if (result.ok) {
    revalidatePath("/dashboard/delegates")
    return { ok: true, code: result.code }
  }

  if (result.skipped) return { ok: false, error: result.reason }
  return { ok: false, error: result.error }
}
