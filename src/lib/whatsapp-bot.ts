import "server-only"
import { SettingModel } from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { open, seal } from "@/lib/secret-box"

/**
 * The WhatsApp bot runs as its own service (the Meta webhook lives there).
 * The CRM talks to it through its /admin API, guarded by x-admin-key. The
 * connection is stored like the accommodation integration: URL in the clear,
 * key sealed with AUTH_SECRET. Env vars are the fallback for fresh installs.
 */
const CONNECTION_KEY = "whatsapp.bot.connection"

const DEFAULT_BASE_URL =
  process.env.BOT_BASE_URL ?? "https://sorting-bot.onrender.com"

export type BotConnection = {
  baseUrl: string
  adminKey: string
}

export type BotConnectionView = {
  baseUrl: string
  hasAdminKey: boolean
  source: "saved" | "env" | "none"
}

async function readSaved(): Promise<BotConnection | null> {
  await connectDB()
  const doc = await SettingModel.findOne({ key: CONNECTION_KEY }).lean()
  if (!doc?.value) return null

  const value = doc.value as Record<string, unknown>
  const baseUrl = String(value.baseUrl ?? "").replace(/\/+$/, "")
  const adminKey = open(String(value.adminKeyCipher ?? ""))
  if (!baseUrl || !adminKey) return null
  return { baseUrl, adminKey }
}

export async function getBotConnection(): Promise<BotConnection | null> {
  const saved = await readSaved()
  if (saved) return saved

  const adminKey = process.env.BOT_ADMIN_KEY?.trim()
  if (!adminKey) return null
  return { baseUrl: DEFAULT_BASE_URL.replace(/\/+$/, ""), adminKey }
}

export async function getBotConnectionView(): Promise<BotConnectionView> {
  const saved = await readSaved()
  if (saved) return { baseUrl: saved.baseUrl, hasAdminKey: true, source: "saved" }

  const adminKey = process.env.BOT_ADMIN_KEY?.trim()
  if (adminKey) return { baseUrl: DEFAULT_BASE_URL.replace(/\/+$/, ""), hasAdminKey: true, source: "env" }

  return { baseUrl: DEFAULT_BASE_URL.replace(/\/+$/, ""), hasAdminKey: false, source: "none" }
}

export async function saveBotConnection(input: {
  baseUrl: string
  adminKey?: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, "")

  let parsed: URL
  try {
    parsed = new URL(baseUrl)
  } catch {
    return { ok: false, error: "Enter the bot server URL, e.g. https://sorting-bot.onrender.com" }
  }
  if (!/^https?:$/.test(parsed.protocol)) {
    return { ok: false, error: "The bot URL must start with http:// or https://." }
  }

  const existing = await readSaved()
  const adminKey = input.adminKey?.trim() || existing?.adminKey || process.env.BOT_ADMIN_KEY?.trim() || ""

  if (!adminKey) {
    return { ok: false, error: "Paste the bot's ADMIN_API_KEY (it is in the bot service's environment)." }
  }

  await connectDB()
  await SettingModel.updateOne(
    { key: CONNECTION_KEY },
    { $set: { value: { baseUrl, adminKeyCipher: seal(adminKey) } } },
    { upsert: true }
  )

  return { ok: true }
}

/** Render's free tier sleeps; give the first call room to wake it up. */
const BOT_TIMEOUT_MS = 20_000

export async function botRequest<T>(
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<T> {
  const connection = await getBotConnection()
  if (!connection) {
    throw new Error(
      "The WhatsApp bot service is not connected yet. Add its URL and admin key on the Bot page."
    )
  }

  let response: Response
  try {
    response = await fetch(`${connection.baseUrl}${path}`, {
      method: init.method ?? "GET",
      headers: {
        "content-type": "application/json",
        "x-admin-key": connection.adminKey,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      signal: AbortSignal.timeout(BOT_TIMEOUT_MS),
    })
  } catch {
    throw new Error("The bot service did not answer. It may be waking up — try again in a moment.")
  }

  const payload = (await response.json().catch(() => null)) as
    | { error?: string }
    | null

  if (!response.ok) {
    throw new Error(payload?.error || `The bot service answered ${response.status}.`)
  }

  return payload as T
}

export type BotUser = {
  _id: string
  name?: string
  whatsappId?: string
  phoneNumber?: string
  onboardingState?: string
}

export type BotMessage = {
  role: "user" | "assistant" | "staff"
  content: string
  timestamp: string
  waMessageId?: string | null
  status?: "sent" | "delivered" | "read" | "failed" | null
  sender?: string | null
  error?: string | null
}

export type BotConversationSummary = {
  _id: string
  user: BotUser | null
  status: "pending" | "ongoing" | "inconclusive" | "conclusive"
  handling: "bot" | "human"
  assignedTo: string | null
  unreadCount: number
  messageCount: number
  lastMessage: {
    role: "user" | "assistant" | "staff"
    content: string
    status: string | null
    timestamp: string
  } | null
  createdAt: string
  updatedAt: string
}

export type BotConversation = {
  _id: string
  userId: BotUser | null
  whatsappId: string
  status: BotConversationSummary["status"]
  handling: "bot" | "human"
  assignedTo: string | null
  unreadCount: number
  messages: BotMessage[]
  createdAt: string
  updatedAt: string
}
