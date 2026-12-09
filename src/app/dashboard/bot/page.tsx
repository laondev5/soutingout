import { requireRole } from "@/lib/permissions"
import { connectDB } from "@/lib/mongoose"
import { BotKnowledgeModel } from "@/lib/db-models"
import { getBotSettings, isLlmConfigured, isWhatsAppConfigured } from "@/lib/whatsapp"
import { BotSettingsClient } from "@/components/dashboard/BotSettingsClient"
import type { KnowledgeEntry } from "@/actions/bot.actions"

export default async function BotPage() {
  await requireRole("super_admin")

  await connectDB()
  const [settings, docs] = await Promise.all([
    getBotSettings(),
    BotKnowledgeModel.find({}).sort({ category: 1, title: 1 }).lean(),
  ])

  const entries: KnowledgeEntry[] = docs.map((doc) => ({
    id: String(doc._id),
    title: doc.title,
    content: doc.content,
    category: doc.category,
    isActive: doc.isActive,
    updatedAt: doc.updatedAt.toISOString(),
  }))

  return (
    <BotSettingsClient
      initialSettings={settings}
      initialEntries={entries}
      configured={isWhatsAppConfigured()}
      llmConfigured={isLlmConfigured()}
    />
  )
}
