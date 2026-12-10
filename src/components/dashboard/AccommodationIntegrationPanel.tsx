"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Link2, Loader2, PlugZap, RefreshCw, Unplug } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge } from "@/components/ui/badge"
import {
  saveAccommodationIntegrationAction,
  syncAccommodationFromCrm,
  testAccommodationIntegration,
} from "@/actions/accommodation-integration.actions"
import type { IntegrationView } from "@/lib/accommodation-crm"

function fmtDate(iso: string) {
  if (!iso) return "—"
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })
}

type Draft = {
  baseUrl: string
  apiKey: string
  eventId: string
  eventName: string
  eventStartsOn: string
  eventEndsOn: string
  webhookSecret: string
  autoBook: boolean
}

function toDraft(value: IntegrationView | null): Draft {
  return {
    baseUrl: value?.baseUrl ?? "",
    apiKey: "",
    eventId: value?.eventId ?? "",
    eventName: value?.eventName ?? "",
    eventStartsOn: value?.eventStartsOn ?? "",
    eventEndsOn: value?.eventEndsOn ?? "",
    webhookSecret: "",
    autoBook: value?.autoBook ?? true,
  }
}

export function AccommodationIntegrationPanel({
  integration,
}: {
  integration: IntegrationView | null
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>(() => toDraft(integration))
  const [pending, startTransition] = useTransition()
  const connected = Boolean(integration?.baseUrl && integration.eventId && integration.hasApiKey)

  function test() {
    startTransition(async () => {
      const result = await testAccommodationIntegration()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setDraft((current) => ({
        ...current,
        eventName: result.eventName,
        eventStartsOn: result.startsOn,
        eventEndsOn: result.endsOn,
      }))
      toast.success(
        `Connected to "${result.eventName}" — ${result.count} accommodation${result.count === 1 ? "" : "s"} open.`
      )
    })
  }

  function save() {
    startTransition(async () => {
      const result = await saveAccommodationIntegrationAction(draft)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Integration saved.")
      setOpen(false)
      setDraft((current) => ({ ...current, apiKey: "", webhookSecret: "" }))
      router.refresh()
    })
  }

  function sync() {
    startTransition(async () => {
      const result = await syncAccommodationFromCrm()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(
        `Synced "${result.eventName}": ${result.created} added, ${result.updated} updated, ${result.hidden} hidden.`
      )
      router.refresh()
    })
  }

  return (
    <div className="rounded-xl border bg-muted/30">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 rounded-lg border bg-background p-2">
            {connected ? <Link2 className="size-4" /> : <Unplug className="size-4" />}
          </span>
          <div>
            <p className="flex flex-wrap items-center gap-2 font-medium">
              LFF Accommodation
              {connected ? (
                <Badge variant="secondary">Connected</Badge>
              ) : (
                <Badge variant="outline">Not connected</Badge>
              )}
              {connected && integration ? (
                integration.autoBook ? (
                  <Badge variant="outline">Auto-books on payment</Badge>
                ) : (
                  <Badge variant="outline">Booking push off</Badge>
                )
              ) : null}
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {connected && integration
                ? `${integration.eventName || "Event"} · ${fmtDate(integration.eventStartsOn)} – ${fmtDate(
                    integration.eventEndsOn
                  )}${
                    integration.lastSyncedAt
                      ? ` · synced ${fmtDate(integration.lastSyncedAt)}`
                      : " · never synced"
                  }`
                : "Pull this event's rooms and prices from the LFF Accommodation dashboard, and send confirmed bookings back."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {connected ? (
            <Button variant="outline" onClick={sync} disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              Sync now
            </Button>
          ) : null}
          <Button variant={connected ? "ghost" : "default"} onClick={() => setOpen((v) => !v)}>
            <PlugZap className="size-4" /> {connected ? "Configure" : "Connect"}
          </Button>
        </div>
      </div>

      {open ? (
        <div className="space-y-4 border-t bg-background p-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>In LFF Accommodation, open your Sorting Out event and click “Generate integration API”.</li>
            <li>Paste the server URL, API key and event id below, then press Test connection.</li>
            <li>Save, then Sync now. This event&apos;s rooms arrive linked; availability refreshes from the platform, while names, prices and details are edited here.</li>
          </ol>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="int-url">Server URL</Label>
              <Input
                id="int-url"
                value={draft.baseUrl}
                onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                placeholder="https://lff-accommodation.example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-key">API key</Label>
              <Input
                id="int-key"
                type="password"
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder={integration?.hasApiKey ? "Saved — paste a new key to replace" : "lff_live_…"}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-event">Event id</Label>
              <Input
                id="int-event"
                value={draft.eventId}
                onChange={(e) => setDraft({ ...draft, eventId: e.target.value.trim() })}
                placeholder="665f1d…"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="int-secret">
                Webhook signing secret <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="int-secret"
                type="password"
                value={draft.webhookSecret}
                onChange={(e) => setDraft({ ...draft, webhookSecret: e.target.value })}
                placeholder={
                  integration?.hasWebhookSecret ? "Saved — paste a new secret to replace" : "Shown beside the API key"
                }
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                The accommodation server signs booking events with this. Point its webhook URL at{" "}
                <code>/api/webhooks/accommodation</code>.
              </p>
            </div>
          </div>

          {draft.eventName ? (
            <p className="rounded-lg border border-dashed p-3 text-sm">
              <span className="font-medium">{draft.eventName}</span> · {fmtDate(draft.eventStartsOn)} –{" "}
              {fmtDate(draft.eventEndsOn)}
            </p>
          ) : null}

          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={draft.autoBook}
              onCheckedChange={(checked) => setDraft({ ...draft, autoBook: checked === true })}
            />
            Automatically create the matching booking when a delegate&apos;s payment is confirmed
          </label>

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={test} disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              Test connection
            </Button>
            <Button onClick={save} disabled={pending}>
              Save integration
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
