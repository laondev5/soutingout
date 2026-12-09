import { NextResponse } from "next/server"
import { after } from "next/server"
import {
  DelegateModel,
  WhatsAppContactModel,
  WhatsAppConversationModel,
  WhatsAppMessageModel,
} from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { logActivity } from "@/lib/activity-log"
import { publishDashboardEvent } from "@/lib/pusher"
import {
  generateBotReply,
  getBotSettings,
  getKnowledge,
  isLlmConfigured,
  isWhatsAppConfigured,
  normaliseNumber,
  sendWhatsAppText,
  verifyWhatsAppSignature,
} from "@/lib/whatsapp"

export const dynamic = "force-dynamic"

/** Meta's webhook verification handshake. */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const mode = url.searchParams.get("hub.mode")
  const token = url.searchParams.get("hub.verify_token")
  const challenge = url.searchParams.get("hub.challenge") ?? ""

  if (mode === "subscribe" && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new Response(challenge, { status: 200 })
  }

  return new Response("Forbidden", { status: 403 })
}

type MetaMessage = {
  from: string
  id: string
  timestamp: string
  type: string
  text?: { body: string }
  button?: { text?: string }
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } }
}

type MetaPayload = {
  entry?: {
    changes?: {
      value?: {
        contacts?: { wa_id: string; profile?: { name?: string } }[]
        messages?: MetaMessage[]
        statuses?: { id: string; status: string }[]
      }
    }[]
  }[]
}

function messageBody(message: MetaMessage) {
  if (message.type === "text") return message.text?.body?.trim() ?? ""
  if (message.type === "button") return message.button?.text ?? "[button reply]"
  if (message.type === "interactive") {
    return message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title ?? "[interactive reply]"
  }
  return `[${message.type}]`
}

async function matchDelegate(waId: string) {
  const digits = normaliseNumber(waId)
  // Meta sends country code first (234…). Try the local 0-prefixed form too,
  // since that is how most registrations store their number.
  const local = digits.startsWith("234") ? `0${digits.slice(3)}` : digits
  const variants = [...new Set([digits, `+${digits}`, local])]

  return DelegateModel.findOne({
    $or: [
      { whatsappNumber: { $in: variants } },
      { phoneNumber: { $in: variants } },
      { whatsappNumber: { $in: variants.map((v) => v.replace(/^\+/, "")) } },
      { phoneNumber: { $in: variants.map((v) => v.replace(/^\+/, "")) } },
    ],
  }).select("_id")
}

async function handleMessage(message: MetaMessage, contactName: string | undefined) {
  const waId = normaliseNumber(message.from)
  const body = messageBody(message)

  let contact = await WhatsAppContactModel.findOne({ waId })

  if (!contact) {
    const delegate = await matchDelegate(waId)
    contact = await WhatsAppContactModel.create({
      waId,
      name: contactName ?? "",
      delegateId: delegate?._id ?? null,
      lastInboundAt: new Date(),
    })
  } else {
    const patch: Record<string, unknown> = { lastInboundAt: new Date() }
    if (contactName && !contact.name) patch.name = contactName
    await WhatsAppContactModel.updateOne({ _id: contact._id }, { $set: patch })
  }

  let conversation = await WhatsAppConversationModel.findOne({
    contactId: contact._id,
    status: { $ne: "closed" },
  })

  if (!conversation) {
    conversation = await WhatsAppConversationModel.create({
      contactId: contact._id,
      status: "bot",
    })
  }

  // Meta retries on anything but a 2xx; the unique waMessageId keeps a retry
  // from producing a duplicate message or a second bot reply.
  try {
    await WhatsAppMessageModel.create({
      conversationId: conversation._id,
      contactId: contact._id,
      direction: "in",
      body,
      waMessageId: message.id,
      aiGenerated: false,
      status: "received",
    })
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return
    throw error
  }

  await WhatsAppConversationModel.updateOne(
    { _id: conversation._id },
    {
      $set: {
        lastMessageAt: new Date(),
        lastMessagePreview: body.slice(0, 160),
      },
      $inc: { unreadCount: 1 },
    }
  )

  await publishDashboardEvent({
    type: "whatsapp.message",
    conversationId: String(conversation._id),
    direction: "in",
    preview: body.slice(0, 80),
    unreadCount: (conversation.unreadCount ?? 0) + 1,
  })

  const fresh = await WhatsAppConversationModel.findById(conversation._id)

  // A human has this thread, the bot is switched off, or nobody configured an
  // LLM: leave it unread for the team rather than answering.
  if (fresh?.status !== "bot" || message.type !== "text" || !isLlmConfigured()) return

  const settings = await getBotSettings()
  if (!settings.enabled) return

  const knowledge = await getKnowledge()

  const history = await WhatsAppMessageModel.find({ conversationId: fresh._id })
    .sort({ createdAt: -1 })
    .limit(12)
    .lean()

  const chat = history
    .reverse()
    .filter((m) => m.body.trim().length > 0)
    .map((m) => ({
      role: m.direction === "in" ? ("user" as const) : ("assistant" as const),
      content: m.body,
    }))
    // Drop the message we just stored; it is appended as the current turn.
    .slice(0, -1)

  let outcome: { reply: string; handoff: boolean }
  try {
    outcome = await generateBotReply({
      settings,
      knowledge: knowledge.map((k) => ({ title: k.title, content: k.content, category: k.category })),
      history: chat,
      message: body,
    })
  } catch (error) {
    console.error("WhatsApp bot reply failed", error)
    return
  }

  let waMessageId: string | null = null
  let status: "sent" | "failed" = "sent"
  let errorText: string | null = null

  try {
    waMessageId = await sendWhatsAppText(waId, outcome.reply)
  } catch (error) {
    status = "failed"
    errorText = error instanceof Error ? error.message : "Send failed"
    console.error("WhatsApp bot send failed", error)
  }

  await WhatsAppMessageModel.create({
    conversationId: fresh._id,
    contactId: contact._id,
    direction: "out",
    body: outcome.reply,
    waMessageId: waMessageId || null,
    aiGenerated: true,
    status,
    error: errorText,
  })

  await WhatsAppConversationModel.updateOne(
    { _id: fresh._id },
    {
      $set: {
        lastMessageAt: new Date(),
        lastMessagePreview: outcome.reply.slice(0, 160),
        // The bot answering means the team has seen the question.
        unreadCount: 0,
        ...(outcome.handoff ? { status: "human" } : {}),
      },
    }
  )

  if (outcome.handoff) {
    // Let the human who picks it up know why the bot stepped aside.
    await WhatsAppMessageModel.create({
      conversationId: fresh._id,
      contactId: contact._id,
      direction: "out",
      body: settings.handoffMessage,
      aiGenerated: true,
      status: "sent",
    })

    if (waMessageId) {
      try {
        await sendWhatsAppText(waId, settings.handoffMessage)
      } catch (error) {
        console.error("WhatsApp handoff message failed", error)
      }
    }

    await logActivity({
      action: "whatsapp.bot_handoff",
      entityType: "whatsapp",
      entityId: String(fresh._id),
      details: { contact: contact.name || waId },
    })
  }
}

export async function POST(request: Request) {
  const raw = await request.text()

  if (!verifyWhatsAppSignature(raw, request.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ ok: false, error: "Bad signature" }, { status: 401 })
  }

  if (!isWhatsAppConfigured()) {
    return NextResponse.json({ ok: false, error: "WhatsApp is not configured" }, { status: 503 })
  }

  let payload: MetaPayload
  try {
    payload = JSON.parse(raw)
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }

  await connectDB()

  const messages: { message: MetaMessage; name?: string }[] = []
  const statuses: { id: string; status: string }[] = []

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value
      const name = value?.contacts?.[0]?.profile?.name
      for (const message of value?.messages ?? []) messages.push({ message, name })
      for (const status of value?.statuses ?? []) statuses.push(status)
    }
  }

  for (const status of statuses) {
    if (!["sent", "delivered", "read", "failed"].includes(status.status)) continue
    const updated = await WhatsAppMessageModel.findOneAndUpdate(
      { waMessageId: status.id },
      { $set: { status: status.status as "sent" | "delivered" | "read" | "failed" } }
    )
      .select("conversationId")
      .lean()
    // The inbox draws ticks from this status, so tell it to redraw.
    if (updated) {
      await publishDashboardEvent({
        type: "whatsapp.ticks",
        conversationId: String(updated.conversationId),
      })
    }
  }

  // Meta wants a fast 200. Do the storage and the model round-trip after it.
  for (const { message, name } of messages) {
    after(async () => {
      try {
        await handleMessage(message, name)
      } catch (error) {
        console.error("WhatsApp inbound handling failed", error)
      }
    })
  }

  return NextResponse.json({ ok: true })
}
