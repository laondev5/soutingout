import { requireRole } from "@/lib/permissions"
import { connectDB } from "@/lib/mongoose"
import { BotKnowledgeModel } from "@/lib/db-models"
import { getBotSettings } from "@/lib/whatsapp"
import { getBotConnectionView } from "@/lib/whatsapp-bot"
import { BotSettingsClient } from "@/components/dashboard/BotSettingsClient"
import { BotConnectionPanel } from "@/components/dashboard/BotConnectionPanel"
import type { KnowledgeEntry } from "@/actions/bot.actions"

export default async function BotPage() {
  await requireRole("super_admin")

  await connectDB()
  const [settings, docs, connection] = await Promise.all([
    getBotSettings(),
    BotKnowledgeModel.find({}).sort({ category: 1, title: 1 }).lean(),
    getBotConnectionView(),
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
    <div className="space-y-6">
      <BotConnectionPanel initial={connection} />
      <BotSettingsClient
        initialSettings={settings}
        initialEntries={entries}
        connected={connection.hasAdminKey}
      />
    </div>
  )
}
