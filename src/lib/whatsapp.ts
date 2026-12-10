import "server-only"
import { BotKnowledgeModel, SettingModel } from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { EVENT } from "@/lib/constants"

/**
 * The bot's editable identity and knowledge. The bot service pulls these from
 * /api/bot/knowledge, so whatever an admin saves here is what WhatsApp uses.
 */

export const BOT_SETTINGS_KEY = "whatsapp.bot"

export type BotSettings = {
  enabled: boolean
  name: string
  personality: string
  instructions: string
  handoffMessage: string
}

export const DEFAULT_BOT_SETTINGS: BotSettings = {
  enabled: true,
  name: "Elicia",
  personality:
    "Warm, caring and spiritually sensitive. You speak like a real person, never like a script. You are encouraging and patient, and you represent Living Faith Foundation with humility and joy.",
  instructions:
    `You answer questions about the ${EVENT.name}, held ${EVENT.dateLabel} at ${EVENT.venue}, hosted by ${EVENT.host}.\n` +
    "Help people understand the programme and guide them to register at https://sortingout.livingfaithfoundation.org/register\n" +
    "Keep every reply short and conversational — a few lines at most, broken up for WhatsApp. Never send walls of text.\n" +
    "Never invent prices, dates, bank details or promises. If the knowledge base does not answer the question, write a warm holding reply and put [ESCALATE] on its own first line.",
  handoffMessage:
    "I'm connecting you with a member of our team who can help with that. Someone will reply here shortly.",
}

export async function getBotSettings(): Promise<BotSettings> {
  await connectDB()
  const doc = await SettingModel.findOne({ key: BOT_SETTINGS_KEY }).lean()
  const value = (doc?.value ?? {}) as Partial<BotSettings>

  return {
    enabled: value.enabled !== false,
    name: value.name?.trim() || DEFAULT_BOT_SETTINGS.name,
    personality: value.personality?.trim() || DEFAULT_BOT_SETTINGS.personality,
    instructions: value.instructions?.trim() || DEFAULT_BOT_SETTINGS.instructions,
    handoffMessage: value.handoffMessage?.trim() || DEFAULT_BOT_SETTINGS.handoffMessage,
  }
}

export async function saveBotSettings(settings: BotSettings) {
  await connectDB()
  await SettingModel.updateOne(
    { key: BOT_SETTINGS_KEY },
    { $set: { value: settings } },
    { upsert: true }
  )
}

export async function getKnowledge() {
  await connectDB()
  return BotKnowledgeModel.find({ isActive: true }).sort({ category: 1, title: 1 }).lean()
}
