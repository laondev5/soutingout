import { redirect } from "next/navigation"
import { requireRole, can } from "@/lib/permissions"
import { getBotConnection } from "@/lib/whatsapp-bot"
import { pusherClientConfig } from "@/lib/pusher"
import { listConversations } from "@/actions/whatsapp.actions"
import { InboxClient } from "@/components/dashboard/InboxClient"

export default async function InboxPage() {
  const user = await requireRole("super_admin", "sub_admin")

  if (!can(user, "inbox.view")) {
    redirect("/dashboard")
  }

  const initial = await listConversations("all")

  return (
    <InboxClient
      initialConversations={initial.ok ? initial.conversations : []}
      connected={Boolean(await getBotConnection())}
      canManage={can(user, "inbox.manage")}
      {...pusherClientConfig()}
    />
  )
}
