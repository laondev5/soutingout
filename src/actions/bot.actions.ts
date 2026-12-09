"use server"

import { revalidatePath } from "next/cache"
import mongoose from "mongoose"
import { BotKnowledgeModel } from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { can, requireUser } from "@/lib/permissions"
import { logActivity } from "@/lib/activity-log"
import { saveBotSettings, type BotSettings } from "@/lib/whatsapp"
import {
  ADDITIONAL_SERVICES,
  ACCOMMODATION_SEED,
  COUNSELING_FORM_URL,
  EVENT,
  formatNaira,
} from "@/lib/constants"

type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string }

async function requireBot() {
  const user = await requireUser()

  if (!can(user, "bot.manage")) {
    return { ok: false as const, error: "Only a super admin can change the WhatsApp bot." }
  }

  return { ok: true as const, user }
}

export type KnowledgeEntry = {
  id: string
  title: string
  content: string
  category: string
  isActive: boolean
  updatedAt: string
}

export type KnowledgeInput = {
  id?: string
  title: string
  content: string
  category: string
  isActive: boolean
}

export async function listKnowledge(): Promise<ActionResult<{ entries: KnowledgeEntry[] }>> {
  const guard = await requireBot()
  if (!guard.ok) return guard

  await connectDB()
  const docs = await BotKnowledgeModel.find({}).sort({ category: 1, title: 1 }).lean()

  return {
    ok: true,
    entries: docs.map((doc) => ({
      id: String(doc._id),
      title: doc.title,
      content: doc.content,
      category: doc.category,
      isActive: doc.isActive,
      updatedAt: doc.updatedAt.toISOString(),
    })),
  }
}

export async function saveBotSettingsAction(input: BotSettings): Promise<ActionResult> {
  const guard = await requireBot()
  if (!guard.ok) return guard

  const name = input.name.trim()
  if (!name) return { ok: false, error: "Give the bot a name." }
  if (!input.personality.trim()) return { ok: false, error: "Add a personality for the bot." }
  if (!input.instructions.trim()) return { ok: false, error: "Add instructions for the bot." }

  await saveBotSettings({
    enabled: input.enabled,
    name,
    personality: input.personality.trim(),
    instructions: input.instructions.trim(),
    handoffMessage: input.handoffMessage.trim(),
  })

  await logActivity({
    actorUserId: guard.user.id,
    action: "whatsapp.bot_settings_saved",
    entityType: "setting",
    entityId: "whatsapp.bot",
    details: { enabled: input.enabled, name },
  })

  revalidatePath("/dashboard/bot")
  return { ok: true }
}

export async function saveKnowledgeEntry(input: KnowledgeInput): Promise<ActionResult<{ id: string }>> {
  const guard = await requireBot()
  if (!guard.ok) return guard

  const title = input.title.trim()
  const content = input.content.trim()
  const category = input.category.trim() || "General"

  if (!title) return { ok: false, error: "Give this entry a title." }
  if (!content) return { ok: false, error: "Add what the bot should know." }

  await connectDB()

  if (input.id) {
    if (!mongoose.Types.ObjectId.isValid(input.id)) {
      return { ok: false, error: "That entry could not be found." }
    }

    const updated = await BotKnowledgeModel.findByIdAndUpdate(
      input.id,
      {
        $set: {
          title,
          content,
          category,
          isActive: input.isActive,
          updatedByUserId: guard.user.id,
        },
      },
      { returnDocument: "after" }
    )

    if (!updated) return { ok: false, error: "That entry could not be found." }

    await logActivity({
      actorUserId: guard.user.id,
      action: "whatsapp.knowledge_updated",
      entityType: "setting",
      entityId: input.id,
      details: { title },
    })

    revalidatePath("/dashboard/bot")
    return { ok: true, id: input.id }
  }

  const created = await BotKnowledgeModel.create({
    title,
    content,
    category,
    isActive: input.isActive,
    updatedByUserId: guard.user.id,
  })

  await logActivity({
    actorUserId: guard.user.id,
    action: "whatsapp.knowledge_created",
    entityType: "setting",
    entityId: String(created._id),
    details: { title },
  })

  revalidatePath("/dashboard/bot")
  return { ok: true, id: String(created._id) }
}

export async function deleteKnowledgeEntry(id: string): Promise<ActionResult> {
  const guard = await requireBot()
  if (!guard.ok) return guard

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return { ok: false, error: "That entry could not be found." }
  }

  await connectDB()
  const deleted = await BotKnowledgeModel.findByIdAndDelete(id)
  if (!deleted) return { ok: false, error: "That entry could not be found." }

  await logActivity({
    actorUserId: guard.user.id,
    action: "whatsapp.knowledge_deleted",
    entityType: "setting",
    entityId: id,
    details: { title: deleted.title },
  })

  revalidatePath("/dashboard/bot")
  return { ok: true }
}

/**
 * Starter entries written from the event constants. They are starting points an
 * admin is expected to edit — the bot treats everything here as fact.
 */
export async function seedKnowledgeExamples(): Promise<ActionResult<{ created: number }>> {
  const guard = await requireBot()
  if (!guard.ok) return guard

  await connectDB()

  const accommodationLines = ACCOMMODATION_SEED.map(
    (tier) => `- ${tier.name}: ${tier.label}`
  ).join("\n")
  const serviceLines = ADDITIONAL_SERVICES.map(
    (service) => `- ${service.name}: ${formatNaira(service.price)}`
  ).join("\n")

  const seeds = [
    {
      title: "Dates, venue and host",
      category: "The retreat",
      content:
        `${EVENT.name} holds from ${EVENT.dateLabel} at ${EVENT.venue}. ` +
        `It is hosted by ${EVENT.host}. Registration opens at ${EVENT.startTimeLabel}.`,
    },
    {
      title: "How to register",
      category: "The retreat",
      content:
        "Registration is done on this website at the Register page. " +
        "The form asks for personal details, who you are coming with, and your accommodation choice. " +
        "You can pay online with Paystack, or by bank transfer and upload your receipt.",
    },
    {
      title: "Fees and additional services",
      category: "Payments",
      content:
        "The retreat fee depends on the accommodation you choose:\n" +
        `${accommodationLines}\n\nAdditional services:\n${serviceLines}\n` +
        "General hostels, private accommodation and the paired room are charged per person. " +
        "Stay alone, VIP lodges and the shared room for two are charged once for the unit.",
    },
    {
      title: "How to pay",
      category: "Payments",
      content:
        `You can pay online on the website during registration. For a bank transfer, pay to:\n` +
        `Account name: ${EVENT.bank.accountName}\n` +
        `Account number: ${EVENT.bank.accountNumber}\n` +
        `Bank: ${EVENT.bank.bankName}\n` +
        "After a transfer, upload the receipt on your status page and the team will confirm it.",
    },
    {
      title: "After you pay: counselling",
      category: "After registration",
      content:
        "Once your payment is confirmed you will get a congratulations page and a link to the counselling page. " +
        `The counselling page is at ${COUNSELING_FORM_URL}. ` +
        "If you choose to do it later, the link is also emailed to you.",
    },
    {
      title: "Checking your registration status",
      category: "After registration",
      content:
        "After registering you receive a private status link. Open it any time to see whether your payment " +
        "is still pending or has been confirmed, send a receipt, or continue to counselling.",
    },
    {
      title: "Support contact",
      category: "General",
      content:
        `If you need help, call or WhatsApp ${EVENT.supportPhone}. ` +
        "The team is happy to help with registration, payments and accommodation questions.",
    },
  ]

  let created = 0
  for (const seed of seeds) {
    const exists = await BotKnowledgeModel.exists({ title: seed.title })
    if (exists) continue
    await BotKnowledgeModel.create({
      ...seed,
      isActive: true,
      updatedByUserId: guard.user.id,
    })
    created += 1
  }

  if (created > 0) {
    await logActivity({
      actorUserId: guard.user.id,
      action: "whatsapp.knowledge_seeded",
      entityType: "setting",
      entityId: "whatsapp.bot",
      details: { created },
    })
    revalidatePath("/dashboard/bot")
  }

  return { ok: true, created }
}
