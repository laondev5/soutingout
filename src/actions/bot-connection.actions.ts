"use server"

import { revalidatePath } from "next/cache"
import { requireRole } from "@/lib/permissions"
import { botRequest, saveBotConnection } from "@/lib/whatsapp-bot"

type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string }

export async function saveBotConnectionAction(input: {
  baseUrl: string
  adminKey?: string
}): Promise<ActionResult> {
  await requireRole("super_admin")

  const result = await saveBotConnection(input)
  if (!result.ok) return result

  revalidatePath("/dashboard/bot")
  revalidatePath("/dashboard/inbox")
  return { ok: true }
}

export async function testBotConnectionAction(): Promise<
  ActionResult<{ total: number; human: number }>
> {
  await requireRole("super_admin")

  try {
    const stats = await botRequest<{ total: number; human: number }>("/admin/stats")
    return { ok: true, total: stats.total, human: stats.human }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not reach the bot service.",
    }
  }
}
