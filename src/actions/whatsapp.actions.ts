"use server"

import { revalidatePath } from "next/cache"
import { DelegateModel, type ConversationStatus } from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { can, requireUser } from "@/lib/permissions"
import { logActivity } from "@/lib/activity-log"
import {
  botRequest,
  type BotConversation,
  type BotConversationSummary,
} from "@/lib/whatsapp-bot"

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

function inboxStatus(conversation: { status: string; handling: string }): ConversationStatus {
  if (conversation.status === "conclusive") return "closed"
  return conversation.handling === "human" ? "human" : "bot"
}

/** 0803… and 234803… and +234803… are the same WhatsApp number. */
function phoneKey(raw: string | undefined): string {
  let digits = (raw ?? "").replace(/\D/g, "")
  if (digits.startsWith("0") && digits.length === 11) digits = `234${digits.slice(1)}`
  return digits
}

async function delegatesByPhone(waIds: string[]) {
  const keys = [...new Set(waIds.map(phoneKey).filter(Boolean))]
  const byKey = new Map<string, { id: string; name: string }>()
  if (keys.length === 0) return byKey

  await connectDB()
  const variants = keys.flatMap((key) => [key, `+${key}`, `0${key.slice(3)}`])
  const delegates = await DelegateModel.find({
    $or: [{ phoneNumber: { $in: variants } }, { whatsappNumber: { $in: variants } }],
  })
    .select("fullName phoneNumber whatsappNumber")
    .lean()

  for (const delegate of delegates) {
    const row = { id: String(delegate._id), name: delegate.fullName }
    if (delegate.phoneNumber) byKey.set(phoneKey(delegate.phoneNumber), row)
    if (delegate.whatsappNumber) byKey.set(phoneKey(delegate.whatsappNumber), row)
  }
  return byKey
}

export async function listConversations(
  filter: InboxFilter = "all"
): Promise<ActionResult<{ conversations: ConversationSummary[] }>> {
  const guard = await requireInbox()
  if (!guard.ok) return guard

  const query =
    filter === "closed" ? "?status=conclusive" : filter === "all" ? "" : `?handling=${filter}`

  try {
    const result = await botRequest<{
      conversations: BotConversationSummary[]
      total: number
    }>(`/admin/conversations?limit=100${query}`)

    const phoneIndex = await delegatesByPhone(
      result.conversations.map((conversation) => conversation.user?.whatsappId ?? "")
    )

    return {
      ok: true,
      conversations: result.conversations.map((conversation) => {
        const waId = conversation.user?.whatsappId ?? conversation.user?.phoneNumber ?? ""
        const last = conversation.lastMessage
        const delegate = phoneIndex.get(phoneKey(waId))
        return {
          id: conversation._id,
          contactName: conversation.user?.name?.trim() || `+${waId}`,
          waId,
          status: inboxStatus(conversation),
          assignedUserId: conversation.handling === "human" ? conversation.assignedTo : null,
          lastMessageAt: conversation.updatedAt,
          lastMessagePreview: last?.content ?? "",
          lastMessageDirection: last && last.role !== "user" ? "out" : "in",
          lastMessageStatus: last?.status ?? (last && last.role !== "user" ? "sent" : "received"),
          lastMessageAi: last?.role === "assistant",
          unreadCount: conversation.unreadCount ?? 0,
          delegateName: delegate?.name ?? null,
        }
      }),
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not load conversations." }
  }
}

export async function getThread(
  conversationId: string
): Promise<ActionResult<{ thread: ThreadView }>> {
  const guard = await requireInbox()
  if (!guard.ok) return guard

  try {
    const conversation = await botRequest<BotConversation>(
      `/admin/conversations/${encodeURIComponent(conversationId)}`
    )

    // Opening the thread is reading it — clear the badge without blocking.
    void botRequest(`/admin/conversations/${encodeURIComponent(conversationId)}/read`, {
      method: "POST",
    }).catch(() => undefined)

    const waId = conversation.userId?.whatsappId ?? conversation.whatsappId ?? ""
    const phoneIndex = await delegatesByPhone([waId])
    const delegate = phoneIndex.get(phoneKey(waId))

    return {
      ok: true,
      thread: {
        id: conversation._id,
        status: inboxStatus(conversation),
        contactName: conversation.userId?.name?.trim() || `+${waId}`,
        waId,
        delegateId: delegate?.id ?? null,
        delegateName: delegate?.name ?? null,
        messages: conversation.messages.map((message, index) => ({
          id: `${conversation._id}-${index}`,
          direction: message.role === "user" ? "in" : "out",
          body: message.content,
          aiGenerated: message.role === "assistant",
          senderName:
            message.role === "staff"
              ? message.sender ?? conversation.assignedTo ?? "Staff"
              : null,
          status: message.status ?? (message.role === "user" ? "received" : "sent"),
          error: message.error ?? null,
          createdAt: message.timestamp,
        })),
      },
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "That conversation could not be found.",
    }
  }
}

export async function markConversationRead(conversationId: string): Promise<ActionResult> {
  const guard = await requireInbox()
  if (!guard.ok) return guard

  try {
    await botRequest(`/admin/conversations/${encodeURIComponent(conversationId)}/read`, {
      method: "POST",
    })
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not mark it read." }
  }
}

export async function takeOverConversation(conversationId: string): Promise<ActionResult> {
  const guard = await requireInbox(true)
  if (!guard.ok) return guard

  const sender = guard.user.name?.trim() || guard.user.email || "CRM staff"

  try {
    await botRequest(`/admin/conversations/${encodeURIComponent(conversationId)}/takeover`, {
      method: "POST",
      body: { sender },
    })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not take over the chat." }
  }

  await logActivity({
    actorUserId: guard.user.id,
    action: "whatsapp.taken_over",
    entityType: "whatsapp",
    entityId: conversationId,
    details: { sender },
  })

  revalidatePath("/dashboard/inbox")
  return { ok: true }
}

export async function releaseConversationToBot(conversationId: string): Promise<ActionResult> {
  const guard = await requireInbox(true)
  if (!guard.ok) return guard

  try {
    await botRequest(`/admin/conversations/${encodeURIComponent(conversationId)}/release`, {
      method: "POST",
    })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not hand it back to the bot." }
  }

  revalidatePath("/dashboard/inbox")
  return { ok: true }
}

export async function closeConversation(conversationId: string): Promise<ActionResult> {
  const guard = await requireInbox(true)
  if (!guard.ok) return guard

  try {
    await botRequest(`/admin/conversations/${encodeURIComponent(conversationId)}/status`, {
      method: "PATCH",
      body: { status: "conclusive" },
    })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not close the conversation." }
  }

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
 * bot from answering over the top of you (the bot enforces this itself).
 */
export async function sendStaffReply(input: {
  conversationId: string
  body: string
}): Promise<ActionResult<{ messageId: string }>> {
  const guard = await requireInbox(true)
  if (!guard.ok) return guard

  const body = input.body.trim()
  if (!body) return { ok: false, error: "Type a reply first." }

  const sender = guard.user.name?.trim() || guard.user.email || "CRM staff"

  try {
    await botRequest<{ ok: true; waMessageId: string | null }>(
      `/admin/conversations/${encodeURIComponent(input.conversationId)}/reply`,
      { method: "POST", body: { body, sender } }
    )
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "WhatsApp rejected the message.",
    }
  }

  await logActivity({
    actorUserId: guard.user.id,
    action: "whatsapp.replied",
    entityType: "whatsapp",
    entityId: input.conversationId,
    details: { via: "crm" },
  })

  revalidatePath("/dashboard/inbox")
  return { ok: true, messageId: input.conversationId }
}
