"use client"

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react"
import Pusher from "pusher-js"
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  Clock,
  Loader2,
  MessageCircle,
  Search,
  Send,
  Smile,
  UserRound,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import {
  closeConversation,
  getThread,
  listConversations,
  markConversationRead,
  releaseConversationToBot,
  sendStaffReply,
  takeOverConversation,
  type ConversationSummary,
  type InboxFilter,
  type ThreadMessage,
  type ThreadView,
} from "@/actions/whatsapp.actions"

type UiFilter = InboxFilter | "unread"

const FILTERS: { value: UiFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "bot", label: "Bot" },
  { value: "human", label: "Person" },
  { value: "closed", label: "Closed" },
]

/** WhatsApp Web draws its doodles over this beige. */
const WALLPAPER =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='260' height='260' viewBox='0 0 260 260'%3E%3Cg fill='none' stroke='%23cfc6ba' stroke-opacity='.55' stroke-width='1'%3E%3Ccircle cx='42' cy='52' r='9'/%3E%3Cpath d='M150 34h18M159 25v18'/%3E%3Cpath d='M210 96c6-6 14 2 8 8s-14-2-8-8z'/%3E%3Ccircle cx='86' cy='150' r='5'/%3E%3Cpath d='M170 170h16M178 162v16'/%3E%3Cpath d='M222 214c0-8 10-8 10 0 0 6-5 8-5 12'/%3E%3Ccircle cx='34' cy='226' r='4'/%3E%3Cpath d='M120 108c-5-8 5-16 10-8s-5 16-10 8z'/%3E%3C/g%3E%3C/svg%3E\")"

const AVATAR_COLORS = [
  "#e17076",
  "#7bc862",
  "#e5ca77",
  "#65aadd",
  "#a695e7",
  "#ee7aae",
  "#6ec9cb",
  "#faa774",
]

function avatarColor(seed: string) {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

function initials(name: string, waId: string) {
  const cleaned = name.trim()
  if (cleaned && !cleaned.startsWith("+")) {
    const parts = cleaned.split(/\s+/).slice(0, 2)
    return parts.map((p) => p[0]?.toUpperCase() ?? "").join("")
  }
  return waId.slice(-2) || "?"
}

function Avatar({ name, waId, size = 49 }: { name: string; waId: string; size?: number }) {
  return (
    <span
      className="flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white"
      style={{
        width: size,
        height: size,
        backgroundColor: avatarColor(name || waId),
        fontSize: Math.max(12, size * 0.34),
      }}
      aria-hidden
    >
      {initials(name, waId)}
    </span>
  )
}

function hhmm(iso: string) {
  return new Date(iso).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" })
}

function dayKey(iso: string) {
  return new Date(iso).toDateString()
}

function dayLabel(iso: string) {
  const date = new Date(iso)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return "Today"
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday"
  return date.toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" })
}

function listTime(iso: string) {
  const date = new Date(iso)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return hhmm(iso)
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday"
  return date.toLocaleDateString("en-NG", { day: "2-digit", month: "2-digit", year: "numeric" })
}

function Ticks({ status }: { status: string }) {
  if (status === "queued") return <Clock className="size-3.5" aria-label="Queued" />
  if (status === "failed")
    return <AlertCircle className="size-3.5 text-red-500" aria-label="Failed" />
  if (status === "read")
    return <CheckCheck className="size-4 text-sky-500" aria-label="Read" />
  if (status === "delivered")
    return <CheckCheck className="size-4 text-[#667781] dark:text-[#8696a0]" aria-label="Delivered" />
  if (status === "sent")
    return <Check className="size-4 text-[#667781] dark:text-[#8696a0]" aria-label="Sent" />
  return null
}

const STATUS_DOT: Record<string, string> = {
  bot: "bg-sky-500",
  human: "bg-amber-500",
  closed: "bg-zinc-400",
}

const CHANNEL = "dashboard"

export function InboxClient({
  initialConversations,
  connected,
  canManage,
  pusherKey,
  cluster,
}: {
  initialConversations: ConversationSummary[]
  connected: boolean
  canManage: boolean
  pusherKey: string | null
  cluster: string | null
}) {
  const [filter, setFilter] = useState<UiFilter>("all")
  const [search, setSearch] = useState("")
  const [conversations, setConversations] = useState(initialConversations)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [thread, setThread] = useState<ThreadView | null>(null)
  const [threadError, setThreadError] = useState<string | null>(null)
  const [reply, setReply] = useState("")
  const [pending, startTransition] = useTransition()
  const [sending, setSending] = useState(false)
  const [live, setLive] = useState(false)
  const [hasNew, setHasNew] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const nearBottomRef = useRef(true)
  const stateRef = useRef({ filter, selectedId })

  useEffect(() => {
    stateRef.current = { filter, selectedId }
  }, [filter, selectedId])

  const refreshList = useCallback(async (nextFilter: UiFilter) => {
    const result = await listConversations(nextFilter === "unread" ? "all" : nextFilter)
    if (result.ok) setConversations(result.conversations)
  }, [])

  const refreshThread = useCallback(async (id: string) => {
    const result = await getThread(id)
    if (result.ok) {
      setThread(result.thread)
      setThreadError(null)
    }
  }, [])

  const loadSeq = useRef(0)

  /** Load a conversation from the start, reporting failures instead of spinning. */
  const loadThread = useCallback(async (id: string) => {
    const seq = ++loadSeq.current
    const result = await getThread(id)
    if (seq !== loadSeq.current) return
    if (!result.ok) {
      setThread(null)
      setThreadError(result.error || "Could not load this conversation.")
      return
    }
    setThread(result.thread)
    await markConversationRead(id)
    if (seq !== loadSeq.current) return
    setConversations((current) =>
      current.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c))
    )
  }, [])

  // Opening (or switching to) a conversation: load it and clear the badge.
  useEffect(() => {
    if (!selectedId) return
    nearBottomRef.current = true
    void (async () => {
      await loadThread(selectedId)
    })()
  }, [selectedId, loadThread])

  // Live updates from the webhook, through Pusher. The webhook writes the
  // message to Mongo and publishes here, so this is the same pipeline.
  useEffect(() => {
    if (!pusherKey || !cluster) return

    const pusher = new Pusher(pusherKey, { cluster, forceTLS: true })
    const channel = pusher.subscribe(CHANNEL)
    let timer: ReturnType<typeof setTimeout> | null = null

    pusher.connection.bind("connected", () => setLive(true))
    pusher.connection.bind("disconnected", () => setLive(false))
    pusher.connection.bind("unavailable", () => setLive(false))

    function scheduleRefresh() {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        const current = stateRef.current
        void refreshList(current.filter)
        if (current.selectedId) void refreshThread(current.selectedId)
      }, 500)
    }

    channel.bind("whatsapp.message", scheduleRefresh)
    channel.bind("whatsapp.status", scheduleRefresh)
    channel.bind("whatsapp.ticks", scheduleRefresh)

    return () => {
      if (timer) clearTimeout(timer)
      channel.unbind_all()
      pusher.unsubscribe(CHANNEL)
      pusher.disconnect()
    }
  }, [pusherKey, cluster, refreshList, refreshThread])

  // Safety net: without Pusher the inbox polls quickly; with it, only slowly,
  // to catch anything the realtime channel missed.
  useEffect(() => {
    const every = pusherKey && cluster ? 30_000 : 8_000
    const timer = window.setInterval(() => {
      const current = stateRef.current
      void refreshList(current.filter)
      if (current.selectedId) void refreshThread(current.selectedId)
    }, every)
    return () => window.clearInterval(timer)
  }, [pusherKey, cluster, refreshList, refreshThread])

  useEffect(() => {
    if (!thread) return
    const el = scrollRef.current
    if (!el) return
    if (nearBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight })
      setHasNew(false)
    } else {
      setHasNew(true)
    }
  }, [thread?.messages.length, selectedId, thread])

  function onScroll() {
    const el = scrollRef.current
    if (!el) return
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
    if (nearBottomRef.current) setHasNew(false)
  }

  function jumpToLatest() {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
    nearBottomRef.current = true
    setHasNew(false)
  }

  const selected = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId]
  )

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return conversations.filter((c) => {
      if (filter === "unread" && c.unreadCount === 0) return false
      if (!term) return true
      return (
        c.contactName.toLowerCase().includes(term) ||
        c.waId.includes(term) ||
        c.lastMessagePreview.toLowerCase().includes(term) ||
        (c.delegateName ?? "").toLowerCase().includes(term)
      )
    })
  }, [conversations, filter, search])

  const unreadTotal = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unreadCount, 0),
    [conversations]
  )

  function changeFilter(next: UiFilter) {
    setFilter(next)
    void refreshList(next)
  }

  function act(fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    startTransition(async () => {
      const result = await fn()
      if (!result.ok) {
        toast.error(result.error ?? "Something went wrong.")
        return
      }
      toast.success(success)
      if (selectedId) await refreshThread(selectedId)
      await refreshList(filter)
    })
  }

  async function send() {
    if (!selectedId || !reply.trim() || sending) return
    const body = reply.trim()
    setSending(true)
    try {
      const result = await sendStaffReply({ conversationId: selectedId, body })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setReply("")
      if (composerRef.current) composerRef.current.style.height = "auto"
      nearBottomRef.current = true
      await refreshThread(selectedId)
      await refreshList(filter)
    } finally {
      setSending(false)
    }
  }

  function onComposerChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    setReply(event.target.value)
    const el = event.target
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`
  }

  const grouped = useMemo(() => {
    const messages = thread?.messages ?? []
    const out: Array<
      { kind: "day"; key: string; label: string } | { kind: "msg"; key: string; message: ThreadMessage }
    > = []
    let lastDay = ""
    for (const message of messages) {
      const day = dayKey(message.createdAt)
      if (day !== lastDay) {
        lastDay = day
        out.push({ kind: "day", key: `day-${day}`, label: dayLabel(message.createdAt) })
      }
      out.push({ kind: "msg", key: message.id, message })
    }
    return out
  }, [thread])

  const subtitle = thread
    ? thread.status === "human"
      ? `You are handling this chat · +${thread.waId}`
      : thread.status === "closed"
        ? `Closed · +${thread.waId}`
        : `Bot answers automatically · +${thread.waId}`
    : ""

  return (
    <div className="flex h-[calc(100dvh-9rem)] min-h-[540px] flex-col gap-2 lg:h-[calc(100dvh-5.5rem)]">
      <h1 className="sr-only">WhatsApp inbox</h1>

      {!connected ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          The WhatsApp bot service is not connected yet. Add its URL and admin key on the Bot page
          so chats can be listed and answered here.
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl border shadow-sm">
        {/* ── Chat list ─────────────────────────────────────────────── */}
        <aside
          className={cn(
            "flex w-full flex-col border-r bg-white dark:border-[#222d34] dark:bg-[#111b21] lg:w-[400px] lg:shrink-0",
            selectedId && "hidden lg:flex"
          )}
        >
          <div className="flex items-center justify-between bg-[#f0f2f5] px-4 py-2.5 dark:bg-[#202c33]">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-full bg-[#00a884] text-[13px] font-bold tracking-tight text-white">
                LFF
              </span>
              <div>
                <p className="text-sm font-semibold leading-tight">Chats</p>
                <p className="flex items-center gap-1.5 text-[11px] text-[#667781] dark:text-[#8696a0]">
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      live ? "animate-pulse bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-600"
                    )}
                  />
                  {pusherKey && cluster
                    ? live
                      ? "Live — powered by the bot webhook"
                      : "Connecting…"
                    : "Refreshing every few seconds"}
                </p>
              </div>
            </div>
            <Bot className="size-5 text-[#54656f] dark:text-[#8696a0]" aria-hidden />
          </div>

          <div className="bg-white px-2.5 pb-2 pt-2.5 dark:bg-[#111b21]">
            <div className="flex items-center gap-1 overflow-x-auto pb-2">
              {FILTERS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => changeFilter(option.value)}
                  className={cn(
                    "shrink-0 rounded-full px-3 py-1 text-[13px] font-medium transition-colors",
                    filter === option.value
                      ? "bg-[#d9fdd3] text-[#008069] dark:bg-[#0a332c] dark:text-[#00d95f]"
                      : "text-[#54656f] hover:bg-[#f0f2f5] dark:text-[#8696a0] dark:hover:bg-[#202c33]"
                  )}
                >
                  {option.label}
                  {option.value === "unread" && unreadTotal > 0 ? (
                    <span className="ml-1 rounded-full bg-[#25d366] px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-[#00a884]">
                      {unreadTotal}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#54656f] dark:text-[#8696a0]" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search or start a new chat"
                className="h-9 w-full rounded-lg bg-[#f0f2f5] pl-9 pr-3 text-sm outline-none placeholder:text-[#667781] focus:bg-[#ebedef] dark:bg-[#202c33] dark:text-[#e9edef] dark:placeholder:text-[#8696a0] dark:focus:bg-[#2a3942]"
              />
            </div>
          </div>

          <ul className="min-h-0 flex-1 divide-y divide-[#f0f2f5] overflow-y-auto dark:divide-[#222d34]">
            {visible.length === 0 ? (
              <li className="px-6 py-10 text-center text-sm text-[#667781] dark:text-[#8696a0]">
                {conversations.length === 0
                  ? "No conversations yet. Incoming WhatsApp messages will appear here."
                  : "No chats match this filter."}
              </li>
            ) : null}

            {visible.map((conversation) => (
              <li key={conversation.id}>
                <button
                  type="button"
                  onClick={() => {
                    setThread(null)
                    setThreadError(null)
                    setSelectedId(conversation.id)
                  }}
                  className={cn(
                    "flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-[#f5f6f6] dark:hover:bg-[#202c33]",
                    selectedId === conversation.id && "bg-[#f0f2f5] dark:bg-[#2a3942]"
                  )}
                >
                  <Avatar name={conversation.contactName} waId={conversation.waId} />

                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[15px] text-[#111b21] dark:text-[#e9edef]">
                          {conversation.contactName}
                        </span>
                        <span
                          title={
                            conversation.status === "human"
                              ? "A person is handling this"
                              : conversation.status === "closed"
                                ? "Closed"
                                : "Bot is answering"
                          }
                          className={cn("size-1.5 shrink-0 rounded-full", STATUS_DOT[conversation.status])}
                        />
                      </span>
                      <span
                        className={cn(
                          "shrink-0 text-xs",
                          conversation.unreadCount > 0
                            ? "font-semibold text-[#25d366] dark:text-[#00d95f]"
                            : "text-[#667781] dark:text-[#8696a0]"
                        )}
                      >
                        {listTime(conversation.lastMessageAt)}
                      </span>
                    </span>

                    <span className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1 text-sm text-[#667781] dark:text-[#8696a0]">
                        {conversation.lastMessageDirection === "out" ? (
                          conversation.lastMessageStatus === "read" ? (
                            <CheckCheck className="size-4 shrink-0 text-sky-500" />
                          ) : conversation.lastMessageStatus === "delivered" ? (
                            <CheckCheck className="size-4 shrink-0" />
                          ) : (
                            <Check className="size-4 shrink-0" />
                          )
                        ) : null}
                        {conversation.lastMessageDirection === "out" && conversation.lastMessageAi ? (
                          <Bot className="size-3.5 shrink-0 text-[#008069] dark:text-[#00a884]" />
                        ) : null}
                        <span className="truncate">{conversation.lastMessagePreview || "—"}</span>
                      </span>
                      {conversation.unreadCount > 0 ? (
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#25d366] text-[11px] font-semibold text-white dark:bg-[#00a884]">
                          {conversation.unreadCount}
                        </span>
                      ) : null}
                    </span>

                    {conversation.delegateName ? (
                      <span className="mt-0.5 block truncate text-[11px] text-[#8696a0] dark:text-[#667781]">
                        Delegate · {conversation.delegateName}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* ── Conversation ──────────────────────────────────────────── */}
        <section
          className={cn(
            "flex min-w-0 flex-1 flex-col bg-[#efeae2] dark:bg-[#0b141a]",
            !selectedId && "hidden lg:flex"
          )}
        >
          {!selected || !thread ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 border-b-[6px] border-[#00a884] px-8 text-center">
              {selected ? (
                threadError ? (
                  <div className="flex max-w-sm flex-col items-center gap-3">
                    <AlertCircle className="size-10 text-[#e17076]" />
                    <p className="text-sm text-[#667781] dark:text-[#8696a0]">{threadError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setThreadError(null)
                        void loadThread(selected.id)
                      }}
                      className="rounded-full bg-[#00a884] px-5 py-2 text-sm font-medium text-white hover:bg-[#029676]"
                    >
                      Try again
                    </button>
                  </div>
                ) : (
                  <Loader2 className="size-7 animate-spin text-[#8696a0]" />
                )
              ) : (
                <>
                  <span className="flex size-24 items-center justify-center rounded-full bg-white/70 dark:bg-[#202c33]">
                    <MessageCircle className="size-12 text-[#b7b3ab] dark:text-[#8696a0]" />
                  </span>
                  <p className="text-2xl font-light text-[#41525d] dark:text-[#e9edef]">
                    WhatsApp inbox
                  </p>
                  <p className="max-w-sm text-sm text-[#667781] dark:text-[#8696a0]">
                    Every conversation the bot has and every reply the team sends, in one place.
                    Choose a chat to read it.
                  </p>
                </>
              )}
            </div>
          ) : (
            <>
              <header className="flex items-center gap-2 border-b border-black/5 bg-[#f0f2f5] px-2 py-1.5 dark:border-white/5 dark:bg-[#202c33] sm:gap-3 sm:px-4 sm:py-2">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="flex size-9 items-center justify-center rounded-full text-[#54656f] hover:bg-black/5 dark:text-[#aebac1] dark:hover:bg-white/10 lg:hidden"
                  aria-label="Back to chats"
                >
                  <ArrowLeft className="size-5" />
                </button>

                <Avatar name={thread.contactName} waId={thread.waId} size={40} />

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium leading-tight text-[#111b21] dark:text-[#e9edef]">
                    {thread.contactName}
                  </p>
                  <p className="truncate text-xs text-[#667781] dark:text-[#8696a0]">
                    {subtitle}
                    {thread.delegateName ? ` · ${thread.delegateName}` : ""}
                  </p>
                </div>

                {canManage ? (
                  <div className="flex items-center gap-0.5">
                    {thread.status !== "human" ? (
                      <button
                        type="button"
                        title="Take over — stop the bot and reply yourself"
                        aria-label="Take over this conversation"
                        disabled={pending}
                        onClick={() =>
                          act(
                            () => takeOverConversation(thread.id),
                            "You have taken over this conversation."
                          )
                        }
                        className="flex size-9 items-center justify-center rounded-full text-[#54656f] transition-colors hover:bg-black/5 disabled:opacity-50 dark:text-[#aebac1] dark:hover:bg-white/10"
                      >
                        <UserRound className="size-5" />
                      </button>
                    ) : null}

                    {thread.status === "human" ? (
                      <button
                        type="button"
                        title="Return this chat to the bot"
                        aria-label="Return this conversation to the bot"
                        disabled={pending}
                        onClick={() =>
                          act(
                            () => releaseConversationToBot(thread.id),
                            "The bot will answer this conversation again."
                          )
                        }
                        className="flex size-9 items-center justify-center rounded-full text-[#54656f] transition-colors hover:bg-black/5 disabled:opacity-50 dark:text-[#aebac1] dark:hover:bg-white/10"
                      >
                        <Bot className="size-5" />
                      </button>
                    ) : null}

                    {thread.status === "closed" ? (
                      <button
                        type="button"
                        title="Reopen so the bot answers again"
                        aria-label="Reopen this conversation"
                        disabled={pending}
                        onClick={() =>
                          act(
                            () => releaseConversationToBot(thread.id),
                            "Conversation reopened — the bot will answer."
                          )
                        }
                        className="flex size-9 items-center justify-center rounded-full text-[#54656f] transition-colors hover:bg-black/5 disabled:opacity-50 dark:text-[#aebac1] dark:hover:bg-white/10"
                      >
                        <Bot className="size-5" />
                      </button>
                    ) : null}

                    {thread.status !== "closed" ? (
                      <button
                        type="button"
                        title="Close this conversation"
                        aria-label="Close this conversation"
                        disabled={pending}
                        onClick={() =>
                          act(() => closeConversation(thread.id), "Conversation closed.")
                        }
                        className="flex size-9 items-center justify-center rounded-full text-[#54656f] transition-colors hover:bg-black/5 disabled:opacity-50 dark:text-[#aebac1] dark:hover:bg-white/10"
                      >
                        <X className="size-5" />
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </header>

              <div className="relative min-h-0 flex-1">
                <div
                  className="pointer-events-none absolute inset-0 opacity-60 dark:opacity-25"
                  style={{ backgroundImage: WALLPAPER }}
                  aria-hidden
                />
                <div
                  ref={scrollRef}
                  onScroll={onScroll}
                  className="absolute inset-0 overflow-y-auto px-3 py-3 sm:px-6"
                >
                  <div className="flex w-full flex-col gap-1">
                    {grouped.map((row) =>
                      row.kind === "day" ? (
                        <div key={row.key} className="my-2 flex justify-center">
                          <span className="rounded-md bg-white/90 px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-[#54656f] shadow-sm dark:bg-[#182229] dark:text-[#8696a0]">
                            {row.label}
                          </span>
                        </div>
                      ) : (
                        <div
                          key={row.key}
                          className={cn(
                            "flex",
                            row.message.direction === "out" ? "justify-end" : "justify-start"
                          )}
                        >
                          <div
                            className={cn(
                              "max-w-[85%] rounded-lg px-2.5 py-1.5 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] sm:max-w-[70%]",
                              row.message.direction === "out"
                                ? "rounded-tr-none bg-[#d9fdd3] text-[#111b21] dark:bg-[#005c4b] dark:text-[#e9edef]"
                                : "rounded-tl-none bg-white text-[#111b21] dark:bg-[#202c33] dark:text-[#e9edef]"
                            )}
                          >
                            <p className="whitespace-pre-wrap break-words text-[14px] leading-[19px]">
                              {row.message.body}
                            </p>

                            <div className="mt-0.5 flex items-center justify-end gap-1 text-[11px] leading-none text-[#667781] dark:text-[#8696a0]">
                              {row.message.direction === "out" ? (
                                row.message.aiGenerated ? (
                                  <span className="mr-0.5 inline-flex items-center gap-0.5 text-[#008069] dark:text-[#00a884]">
                                    <Bot className="size-3" /> Bot
                                  </span>
                                ) : (
                                  <span className="mr-0.5">{row.message.senderName ?? "Team"}</span>
                                )
                              ) : null}
                              <span>{hhmm(row.message.createdAt)}</span>
                              {row.message.direction === "out" ? (
                                <Ticks status={row.message.status} />
                              ) : null}
                            </div>

                            {row.message.error ? (
                              <p className="mt-0.5 text-[11px] text-red-600 dark:text-red-400">
                                {row.message.error}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      )
                    )}
                  </div>
                </div>

                {hasNew ? (
                  <button
                    type="button"
                    onClick={jumpToLatest}
                    className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#54656f] shadow-md dark:bg-[#202c33] dark:text-[#aebac1]"
                  >
                    <ArrowDown className="size-3.5" /> New messages
                  </button>
                ) : null}
              </div>

              {thread.status === "closed" ? (
                <div className="flex items-center justify-center gap-3 bg-[#f0f2f5] px-4 py-3.5 text-sm text-[#667781] dark:bg-[#202c33] dark:text-[#8696a0]">
                  This conversation is closed.
                  {canManage ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        act(
                          () => releaseConversationToBot(thread.id),
                          "Conversation reopened — the bot will answer."
                        )
                      }
                      className="font-medium text-[#008069] hover:underline disabled:opacity-50 dark:text-[#00a884]"
                    >
                      Reopen
                    </button>
                  ) : null}
                </div>
              ) : !canManage ? (
                <div className="flex items-center justify-center bg-[#f0f2f5] px-4 py-3.5 text-sm text-[#667781] dark:bg-[#202c33] dark:text-[#8696a0]">
                  You can read this inbox but not reply.
                </div>
              ) : (
                <form
                  className="flex items-end gap-1.5 bg-[#f0f2f5] px-2 py-1.5 dark:bg-[#202c33] sm:gap-2 sm:px-3 sm:py-2"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void send()
                  }}
                >
                  <button
                    type="button"
                    aria-label="Insert an emoji"
                    title="Insert an emoji"
                    onClick={() => {
                      setReply((current) => `${current}🙂`)
                      composerRef.current?.focus()
                    }}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-[#54656f] transition-colors hover:bg-black/5 dark:text-[#8696a0] dark:hover:bg-white/10"
                  >
                    <Smile className="size-6" />
                  </button>

                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={reply}
                    onChange={onComposerChange}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault()
                        void send()
                      }
                    }}
                    placeholder="Type a message"
                    disabled={sending}
                    className="max-h-32 min-h-11 flex-1 resize-none rounded-lg bg-white px-4 py-2.5 text-[15px] leading-6 text-[#111b21] outline-none placeholder:text-[#667781] disabled:opacity-60 dark:bg-[#2a3942] dark:text-[#e9edef] dark:placeholder:text-[#8696a0]"
                  />

                  <button
                    type="submit"
                    aria-label="Send message"
                    title="Send"
                    disabled={sending || !reply.trim()}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#00a884] text-white transition-colors hover:bg-[#008f72] disabled:bg-[#8696a0] disabled:opacity-60"
                  >
                    {sending ? (
                      <Loader2 className="size-5 animate-spin" />
                    ) : (
                      <Send className="size-5" />
                    )}
                  </button>
                </form>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}
