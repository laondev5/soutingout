"use client"

import { useState } from "react"
import { Loader2, PlugZap, ServerCog } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { saveBotConnectionAction, testBotConnectionAction } from "@/actions/bot-connection.actions"
import type { BotConnectionView } from "@/lib/whatsapp-bot"

export function BotConnectionPanel({ initial }: { initial: BotConnectionView }) {
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl)
  const [adminKey, setAdminKey] = useState("")
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  const connected = initial.hasAdminKey || adminKey.trim().length > 0

  async function save() {
    setSaving(true)
    try {
      const result = await saveBotConnectionAction({ baseUrl, adminKey })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Bot connection saved.")
      setAdminKey("")
    } finally {
      setSaving(false)
    }
  }

  async function test() {
    setTesting(true)
    try {
      const result = await testBotConnectionAction()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(`Connected — ${result.total} conversation${result.total === 1 ? "" : "s"}, ${result.human} with a person.`)
    } finally {
      setTesting(false)
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <ServerCog className="size-5" />
          </div>
          <div>
            <h2 className="flex items-center gap-2 font-medium">
              Bot service
              <Badge variant={initial.hasAdminKey ? "secondary" : "outline"}>
                {initial.hasAdminKey
                  ? initial.source === "env"
                    ? "Connected (env)"
                    : "Connected"
                  : "Not connected"}
              </Badge>
            </h2>
            <p className="text-sm text-muted-foreground">
              The server that receives WhatsApp messages. The Inbox and the knowledge below both
              work through it.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="bot-base-url">Server URL</Label>
          <Input
            id="bot-base-url"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            placeholder="https://sorting-bot.onrender.com"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="bot-admin-key">Admin key</Label>
          <Input
            id="bot-admin-key"
            type="password"
            autoComplete="off"
            value={adminKey}
            onChange={(event) => setAdminKey(event.target.value)}
            placeholder={initial.hasAdminKey ? "Saved — type to replace" : "The bot's ADMIN_API_KEY"}
          />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          Knowledge changes reach the bot within about five minutes. Meta&apos;s webhook stays on
          this server — nothing to re-register.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={test} disabled={testing || !connected}>
            {testing ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
            Test connection
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Save connection
          </Button>
        </div>
      </div>
    </Card>
  )
}
