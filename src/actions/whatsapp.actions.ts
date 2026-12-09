"use server"

import { revalidatePath } from "next/cache"
import mongoose from "mongoose"
import {
  DelegateModel,
  UserModel,
  WhatsAppContactModel,
  WhatsAppConversationModel,
  WhatsAppMessageModel,
  type ConversationStatus,
} from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { can, requireUser } from "@/lib/permissions"
import { logActivity } from "@/lib/activity-log"
import { publishDashboardEvent } from "@/lib/pusher"
import { isWhatsAppConfigured, sendWhatsAppText } from "@/lib/whatsapp"

type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string }

export type InboxFilter = "all" | "bot" | "human" | "closed"

export type ConversationSummary = {
  id: string
  contactName: string
  waId: string
  status: ConversationStatus
  assignedUserId: string | null
  lastMessageAt: string
  lastMessagePreview: string
  /** Whether the last message was sent by us — the list shows ticks only for ours. */
  lastMessageDirection: "in" | "out"
  lastMessageStatus: string
  lastMessageAi: boolean
  unreadCount: number
  delegateName: string | null
}

export type ThreadMessage = {
  id: string
  direction: "in" | "out"
  body: string
  aiGenerated: boolean
  senderName: string | null
  status: string
  error: string | null
  createdAt: string
}

export type ThreadView = {
  id: string
  status: ConversationStatus
  contactName: string
  waId: string
  delegateId: string | null
  delegateName: string | null
  messages: ThreadMessage[]
}

async function requireInbox(manage = false) {
  const user = await requireUser()

  if (!can(user, "inbox.view")) {
    return { ok: false as const, error: "You do not have permission to read WhatsApp conversations." }
  }

  if (manage && !can(user, "inbox.manage")) {
    return { ok: false as const, error: "You do not have permission to reply on WhatsApp." }
  }

  return { ok: true as const, user }
}

export async function listConversations(
  filter: InboxFilter = "all"
): Promise<ActionResult<{ conversations: ConversationSummary[] }>> {
  const guard = await requireInbox()
  if (!guard.ok) return guard

  await connectDB()

  const match = filter === "all" ? {} : { status: filter }
  const conversations = await WhatsAppConversationModel.find(match)
    .sort({ lastMessageAt: -1 })
    .limit(100)
    .lean()

  const contactIds = conversations.map((c) => c.contactId)
  const contacts = await WhatsAppContactModel.find({ _id: { $in: contactIds } }).lean()
  const contactById = new Map(contacts.map((c) => [String(c._id), c]))

  const delegateIds = contacts.map((c) => c.delegateId).filter(Boolean)
  const delegates = delegateIds.length
    ? await DelegateModel.find({ _id: { $in: delegateIds } }).select("fullName").lean()
    : []
  const delegateNameById = new Map(delegates.map((d) => [String(d._id), d.fullName]))

  // One pass for the whole list: the latest message per conversation, so the
  // preview can carry the tick state like WhatsApp does.
  const convoIds = conversations.map((c) => c._id)
  const latest = convoIds.length
    ? await WhatsAppMessageModel.aggregate<{
        _id: mongoose.Types.ObjectId
        direction: "in" | "out"
        status: string
        aiGenerated: boolean
      }>([
        { $match: { conversationId: { $in: convoIds } } },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: "$conversationId",
            direction: { $first: "$direction" },
            status: { $first: "$status" },
            aiGenerated: { $first: "$aiGenerated" },
          },
        },
      ])
    : []
  const latestByConvo = new Map(latest.map((row) => [String(row._id), row]))

  return {
    ok: true,
    conversations: conversations.map((c) => {
      const contact = contactById.get(String(c.contactId))
      const last = latestByConvo.get(String(c._id))
      return {
        id: String(c._id),
        contactName: contact?.name || `+${contact?.waId ?? ""}`,
        waId: contact?.waId ?? "",
        status: c.status as ConversationStatus,
        assignedUserId: c.assignedUserId ? String(c.assignedUserId) : null,
        lastMessageAt: c.lastMessageAt.toISOString(),
        lastMessagePreview: c.lastMessagePreview,
        lastMessageDirection: last?.direction ?? "in",
        lastMessageStatus: last?.status ?? "received",
        lastMessageAi: last?.aiGenerated ?? false,
        unreadCount: c.unreadCount,
        delegateName: contact?.delegateId
          ? delegateNameById.get(String(contact.delegateId)) ?? null
          : null,
      }
    }),
  }
}

export async function getThread(
  conversationId: string
): Promise<ActionResult<{ thread: ThreadView }>> {
  const guard = await requireInbox()
  if (!guard.ok) return guard

  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    return { ok: false, error: "That conversation could not be found." }
  }

  await connectDB()

  const conversation = await WhatsAppConversationModel.findById(conversationId).lean()
  if (!conversation) return { ok: false, error: "That conversation could not be found." }

  const [contact, messages] = await Promise.all([
    WhatsAppContactModel.findById(conversation.contactId).lean(),
    WhatsAppMessageModel.find({ conversationId: conversation._id })
      .sort({ createdAt: 1 })
      .limit(200)
      .lean(),
  ])

  const delegate = contact?.delegateId
    ? await DelegateModel.findById(contact.delegateId).select("fullName").lean()
    : null

  const senderIds = [
    ...new Set(messages.map((m) => m.senderUserId).filter(Boolean).map(String)),
  ]
  const senders = senderIds.length
    ? await UserModel.find({ _id: { $in: senderIds } }).select("name").lean()
    : []
  const senderNameById = new Map(senders.map((u) => [String(u._id), u.name]))

  return {
    ok: true,
    thread: {
      id: String(conversation._id),
      status: conversation.status as ConversationStatus,
      contactName: contact?.name || `+${contact?.waId ?? ""}`,
      waId: contact?.waId ?? "",
      delegateId: contact?.delegateId ? String(contact.delegateId) : null,
      delegateName: delegate?.fullName ?? null,
      messages: messages.map((m) => ({
        id: String(m._id),
        direction: m.direction,
        body: m.body,
        aiGenerated: m.aiGenerated,
        senderName: m.senderUserId ? senderNameById.get(String(m.senderUserId)) ?? null : null,
        status: m.status,
        error: m.error,
        createdAt: m.createdAt.toISOString(),
      })),
    },
  }
}

export async function markConversationRead(conversationId: string): Promise<ActionResult> {
  const guard = await requireInbox()
  if (!guard.ok) return guard

  await connectDB()
  await WhatsAppConversationModel.updateOne(
    { _id: conversationId },
    { $set: { unreadCount: 0 } }
  )
  return { ok: true }
}

export async function takeOverConversation(conversationId: string): Promise<ActionResult> {
  const guard = await requireInbox(true)
  if (!guard.ok) return guard

  await connectDB()
  const conversation = await WhatsAppConversationModel.findByIdAndUpdate(
    conversationId,
    { $set: { status: "human", assignedUserId: new mongoose.Types.ObjectId(guard.user.id) } },
    { returnDocument: "after" }
  )

  if (!conversation) return { ok: false, error: "That conversation could not be found." }

  await logActivity({
    actorUserId: guard.user.id,
    action: "whatsapp.taken_over",
    entityType: "whatsapp",
    entityId: conversationId,
  })

  await publishDashboardEvent({
    type: "whatsapp.status",
    conversationId,
    status: "human",
  })

  revalidatePath("/dashboard/inbox")
  return { ok: true }
}

export async function releaseConversationToBot(conversationId: string): Promise<ActionResult> {
  const guard = await requireInbox(true)
  if (!guard.ok) return guard

  await connectDB()
  await WhatsAppConversationModel.updateOne(
    { _id: conversationId },
    { $set: { status: "bot", assignedUserId: null } }
  )

  await publishDashboardEvent({ type: "whatsapp.status", conversationId, status: "bot" })
  revalidatePath("/dashboard/inbox")
  return { ok: true }
}

export async function closeConversation(conversationId: string): Promise<ActionResult> {
  const guard = await requireInbox(true)
  if (!guard.ok) return guard

  await connectDB()
  await WhatsAppConversationModel.updateOne(
    { _id: conversationId },
    { $set: { status: "closed" } }
  )

  await publishDashboardEvent({ type: "whatsapp.status", conversationId, status: "closed" })
  await logActivity({
    actorUserId: guard.user.id,
    action: "whatsapp.closed",
    entityType: "whatsapp",
    entityId: conversationId,
  })

  revalidatePath("/dashboard/inbox")
  return { ok: true }
}

/**
 * A staff reply. Sending is also the takeover: replying by hand must stop the
 * bot from answering over the top of you.
 */
export async function sendStaffReply(input: {
  conversationId: string
  body: string
}): Promise<ActionResult<{ messageId: string }>> {
  const guard = await requireInbox(true)
  if (!guard.ok) return guard

  const body = input.body.trim()
  if (!body) return { ok: false, error: "Type a reply first." }

  if (!isWhatsAppConfigured()) {
    return {
      ok: false,
      error: "WhatsApp is not configured on this deployment, so replies cannot be sent right now.",
    }
  }

  if (!mongoose.Types.ObjectId.isValid(input.conversationId)) {
    return { ok: false, error: "That conversation could not be found." }
  }

  await connectDB()

  const conversation = await WhatsAppConversationModel.findById(input.conversationId)
  if (!conversation) return { ok: false, error: "That conversation could not be found." }

  const contact = await WhatsAppContactModel.findById(conversation.contactId)
  if (!contact) return { ok: false, error: "That contact could not be found." }

  let waMessageId: string | null = null
  let status: "sent" | "failed" = "sent"
  let errorText: string | null = null

  try {
    waMessageId = await sendWhatsAppText(contact.waId, body)
  } catch (error) {
    status = "failed"
    errorText = error instanceof Error ? error.message : "Send failed"
  }

  const message = await WhatsAppMessageModel.create({
    conversationId: conversation._id,
    contactId: contact._id,
    direction: "out",
    body,
    waMessageId: waMessageId || null,
    senderUserId: new mongoose.Types.ObjectId(guard.user.id),
    aiGenerated: false,
    status,
    error: errorText,
  })

  await WhatsAppConversationModel.updateOne(
    { _id: conversation._id },
    {
      $set: {
        status: "human",
        assignedUserId: new mongoose.Types.ObjectId(guard.user.id),
        lastMessageAt: new Date(),
        lastMessagePreview: body.slice(0, 160),
        unreadCount: 0,
      },
    }
  )

  await publishDashboardEvent({
    type: "whatsapp.message",
    conversationId: String(conversation._id),
    direction: "out",
    preview: body.slice(0, 80),
    unreadCount: 0,
  })

  await logActivity({
    actorUserId: guard.user.id,
    action: "whatsapp.replied",
    entityType: "whatsapp",
    entityId: String(conversation._id),
    details: { status },
  })

  revalidatePath("/dashboard/inbox")

  if (status === "failed") {
    return { ok: false, error: errorText ?? "WhatsApp rejected the message." }
  }

  return { ok: true, messageId: String(message._id) }
}
